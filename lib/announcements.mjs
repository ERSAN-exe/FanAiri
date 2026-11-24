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
import { getPublicUser } from './auth.mjs';
import { HttpError } from './http.mjs';

const FILE = path.join(USR_DIR, 'announcements.json');
const ID_PATTERN = /^a_[a-z0-9]+$/;
const MAX_ITEMS = 100;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '公告不存在', 'not_found');
  }
  return id;
}

async function readAll() {
  const raw = await readJson(FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && typeof item.id === 'string' && ID_PATTERN.test(item.id));
}

function view(item) {
  return {
    id: item.id,
    title: item.title,
    body: item.body,
    pinned: Boolean(item.pinned),
    createdAt: item.createdAt,
    author: getPublicUser(item.authorId),
  };
}

export async function listAnnouncements({ limit = 20 } = {}) {
  const items = await readAll();
  return items
    .sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0),
    )
    .slice(0, limit)
    .map(view);
}

export async function createAnnouncement({ actor, title, body, pinned }) {
  const cleanTitle = cleanText(title, 80, '公告标题');
  const cleanBody = cleanText(body, 2000, '公告内容');
  const entry = {
    id: newId('a'),
    authorId: actor.id,
    title: cleanTitle,
    body: cleanBody,
    pinned: Boolean(pinned),
    createdAt: isoNow(),
  };
  await withLock('announcements', async () => {
    const items = await readAll();
    items.push(entry);
    if (items.length > MAX_ITEMS) items.splice(0, items.length - MAX_ITEMS);
    await writeJsonAtomic(FILE, items);
  });
  return view(entry);
}

export async function deleteAnnouncement(id) {
  assertId(id);
  return withLock('announcements', async () => {
    const items = await readAll();
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) throw new HttpError(404, '公告不存在', 'not_found');
    await writeJsonAtomic(FILE, next);
    return { ok: true };
  });
}

export async function toggleAnnouncementPin(id) {
  assertId(id);
  return withLock('announcements', async () => {
    const items = await readAll();
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, '公告不存在', 'not_found');
    item.pinned = !item.pinned;
    await writeJsonAtomic(FILE, items);
    return view(item);
  });
}
