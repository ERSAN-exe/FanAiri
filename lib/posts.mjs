import path from 'node:path';
import fsp from 'node:fs/promises';
import {
  POSTS_FILE,
  POST_IMAGES_FILE,
  POST_IMG_DIR,
  readJson,
  writeJsonAtomic,
  writeBufferAtomic,
  removeIfExists,
  withLock,
  newId,
  isoNow,
  cleanText,
} from './store.mjs';
import { getPublicUser, isAdmin } from './auth.mjs';
import { countPostComments, removePostComments } from './post-comments.mjs';
import { HttpError } from './http.mjs';
import { ensureThumb, thumbFileName } from './thumbs.mjs';

const ID_PATTERN = /^p_[a-z0-9]+$/;
const IMAGE_ID_PATTERN = /^pi_[a-z0-9]+$/;
const MAX_POSTS = 500;
const MAX_BODY_LENGTH = 8000;
const MAX_TITLE_LENGTH = 80;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_DATA_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;
const IMAGE_EXT = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' };
const IMAGE_STATUSES = new Set(['pending', 'approved', 'rejected']);
const REVIEW_COOLDOWN_MS = 10 * 60 * 1000;
let imageSyncPromise = null;

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '帖子不存在', 'not_found');
  }
  return id;
}

function cleanLikedBy(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id) => typeof id === 'string' && id))];
}

function normalizeImageRecord(record) {
  if (!record || typeof record !== 'object') return null;
  if (typeof record.id !== 'string' || !IMAGE_ID_PATTERN.test(record.id)) return null;
  if (typeof record.file !== 'string' || !record.file || record.file.includes('/') || record.file.includes('\\')) {
    return null;
  }
  if (!IMAGE_STATUSES.has(record.status)) record.status = 'pending';
  return {
    id: record.id,
    file: record.file,
    authorId: typeof record.authorId === 'string' ? record.authorId : '',
    postId: typeof record.postId === 'string' && ID_PATTERN.test(record.postId) ? record.postId : null,
    status: record.status,
    createdAt: record.createdAt || '',
    rejectionReason:
      typeof record.rejectionReason === 'string' ? record.rejectionReason.slice(0, 500) : '',
    reviewChangedAt: typeof record.reviewChangedAt === 'string' ? record.reviewChangedAt : '',
    url: `/post-image/${encodeURIComponent(record.file)}`,
    thumbUrl: postImageThumbUrl(record.file),
  };
}

function postImageThumbName(file) {
  return thumbFileName(file);
}

function postImageThumbPath(file) {
  return path.join(POST_IMG_DIR, '.thumbs', postImageThumbName(file));
}

function postImageThumbUrl(file) {
  return `/post-image/.thumbs/${encodeURIComponent(postImageThumbName(file))}`;
}

async function ensurePostImageThumb(file) {
  if (!file) return;
  await ensureThumb(path.join(POST_IMG_DIR, file), postImageThumbPath(file), {
    maxEdge: 720,
    quality: 74,
  });
}

async function ensureRecordThumbs(records) {
  await Promise.all(records.map((record) => ensurePostImageThumb(record.file)));
}

function imageRecordForStorage(record) {
  return {
    id: record.id,
    file: record.file,
    authorId: record.authorId,
    postId: record.postId,
    status: record.status,
    createdAt: record.createdAt,
    rejectionReason: record.rejectionReason || '',
    reviewChangedAt: record.reviewChangedAt || '',
  };
}

async function readImageRecords() {
  const raw = await readJson(POST_IMAGES_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeImageRecord).filter(Boolean);
}

async function syncPostImages() {
  let files;
  try {
    files = await fsp.readdir(POST_IMG_DIR);
  } catch {
    return;
  }
  const available = new Set(
    files.filter((file) => /\.(png|jpe?g|webp|gif)$/i.test(file)),
  );
  const records = await readImageRecords();
  const known = new Set(records.map((record) => record.file));
  const posts = await readAll();
  const missing = [];
  for (const file of available) {
    if (known.has(file)) continue;
    const url = `/post-image/${encodeURIComponent(file)}`;
    const post = posts.find((entry) => entry.body.includes(url));
    missing.push({
      id: newId('pi'),
      file,
      authorId: post?.authorId || '',
      postId: post?.id || null,
      status: 'pending',
      createdAt: post?.createdAt || isoNow(),
    });
  }
  const kept = records.filter((record) => available.has(record.file));
  if (!missing.length && kept.length === records.length) return;
  await withLock('post-images', async () => {
    const current = await readImageRecords();
    const currentFiles = new Set(current.map((record) => record.file));
    const merged = current.filter((record) => available.has(record.file));
    for (const record of missing) {
      if (!currentFiles.has(record.file)) merged.push(record);
    }
    await writeJsonAtomic(
      POST_IMAGES_FILE,
      merged.map(imageRecordForStorage),
    );
  });
}

