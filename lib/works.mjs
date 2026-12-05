import path from 'node:path';
import {
  ILLUS_DIR,
  listFiles,
  readJson,
  writeJsonAtomic,
  writeBufferAtomic,
  newId,
  isoNow,
  withLock,
  cleanText,
  removeIfExists,
} from './store.mjs';
import { getPublicUser, isAdmin } from './auth.mjs';
import { HttpError } from './http.mjs';
import { ensureThumb, thumbFileName } from './thumbs.mjs';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ID_PATTERN = /^w_[a-z0-9]+$/;
const EXT_BY_TYPE = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' };
const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;
const STATUSES = new Set(['pending', 'approved', 'rejected']);
const REVIEW_COOLDOWN_MS = 10 * 60 * 1000;

function statusOf(meta) {
  return STATUSES.has(meta.status) ? meta.status : 'approved';
}

function assertStatus(status) {
  if (!STATUSES.has(status)) {
    throw new HttpError(400, '未知的审核状态', 'invalid_status');
  }
}

function cleanSourceUrl(value) {
  if (value === undefined || value === null || value === '') {
    throw new HttpError(400, '转载作品请填写来源链接', 'invalid_source');
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, '来源链接格式不正确', 'invalid_source');
  }
  const text = value.trim();
  if (text.length > 500) {
    throw new HttpError(400, '来源链接不能超过 500 个字符', 'invalid_source');
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    throw new HttpError(400, '请填写有效的来源链接', 'invalid_source');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, '来源链接需要以 http:// 或 https:// 开头', 'invalid_source');
  }
  return parsed.toString();
}

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(404, '作品不存在', 'not_found');
  }
  return id;
}

function metaPath(id) {
  return path.join(ILLUS_DIR, `${id}.json`);
}

function imagePath(meta) {
  return path.join(ILLUS_DIR, meta.file);
}

function thumbPath(meta) {
  return path.join(ILLUS_DIR, '.thumbs', thumbFileName(meta.file));
}

function thumbUrl(meta) {
  return `/user-art/.thumbs/${encodeURIComponent(thumbFileName(meta.file))}`;
}

async function ensureWorkThumb(meta) {
  await ensureThumb(imagePath(meta), thumbPath(meta), { maxEdge: 720, quality: 74 });
}

