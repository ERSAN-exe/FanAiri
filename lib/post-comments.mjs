import {
  POST_COMMENTS_FILE,
  readJson,
  writeJsonAtomic,
  withLock,
  newId,
  isoNow,
  cleanText,
} from './store.mjs';
import { getPublicUser, isAdmin } from './auth.mjs';
import { HttpError } from './http.mjs';

const ID_PATTERN = /^pc_[a-z0-9]+$/;
const POST_ID_PATTERN = /^p_[a-z0-9]+$/;
const MAX_COMMENTS = 5000;
const MAX_VIEW = 200;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '评论不存在', 'not_found');
  }
  return id;
}

function assertPostId(id) {
  if (typeof id !== 'string' || !POST_ID_PATTERN.test(id)) {
    throw new HttpError(404, '帖子不存在', 'not_found');
  }
  return id;
}

async function readAll() {
  const raw = await readJson(POST_COMMENTS_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (comment) =>
      comment &&
      typeof comment.id === 'string' &&
      ID_PATTERN.test(comment.id) &&
      typeof comment.postId === 'string' &&
      POST_ID_PATTERN.test(comment.postId) &&
      typeof comment.authorId === 'string' &&
      typeof comment.body === 'string',
  );
}

export function viewPostComment(comment, viewer) {
  return {
    id: comment.id,
    postId: comment.postId,
    body: comment.body,
    createdAt: comment.createdAt,
    author: getPublicUser(comment.authorId),
    mine: Boolean(viewer && viewer.id === comment.authorId),
  };
}

export async function listPostComments(postId, { viewer = null, limit = 100 } = {}) {
  assertPostId(postId);
  const safeLimit = Math.max(1, Math.min(MAX_VIEW, Number(limit) || 100));
  const items = (await readAll()).filter((comment) => comment.postId === postId);
  return items.slice(-safeLimit).map((comment) => viewPostComment(comment, viewer));
}

/** 批量读取多个帖子的评论，用于消息通知聚合，避免逐帖重复读取文件 */
export async function listCommentsForPosts(postIds, { viewer = null, limit = 300 } = {}) {
  const ids = new Set(
    (Array.isArray(postIds) ? postIds : []).filter(
      (id) => typeof id === 'string' && POST_ID_PATTERN.test(id),
    ),
  );
  if (!ids.size) return [];
  const safeLimit = Math.max(1, Math.min(MAX_VIEW * 5, Number(limit) || 300));
  const items = (await readAll()).filter((comment) => ids.has(comment.postId));
  return items.slice(-safeLimit).map((comment) => viewPostComment(comment, viewer));
}

export async function countPostComments() {
  const counts = new Map();
  for (const comment of await readAll()) {
    counts.set(comment.postId, (counts.get(comment.postId) || 0) + 1);
  }
  return counts;
}

export async function createPostComment({ postId, actor, body }) {
  assertPostId(postId);
  const cleanBody = cleanText(body, 500, '评论');
  const comment = {
    id: newId('pc'),
    postId,
    authorId: actor.id,
    body: cleanBody,
    createdAt: isoNow(),
  };
  await withLock('post-comments', async () => {
    const items = await readAll();
    items.push(comment);
    if (items.length > MAX_COMMENTS) items.splice(0, items.length - MAX_COMMENTS);
    await writeJsonAtomic(POST_COMMENTS_FILE, items);
  });
  return viewPostComment(comment, actor);
}

export async function deletePostComment(id, actor) {
  assertId(id);
  return withLock('post-comments', async () => {
    const items = await readAll();
    const index = items.findIndex((comment) => comment.id === id);
    if (index < 0) throw new HttpError(404, '评论不存在', 'not_found');
    const comment = items[index];
    if (comment.authorId !== actor.id && !isAdmin(actor)) {
      throw new HttpError(403, '只能删除自己的评论', 'forbidden');
    }
    items.splice(index, 1);
    await writeJsonAtomic(POST_COMMENTS_FILE, items);
    return { ok: true };
  });
}

export async function removePostComments(postId) {
  assertPostId(postId);
  return withLock('post-comments', async () => {
    const items = await readAll();
    const next = items.filter((comment) => comment.postId !== postId);
    if (next.length === items.length) return { removed: 0 };
    await writeJsonAtomic(POST_COMMENTS_FILE, next);
    return { removed: items.length - next.length };
  });
}
