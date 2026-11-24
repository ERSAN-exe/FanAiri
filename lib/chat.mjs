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

export async function countMessages() {
  return (await readAll()).length;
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
    items.splice(index, 1);
    await writeJsonAtomic(CHAT_FILE, items);
    return { ok: true };
  });
}