export async function ensurePostImageRecords() {
  if (!imageSyncPromise) {
    imageSyncPromise = syncPostImages().catch((error) => {
      imageSyncPromise = null;
      throw error;
    });
  }
  await imageSyncPromise;
}

async function readAll() {
  const raw = await readJson(POSTS_FILE, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (post) =>
        post &&
        typeof post === 'object' &&
        typeof post.id === 'string' &&
        ID_PATTERN.test(post.id) &&
        typeof post.authorId === 'string' &&
        typeof post.body === 'string',
    )
    .map((post) => ({
      ...post,
      title: typeof post.title === 'string' ? post.title : '',
      likedBy: cleanLikedBy(post.likedBy),
    }));
}

function searchText(post) {
  const author = getPublicUser(post.authorId) || {};
  return [post.title, post.body, author.displayName, author.username, author.id]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function postImageFiles(body) {
  const files = new Set();
  const pattern = /\/post-image\/([^)\s]+)/g;
  let match;
  while ((match = pattern.exec(String(body || '')))) {
    try {
      const file = path.basename(decodeURIComponent(match[1]));
      if (file) files.add(file);
    } catch {
      /* 忽略损坏的图片 URL */
    }
  }
  return [...files];
}

function imagesForPost(postId, records) {
  return records
    .filter((record) => record.postId === postId)
    .map((record) => ({
      id: record.id,
      url: record.url,
      thumbUrl: record.thumbUrl,
      status: record.status,
    }));
}

export function viewPost(post, viewer, images = [], commentCount = 0) {
  const likedBy = cleanLikedBy(post.likedBy);
  const likedAt = post.likedAt && typeof post.likedAt === 'object' ? post.likedAt : {};
  return {
    id: post.id,
    title: post.title || '',
    body: post.body,
    createdAt: post.createdAt,
    author: getPublicUser(post.authorId),
    likes: likedBy.length,
    liked: Boolean(viewer && likedBy.includes(viewer.id)),
    likers:
      viewer && viewer.id === post.authorId
        ? likedBy
            .map((id) => {
              const user = getPublicUser(id);
              return user ? { ...user, likedAt: likedAt[id] || '' } : null;
            })
            .filter(Boolean)
        : [],
    mine: Boolean(viewer && viewer.id === post.authorId),
    images,
    comments: commentCount,
  };
}

export async function listPosts({
  sort = 'new',
  query = '',
  viewer = null,
  limit = 100,
  mine = false,
} = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  const textQuery = String(query || '').trim().toLowerCase().slice(0, 100);
  let posts = await readAll();
  if (mine) {
    if (!viewer) return [];
    posts = posts.filter((post) => post.authorId === viewer.id);
  }
  if (textQuery) posts = posts.filter((post) => searchText(post).includes(textQuery));
  posts.sort((a, b) => {
    if (sort === 'liked') {
      const diff = cleanLikedBy(b.likedBy).length - cleanLikedBy(a.likedBy).length;
      if (diff !== 0) return diff;
    }
    return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
  });
  posts = posts.slice(0, safeLimit);
  await ensurePostImageRecords();
  const [imageRecords, commentCounts] = await Promise.all([readImageRecords(), countPostComments()]);
  await ensureRecordThumbs(imageRecords);
  return posts.map((post) =>
    viewPost(
      post,
      viewer,
      imagesForPost(post.id, imageRecords),
      commentCounts.get(post.id) || 0,
    ),
  );
}

export async function latestPostSummary() {
  const posts = await readAll();
  let latest = null;
  for (const post of posts) {
    if (!latest || (Date.parse(post.createdAt || '') || 0) > (Date.parse(latest.createdAt || '') || 0)) {
      latest = post;
    }
  }
  return latest ? { id: latest.id, createdAt: latest.createdAt || '' } : null;
}

export async function getPost(id) {
  assertId(id);
  const posts = await readAll();
  const post = posts.find((entry) => entry.id === id);
  if (!post) throw new HttpError(404, '帖子不存在', 'not_found');
  return post;
}

