import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import {
  EMAIL_CODES_FILE,
  readJson,
  writeJsonAtomic,
  withLock,
} from './store.mjs';
import { HttpError } from './http.mjs';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PURPOSES = new Set([
  'register',
  'reset',
  'change-email',
  'change-email-old',
  'change-password',
  'delete-account',
]);
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_INTERVAL_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const CODE_SECRET = process.env.EMAIL_CODE_SECRET || 'fanairi-email-code';
const SMTP_TIMEOUT_MS = Math.max(
  3000,
  Number(process.env.SMTP_TIMEOUT_MS) > 0 ? Number(process.env.SMTP_TIMEOUT_MS) : 20000,
);

function emailDevMode() {
  return process.env.EMAIL_DEV_MODE === '1' && process.env.NODE_ENV !== 'production';
}

function smtpDebug(...args) {
  if (process.env.SMTP_DEBUG === '1') console.log('[smtp]', ...args);
}

function encodeMimeHeader(value) {
  const text = String(value || '').trim();
  if (!text || /^[\x20-\x7E]+$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

function encodeMailbox(value) {
  const text = String(value || '').trim();
  const match = /^(.*?)<([^>]+)>$/.exec(text);
  if (!match) return text;
  const name = match[1].trim().replace(/^"(.*)"$/, '$1');
  const address = match[2].trim();
  return name ? `${encodeMimeHeader(name)} <${address}>` : address;
}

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

  read(timeoutMs = SMTP_TIMEOUT_MS) {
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
      const domain = String(from).split('@').pop() || 'localhost';
      const message = [
        `From: ${headerFrom}`,
        `To: ${to}`,
        `Subject: ${subjectEncoded}`,
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: <${crypto.randomUUID()}@${domain}>`,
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
  let host = String(process.env.SMTP_HOST || '').trim();
  let hostPort = 0;
  if (host.includes('://')) {
    try {
      const parsed = new URL(host);
      host = parsed.hostname;
      hostPort = Number(parsed.port) || 0;
    } catch {
      throw new HttpError(503, 'SMTP_HOST 格式不正确，请联系站长', 'email_not_configured');
    }
  }
  const hostWithPort = /^([^:]+):(\d+)$/.exec(host);
  if (hostWithPort) {
    host = hostWithPort[1];
    hostPort = Number(hostWithPort[2]);
  }
  const from = String(process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();
  if (!host || !from) {
    throw new HttpError(503, '邮件服务尚未配置，请联系站长', 'email_not_configured');
  }
  const configuredPort = Number(process.env.SMTP_PORT || 0) || hostPort;
  const secureFlag =
    process.env.SMTP_SECURE === '1' ||
    process.env.SMTP_SECURE === 'true' ||
    process.env.SMTP_SECURE === 'yes';
  const tlsMode = String(process.env.SMTP_TLS_MODE || '').toLowerCase();
  const secure =
    tlsMode === 'ssl' || tlsMode === 'tls'
      ? true
      : tlsMode === 'starttls'
        ? false
        : configuredPort === 587
          ? false
          : secureFlag || configuredPort === 465;
  const port = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : secure ? 465 : 587;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  if ((user && !pass) || (!user && pass)) {
    throw new HttpError(503, '邮件账号配置不完整，请联系站长', 'email_not_configured');
  }
  const envelopeFrom = (/<([^>]+)>/.exec(from)?.[1] || from).trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(envelopeFrom)) {
    throw new HttpError(503, 'SMTP_FROM 必须是有效邮箱地址，请联系站长', 'email_not_configured');
  }
  const headerFrom = encodeMailbox(from);
  return { host, port, secure, user, pass, from, headerFrom, envelopeFrom };
}

async function resolveSmtpIPv4(host) {
  const value = String(host || '').trim();
  if (!value) throw new Error('SMTP 主机为空');
  const literalFamily = net.isIP(value);
  if (literalFamily === 6) {
    throw new Error('SMTP 服务必须使用 IPv4 地址，不支持 IPv6');
  }
  if (literalFamily === 4) return value;
  try {
    const { address, family } = await dns.lookup(value, { family: 4 });
    if (family !== 4 || !net.isIPv4(address)) throw new Error('missing IPv4 record');
    return address;
  } catch {
    throw new Error(`SMTP 域名 ${value} 无法解析为 IPv4 地址`);
  }
}

async function connectSmtpSocket(config) {
  // 生产环境邮件服务统一解析并连接 IPv4 地址，避免服务器 IPv6 出口不可用
  const address = await resolveSmtpIPv4(config.host);
  return new Promise((resolve, reject) => {
    const socket = config.secure
      ? tls.connect({
          host: address,
          port: config.port,
          family: 4,
          servername: config.host,
        })
      : net.connect({
          host: address,
          port: config.port,
          family: 4,
        });
    const event = config.secure ? 'secureConnect' : 'connect';
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.off(event, onReady);
      socket.off('error', onError);
      callback(value);
    };
    const onReady = () => finish(resolve, socket);
    const onError = (error) => {
      finish(reject, error);
      socket.destroy();
    };
    const timer = setTimeout(() => {
      finish(reject, new Error(`SMTP 连接 ${config.host} (${address}):${config.port} 超时`));
      socket.destroy();
    }, SMTP_TIMEOUT_MS);
    socket.once(event, onReady);
    socket.once('error', onError);
  });
}

function authMechanisms(ehloText) {
  const line = String(ehloText || '')
    .split('\n')
    .map((item) => item.trim())
    .find((item) => /^AUTH[\s=]/i.test(item));
  if (!line) return new Set();
  return new Set(
    line
      .replace(/^AUTH[\s=]+/i, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => item.toUpperCase()),
  );
}

async function authenticate(session, config, mechanisms) {
  const forced = String(process.env.SMTP_AUTH_METHOD || '').trim().toLowerCase();
  const methods = forced === 'plain' || forced === 'login'
    ? [forced]
    : mechanisms.has('LOGIN') || !mechanisms.size
      ? mechanisms.has('PLAIN') ? ['login', 'plain'] : ['login']
      : mechanisms.has('PLAIN')
        ? ['plain']
        : [];
  if (!methods.length) {
    throw new Error(`SMTP 服务器不支持 AUTH LOGIN / PLAIN：${[...mechanisms].join(', ') || '未声明'}`);
  }
  let lastError = null;
  for (const method of methods) {
    try {
      if (method === 'login') {
        await session.command('AUTH LOGIN', [334]);
        await session.command(Buffer.from(config.user).toString('base64'), [334]);
        await session.command(Buffer.from(config.pass).toString('base64'), [235]);
      } else {
        const token = Buffer.from(`\0${config.user}\0${config.pass}`).toString('base64');
        const response = await session.command(`AUTH PLAIN ${token}`, [235, 334]);
        if (response.code === 334) await session.command(token, [235]);
      }
      smtpDebug(`authenticated with ${method.toUpperCase()}`);
      return;
    } catch (error) {
      lastError = error;
      smtpDebug(`${method.toUpperCase()} authentication failed: ${error.message}`);
    }
  }
  throw lastError || new Error('SMTP 认证失败');
}

async function openSmtp() {
  let config = smtpConfig();
  let socket;
  try {
    socket = await connectSmtpSocket(config);
  } catch (error) {
    if (config.secure && config.port !== 465 && String(process.env.SMTP_TLS_MODE || '').toLowerCase() === 'ssl') {
      smtpDebug(`implicit TLS failed, retrying STARTTLS: ${error.message}`);
      config = { ...config, secure: false };
      socket = await connectSmtpSocket(config);
    } else {
      throw error;
    }
  }
  smtpDebug(`connected to ${config.host}:${config.port} (${config.secure ? 'ssl' : 'starttls/plain'})`);

  const session = new SmtpSession(socket);
  try {
    const greeting = await session.reader.read();
    if (greeting.code !== 220) throw new Error(`SMTP ${greeting.code}: ${greeting.text}`);

    const helo = String(process.env.SMTP_HELO || os.hostname() || 'localhost').trim();
    let ehlo = await session.command(`EHLO ${helo}`, [250]);
    if (!config.secure) {
      if (/STARTTLS/i.test(ehlo.text)) {
        await session.command('STARTTLS', [220]);
        await session.startTls(config.host);
        ehlo = await session.command(`EHLO ${helo}`, [250]);
      } else if (config.user && process.env.SMTP_ALLOW_INSECURE !== '1') {
        throw new Error('SMTP 服务器未提供 STARTTLS，已阻止明文发送账号密码');
      }
    }

    if (config.user) await authenticate(session, config, authMechanisms(ehlo.text));
    return { session, config };
  } catch (error) {
    session.socket.end();
    throw error;
  }
}

export async function sendMail({ email, subject, text }) {
  if (emailDevMode()) {
    console.log(`[email:dev] ${email} | ${subject}\n${text}`);
    return;
  }
  const { session, config } = await openSmtp();
  await session.send({
    from: config.envelopeFrom,
    headerFrom: config.headerFrom || config.from,
    to: email,
    subject,
    text,
  });
}

/** 举报处理结果通知（举报人 / 被处理内容作者） */
export async function sendReportResultEmail({
  email,
  displayName = '',
  audience = 'reporter',
  outcome = 'ignored',
  targetKind = '内容',
  targetTitle = '',
  reason = '',
  operator = '',
  url = '',
}) {
  if (!email) return false;
  const target = normalizeEmail(email);
  const outcomeText = {
    ignored: '举报已忽略',
    deleted: '内容已删除',
    banned: '账号已封禁',
  }[outcome] || '举报已处理';
  const subject =
    audience === 'owner'
      ? `FanAiri 内容处理通知：${outcomeText}`
      : `FanAiri 举报处理结果：${outcomeText}`;
  const title = targetTitle || '未命名内容';
  const lines = [];
  if (audience === 'owner') {
    if (outcome === 'deleted') {
      lines.push(`你的${targetKind}「${title}」因违反社区规范已被删除`);
      lines.push(`删除原因：${reason || '未填写'}`);
    } else if (outcome === 'banned') {
      lines.push('你的 FanAiri 账号因相关举报已被封禁');
      lines.push(`封禁原因：${reason || '未填写'}`);
      lines.push('封禁期间你无法登录或使用账号功能');
    } else {
      lines.push(`你的${targetKind}「${title}」相关举报已处理`);
      if (reason) lines.push(`处理说明：${reason}`);
    }
  } else {
    lines.push(`你举报的${targetKind}「${title}」已处理`);
    if (outcome === 'ignored') {
      lines.push('经核查未发现违规，该举报已忽略');
    } else if (outcome === 'deleted') {
      lines.push('相关内容已被删除');
    } else if (outcome === 'banned') {
      lines.push('相关内容作者账号已被封禁');
    }
    if (reason) lines.push(`处理说明：${reason}`);
  }
  const link = outcome === 'ignored' ? String(url || '').trim() : '';
  const text = [
    displayName ? `${displayName}，您好：` : '您好：',
    '',
    ...lines,
    ...(operator ? ['', `操作人：${operator}`] : []),
    ...(link ? ['', '相关链接', link] : []),
    '',
    '—— FanAiri',
    'FanAiri社区：https://community.fanairi.top',
  ].join('\n');
  await sendMail({ email: target, subject, text });
  return true;
}

/** 后台删除内容通知 */
export async function sendContentDeletionEmail({
  email,
  displayName = '',
  kind = '内容',
  title = '',
  reason = '',
  operator = '',
}) {
  if (!email) return false;
  const target = normalizeEmail(email);
  const subject = `FanAiri ${kind}已被删除`;
  const text = [
    displayName ? `${displayName}，您好：` : '您好：',
    '',
    `你的${kind}「${title || '未命名内容'}」已被管理员删除`,
    `删除原因：${reason || '未填写'}`,
    ...(operator ? ['', `操作人：${operator}`] : []),
    '',
    '—— FanAiri',
    '主站链接：https://airi.fanairi.top',
  ].join('\n');
  await sendMail({ email: target, subject, text });
  return true;
}

/** 账号封禁 / 删除等状态通知 */
export async function sendAccountStatusEmail({
  email,
  displayName = '',
  title = 'FanAiri 账号状态变更',
  lines = [],
  operator = '',
}) {
  if (!email) return false;
  const target = normalizeEmail(email);
  const text = [
    displayName ? `${displayName}，您好：` : '您好：',
    '',
    ...lines,
    ...(operator ? ['', `操作人：${operator}`] : []),
    '',
    '如有疑问，请联系操作人',
    '',
    '—— FanAiri',
    'FanAiri账号：https://account.fanairi.top',
  ].join('\n');
  await sendMail({ email: target, subject: title, text });
  return true;
}

/** 用户身份 / 标识变化通知 */
export async function sendAccountChangeEmail({
  email,
  displayName = '',
  changes = [],
  reason = '',
  operator = '',
}) {
  if (!email || !Array.isArray(changes) || !changes.length) return false;
  const target = normalizeEmail(email);
  const subject = 'FanAiri 账号身份变更';
  const text = [
    displayName ? `${displayName}，您好：` : '您好：',
    '',
    '你的 FanAiri 账号身份发生了以下变化：',
    ...changes.map((item) => `· ${item}`),
    ...(reason ? ['', `修改原因：${reason}`] : []),
    ...(operator ? ['', `操作人：${operator}`] : []),
    '',
    '如有疑问，请联系操作人',
    '',
    '—— FanAiri',
    'FanAiri账号：https://account.fanairi.top',
  ].join('\n');
  await sendMail({ email: target, subject, text });
  return true;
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
  const isChangePassword = mode === 'change-password';
  const isDeleteAccount = mode === 'delete-account';
  const subject = isReset
    ? 'FanAiri 密码重置'
    : isChangeEmail
      ? 'FanAiri 更换邮箱'
      : isChangeEmailOld
        ? 'FanAiri 邮箱验证'
        : isChangePassword
          ? 'FanAiri 修改密码'
          : isDeleteAccount
            ? 'FanAiri 注销账号'
            : 'FanAiri 注册验证码';
  const text = [
    '您好，',
    '',
    isReset
      ? '您正在重置 FanAiri 的账号密码 '
      : isChangeEmail
        ? '您正在将 FanAiri 的账号邮箱更换到此新邮件地址 '
        : isChangeEmailOld
          ? '您正在更换 FanAiri 的账号邮箱 '
          : isChangePassword
            ? '您正在修改 FanAiri 的账号密码 '
            : isDeleteAccount
              ? '您正在注销 FanAiri 账号，请确认这是您本人的操作 '
              : '您正在注册 FanAiri 账号',
    `验证码：${code}`,
    '',
    '验证码 10 分钟内有效，请勿转发给他人 ',
    '如果不是您本人操作，请忽略这封邮件 ',
    '',
    '—— FanAiri',
    'FanAiri账号：https://account.fanairi.top',
  ].join('\n');

  try {
    await sendMail({ email: target, subject, text });
  } catch (error) {
    console.error(`[email] 发送到 ${target} 失败：${error.message}`);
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
    devCode: emailDevMode() ? code : undefined,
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

