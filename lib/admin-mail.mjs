import path from 'node:path';
import {
  USR_DIR,
  readJson,
  writeJsonAtomic,
  withLock,
  newId,
  isoNow,
  cleanText,
} from './store.mjs';
import { HttpError } from './http.mjs';
import { sendMail } from './email.mjs';

const MAILS_FILE = path.join(USR_DIR, 'admin-mails.json');
const MAX_ITEMS = 200;
const MAX_RECIPIENTS = 100;

function normalizeRecord(record) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string') return null;
  return {
    id: record.id,
    subject: String(record.subject || ''),
    body: String(record.body || ''),
    text: String(record.text || ''),
    recipients: Array.isArray(record.recipients) ? record.recipients : [],
    recipientCount: Number(record.recipientCount) || 0,
    sentCount: Number(record.sentCount) || 0,
    failedCount: Number(record.failedCount) || 0,
    failures: Array.isArray(record.failures) ? record.failures : [],
    operator: record.operator && typeof record.operator === 'object' ? record.operator : null,
    operatorLabel: String(record.operatorLabel || ''),
    sentAt: String(record.sentAt || ''),
    status: ['sent', 'partial', 'failed'].includes(record.status) ? record.status : 'failed',
  };
}

async function readMails() {
  const raw = await readJson(MAILS_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeRecord).filter(Boolean);
}

export async function listAdminMails({ limit = MAX_ITEMS } = {}) {
  const mails = await readMails();
  const safeLimit = Math.max(1, Math.min(MAX_ITEMS, Number(limit) || MAX_ITEMS));
  return mails
    .sort((a, b) => Date.parse(b.sentAt || 0) - Date.parse(a.sentAt || 0))
    .slice(0, safeLimit);
}

function formatSentAt(iso) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return String(iso || '');
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export async function sendAdminMails({
  actor,
  operatorLabel = '',
  subject,
  body,
  recipients = [],
}) {
  if (!actor) throw new HttpError(401, '请先登录后再操作', 'unauthorized');
  const cleanSubject = cleanText(subject, 120, '邮件主题');
  const cleanBody = cleanText(body, 10000, '邮件内容');
  const list = Array.isArray(recipients) ? recipients.filter((item) => item?.email) : [];
  if (!list.length) throw new HttpError(400, '请选择至少一位绑定了邮箱的用户', 'no_recipients');
  if (list.length > MAX_RECIPIENTS) {
    throw new HttpError(400, `一次最多发送给 ${MAX_RECIPIENTS} 位用户`, 'too_many_recipients');
  }
  const sentAt = isoNow();
  const senderDisplayName = String(actor.displayName || '').trim();
  const senderUsername = String(actor.username || '').trim();
  const senderText =
    senderDisplayName && senderUsername
      ? `${senderDisplayName} (@${senderUsername})`
      : senderDisplayName || senderUsername || '管理员';
  const finalText = [
    cleanBody.trim(),
    '',
    `发送人：${senderText}  ${formatSentAt(sentAt)}`,
    '———FanAiri',
    '网站链接：https://fanairi.top',
  ].join('\n');

  const results = [];
  for (const recipient of list) {
    try {
      await sendMail({
        email: recipient.email,
        subject: cleanSubject,
        text: finalText,
      });
      results.push({ ok: true, recipient });
    } catch (error) {
      results.push({ ok: false, recipient, error: error?.message || '发送失败' });
    }
  }
  const failures = results
    .filter((item) => !item.ok)
    .map((item) => ({
      id: item.recipient.id || '',
      username: item.recipient.username || '',
      displayName: item.recipient.displayName || item.recipient.username || '',
      email: item.recipient.email || '',
      error: item.error,
    }));
  const sentCount = results.filter((item) => item.ok).length;
  const record = {
    id: newId('mail'),
    subject: cleanSubject,
    body: cleanBody,
    text: finalText,
    recipients: list.map((item) => ({
      id: item.id || '',
      username: item.username || '',
      displayName: item.displayName || '',
      email: item.email || '',
    })),
    recipientCount: list.length,
    sentCount,
    failedCount: failures.length,
    failures,
    operator: {
      id: actor.id || '',
      username: actor.username || '',
      displayName: actor.displayName || '',
    },
    operatorLabel: operatorLabel || senderText,
    sentAt,
    status: sentCount === list.length ? 'sent' : sentCount > 0 ? 'partial' : 'failed',
  };

  await withLock('admin-mails', async () => {
    const mails = await readMails();
    mails.push(record);
    if (mails.length > MAX_ITEMS) mails.splice(0, mails.length - MAX_ITEMS);
    await writeJsonAtomic(MAILS_FILE, mails);
  });

  return {
    mail: normalizeRecord(record),
    sent: sentCount > 0,
  };
}
