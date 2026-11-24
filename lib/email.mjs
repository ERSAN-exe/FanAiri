import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import {
  EMAIL_CODES_FILE,
  readJson,
  writeJsonAtomic,
  withLock,
} from './store.mjs';
import { HttpError } from './http.mjs';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PURPOSES = new Set(['register', 'reset', 'change-email', 'change-email-old']);
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_INTERVAL_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const CODE_SECRET = process.env.EMAIL_CODE_SECRET || 'fanairi-email-code';

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, '请填写邮箱地址', 'invalid_email');
  }
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, '请填写有效的邮箱地址', 'invalid_email');
  }
  return email;
}

function normalizePurpose(value) {
  if (!PURPOSES.has(value)) {
    throw new HttpError(400, '未知的验证码用途', 'invalid_purpose');
  }
  return value;
}

function hashCode(email, purpose, code) {
  return crypto
    .createHash('sha256')
    .update(`${CODE_SECRET}:${purpose}:${email}:${code}`)
    .digest('hex');
}

function parseSmtpResponse(buffer) {
  const lines = buffer.split('\r\n');
  if (lines.length < 2) return null;
  let code = null;
  const texts = [];
  let consumed = 0;
  for (const line of lines) {
    if (!line) break;
    const match = /^(\d{3})([- ])(.*)$/.exec(line);
    if (!match) return null;
    if (code === null) code = match[1];
    if (match[1] !== code) return null;
    texts.push(match[3]);
    consumed += Buffer.byteLength(`${line}\r\n`);
    if (match[2] === ' ') {
      return { code: Number(code), text: texts.join('\n'), length: consumed };
    }
  }
  return null;
}

class SmtpReader {
  constructor() {
    this.buffer = '';
    this.waiters = [];
    this.error = null;
  }

  feed(chunk) {
    this.buffer += chunk;
    this.pump();
  }

  fail(error) {
    this.error = error;
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  read(timeoutMs = 20000) {
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter);
          reject(new Error('SMTP 响应超时'));
        }, timeoutMs),
      };
      this.waiters.push(waiter);
      this.pump();
    });
  }

  pump() {
    while (this.waiters.length) {
      const parsed = parseSmtpResponse(this.buffer);
      if (!parsed) return;
      this.buffer = this.buffer.slice(parsed.length);
      const waiter = this.waiters.shift();
      clearTimeout(waiter.timer);
      waiter.resolve(parsed);
    }
  }
}

class SmtpSession {
  constructor(socket) {
    this.bind(socket);
  }

  bind(socket) {
    this.socket = socket;
    this.reader = new SmtpReader();
    socket.on('data', (chunk) => this.reader.feed(chunk.toString('utf8')));
    socket.on('error', (error) => this.reader.fail(error));
    socket.on('close', () => this.reader.fail(new Error('SMTP 连接已关闭')));
  }

  async command(line, expected) {
    this.socket.write(`${line}\r\n`);
    const response = await this.reader.read();
    if (!expected.includes(response.code)) {
      throw new Error(`SMTP ${response.code}: ${response.text}`);
    }
    return response;
  }

  async startTls(host) {
    this.socket.removeAllListeners('data');
    this.socket.removeAllListeners('error');
    this.socket.removeAllListeners('close');
    const secure = tls.connect({ socket: this.socket, servername: host });
    await new Promise((resolve, reject) => {
      secure.once('secureConnect', resolve);
      secure.once('error', reject);
    });
    this.bind(secure);
  }