function sniffImage(buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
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

async function readWork(id) {
  assertId(id);
  const meta = await readJson(metaPath(id), null);
  if (!meta || typeof meta !== 'object' || typeof meta.file !== 'string') {
    throw new HttpError(404, '作品不存在', 'not_found');
  }
  if (meta.file.includes('/') || meta.file.includes('\\') || meta.file.includes('..')) {
    throw new HttpError(500, '作品数据异常', 'corrupted_work');
  }
  return meta;
}

export function viewWork(meta, viewer) {
  const likedBy = Array.isArray(meta.likedBy) ? meta.likedBy : [];
  const likedAt = meta.likedAt && typeof meta.likedAt === 'object' ? meta.likedAt : {};
  return {
    id: meta.id,
    title: meta.title,
    description: meta.description || '',
    width: meta.width || 0,
    height: meta.height || 0,
    createdAt: meta.createdAt,
    author: getPublicUser(meta.authorId),
    likes: likedBy.length,
    liked: Boolean(viewer && likedBy.includes(viewer.id)),
    likers:
      viewer && viewer.id === meta.authorId
        ? likedBy
            .map((id) => {
              const user = getPublicUser(id);
              return user ? { ...user, likedAt: likedAt[id] || '' } : null;
            })
            .filter(Boolean)
        : [],
    mine: Boolean(viewer && viewer.id === meta.authorId),
    status: statusOf(meta),
    rejectionReason: typeof meta.rejectionReason === 'string' ? meta.rejectionReason : '',
    reviewChangedAt: typeof meta.reviewChangedAt === 'string' ? meta.reviewChangedAt : '',
    official: Boolean(meta.official),
    reprint: Boolean(meta.reprint),
    sourceUrl: typeof meta.sourceUrl === 'string' ? meta.sourceUrl : '',
    url: `/user-art/${encodeURIComponent(meta.file)}`,
    thumbUrl: thumbUrl(meta),
  };
}

export async function listWorks({
  sort = 'new',
  authorId = null,
  viewer = null,
  includeAll = false,
  official = null,
  reprint = null,
} = {}) {
  const files = await listFiles(
    ILLUS_DIR,
    (name) => name.endsWith('.json') && ID_PATTERN.test(name.slice(0, -5)),
  );
  const metas = [];
  const own = Boolean(authorId && viewer && authorId === viewer.id);
  for (const file of files) {
    const meta = await readJson(path.join(ILLUS_DIR, file), null);
    if (!meta || typeof meta !== 'object' || !meta.id) continue;
    if (authorId && meta.authorId !== authorId) continue;
    if (official === true && !meta.official) continue;
    if (official === false && meta.official) continue;
    if (reprint === true && !meta.reprint) continue;
    if (reprint === false && meta.reprint) continue;
    const status = statusOf(meta);
    if (status !== 'approved' && !includeAll && !own) continue;
    metas.push(meta);
  }
  const sorted = metas.sort((a, b) => {
    if (sort === 'hot') {
      const likesA = (a.likedBy?.length || 0) * 3;
      const likesB = (b.likedBy?.length || 0) * 3;
      if (likesB !== likesA) return likesB - likesA;
    }
    return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
  });
  await Promise.all(sorted.map(ensureWorkThumb));
  return sorted.map((meta) => viewWork(meta, viewer));
}

export async function latestApprovedWorkSummary() {
  const files = await listFiles(
    ILLUS_DIR,
    (name) => name.endsWith('.json') && ID_PATTERN.test(name.slice(0, -5)),
  );
  let latest = null;
  for (const file of files) {
    const meta = await readJson(path.join(ILLUS_DIR, file), null);
    if (!meta || typeof meta !== 'object' || !meta.id) continue;
    if (statusOf(meta) !== 'approved') continue;
    if (!latest || (Date.parse(meta.createdAt || '') || 0) > (Date.parse(latest.createdAt || '') || 0)) {
      latest = meta;
    }
  }
  return latest ? { id: latest.id, createdAt: latest.createdAt || '' } : null;
}

export async function getWork(id, viewer) {
  const meta = await readWork(id);
  await ensureWorkThumb(meta);
  return viewWork(meta, viewer);
}

export async function createWork({
  actor,
  title,
  description,
  image,
  width,
  height,
  status = 'pending',
  reprint = false,
  sourceUrl = '',
}) {
  const cleanTitle = cleanText(title, 60, '作品标题');
  const cleanDescription = cleanText(description, 500, '作品说明', { required: false });
  const isReprint = Boolean(reprint);
  const cleanSource = isReprint ? cleanSourceUrl(sourceUrl) : '';

  if (typeof image !== 'string' || image.length > MAX_IMAGE_BYTES * 1.4) {
    throw new HttpError(413, '图片过大，请压缩后再上传', 'image_too_large');
  }
  const found = DATA_URL_PATTERN.exec(image.trim());
  if (!found) {
    throw new HttpError(400, '仅支持 PNG / JPEG / WebP / GIF 图片', 'invalid_image');
  }
  const declared = found[1];
  let buffer;
  try {
    buffer = Buffer.from(found[2], 'base64');
  } catch {
    throw new HttpError(400, '图片数据损坏，请重新选择文件', 'invalid_image');
  }
  if (!buffer.length) throw new HttpError(400, '图片内容为空', 'invalid_image');
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, '图片不能超过 8MB，请压缩后再上传', 'image_too_large');
  }
  const sniffed = sniffImage(buffer);
  if (!sniffed || sniffed !== declared) {
    throw new HttpError(400, '图片格式校验失败，请使用 PNG / JPEG / WebP / GIF', 'invalid_image');
  }

  const id = newId('w');
  const file = `${id}.${EXT_BY_TYPE[sniffed] || 'img'}`;
  const widthValue = Number.isFinite(Number(width))
    ? Math.max(0, Math.min(20000, Math.round(Number(width))))
    : 0;
  const heightValue = Number.isFinite(Number(height))
    ? Math.max(0, Math.min(20000, Math.round(Number(height))))
    : 0;
  const meta = {
    id,
    authorId: actor.id,
    title: cleanTitle,
    description: cleanDescription,
    file,
    width: widthValue,
    height: heightValue,
    createdAt: isoNow(),
    likedBy: [],
    status: STATUSES.has(status) ? status : 'pending',
    reprint: isReprint,
    sourceUrl: cleanSource,
  };

  await writeBufferAtomic(imagePath(meta), buffer);
  try {
    await withLock(`work:${id}`, () => writeJsonAtomic(metaPath(id), meta));
  } catch (error) {
    await removeIfExists(imagePath(meta));
    throw error;
  }
  await ensureWorkThumb(meta);
  return viewWork(meta, actor);
}

export async function deleteWork(id, actor) {
  assertId(id);
  return withLock(`work:${id}`, async () => {
    const meta = await readWork(id);
    if (actor.id !== meta.authorId && !isAdmin(actor)) {
      throw new HttpError(403, '只能删除自己的作品', 'forbidden');
    }
    await removeIfExists(metaPath(id));
    await removeIfExists(imagePath(meta));
    await removeIfExists(thumbPath(meta));
    return { ok: true };
  });
}

function assertReviewChangeAllowed(meta) {
  const changedAt = Date.parse(meta.reviewChangedAt || '');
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

export async function setWorkStatus(id, status, actor, reason = '') {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  assertStatus(status);
  assertId(id);
  return withLock(`work:${id}`, async () => {
    const meta = await readWork(id);
    if (statusOf(meta) === status) return viewWork(meta, actor);
    assertReviewChangeAllowed(meta);
    const rejectionReason =
      status === 'rejected' ? cleanText(reason, 500, '拒绝原因') : '';
    meta.status = status;
    meta.rejectionReason = rejectionReason;
    if (status === 'approved' || status === 'rejected') {
      meta.reviewChangedAt = isoNow();
    }
    await writeJsonAtomic(metaPath(id), meta);
    return viewWork(meta, actor);
  });
}

export async function toggleWorkLike(id, actor) {
  assertId(id);
  return withLock(`work:${id}`, async () => {
    const meta = await readWork(id);
    const likedBy = Array.isArray(meta.likedBy) ? meta.likedBy : [];
    const likedAt = meta.likedAt && typeof meta.likedAt === 'object' ? { ...meta.likedAt } : {};
    const index = likedBy.indexOf(actor.id);
    if (index >= 0) {
      likedBy.splice(index, 1);
      delete likedAt[actor.id];
    } else {
      likedBy.push(actor.id);
      likedAt[actor.id] = isoNow();
    }
    meta.likedBy = likedBy;
    meta.likedAt = likedAt;
    await writeJsonAtomic(metaPath(id), meta);
    return { liked: index < 0, likes: likedBy.length };
  });
}


