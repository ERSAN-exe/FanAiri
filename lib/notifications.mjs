import path from 'node:path';
import { listWorks } from './works.mjs';
import { listPosts, listPostImagesForUser } from './posts.mjs';
import { listCommentsForPosts } from './post-comments.mjs';
import { listCommentsForWorks } from './work-comments.mjs';
import { USR_DIR, readJson, writeJsonAtomic, withLock } from './store.mjs';

const MAX_WORK_STATUSES = 20;
const MAX_COMMENTS = 40;
const MAX_LIKES = 40;
const COMMENT_FETCH_LIMIT = 500;
const SEEN_FILE = path.join(USR_DIR, 'notification-seen.json');

function stamp(value) {
  return Date.parse(value || '') || 0;
}

function notificationSignature(data) {
  const works = (data?.works || []).map((item) => `${item.id}:${item.status}`);
  const postImages = (data?.postImages || []).map((item) => `${item.id}:${item.status}`);
  const likes = (data?.likes || []).map((item) => item.id);
  const comments = (data?.comments || []).map((item) => item.id);
  return [...works, ...postImages, ...likes, ...comments].join('|');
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
 * - 自己插画的审核状态
 * - 自己帖子图片的审核状态
 * - 他人对自己帖子 / 插画的评论
 * - 他人对自己帖子 / 插画的点赞
 */
export async function getNotifications(viewer) {
  if (!viewer) return { works: [], postImages: [], comments: [], likes: [] };
  const [works, posts, postImages] = await Promise.all([
    listWorks({ sort: 'new', authorId: viewer.id, includeAll: true, viewer }),
    listPosts({ viewer, mine: true, limit: 500 }),
    listPostImagesForUser(viewer.id),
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

  const statuses = works.slice(0, MAX_WORK_STATUSES).map((work) => ({
    id: work.id,
    title: work.title || '未命名作品',
    status: work.status,
    rejectionReason: work.rejectionReason || '',
    createdAt: work.createdAt,
    url: `/illustrations?work=${encodeURIComponent(work.id)}`,
  }));

  const imageStatuses = postImages.slice(0, MAX_WORK_STATUSES).map((image) => ({
    id: image.id,
    title: image.postTitle || '帖子图片',
    postTitle: image.postTitle || '',
    postId: image.postId,
    status: image.status,
    rejectionReason: image.rejectionReason || '',
    createdAt: image.createdAt,
    url: image.postId ? `/posts?post=${encodeURIComponent(image.postId)}` : '/posts',
  }));

  const signature = notificationSignature({
    works: statuses,
    postImages: imageStatuses,
    comments,
    likes,
  });
  const seen = await readSeen();
  return {
    works: statuses,
    postImages: imageStatuses,
    comments,
    likes,
    signature,
    unread: Boolean(signature) && seen[viewer.id] !== signature,
  };
}
