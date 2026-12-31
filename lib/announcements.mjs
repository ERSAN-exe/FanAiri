import path from 'node:path';
import fsp from 'node:fs/promises';
import {
  USR_DIR,
  readJson,
  writeJsonAtomic,
  writeBufferAtomic,
  removeIfExists,
  withLock,
  newId,
  isoNow,
  cleanText,
  exists,
} from './store.mjs';
import { getPublicUser } from './auth.mjs';
import { HttpError } from './http.mjs';

export const ANNOUNCEMENTS_DIR = path.join(USR_DIR, 'announcements');
export const ANNOUNCEMENT_IMG_DIR = path.join(ANNOUNCEMENTS_DIR, 'img');
const INDEX_FILE = path.join(ANNOUNCEMENTS_DIR, 'index.json');
const LEGACY_FILE = path.join(USR_DIR, 'announcements.json');
const ID_PATTERN = /^a_[a-z0-9]+$/;
const MAX_ITEMS = 100;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_DATA_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;
const IMAGE_EXT = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' };

let initPromise = null;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '公告不存在', 'not_found');
  }
  return id;
}

function normalizeMeta(item) {
  if (!item || typeof item !== 'object' || !ID_PATTERN.test(String(item.id || ''))) return null;
  return {
    id: item.id,
    title: String(item.title || ''),
    authorId: String(item.authorId || ''),
    pinned: Boolean(item.pinned),
    createdAt: item.createdAt,
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
    file: `${item.id}.md`,
  };
}

async function archiveLegacyFile() {
  try {
    if (!(await exists(LEGACY_FILE))) return;
    const archive = path.join(ANNOUNCEMENTS_DIR, 'legacy-announcements.json');
    if (await exists(archive)) await removeIfExists(LEGACY_FILE);
    else await fsp.rename(LEGACY_FILE, archive);
  } catch (error) {
    console.error('[announcements] 旧公告文件归档失败', error);
  }
}

async function ensureData() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await fsp.mkdir(ANNOUNCEMENT_IMG_DIR, { recursive: true });
    if (await exists(INDEX_FILE)) {
      await archiveLegacyFile();
      return;
    }
    const legacy = await readJson(LEGACY_FILE, []);
    const items = [];
    if (Array.isArray(legacy)) {
      for (const raw of legacy) {
        const meta = normalizeMeta(raw);
        if (!meta) continue;
        const body = typeof raw.body === 'string' ? raw.body : '';
        await writeBufferAtomic(path.join(ANNOUNCEMENTS_DIR, meta.file), Buffer.from(body, 'utf8'));
        items.push(meta);
      }
    }
    await writeJsonAtomic(INDEX_FILE, items);
    await archiveLegacyFile();
  })().catch((error) => {
    initPromise = null;
    throw error;
  });
  return initPromise;
}

function keepOnlyPinned(items, keepId) {
  for (const item of items) {
    if (item.id !== keepId) item.pinned = false;
  }
}

async function readIndex() {
  await ensureData();
  const raw = await readJson(INDEX_FILE, []);
  if (!Array.isArray(raw)) return [];
  const items = raw.map(normalizeMeta).filter(Boolean);
  const pinned = items
    .filter((item) => item.pinned)
    .sort(
      (a, b) =>
        (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0),
    )[0];
  if (pinned) keepOnlyPinned(items, pinned.id);
  return items;
}

async function readBody(meta) {
  try {
    return await fsp.readFile(path.join(ANNOUNCEMENTS_DIR, meta.file), 'utf8');
  } catch {
    return '';
  }
}

function view(meta, body) {
  return {
    id: meta.id,
    title: meta.title,
    body,
    markdown: body,
    pinned: Boolean(meta.pinned),
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt || '',
    author: getPublicUser(meta.authorId),
  };
}

export async function listAnnouncements({ limit = 20 } = {}) {
  const items = await readIndex();
  const sorted = items
    .sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0),
    )
    .slice(0, limit);
  return Promise.all(sorted.map(async (meta) => view(meta, await readBody(meta))));
}

export async function latestAnnouncementSummary() {
  const items = await readIndex();
  let latest = null;
  for (const meta of items) {
    if (!latest || (Date.parse(meta.createdAt || '') || 0) > (Date.parse(latest.createdAt || '') || 0)) {
      latest = meta;
    }
  }
  return latest ? { id: latest.id, createdAt: latest.createdAt || '' } : null;
}

