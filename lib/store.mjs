import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { HttpError } from './http.mjs';

export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const RES_DIR = path.join(ROOT, 'res');
export const USR_DIR = path.join(ROOT, 'UsrContent');
export const USERS_DIR = path.join(USR_DIR, 'Users');
export const ILLUS_DIR = path.join(USR_DIR, 'illustrates');
export const COVERS_DIR = path.join(USR_DIR, 'covers');
export const AVATARS_DIR = path.join(USR_DIR, 'avatars');
export const POSTS_FILE = path.join(USR_DIR, 'posts.json');
export const POST_IMAGES_FILE = path.join(USR_DIR, 'post-images.json');
export const POST_IMG_DIR = path.join(USR_DIR, 'post-images');
export const POST_COMMENTS_FILE = path.join(USR_DIR, 'post-comments.json');
export const COMIC_DIR = path.join(RES_DIR, 'comic');
export const EVENTS_DIR = path.join(RES_DIR, 'events');
export const SESSIONS_FILE = path.join(USR_DIR, 'sessions.json');
export const SUPPORT_FILE = path.join(USR_DIR, 'support.json');
export const EMAIL_CODES_FILE = path.join(USR_DIR, 'email-codes.json');
export const AI_CONFIG_FILE = path.join(USR_DIR, 'ai-config.json');
export const AI_AUDIT_FILE = path.join(USR_DIR, 'ai-audit.json');
export const REPORTS_FILE = path.join(USR_DIR, 'reports.json');

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.bmp']);
export const COMIC_EXT = new Set([...IMAGE_EXT, '.pdf']);
export const AUDIO_EXT = new Set(['.mp3', '.ogg', '.oga', '.m4a', '.aac', '.wav', '.flac', '.webm']);
export const VIDEO_EXT = new Set(['.mp4', '.webm', '.ogv', '.mov', '.m4v', '.mkv']);

/** 素材目录在首次启动时自动创建，方便直接往里放文件 */
export const RES_STRUCTURE = [
  path.join(RES_DIR, 'Cards', 'untrained'),
  path.join(RES_DIR, 'Cards', 'trained'),
  path.join(RES_DIR, 'songs'),
  path.join(RES_DIR, 'items'),
  path.join(RES_DIR, 'pictures'),
  path.join(RES_DIR, 'videos'),
  path.join(RES_DIR, 'comic'),
  path.join(RES_DIR, 'events'),
];

const locks = new Map();

/** 同一个 key 的写操作串行执行，避免并发写坏 JSON */
export function withLock(key, task) {
  const previous = locks.get(key) || Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => {});
  locks.set(key, tail);
  tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });
  return run;
}

export async function ensureDirs() {
  for (const dir of [USERS_DIR, ILLUS_DIR, COVERS_DIR, AVATARS_DIR, POST_IMG_DIR, ...RES_STRUCTURE]) {
    await fsp.mkdir(dir, { recursive: true });
  }
  if (!(await exists(SESSIONS_FILE))) {
    await writeJsonAtomic(SESSIONS_FILE, {});
  }
  if (!(await exists(SUPPORT_FILE))) {
    await writeJsonAtomic(SUPPORT_FILE, { count: 0, updatedAt: null });
  }
  if (!(await exists(EMAIL_CODES_FILE))) {
    await writeJsonAtomic(EMAIL_CODES_FILE, {});
  }
  if (!(await exists(AI_CONFIG_FILE))) {
    await writeJsonAtomic(AI_CONFIG_FILE, {
      enabled: false,
      endpoint: '',
      apiKey: '',
      model: 'gpt-4o-mini',
    });
  }
  if (!(await exists(AI_AUDIT_FILE))) {
    await writeJsonAtomic(AI_AUDIT_FILE, []);
  }
  if (!(await exists(REPORTS_FILE))) {
    await writeJsonAtomic(REPORTS_FILE, []);
  }
  if (!(await exists(POSTS_FILE))) {
    await writeJsonAtomic(POSTS_FILE, []);
  }
  if (!(await exists(POST_IMAGES_FILE))) {
    await writeJsonAtomic(POST_IMAGES_FILE, []);
  }
  if (!(await exists(POST_COMMENTS_FILE))) {
    await writeJsonAtomic(POST_COMMENTS_FILE, []);
  }
}

export async function exists(target) {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

export async function readJson(file, fallback = null) {
  try {
    const raw = await fsp.readFile(file, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return fallback;
    throw error;
  }
}

export async function writeJsonAtomic(file, data) {
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fsp.rename(temp, file);
}

export async function writeBufferAtomic(file, buffer) {
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(temp, buffer);
  await fsp.rename(temp, file);
}

export async function listDir(dir) {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function listFiles(dir, filter = () => true) {
  const entries = await listDir(dir);
  return entries.filter((entry) => entry.isFile() && filter(entry.name)).map((entry) => entry.name);
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

export function isoNow() {
  return new Date().toISOString();
}

export function extOf(name) {
  return path.extname(name).toLowerCase();
}

export async function removeIfExists(file) {
  try {
    await fsp.unlink(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/** 清洗用户提交的纯文本，拒绝控制字符并限制长度 */
export function cleanText(value, max, label, options = {}) {
  const { required = true } = options;
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `请填写${label}`, 'invalid_input');
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label}格式不正确`, 'invalid_input');
  }
  const text = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!text && required) throw new HttpError(400, `请填写${label}`, 'invalid_input');
  if (text.length > max) throw new HttpError(400, `${label}不能超过 ${max} 个字`, 'invalid_input');
  return text;
}
