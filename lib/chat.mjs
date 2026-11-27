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
import { getPublicUser, isAdmin } from './auth.mjs';
import { HttpError } from './http.mjs';

const CHAT_FILE = path.join(USR_DIR, 'chat.json');
const ID_PATTERN = /^m_[a-z0-9]+$/;
const MAX_MESSAGES = 1000;
const DELETE_WINDOW_MS = 2 * 60 * 1000;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '消息不存在', 'not_found');
  }
  return id;
}

async function readAll() {
  const raw = await readJson(CHAT_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      ID_PATTERN.test(item.id) &&
      typeof item.body === 'string' &&
      typeof item.authorId === 'string',
  );
}

export function viewMessage(message, viewer) {
  return {
    id: message.id,
    body: message.body,
    createdAt: message.createdAt,
    author: getPublicUser(message.authorId),
    mine: Boolean(viewer && viewer.id === message.authorId),
  };
}

export async function listMessages({ limit = 100, viewer = null } = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  const items = await readAll();
  return items.slice(-safeLimit).map((message) => viewMessage(message, viewer));
}

function searchText(value) {
  return String(value || '').trim().toLowerCase();
}

export async function searchMessages({
  query = '',
  user = '',
  room = '',
  from = '',
  to = '',
  viewer = null,
  limit = 100,
} = {}) {
  const textQuery = searchText(query).slice(0, 100);
  const userQuery = searchText(user).slice(0, 50);
  const roomQuery = String(room || '').trim().slice(0, 20);
  const fromStamp = Date.parse(String(from || ''));
  const toStamp = Date.parse(String(to || ''));
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));
  const items = await readAll();
  const matches = items.filter((message) => {
    const author = getPublicUser(message.authorId) || {};
    const stamp = Date.parse(message.createdAt);
    if (textQuery && !String(message.body || '').toLowerCase().includes(textQuery)) return false;
    if (
      userQuery &&
      ![author.displayName, author.username, author.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(userQuery)
    ) {
      return false;
    }
    if (roomQuery && !String(message.body || '').includes(roomQuery)) return false;
    if (Number.isFinite(fromStamp) && (!Number.isFinite(stamp) || stamp < fromStamp)) return false;
    if (Number.isFinite(toStamp) && (!Number.isFinite(stamp) || stamp > toStamp)) return false;
    return true;
  });
  return matches
    .slice(-safeLimit)
    .reverse()
    .map((message) => viewMessage(message, viewer));
}

export async function countMessages() {
  return (await readAll()).length;
}

export async function latestMessageSummary() {
  const items = await readAll();
  const latest = items.length ? items[items.length - 1] : null;
  return latest ? { id: latest.id, createdAt: latest.createdAt || '' } : null;
}

export async function createMessage({ actor, body }) {
  const cleanBody = cleanText(body, 500, '消息');
  const message = {
    id: newId('m'),
    authorId: actor.id,
    body: cleanBody,
    createdAt: isoNow(),
  };
  await withLock('chat', async () => {
    const items = await readAll();
    items.push(message);
    if (items.length > MAX_MESSAGES) items.splice(0, items.length - MAX_MESSAGES);
    await writeJsonAtomic(CHAT_FILE, items);
  });
  return viewMessage(message, actor);
}

export async function deleteMessage(id, actor) {
  assertId(id);
  return withLock('chat', async () => {
    const items = await readAll();
    const index = items.findIndex((message) => message.id === id);
    if (index < 0) throw new HttpError(404, '消息不存在', 'not_found');
    const message = items[index];
    if (message.authorId !== actor.id && !isAdmin(actor)) {
      throw new HttpError(403, '只能删除自己的消息', 'forbidden');
    }
    if (!isAdmin(actor)) {
      const age = Date.now() - Date.parse(message.createdAt);
      if (!Number.isFinite(age) || age > DELETE_WINDOW_MS) {
        throw new HttpError(403, '只能撤回两分钟内发送的消息', 'delete_window_expired');
      }
    }
    items.splice(index, 1);
    await writeJsonAtomic(CHAT_FILE, items);
    return { ok: true };
  });
}