  async send({ from, headerFrom = from, to, subject, text }) {
    try {
      await this.command(`MAIL FROM:<${from}>`, [250]);
      await this.command(`RCPT TO:<${to}>`, [250, 251]);
      await this.command('DATA', [354]);
      const body = Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g) || [];
      const subjectEncoded = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
      const message = [
        `From: ${headerFrom}`,
        `To: ${to}`,
        `Subject: ${subjectEncoded}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
        '',
        ...body,
      ].join('\r\n');
      this.socket.write(`${message}\r\n.\r\n`);
      const response = await this.reader.read();
      if (response.code !== 250) throw new Error(`SMTP ${response.code}: ${response.text}`);
      await this.command('QUIT', [221]).catch(() => {});
    } finally {
      this.socket.end();
    }
  }
}

function smtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const from = String(process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();
  if (!host || !from) {
    throw new HttpError(503, '邮件服务尚未配置，请联系站长', 'email_not_configured');
  }
  const configuredPort = Number(process.env.SMTP_PORT || 0);
  const secure =
    process.env.SMTP_SECURE === '1' ||
    process.env.SMTP_SECURE === 'true' ||
    configuredPort === 465;
  const port = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : secure ? 465 : 587;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  if ((user && !pass) || (!user && pass)) {
    throw new HttpError(503, '邮件账号配置不完整，请联系站长', 'email_not_configured');
  }
  const envelopeFrom = /<([^>]+)>/.exec(from)?.[1] || from;
  return { host, port, secure, user, pass, from, envelopeFrom };
}

async function openSmtp() {
  const config = smtpConfig();
  const socket = config.secure
    ? tls.connect({ host: config.host, port: config.port, servername: config.host })
    : net.connect({ host: config.host, port: config.port });
  await new Promise((resolve, reject) => {
    const event = config.secure ? 'secureConnect' : 'connect';
    socket.once(event, resolve);
    socket.once('error', reject);
  });

  const session = new SmtpSession(socket);
  const greeting = await session.reader.read();
  if (greeting.code !== 220) throw new Error(`SMTP ${greeting.code}: ${greeting.text}`);

  const helo = process.env.SMTP_HELO || 'localhost';
  const ehlo = await session.command(`EHLO ${helo}`, [250]);
  if (!config.secure && /STARTTLS/i.test(ehlo.text)) {
    await session.command('STARTTLS', [220]);
    await session.startTls(config.host);
    await session.command(`EHLO ${helo}`, [250]);
  }

  if (config.user) {
    await session.command('AUTH LOGIN', [334]);
    await session.command(Buffer.from(config.user).toString('base64'), [334]);
    await session.command(Buffer.from(config.pass).toString('base64'), [235]);
  }

  return { session, config };
}

async function sendMail({ email, subject, text }) {
  if (process.env.EMAIL_DEV_MODE === '1') {
    console.log(`[email:dev] ${email} | ${subject}\n${text}`);
    return;
  }
  const { session, config } = await openSmtp();
  await session.send({
    from: config.envelopeFrom,
    headerFrom: config.from,
    to: email,
    subject,
    text,
  });
}

export async function issueEmailCode({ email, purpose }) {
  const target = normalizeEmail(email);
  const mode = normalizePurpose(purpose);
  const code = String(crypto.randomInt(100000, 1000000));
  const now = Date.now();

  await withLock('email-codes', async () => {
    const stored = (await readJson(EMAIL_CODES_FILE, {})) || {};
    const key = `${mode}:${target}`;
    const previous = stored[key];
    if (previous && now - Date.parse(previous.sentAt || 0) < RESEND_INTERVAL_MS) {
      throw new HttpError(429, '验证码发送太频繁，请稍后再试', 'email_code_rate_limited');
    }
    for (const [itemKey, record] of Object.entries(stored)) {
      if (!record || Date.parse(record.expiresAt || 0) < now) delete stored[itemKey];
    }
    stored[key] = {
      email: target,
      purpose: mode,
      hash: hashCode(target, mode, code),
      attempts: 0,
      sentAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CODE_TTL_MS).toISOString(),
    };
    await writeJsonAtomic(EMAIL_CODES_FILE, stored);
  });

  const isReset = mode === 'reset';
  const isChangeEmail = mode === 'change-email';
  const isChangeEmailOld = mode === 'change-email-old';
  const subject = isReset
    ? 'FanAiri 密码重置验证码'
    : isChangeEmail
      ? 'FanAiri 邮箱更换验证码'
      : isChangeEmailOld
        ? 'FanAiri 当前邮箱验证码'
        : 'FanAiri 注册验证码';
  const text = [
    '你好，',
    '',
    isReset
      ? '你正在重置桃井爱莉  FanAiri 的账号密码 '
      : isChangeEmail
        ? '你正在更换桃井爱莉  FanAiri 的账号邮箱 '
        : isChangeEmailOld
          ? '你正在验证桃井爱莉  FanAiri 账号的当前邮箱 '
          : '你正在注册桃井爱莉  FanAiri 的账号 ',
    `验证码：${code}`,
    '',
    '验证码 10 分钟内有效，请勿转发给他人 ',
    '如果不是你本人操作，请忽略这封邮件 ',
    '',
    '—— FanAiri',
  ].join('\n');

  try {
    await sendMail({ email: target, subject, text });
  } catch (error) {
    await withLock('email-codes', async () => {
      const stored = (await readJson(EMAIL_CODES_FILE, {})) || {};
      if (stored[`${mode}:${target}`]?.hash === hashCode(target, mode, code)) {
        delete stored[`${mode}:${target}`];
        await writeJsonAtomic(EMAIL_CODES_FILE, stored);
      }
    });
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, '验证码邮件发送失败，请稍后再试', 'email_send_failed');
  }

  return {
    devCode: process.env.EMAIL_DEV_MODE === '1' ? code : undefined,
  };
}

export async function verifyEmailCode({ email, purpose, code }) {
  const target = normalizeEmail(email);
  const mode = normalizePurpose(purpose);
  const value = String(code || '').trim();
  if (!/^\d{6}$/.test(value)) {
    throw new HttpError(400, '请输入 6 位邮箱验证码', 'invalid_email_code');
  }

  return withLock('email-codes', async () => {
    const stored = (await readJson(EMAIL_CODES_FILE, {})) || {};
    const key = `${mode}:${target}`;
    const record = stored[key];
    if (!record) {
      throw new HttpError(400, '验证码已失效，请重新获取', 'email_code_expired');
    }
    if (Date.parse(record.expiresAt || 0) < Date.now()) {
      delete stored[key];
      await writeJsonAtomic(EMAIL_CODES_FILE, stored);
      throw new HttpError(400, '验证码已过期，请重新获取', 'email_code_expired');
    }
    if ((record.attempts || 0) >= MAX_ATTEMPTS) {
      delete stored[key];
      await writeJsonAtomic(EMAIL_CODES_FILE, stored);
      throw new HttpError(400, '验证码尝试次数过多，请重新获取', 'email_code_locked');
    }
    if (record.hash !== hashCode(target, mode, value)) {
      record.attempts = (record.attempts || 0) + 1;
      await writeJsonAtomic(EMAIL_CODES_FILE, stored);
      throw new HttpError(400, '邮箱验证码不正确', 'invalid_email_code');
    }
    delete stored[key];
    await writeJsonAtomic(EMAIL_CODES_FILE, stored);
    return true;
  });
}