export async function createAnnouncement({ actor, title, body, pinned }) {
  const cleanTitle = cleanText(title, 80, '公告标题');
  const cleanBody = cleanText(body, 20000, '公告内容');
  const meta = {
    id: newId('a'),
    authorId: actor.id,
    title: cleanTitle,
    pinned: Boolean(pinned),
    createdAt: isoNow(),
    updatedAt: '',
    file: '',
  };
  meta.file = `${meta.id}.md`;
  await ensureData();
  await withLock('announcements', async () => {
    const items = await readIndex();
    if (meta.pinned) keepOnlyPinned(items, meta.id);
    const file = path.join(ANNOUNCEMENTS_DIR, meta.file);
    await writeBufferAtomic(file, Buffer.from(cleanBody, 'utf8'));
    try {
      items.push(meta);
      const overflow = items.length > MAX_ITEMS ? items.splice(0, items.length - MAX_ITEMS) : [];
      await writeJsonAtomic(INDEX_FILE, items);
      for (const old of overflow) await removeIfExists(path.join(ANNOUNCEMENTS_DIR, old.file));
    } catch (error) {
      await removeIfExists(file);
      throw error;
    }
  });
  return view(meta, cleanBody);
}

export async function updateAnnouncement(id, { title, body, pinned }) {
  assertId(id);
  const cleanTitle = cleanText(title, 80, '公告标题');
  const cleanBody = cleanText(body, 20000, '公告内容');
  await ensureData();
  return withLock('announcements', async () => {
    const items = await readIndex();
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, '公告不存在', 'not_found');
    item.title = cleanTitle;
    const nextPinned = Boolean(pinned);
    if (nextPinned) keepOnlyPinned(items, item.id);
    item.pinned = nextPinned;
    item.updatedAt = isoNow();
    await writeBufferAtomic(path.join(ANNOUNCEMENTS_DIR, item.file), Buffer.from(cleanBody, 'utf8'));
    await writeJsonAtomic(INDEX_FILE, items);
    return view(item, cleanBody);
  });
}

export async function deleteAnnouncement(id) {
  assertId(id);
  await ensureData();
  return withLock('announcements', async () => {
    const items = await readIndex();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new HttpError(404, '公告不存在', 'not_found');
    const [removed] = items.splice(index, 1);
    await removeIfExists(path.join(ANNOUNCEMENTS_DIR, removed.file));
    await writeJsonAtomic(INDEX_FILE, items);
    return { ok: true };
  });
}

export async function setAnnouncementPinned(id, pinned) {
  assertId(id);
  await ensureData();
  return withLock('announcements', async () => {
    const items = await readIndex();
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, '公告不存在', 'not_found');
    const nextPinned = Boolean(pinned);
    if (nextPinned) keepOnlyPinned(items, item.id);
    item.pinned = nextPinned;
    await writeJsonAtomic(INDEX_FILE, items);
    return view(item, await readBody(item));
  });
}

export async function toggleAnnouncementPin(id) {
  assertId(id);
  await ensureData();
  return withLock('announcements', async () => {
    const items = await readIndex();
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, '公告不存在', 'not_found');
    const nextPinned = !item.pinned;
    if (nextPinned) keepOnlyPinned(items, item.id);
    item.pinned = nextPinned;
    await writeJsonAtomic(INDEX_FILE, items);
    return view(item, await readBody(item));
  });
}

function sniffImage(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.length >= 6) {
    const head = buffer.subarray(0, 6).toString('ascii');
    if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function saveAnnouncementImage(image) {
  if (typeof image !== 'string' || image.length > MAX_IMAGE_BYTES * 1.4) {
    throw new HttpError(413, '公告图片过大', 'image_too_large');
  }
  const found = IMAGE_DATA_PATTERN.exec(image.trim());
  if (!found) throw new HttpError(400, '仅支持 PNG / JPEG / WebP / GIF 图片', 'invalid_image');
  const buffer = Buffer.from(found[2], 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, '公告图片过大', 'image_too_large');
  }
  const type = sniffImage(buffer);
  if (!type || type !== found[1]) throw new HttpError(400, '图片格式校验失败', 'invalid_image');
  await ensureData();
  const file = `announcement_${newId('img')}.${IMAGE_EXT[type]}`;
  await writeBufferAtomic(path.join(ANNOUNCEMENT_IMG_DIR, file), buffer);
  return { url: `/announcement-img/${encodeURIComponent(file)}` };
}
