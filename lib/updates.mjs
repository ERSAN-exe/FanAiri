import { latestPostSummary } from './posts.mjs';
import { latestApprovedWorkSummary } from './works.mjs';
import { latestAnnouncementSummary } from './announcements.mjs';
import { latestMessageSummary } from './chat.mjs';

let cached = null;
let cachedAt = 0;
const CACHE_MS = 5000;

/** 各内容板块的最新内容签名，用于顶部导航的小圆点 */
export async function getContentUpdates() {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  const [posts, illustrations, announcements, chat] = await Promise.all([
    latestPostSummary(),
    latestApprovedWorkSummary(),
    latestAnnouncementSummary(),
    latestMessageSummary(),
  ]);
  cached = {
    posts: posts ? { id: posts.id, at: posts.createdAt } : null,
    illustrations: illustrations ? { id: illustrations.id, at: illustrations.createdAt } : null,
    announcements: announcements ? { id: announcements.id, at: announcements.createdAt } : null,
    chat: chat ? { id: chat.id, at: chat.createdAt } : null,
  };
  cachedAt = Date.now();
  return cached;
}