/** 单个帖子详情，用于帖子卡片弹窗和分享链接直接打开 */
export async function getPostView(id, viewer = null) {
  const post = await getPost(id);
  await ensurePostImageRecords();
  const [imageRecords, commentCounts] = await Promise.all([
    readImageRecords(),
    countPostComments(),
  ]);
  await ensureRecordThumbs(imageRecords);
  return viewPost(
    post,
    viewer,
    imagesForPost(post.id, imageRecords),
    commentCounts.get(post.id) || 0,
  );
}

export async function createPost({ actor, title, body }) {
  const cleanTitle = cleanText(title, MAX_TITLE_LENGTH, '帖子标题');
  const cleanBody = cleanText(body, MAX_BODY_LENGTH, '帖子正文', { required: false });
  const post = {
    id: newId('p'),
    authorId: actor.id,
    title: cleanTitle,
    body: cleanBody,
    createdAt: isoNow(),
    likedBy: [],
  };
  await withLock('posts', async () => {
    const posts = await readAll();
    posts.push(post);
    if (posts.length > MAX_POSTS) posts.splice(0, posts.length - MAX_POSTS);
    await writeJsonAtomic(POSTS_FILE, posts);
  });
  const files = postImageFiles(cleanBody);
  if (files.length) {
    await withLock('post-images', async () => {
      const records = await readImageRecords();
      let changed = false;
      for (const record of records) {
        if (files.includes(record.file) && !record.postId) {
          record.postId = post.id;
          changed = true;
        }
      }
      if (changed) {
        await writeJsonAtomic(
          POST_IMAGES_FILE,
          records.map(imageRecordForStorage),
        );
      }
    });
  }
  const records = await readImageRecords();
  return viewPost(post, actor, imagesForPost(post.id, records), 0);
}

export async function deletePost(id, actor) {
  assertId(id);
  let removed = null;
  await withLock('posts', async () => {
    const posts = await readAll();
    const index = posts.findIndex((post) => post.id === id);
    if (index < 0) throw new HttpError(404, '帖子不存在', 'not_found');
    const post = posts[index];
    if (post.authorId !== actor.id && !isAdmin(actor)) {
      throw new HttpError(403, '只能删除自己的帖子', 'forbidden');
    }
    posts.splice(index, 1);
    await writeJsonAtomic(POSTS_FILE, posts);
    removed = post;
  });
  if (removed) {
    const records = await readImageRecords();
    const owned = records.filter((record) => record.postId === id);
    if (owned.length) {
      await withLock('post-images', async () => {
        const current = await readImageRecords();
        const next = current.filter((record) => record.postId !== id);
        await writeJsonAtomic(POST_IMAGES_FILE, next.map(imageRecordForStorage));
        for (const record of owned) {
          await removeIfExists(path.join(POST_IMG_DIR, record.file));
          await removeIfExists(postImageThumbPath(record.file));
        }
      });
    }
    try {
      await removePostComments(id);
    } catch (error) {
      console.error('[posts] comment cleanup failed', error);
    }
  }
  return { ok: true };
}

export async function togglePostLike(id, actor) {
  assertId(id);
  return withLock('posts', async () => {
    const posts = await readAll();
    const post = posts.find((entry) => entry.id === id);
    if (!post) throw new HttpError(404, '帖子不存在', 'not_found');
    const likedBy = cleanLikedBy(post.likedBy);
    const likedAt = post.likedAt && typeof post.likedAt === 'object' ? { ...post.likedAt } : {};
    const index = likedBy.indexOf(actor.id);
    if (index >= 0) {
      likedBy.splice(index, 1);
      delete likedAt[actor.id];
    } else {
      likedBy.push(actor.id);
      likedAt[actor.id] = isoNow();
    }
    post.likedBy = likedBy;
    post.likedAt = likedAt;
    await writeJsonAtomic(POSTS_FILE, posts);
    return { liked: index < 0, likes: likedBy.length };
  });
}

export async function listAdminPostImages({ status = 'pending' } = {}) {
  await ensurePostImageRecords();
  const records = await readImageRecords();
  const posts = await readAll();
  await ensureRecordThumbs(records);
  const postMap = new Map(posts.map((post) => [post.id, post]));
  const filtered =
    status === 'all'
      ? records
      : records.filter((record) => record.status === status);
  return filtered
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
    .map((record) => ({
      id: record.id,
      url: record.url,
      thumbUrl: record.thumbUrl,
      status: record.status,
      createdAt: record.createdAt,
      postId: record.postId,
      postTitle: record.postId ? postMap.get(record.postId)?.title || '' : '',
      author: getPublicUser(record.authorId),
      rejectionReason: record.rejectionReason,
      reviewChangedAt: record.reviewChangedAt,
    }));
}

