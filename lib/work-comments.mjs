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

const COMMENTS_FILE = path.join(USR_DIR, 'work-comments.json');
const ID_PATTERN = /^wc_[a-z0-9]+$/;
const WORK_ID_PATTERN = /^w_[a-z0-9]+$/;
const MAX_COMMENTS = 5000;
const MAX_VIEW = 200;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '评论不存在', 'not_found');
  }
  return id;
}

function assertWorkId(workId) {
  if (typeof workId !== 'string' || !WORK_ID_PATTERN.test(workId)) {
    throw new HttpError(404, '作品不存在', 'not_found');
  }
  return workId;
}

async function readAll() {
  const raw = await readJson(COMMENTS_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      ID_PATTERN.test(item.id) &&
      typeof item.workId === 'string' &&
      WORK_ID_PATTERN.test(item.workId) &&
      typeof item.body === 'string' &&
      typeof item.authorId === 'string',
  );
}

export function viewComment(comment, viewer) {
  return {
    id: comment.id,
    workId: comment.workId,
    body: comment.body,
    createdAt: comment.createdAt,
    author: getPublicUser(comment.authorId),
    mine: Boolean(viewer && viewer.id === comment.authorId),
  };
}

export async function listWorkComments(workId, { viewer = null, limit = 100 } = {}) {
  assertWorkId(workId);
  const safeLimit = Math.max(1, Math.min(MAX_VIEW, Number(limit) || 100));
  const items = (await readAll()).filter((comment) => comment.workId === workId);
  return items.slice(-safeLimit).map((comment) => viewComment(comment, viewer));
}

/** 批量读取多个插画的评论，用于消息通知聚合 */
export async function listCommentsForWorks(workIds, { viewer = null, limit = 300 } = {}) {
  const ids = new Set(
    (Array.isArray(workIds) ? workIds : []).filter(
      (id) => typeof id === 'string' && WORK_ID_PATTERN.test(id),
    ),
  );
  if (!ids.size) return [];
  const safeLimit = Math.max(1, Math.min(MAX_VIEW * 5, Number(limit) || 300));
  const items = (await readAll()).filter((comment) => ids.has(comment.workId));
  return items.slice(-safeLimit).map((comment) => viewComment(comment, viewer));
}

export async function countWorkComments() {
  const counts = new Map();
  for (const comment of await readAll()) {
    counts.set(comment.workId, (counts.get(comment.workId) || 0) + 1);
  }
  return counts;
}

export async function createWorkComment({ workId, actor, body }) {
  assertWorkId(workId);
  const cleanBody = cleanText(body, 500, '评论');
  const comment = {
    id: newId('wc'),
    workId,
    authorId: actor.id,
    body: cleanBody,
    createdAt: isoNow(),
  };
  await withLock('work-comments', async () => {
    const items = await readAll();
    items.push(comment);
    if (items.length > MAX_COMMENTS) items.splice(0, items.length - MAX_COMMENTS);
    await writeJsonAtomic(COMMENTS_FILE, items);
  });
  return viewComment(comment, actor);
}

export async function deleteWorkComment(id, actor) {
  assertId(id);
  return withLock('work-comments', async () => {
    const items = await readAll();
    const index = items.findIndex((comment) => comment.id === id);
    if (index < 0) throw new HttpError(404, '评论不存在', 'not_found');
    const comment = items[index];
    if (comment.authorId !== actor.id && !isAdmin(actor)) {
      throw new HttpError(403, '只能删除自己的评论', 'forbidden');
    }
    items.splice(index, 1);
    await writeJsonAtomic(COMMENTS_FILE, items);
    return { ok: true };
  });
}

export async function removeWorkComments(workId) {
  assertWorkId(workId);
  return withLock('work-comments', async () => {
    const items = await readAll();
    const next = items.filter((comment) => comment.workId !== workId);
    if (next.length === items.length) return { removed: 0 };
    await writeJsonAtomic(COMMENTS_FILE, next);
    return { removed: items.length - next.length };
  });
}
