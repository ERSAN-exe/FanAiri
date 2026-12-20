import path from 'node:path';
import { listWorks } from './works.mjs';
import { listPosts } from './posts.mjs';
import { listCommentsForPosts } from './post-comments.mjs';
import { listCommentsForWorks } from './work-comments.mjs';
import { USR_DIR, readJson, writeJsonAtomic, withLock, newId, isoNow } from './store.mjs';

const MAX_NOTICES = 50;
const MAX_COMMENTS = 40;
const MAX_LIKES = 40;
const COMMENT_FETCH_LIMIT = 500;
const SEEN_FILE = path.join(USR_DIR, 'notification-seen.json');
const NOTICES_FILE = path.join(USR_DIR, 'notifications.json');

function stamp(value) {
  return Date.parse(value || '') || 0;
}

function notificationSignature(data) {
  const notices = (data?.notices || []).map((item) => item.id);
  const likes = (data?.likes || []).map((item) => item.id);
  const comments = (data?.comments || []).map((item) => item.id);
  return [...notices, ...likes, ...comments].join('|');
}

function normalizeNotice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!id) return null;
  return {
    id,
    type: typeof raw.type === 'string' ? raw.type.slice(0, 30) : 'system',
    title: typeof raw.title === 'string' ? raw.title.slice(0, 120) : '',
    body: typeof raw.body === 'string' ? raw.body.slice(0, 500) : '',
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 500) : '',
    url: typeof raw.url === 'string' ? raw.url.slice(0, 500) : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  };
}

async function readNotices() {
  const raw = await readJson(NOTICES_FILE, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export async function addUserNotice(userId, notice = {}) {
  if (!userId) return null;
  const record = normalizeNotice({
    id: newId('n'),
    type: notice.type || 'system',
    title: notice.title || '',
    body: notice.body || '',
    reason: notice.reason || '',
    url: notice.url || '',
    createdAt: isoNow(),
  });
  if (!record) return null;
  await withLock('notifications', async () => {
    const stored = await readNotices();
    const list = Array.isArray(stored[userId]) ? stored[userId] : [];
    stored[userId] = [record, ...list].slice(0, MAX_NOTICES);
    await writeJsonAtomic(NOTICES_FILE, stored);
  });
  return record;
}

export async function listUserNotices(userId) {
  if (!userId) return [];
  const stored = await readNotices();
  const list = Array.isArray(stored[userId]) ? stored[userId] : [];
  return list
    .map(normalizeNotice)
    .filter(Boolean)
    .sort((a, b) => stamp(b.createdAt) - stamp(a.createdAt))
    .slice(0, MAX_NOTICES);
}

async function readSeen() {
  const raw = await readJson(SEEN_FILE, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export async function markNotificationsSeen(userId, signature) {
  if (!userId) return;
  const cleanSignature = typeof signature === 'string' ? signature.slice(0, 50000) : '';
  await withLock('notification-seen', async () => {
    const seen = await readSeen();
    seen[userId] = cleanSignature;
    await writeJsonAtomic(SEEN_FILE, seen);
  });
}

/**
 * 个人消息通知：
 * - 举报处理等系统通知
 * - 他人对自己帖子 / 插画的评论
 * - 他人对自己帖子 / 插画的点赞
 */
export async function getNotifications(viewer) {
  if (!viewer) return { notices: [], comments: [], likes: [] };
  const [works, posts, notices] = await Promise.all([
    listWorks({ sort: 'new', authorId: viewer.id, includeAll: true, viewer }),
    listPosts({ viewer, mine: true, limit: 500 }),
    listUserNotices(viewer.id),
  ]);
  const workMap = new Map(works.map((work) => [work.id, work]));
  const postMap = new Map(posts.map((post) => [post.id, post]));
  const [postComments, workComments] = await Promise.all([
    listCommentsForPosts(
      posts.map((post) => post.id),
      { viewer, limit: COMMENT_FETCH_LIMIT },
    ),
    listCommentsForWorks(
      works.map((work) => work.id),
      { viewer, limit: COMMENT_FETCH_LIMIT },
    ),
  ]);

  const comments = [
    ...postComments.map((comment) => {
      const post = postMap.get(comment.postId);
      return {
        id: comment.id,
        type: 'post',
        targetId: comment.postId,
        targetTitle: post?.title || '无标题帖子',
        body: comment.body,
        createdAt: comment.createdAt,
        author: comment.author,
        mine: comment.mine,
        url: `/posts?post=${encodeURIComponent(comment.postId)}`,
      };
    }),
    ...workComments.map((comment) => {
      const work = workMap.get(comment.workId);
      return {
        id: comment.id,
        type: 'work',
        targetId: comment.workId,
        targetTitle: work?.title || '未命名作品',
        body: comment.body,
        createdAt: comment.createdAt,
        author: comment.author,
        mine: comment.mine,
        url: `/illustrations?work=${encodeURIComponent(comment.workId)}`,
      };
    }),
  ]
    .filter((comment) => !comment.mine && comment.author)
    .sort((a, b) => stamp(b.createdAt) - stamp(a.createdAt))
    .slice(0, MAX_COMMENTS);

  const likes = [
    ...works.flatMap((work) =>
      (work.likers || [])
        .filter((liker) => liker?.id && liker.id !== viewer.id)
        .map((liker) => ({
          id: `work-like:${work.id}:${liker.id}`,
          type: 'work-like',
          targetId: work.id,
          targetTitle: work.title || '未命名作品',
          author: liker,
          likedAt: liker.likedAt || '',
          createdAt: liker.likedAt || work.createdAt || '',
          url: `/illustrations?work=${encodeURIComponent(work.id)}`,
        })),
    ),
    ...posts.flatMap((post) =>
      (post.likers || [])
        .filter((liker) => liker?.id && liker.id !== viewer.id)
        .map((liker) => ({
          id: `post-like:${post.id}:${liker.id}`,
          type: 'post-like',
          targetId: post.id,
          targetTitle: post.title || '无标题帖子',
          author: liker,
          likedAt: liker.likedAt || '',
          createdAt: liker.likedAt || post.createdAt || '',
          url: `/posts?post=${encodeURIComponent(post.id)}`,
        })),
    ),
  ].slice(0, MAX_LIKES);

  const signature = notificationSignature({ notices, comments, likes });
  const seen = await readSeen();
  return {
    notices,
    comments,
    likes,
    signature,
    unread: Boolean(signature) && seen[viewer.id] !== signature,
  };
}