function assertReviewChangeAllowed(record) {
  const changedAt = Date.parse(record.reviewChangedAt || '');
  if (!Number.isFinite(changedAt) || changedAt <= 0) return;
  const remaining = changedAt + REVIEW_COOLDOWN_MS - Date.now();
  if (remaining > 0) {
    const minutes = Math.max(1, Math.ceil(remaining / 60000));
    throw new HttpError(
      429,
      `审核操作后 10 分钟内不能再次修改，请约 ${minutes} 分钟后再试`,
      'review_cooldown',
    );
  }
}

export async function setPostImageStatus(id, status, actor, reason = '') {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  if (!IMAGE_ID_PATTERN.test(String(id || ''))) {
    throw new HttpError(404, '图片不存在', 'not_found');
  }
  if (!IMAGE_STATUSES.has(status)) {
    throw new HttpError(400, '未知的审核状态', 'invalid_status');
  }
  return withLock('post-images', async () => {
    const records = await readImageRecords();
    const record = records.find((entry) => entry.id === id);
    if (!record) throw new HttpError(404, '图片不存在', 'not_found');
    if (record.status === status) {
      return {
        id: record.id,
        status: record.status,
        authorId: record.authorId,
        postId: record.postId,
        rejectionReason: record.rejectionReason,
        reviewChangedAt: record.reviewChangedAt,
      };
    }
    assertReviewChangeAllowed(record);
    const rejectionReason =
      status === 'rejected' ? cleanText(reason, 500, '拒绝原因') : '';
    record.status = status;
    record.rejectionReason = rejectionReason;
    if (status === 'approved' || status === 'rejected') {
      record.reviewChangedAt = isoNow();
    }
    await writeJsonAtomic(
      POST_IMAGES_FILE,
      records.map(imageRecordForStorage),
    );
    return {
      id: record.id,
      status: record.status,
      authorId: record.authorId,
      postId: record.postId,
      rejectionReason: record.rejectionReason,
      reviewChangedAt: record.reviewChangedAt,
    };
  });
}

export async function listPostImagesForUser(authorId) {
  if (!authorId) return [];
  await ensurePostImageRecords();
  const [records, posts] = await Promise.all([readImageRecords(), readAll()]);
  await ensureRecordThumbs(records);
  const postMap = new Map(posts.map((post) => [post.id, post]));
  return records
    .filter((record) => record.authorId === authorId)
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
    .map((record) => ({
      id: record.id,
      url: record.url,
      thumbUrl: record.thumbUrl,
      status: record.status,
      createdAt: record.createdAt,
      postId: record.postId,
      postTitle: record.postId ? postMap.get(record.postId)?.title || '' : '',
      rejectionReason: record.rejectionReason,
      reviewChangedAt: record.reviewChangedAt,
    }));
}

export async function listAdminPosts({ query = '', viewer = null } = {}) {
  return listPosts({ query, viewer, limit: 500 });
}

function sniffImage(buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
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

export async function savePostImage(image, actor) {
  if (typeof image !== 'string' || image.length > MAX_IMAGE_BYTES * 1.4) {
    throw new HttpError(413, '帖子图片过大', 'image_too_large');
  }
  const found = IMAGE_DATA_PATTERN.exec(image.trim());
  if (!found) throw new HttpError(400, '仅支持 PNG / JPEG / WebP / GIF 图片', 'invalid_image');
  const buffer = Buffer.from(found[2], 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, '图片不能超过 8 MB', 'image_too_large');
  }
  const type = sniffImage(buffer);
  if (!type || type !== found[1]) throw new HttpError(400, '图片格式校验失败', 'invalid_image');
  await fsp.mkdir(POST_IMG_DIR, { recursive: true });
  const id = newId('pi');
  const file = `post_${id}.${IMAGE_EXT[type]}`;
  const record = {
    id,
    file,
    authorId: actor.id,
    postId: null,
    status: 'pending',
    createdAt: isoNow(),
  };
  await writeBufferAtomic(path.join(POST_IMG_DIR, file), buffer);
  try {
    await withLock('post-images', async () => {
      const records = await readImageRecords();
      records.push(record);
      await writeJsonAtomic(
        POST_IMAGES_FILE,
        records.map(imageRecordForStorage),
      );
    });
  } catch (error) {
    await removeIfExists(path.join(POST_IMG_DIR, file));
    throw error;
  }
  await ensurePostImageThumb(file);
  return {
    id,
    url: `/post-image/${encodeURIComponent(file)}`,
    thumbUrl: postImageThumbUrl(file),
    status: 'pending',
  };
}

