import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fsp from 'node:fs/promises';
import { Router } from './lib/router.mjs';
import {
  ROOT,
  RES_DIR,
  USR_DIR,
  ILLUS_DIR,
  COVERS_DIR,
  AVATARS_DIR,
  POST_IMG_DIR,
  POSTS_FILE,
  POST_IMAGES_FILE,
  IMAGE_EXT,
  AUDIO_EXT,
  VIDEO_EXT,
  extOf,
  ensureDirs,
  cleanText,
} from './lib/store.mjs';
import {
  HttpError,
  sendJson,
  sendError,
  sendHtml,
  sendTextFile,
  readJson,
  parseCookies,
  setCookie,
  clearCookie,
  getClientIp,
  safeResolve,
  serveFile,
  VIDEO_MIME,
} from './lib/http.mjs';
import {
  initAuth,
  flushAuth,
  register,
  login,
  publicUser,
  accountUser,
  updateDisplayName,
  updateBio,
  updateMailNotifications,
  changePassword,
  changeEmail,
  updateAvatar,
  createSession,
  destroySession,
  getSessionUserByToken,
  touchSession,
  onlineUsers,
  consume,
  userCount,
  isAdmin,
  listSponsors,
  findUserByEmail,
  isEmailTaken,
  resetPasswordByEmail,
  setUserRole,
  setUserBanned,
  setUserBadge,
  deleteUser,
  deleteOwnAccount,
  listAdminUsers,
  isOwner,
  verifyUserPassword,
  SESSION_COOKIE,
  SITE_SESSION_COOKIE,
  SESSION_TTL_MS,
} from './lib/auth.mjs';
import {
  issueEmailCode,
  verifyEmailCode,
  normalizeEmail,
  sendReportResultEmail,
  sendContentDeletionEmail,
  sendAccountChangeEmail,
  sendAccountStatusEmail,
} from './lib/email.mjs';
import { getLibrary } from './lib/library.mjs';
import { buildComics } from './lib/comics.mjs';
import { buildEvents } from './lib/events.mjs';
import { getSpecialDayInfo } from './lib/chinese-calendar.mjs';
import { getSupport, addSupport } from './lib/support.mjs';
import {
  getAiConfigForAdmin,
  getAiAuditStatus,
  saveAiConfig,
  moderateText,
  moderateImage,
  initAiSessionAudit,
  finalizeAiUsageLogSync,
} from './lib/ai.mjs';
import {
  listWorks,
  getWork,
  createWork,
  deleteWork,
  toggleWorkLike,
} from './lib/works.mjs';
import { listReactionIds } from './lib/reactions.mjs';
import {
  getNotifications,
  markNotificationsSeen,
  addUserNotice,
} from './lib/notifications.mjs';
import { getContentUpdates } from './lib/updates.mjs';
import {
  initMetrics,
  flushMetrics,
  recordVisit,
  recordRegistrationAttempt,
  recordRegistrationSuccess,
  recordLoginAttempt,
  recordLoginSuccess,
  recordContent,
} from './lib/metrics.mjs';
import {
  listAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  setAnnouncementPinned,
  toggleAnnouncementPin,
  saveAnnouncementImage,
  ANNOUNCEMENT_IMG_DIR,
} from './lib/announcements.mjs';
import { getAdminStats, getServerStatus, listAdminWorks } from './lib/admin.mjs';
import { renderAdminPage } from './lib/admin-page.mjs';
import { listAdminMails, sendAdminMails } from './lib/admin-mail.mjs';
import { getAdminCooldowns, withMailCooldown } from './lib/admin-cooldown.mjs';
import {
  initSystemHistory,
  flushSystemHistory,
  getSystemHistory,
} from './lib/system-history.mjs';
import {
  finalizeRuntimeLogsSync,
  initRuntimeLogs,
  installConsoleCapture,
  listRuntimeLogs,
  exportRuntimeLogs,
  recordLog,
} from './lib/runtime-log.mjs';
import {
  CHIBI_COSTUMES,
  adoptChibi,
  getChibi,
  interactChibi,
  feedChibi,
  addChibiAffection,
  listChibisForUsers,
} from './lib/chibi.mjs';
import { characterById } from './lib/sekai-characters.mjs';
import {
  getPlaygroundScores,
  submitPlaygroundScore,
  PLAYGROUND_GAMES,
} from './lib/playground.mjs';
import { listMessages, createMessage, deleteMessage, searchMessages } from './lib/chat.mjs';
import {
  listWorkComments,
  createWorkComment,
  deleteWorkComment,
  removeWorkComments,
} from './lib/work-comments.mjs';
import {
  listPosts,
  getPost,
  getPostView,
  createPost,
  deletePost,
  togglePostLike,
  savePostImage,
  listAdminPosts,
} from './lib/posts.mjs';
import {
  createReport,
  listReports,
  resolveReport,
} from './lib/reports.mjs';
import {
  listPostComments,
  createPostComment,
  deletePostComment,
} from './lib/post-comments.mjs';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const router = new Router();
const emailChangeProofs = new Map();
const AIRI_EMOJI_DIR = path.join(RES_DIR, 'items', 'airimojis');
const AIRI_EMOJI_THUMB_DIR = path.join(AIRI_EMOJI_DIR, 'thumbs');

function requireUser(ctx) {
  if (!ctx.user) throw new HttpError(401, '请先登录后再操作', 'unauthorized');
  return ctx.user;
}

function requireAdmin(ctx) {
  const user = requireUser(ctx);
  if (!isAdmin(user)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  return user;
}

function requireOwner(ctx) {
  const user = requireUser(ctx);
  if (!isOwner(user)) throw new HttpError(403, '只有站长可以执行此操作', 'owner_required');
  return user;
}

/** 邮件发送失败不能影响审核/权限操作本身 */
function sendEmailInBackground(task) {
  Promise.resolve(task).catch((error) => {
    console.error(`[email] 通知发送失败：${error.message}`);
  });
}

function findUserForEmail(id) {
  return listAdminUsers().find((user) => user.id === id) || null;
}

function operatorLabel(user) {
  if (!user) return '';
  const role = isOwner(user) ? '站长' : '管理员';
  const displayName = String(user.displayName || '').trim();
  const username = String(user.username || '').trim();
  if (displayName && username) return `${role} ${displayName} (@${username})`;
  if (username) return `${role} @${username}`;
  if (displayName) return `${role} ${displayName}`;
  return role;
}

function publicBaseUrl(ctx) {
  const configured = String(process.env.PUBLIC_SITE_URL || process.env.SITE_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  const forwarded = String(ctx.req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const protocol = forwarded || (process.env.COOKIE_SECURE === '1' ? 'https' : 'http');
  const host = String(ctx.req.headers.host || '').trim();
  if (!host) return 'https://airi.fanairi.top';
  const publicHost = /^admin\./i.test(host) ? host.replace(/^admin\./i, '') : host;
  return `${protocol}://${publicHost}`;
}

function absoluteSiteUrl(ctx, pathname) {
  return `${publicBaseUrl(ctx)}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

function absoluteCommunityUrl(pathname) {
  const origin = String(process.env.COMMUNITY_ORIGIN || 'https://community.fanairi.top').replace(
    /\/+$/,
    '',
  );
  return `${origin}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

async function requireOwnerPassword(ctx, password) {
  const owner = requireOwner(ctx);
  const ok = await verifyUserPassword(owner.id, String(password || ''));
  if (!ok) {
    enforce(
      `owner-password:${owner.id}:${getClientIp(ctx.req)}`,
      5,
      10 * 60 * 1000,
      '站长密码错误次数过多，请 10 分钟后再试',
    );
    throw new HttpError(403, '站长密码不正确', 'invalid_owner_password');
  }
  return owner;
}

function enforce(key, limit, windowMs, message) {
  if (!consume(key, limit, windowMs)) throw new HttpError(429, message, 'rate_limited');
}

function viewerOf(ctx) {
  return ctx.user ? accountUser(ctx.user) : null;
}

async function assertTextAllowed(text, context) {
  const verdict = await moderateText(text, context);
  if (!verdict.allowed) {
    throw new HttpError(
      422,
      `内容未通过 AI 审核${verdict.reason ? `：${verdict.reason}` : '，请修改后再试'}`,
      'content_blocked',
    );
  }
}

async function assertImageAllowed(image, context) {
  const verdict = await moderateImage(image, context);
  if (!verdict.allowed) {
    throw new HttpError(
      422,
      `图片未通过 AI 审核${verdict.reason ? `：${verdict.reason}` : '，请更换图片后再试'}`,
      'image_blocked',
    );
  }
}

let siteVersionCache = null;

function getSiteVersion() {
  if (siteVersionCache) return siteVersionCache;
  let commit = String(process.env.SITE_COMMIT || '').trim();
  let updatedAt = String(process.env.SITE_UPDATED_AT || '').trim();
  if (!commit) {
    try {
      const output = execFileSync('git', ['log', '-1', '--format=%h%n%cI'], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 5000,
      }).trim();
      const [hash = '', date = ''] = output.split(/\r?\n/);
      if (!commit) commit = hash.trim();
      if (!updatedAt) updatedAt = date.trim();
    } catch {
      /* 非 git 部署或 git 不可用时忽略版本信息 */
    }
  }
  siteVersionCache = { commit, updatedAt };
  return siteVersionCache;
}

router.get('/api/health', (ctx) => {
  sendJson(ctx.res, 200, {
    ok: true,
    uptime: Math.round(process.uptime()),
    users: userCount(),
    online: onlineUsers().length,
  });
});

router.get('/api/site-version', (ctx) => {
  sendJson(ctx.res, 200, getSiteVersion());
});

router.get('/api/airimojis', async (ctx) => {
  let files = [];
  try {
    files = await fsp.readdir(AIRI_EMOJI_DIR);
  } catch {
    files = [];
  }
  let thumbs = new Set();
  try {
    thumbs = new Set((await fsp.readdir(AIRI_EMOJI_THUMB_DIR)).filter((name) => /\.webp$/i.test(name)));
  } catch {
    thumbs = new Set();
  }
  const items = files
    .filter((name) => /\.gif$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    .map((name) => {
      const thumbName = `${name.replace(/\.gif$/i, '')}.webp`;
      return {
        name: name.replace(/\.gif$/i, ''),
        file: name,
        url: `/res/items/airimojis/${encodeURIComponent(name)}`,
        thumb: thumbs.has(thumbName)
          ? `/res/items/airimojis/thumbs/${encodeURIComponent(thumbName)}`
          : '',
      };
    });
  sendJson(ctx.res, 200, { items });
});

router.post('/api/auth/email-code', async (ctx) => {
  const ip = getClientIp(ctx.req);
  enforce(`email-code-ip:${ip}`, 10, 60 * 60 * 1000, '验证码请求太频繁，请稍后再试');
  const body = await readJson(ctx.req, 4 * 1024);
  const purpose = [
    'reset',
    'register',
    'change-email',
    'change-email-old',
    'change-password',
    'delete-account',
  ].includes(body.purpose)
    ? body.purpose
    : '';
  if (!purpose) throw new HttpError(400, '未知的验证码用途', 'invalid_purpose');
  let email;
  if (purpose === 'change-email-old' || purpose === 'change-password' || purpose === 'delete-account') {
    const user = requireUser(ctx);
    if (purpose === 'delete-account' && isOwner(user)) {
      throw new HttpError(400, '站长账号不能删除', 'protected_admin');
    }
    if (!user.email) throw new HttpError(400, '当前账号还没有绑定邮箱', 'no_email');
    email = normalizeEmail(user.email);
  } else {
    email = normalizeEmail(body.email);
  }
  if (purpose === 'change-email') {
    const user = requireUser(ctx);
    if (user.email && normalizeEmail(user.email) === email) {
      throw new HttpError(400, '新邮箱不能与当前邮箱相同', 'invalid_email');
    }
  }
  if ((purpose === 'register' || purpose === 'change-email') && (await isEmailTaken(email))) {
    throw new HttpError(409, '这个邮箱已经被使用啦', 'email_taken');
  }
  if (purpose === 'reset' && !findUserByEmail(email)) {
    sendJson(ctx.res, 200, { ok: true, email });
    return;
  }
  const result = await issueEmailCode({ email, purpose });
  sendJson(ctx.res, 200, { ok: true, email, devCode: result.devCode });
});

router.post('/api/auth/register', async (ctx) => {
  recordRegistrationAttempt();
  const ip = getClientIp(ctx.req);
  enforce(`register:${ip}`, 5, 60 * 60 * 1000, '注册太频繁了，请稍后再试');
  const body = await readJson(ctx.req, 16 * 1024);
  if (body.password !== body.confirmPassword) {
    throw new HttpError(400, '两次输入的密码不一致', 'password_mismatch');
  }
  const email = normalizeEmail(body.email);
  if (await isEmailTaken(email)) {
    throw new HttpError(409, '这个邮箱已经被使用啦', 'email_taken');
  }
  await assertTextAllowed(body.displayName, '昵称');
  await verifyEmailCode({ email, purpose: 'register', code: body.code });
  const user = await register({
    username: body.username,
    displayName: body.displayName,
    password: body.password,
    email,
  });
  recordRegistrationSuccess();
  const token = createSession(user.id);
  setSessionCookie(ctx.res, ctx.req, token);
  sendJson(ctx.res, 201, { user: accountUser(user) });
});

router.post('/api/auth/reset-password', async (ctx) => {
  const ip = getClientIp(ctx.req);
  enforce(`reset-password:${ip}`, 8, 60 * 60 * 1000, '重置密码太频繁，请稍后再试');
  const body = await readJson(ctx.req, 16 * 1024);
  if (body.password !== body.confirmPassword) {
    throw new HttpError(400, '两次输入的密码不一致', 'password_mismatch');
  }
  const email = normalizeEmail(body.email);
  await verifyEmailCode({ email, purpose: 'reset', code: body.code });
  await resetPasswordByEmail(email, body.password);
  sendJson(ctx.res, 200, { ok: true });
});

router.post('/api/auth/login', async (ctx) => {
  recordLoginAttempt();
  const ip = getClientIp(ctx.req);
  enforce(`login-ip:${ip}`, 15, 10 * 60 * 1000, '登录尝试过于频繁，请稍后再试');
  const body = await readJson(ctx.req, 16 * 1024);
  const username = String(body.username || '').trim().toLowerCase();
  if (username) {
    enforce(`login-user:${username}`, 8, 10 * 60 * 1000, '这个账号尝试登录次数过多，请稍后再试');
  }
  const user = await login({ username: body.username, password: body.password });
  recordLoginSuccess();
  const token = createSession(user.id);
  setSessionCookie(ctx.res, ctx.req, token);
  sendJson(ctx.res, 200, { user: accountUser(user) });
});

router.post('/api/auth/logout', (ctx) => {
  destroySession(ctx.token);
  clearSessionCookie(ctx.res, ctx.req);
  sendJson(ctx.res, 200, { ok: true });
});

router.get('/api/auth/me', (ctx) => {
  sendJson(ctx.res, 200, { user: viewerOf(ctx) });
});

router.post('/api/auth/profile/display-name', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  await assertTextAllowed(body.displayName, '昵称');
  const account = await updateDisplayName(user.id, body.displayName);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/bio', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 8 * 1024);
  if (body.bio) await assertTextAllowed(body.bio, '个人简介');
  const account = await updateBio(user.id, body.bio);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/mail-notifications', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  if (typeof body.enabled !== 'boolean') {
    throw new HttpError(400, '设置值无效', 'invalid_mail_notifications');
  }
  const account = await updateMailNotifications(user.id, body.enabled);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/password', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 8 * 1024);
  if (body.password !== body.confirmPassword) {
    throw new HttpError(400, '两次输入的新密码不一致', 'password_mismatch');
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 72) {
    throw new HttpError(400, '新密码需要 8–72 位', 'invalid_password');
  }
  if (!user.email) throw new HttpError(400, '当前账号还没有绑定邮箱', 'no_email');
  await verifyEmailCode({
    email: normalizeEmail(user.email),
    purpose: 'change-password',
    code: body.code,
  });
  const account = await changePassword(user.id, body.password);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/email/verify-current', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  if (!user.email) throw new HttpError(400, '当前账号还没有绑定邮箱', 'no_email');
  const currentEmail = normalizeEmail(user.email);
  await verifyEmailCode({ email: currentEmail, purpose: 'change-email-old', code: body.code });
  for (const [token, record] of emailChangeProofs) {
    if (record.expiresAt < Date.now()) emailChangeProofs.delete(token);
  }
  const proof = crypto.randomBytes(24).toString('base64url');
  emailChangeProofs.set(proof, {
    userId: user.id,
    email: currentEmail,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  sendJson(ctx.res, 200, { ok: true, proof, email: currentEmail });
});

router.post('/api/auth/profile/email', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const proof = String(body.proof || '');
  const record = emailChangeProofs.get(proof);
  if (!record || record.expiresAt < Date.now()) {
    emailChangeProofs.delete(proof);
    throw new HttpError(400, '当前邮箱验证已失效，请重新验证', 'email_proof_expired');
  }
  if (record.userId !== user.id || record.email !== normalizeEmail(user.email || '')) {
    emailChangeProofs.delete(proof);
    throw new HttpError(400, '当前邮箱验证已失效，请重新验证', 'email_proof_invalid');
  }
  const email = normalizeEmail(body.email);
  if (user.email && normalizeEmail(user.email) === email) {
    throw new HttpError(400, '新邮箱不能与当前邮箱相同', 'invalid_email');
  }
  await verifyEmailCode({ email, purpose: 'change-email', code: body.code });
  const account = await changeEmail(user.id, email);
  emailChangeProofs.delete(proof);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/avatar', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 12 * 1024 * 1024);
  await assertImageAllowed(body.image, '用户头像');
  const account = await updateAvatar(user.id, body.image);
  sendJson(ctx.res, 200, { user: account });
});

router.post('/api/auth/profile/delete-account', async (ctx) => {
  const user = requireUser(ctx);
  if (isOwner(user)) throw new HttpError(400, '站长账号不能删除', 'protected_admin');
  if (!user.email) throw new HttpError(400, '当前账号还没有绑定邮箱，无法删除账号', 'no_email');
  const ip = getClientIp(ctx.req);
  enforce(
    `delete-account:${user.id}:${ip}`,
    5,
    10 * 60 * 1000,
    '删除账号尝试次数过多，请稍后再试',
  );
  const body = await readJson(ctx.req, 4 * 1024);
  const password = String(body.password || '');
  if (!password) throw new HttpError(400, '请输入当前密码', 'invalid_password');
  const passwordOk = await verifyUserPassword(user.id, password);
  if (!passwordOk) throw new HttpError(403, '密码不正确', 'invalid_password');
  await verifyEmailCode({
    email: normalizeEmail(user.email),
    purpose: 'delete-account',
    code: body.code,
  });
  await deleteOwnAccount(user.id);
  clearSessionCookie(ctx.res, ctx.req);
  sendJson(ctx.res, 200, { ok: true });
});

router.post('/api/ping', (ctx) => {
  const user = requireUser(ctx);
  touchSession(ctx.token);
  sendJson(ctx.res, 200, { ok: true, user: publicUser(user), count: onlineUsers().length });
});

router.get('/api/online', async (ctx) => {
  const users = onlineUsers();
  const lastMessageAt = new Map();
  try {
    const messages = await listMessages({ limit: 500, viewer: null });
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      const authorId = message.author?.id;
      if (!authorId || lastMessageAt.has(authorId)) continue;
      lastMessageAt.set(authorId, message.createdAt || '');
    }
  } catch (error) {
    console.error('[online] recent speakers failed', error);
  }
  const recentUsers = users
    .map((user) => ({ ...user, lastMessageAt: lastMessageAt.get(user.id) || '' }))
    .sort((a, b) => {
      const aMessage = Date.parse(a.lastMessageAt || '') || 0;
      const bMessage = Date.parse(b.lastMessageAt || '') || 0;
      if (aMessage !== bMessage) return bMessage - aMessage;
      return (Date.parse(b.lastSeenAt || '') || 0) - (Date.parse(a.lastSeenAt || '') || 0);
    });
  sendJson(ctx.res, 200, { count: users.length, users, recentUsers });
});

router.get('/api/sponsors', (ctx) => {
  sendJson(ctx.res, 200, { sponsors: listSponsors() });
});

function chibiView(record, user) {
  if (!record) return null;
  return {
    ...record,
    user: publicUser(user),
  };
}

router.get('/api/chibi/calendar', (ctx) => {
  sendJson(ctx.res, 200, getSpecialDayInfo());
});

router.get('/api/chibi/me', async (ctx) => {
  if (!ctx.user) {
    sendJson(ctx.res, 200, { chibi: null });
    return;
  }
  const chibi = await getChibi(ctx.user.id);
  sendJson(ctx.res, 200, { chibi: chibiView(chibi, ctx.user) });
});

router.get('/api/chibi/online', async (ctx) => {
  const users = onlineUsers();
  const chibis = await listChibisForUsers(users.map((user) => user.id));
  const entries = users
    .filter((user) => chibis.has(user.id))
    .map((user) => chibiView(chibis.get(user.id), user));
  sendJson(ctx.res, 200, {
    chibis: entries,
    costumes: CHIBI_COSTUMES,
    counts: {
      airi: entries.filter((entry) => Number(entry.characterId) === 7).length,
      other: entries.filter((entry) => Number(entry.characterId) !== 7).length,
    },
  });
});

router.post('/api/chibi/adopt', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`chibi-adopt:${user.id}`, 30, 60 * 60 * 1000, '更换太频繁啦，先让小人休息一下');
  const body = await readJson(ctx.req, 4 * 1024);
  const chibi = await adoptChibi(user.id, {
    characterId: body.characterId,
    spine: body.spine,
    costume: body.costume,
  });
  sendJson(ctx.res, 200, { chibi: chibiView(chibi, user) });
});

router.post('/api/chibi/interact', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`chibi-interact:${user.id}`, 120, 60 * 1000, '爱莉有点忙不过来啦，稍后再试试');
  await readJson(ctx.req, 4 * 1024);
  const chibi = await interactChibi(user.id);
  sendJson(ctx.res, 200, { chibi: chibiView(chibi, user) });
});

router.post('/api/chibi/feed', async (ctx) => {
  const user = requireUser(ctx);
  const current = await getChibi(user.id);
  const characterName = characterById(current?.characterId)?.name || '小人';
  enforce(
    `chibi-feed:user:${user.id}`,
    1,
    60 * 1000,
    `${characterName}已经吃饱啦，一分钟后再来投喂吧`,
  );
  await readJson(ctx.req, 4 * 1024);
  const chibi = await feedChibi(user.id);
  if (!chibi) throw new HttpError(404, '这个用户还没有领养小人', 'chibi_not_found');
  sendJson(ctx.res, 200, { chibi: chibiView(chibi, user) });
});

router.get('/api/playground/scores', async (ctx) => {
  const data = await getPlaygroundScores(ctx.user);
  sendJson(ctx.res, 200, data);
});

router.post('/api/playground/scores', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`playground-score:${user.id}`, 60, 60 * 1000, '成绩提交太频繁了，请稍后再试');
  const body = await readJson(ctx.req, 4 * 1024);
  const result = await submitPlaygroundScore({
    userId: user.id,
    game: body.game,
    difficulty: body.difficulty,
    score: body.score,
  });
  sendJson(ctx.res, 200, result);
});

router.get('/api/playground/games', (ctx) => {
  sendJson(ctx.res, 200, { games: PLAYGROUND_GAMES });
});

router.get('/api/library', async (ctx) => {
  const library = await getLibrary();
  sendJson(ctx.res, 200, library);
});

router.get('/api/reactions', async (ctx) => {
  const ids = await listReactionIds();
  sendJson(ctx.res, 200, { ids, count: ids.length });
});

router.get('/api/updates', async (ctx) => {
  sendJson(ctx.res, 200, { updates: await getContentUpdates() });
});

router.get('/api/notifications', async (ctx) => {
  const user = requireUser(ctx);
  sendJson(ctx.res, 200, await getNotifications(user));
});

router.post('/api/notifications/seen', async (ctx) => {
  const user = requireUser(ctx);
  const body = await readJson(ctx.req, 64 * 1024);
  await markNotificationsSeen(user.id, body.signature);
  sendJson(ctx.res, 200, { ok: true });
});

router.get('/api/comics', async (ctx) => {
  sendJson(ctx.res, 200, await buildComics());
});

router.get('/api/events', async (ctx) => {
  sendJson(ctx.res, 200, { events: await buildEvents() });
});

router.get('/api/support', async (ctx) => {
  sendJson(ctx.res, 200, await getSupport());
});

router.post('/api/support', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`support:user:${user.id}`, 1, 60 * 1000, '应援冷却中，请一分钟后再试');
  const support = await addSupport();
  let chibi = null;
  try {
    const record = await addChibiAffection(user.id, { amount: 1 });
    if (record) chibi = chibiView(record, user);
  } catch (error) {
    console.error('[support] affection failed', error);
  }
  sendJson(ctx.res, 200, { ...support, chibi });
});

router.get('/api/works', async (ctx) => {
  const sort = ctx.url.searchParams.get('sort') === 'hot' ? 'hot' : 'new';
  const author = ctx.url.searchParams.get('author');
  if (author === 'me' && !ctx.user) {
    sendJson(ctx.res, 200, { works: [] });
    return;
  }
  const authorId = author === 'me' ? ctx.user.id : null;
  const officialParam = ctx.url.searchParams.get('official');
  const official = officialParam === '1' ? true : officialParam === '0' ? false : null;
  const reprintParam = ctx.url.searchParams.get('reprint');
  const reprint = reprintParam === '1' ? true : reprintParam === '0' ? false : null;
  const likedOnly = ctx.url.searchParams.get('liked') === '1';
  if (likedOnly && !ctx.user) {
    sendJson(ctx.res, 200, { works: [] });
    return;
  }
  const works = await listWorks({
    sort,
    authorId,
    viewer: ctx.user,
    official,
    reprint,
    likedOnly,
  });
  sendJson(ctx.res, 200, { works });
});

async function getCommentableWork(id, user) {
  const work = await getWork(id, user);
  if (work.status !== 'approved' && !work.mine && !isAdmin(user)) {
    throw new HttpError(404, '作品不存在', 'not_found');
  }
  return work;
}

router.get('/api/works/:id', async (ctx) => {
  const work = await getCommentableWork(ctx.params.id, ctx.user);
  sendJson(ctx.res, 200, { work });
});

router.get('/api/works/:id/comments', async (ctx) => {
  const work = await getCommentableWork(ctx.params.id, ctx.user);
  const comments = await listWorkComments(work.id, { viewer: ctx.user, limit: 100 });
  sendJson(ctx.res, 200, { comments });
});

router.post('/api/works/:id/comments', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`work-comment:${user.id}`, 10, 60 * 1000, '评论太快了，慢一点～');
  const work = await getCommentableWork(ctx.params.id, user);
  const body = await readJson(ctx.req, 4 * 1024);
  await assertTextAllowed(body.body, '插画评论');
  const comment = await createWorkComment({ workId: work.id, actor: user, body: body.body });
  sendJson(ctx.res, 201, { comment });
});

router.delete('/api/work-comments/:id', async (ctx) => {
  const user = requireUser(ctx);
  const result = await deleteWorkComment(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

router.post('/api/works', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`upload:${user.id}`, 30, 24 * 60 * 60 * 1000, '今天上传的作品有点多啦，明天再来吧');
  const body = await readJson(ctx.req, 12 * 1024 * 1024);
  await assertTextAllowed(`${body.title || ''}\n${body.description || ''}`, '插画标题与简介');
  await assertImageAllowed(body.image, '插画图片');
  const work = await createWork({
    actor: user,
    title: body.title,
    description: body.description,
    image: body.image,
    width: body.width,
    height: body.height,
    reprint: Boolean(body.reprint),
    sourceUrl: body.sourceUrl,
  });
  recordContent('works');
  sendJson(ctx.res, 201, { work });
});

router.delete('/api/works/:id', async (ctx) => {
  const user = requireUser(ctx);
  const result = await deleteWork(ctx.params.id, user);
  try {
    await removeWorkComments(ctx.params.id);
  } catch (error) {
    console.error('[work-comments] cleanup failed', error);
  }
  sendJson(ctx.res, 200, result);
});

router.post('/api/like', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`like:${user.id}`, 300, 60 * 60 * 1000, '点赞太频繁了，休息一下～');
  const body = await readJson(ctx.req, 4 * 1024);
  const type = String(body.type || '');
  const id = String(body.id || '');
  let result;
  if (type === 'work') {
    result = await toggleWorkLike(id, user);
  } else {
    throw new HttpError(400, '未知的点赞类型', 'invalid_type');
  }
  sendJson(ctx.res, 200, result);
});

router.get('/api/announcements', async (ctx) => {
  const announcements = await listAnnouncements();
  sendJson(ctx.res, 200, { announcements });
});

router.get('/api/posts', async (ctx) => {
  const params = ctx.url.searchParams;
  const sort = params.get('sort') === 'liked' ? 'liked' : 'new';
  const likedOnly = params.get('liked') === '1';
  if (likedOnly && !ctx.user) {
    sendJson(ctx.res, 200, { posts: [] });
    return;
  }
  const posts = await listPosts({
    sort,
    query: params.get('q') || '',
    viewer: ctx.user,
    limit: 100,
    mine: params.get('mine') === '1',
    likedOnly,
  });
  sendJson(ctx.res, 200, { posts });
});

router.post('/api/posts/image', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`post-image:${user.id}`, 30, 24 * 60 * 60 * 1000, '今天上传的帖子图片有点多啦，明天再来吧');
  const body = await readJson(ctx.req, 12 * 1024 * 1024);
  await assertImageAllowed(body.image, '帖子图片');
  const result = await savePostImage(body.image, user);
  sendJson(ctx.res, 201, result);
});

router.post('/api/reports', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`report:${user.id}`, 20, 60 * 60 * 1000, '举报操作太频繁了，请稍后再试');
  const body = await readJson(ctx.req, 8 * 1024);
  const targetType = String(body.type || '');
  const targetId = String(body.id || '');
  if (!['work', 'post'].includes(targetType)) {
    throw new HttpError(400, '不支持的举报类型', 'invalid_report_type');
  }
  let target;
  if (targetType === 'work') {
    target = await getWork(targetId, user);
  } else {
    target = await getPostView(targetId, user);
  }
  if (target?.mine) {
    throw new HttpError(400, '不能举报自己的内容', 'cannot_report_own');
  }
  const report = await createReport({
    targetType,
    targetId,
    targetTitle: target?.title || (targetType === 'work' ? '未命名作品' : '无标题帖子'),
    targetAuthorId: target?.author?.id || '',
    reporterId: user.id,
    reason: body.reason,
    detail: body.detail,
  });
  sendJson(ctx.res, 201, { report });
});

router.post('/api/posts', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`post:${user.id}`, 6, 60 * 1000, '发帖太快了，稍等一会儿再试');
  const body = await readJson(ctx.req, 32 * 1024);
  await assertTextAllowed([body.title, body.body].filter(Boolean).join('\n'), '帖子');
  const post = await createPost({ actor: user, title: body.title, body: body.body });
  sendJson(ctx.res, 201, { post });
});

router.delete('/api/posts/:id', async (ctx) => {
  const user = requireUser(ctx);
  const result = await deletePost(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

router.get('/api/posts/:id', async (ctx) => {
  const post = await getPostView(ctx.params.id, ctx.user);
  sendJson(ctx.res, 200, { post });
});

router.get('/api/posts/:id/comments', async (ctx) => {
  await getPost(ctx.params.id);
  const comments = await listPostComments(ctx.params.id, { viewer: ctx.user, limit: 100 });
  sendJson(ctx.res, 200, { comments });
});

router.post('/api/posts/:id/comments', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`post-comment:${user.id}`, 10, 60 * 1000, '评论太快了，慢一点～');
  await getPost(ctx.params.id);
  const body = await readJson(ctx.req, 4 * 1024);
  await assertTextAllowed(body.body, '帖子评论');
  const comment = await createPostComment({ postId: ctx.params.id, actor: user, body: body.body });
  sendJson(ctx.res, 201, { comment });
});

router.delete('/api/post-comments/:id', async (ctx) => {
  const user = requireUser(ctx);
  const result = await deletePostComment(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

router.post('/api/posts/:id/like', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`post-like:${user.id}`, 300, 60 * 60 * 1000, '点赞太频繁了，休息一下～');
  const result = await togglePostLike(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

router.get('/api/chat', async (ctx) => {
  const messages = await listMessages({ limit: 100, viewer: ctx.user });
  sendJson(ctx.res, 200, { messages });
});

router.get('/api/chat/search', async (ctx) => {
  const ip = getClientIp(ctx.req);
  enforce(`chat-search:${ip}`, 60, 60 * 1000, '搜索太频繁了，请稍后再试');
  const params = ctx.url.searchParams;
  const messages = await searchMessages({
    query: params.get('q') || '',
    user: params.get('user') || '',
    room: params.get('room') || '',
    from: params.get('from') || '',
    to: params.get('to') || '',
    viewer: ctx.user,
    limit: 100,
  });
  sendJson(ctx.res, 200, { messages });
});

router.post('/api/chat', async (ctx) => {
  const user = requireUser(ctx);
  enforce(`chat:${user.id}`, 12, 60 * 1000, '发送太快了，请稍后再试');
  const body = await readJson(ctx.req, 8 * 1024);
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  const reactionOnly = /^(?:\s*\[\[reaction\d{5}\]\]\s*)+$/.test(text);
  if (!reactionOnly) await assertTextAllowed(body.body, '聊天室聊天');
  const message = await createMessage({ actor: user, body: body.body });
  recordContent('messages');
  sendJson(ctx.res, 201, { message });
});

router.delete('/api/chat/:id', async (ctx) => {
  const user = requireUser(ctx);
  const result = await deleteMessage(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

router.get('/api/admin/stats', async (ctx) => {
  requireAdmin(ctx);
  sendJson(ctx.res, 200, await getAdminStats());
});

router.get('/api/admin/system-live', async (ctx) => {
  requireAdmin(ctx);
  const range = String(ctx.url.searchParams.get('range') || '1h');
  sendJson(ctx.res, 200, {
    server: await getServerStatus(),
    history: getSystemHistory(range),
  });
});

router.get('/api/admin/updates', async (ctx) => {
  requireAdmin(ctx);
  const targets = [
    ['posts', POSTS_FILE],
    ['chat', path.join(USR_DIR, 'chat.json')],
    ['works', ILLUS_DIR],
    ['postImages', POST_IMAGES_FILE],
    ['postImageDir', POST_IMG_DIR],
  ];
  const parts = await Promise.all(
    targets.map(async ([key, target]) => {
      try {
        const stat = await fsp.stat(target);
        return `${key}:${Math.floor(stat.mtimeMs)}:${stat.size}`;
      } catch {
        return `${key}:0:0`;
      }
    }),
  );
  sendJson(ctx.res, 200, { version: parts.join('|') });
});

router.get('/api/admin/system-history', (ctx) => {
  requireAdmin(ctx);
  const range = String(ctx.url.searchParams.get('range') || '1h');
  sendJson(ctx.res, 200, getSystemHistory(range));
});

router.get('/api/admin/logs/export', (ctx) => {
  requireAdmin(ctx);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  sendTextFile(
    ctx.res,
    200,
    `${exportRuntimeLogs()}\n`,
    `fanairi-runtime-${stamp}.log`,
  );
});

router.get('/api/admin/logs', async (ctx) => {
  requireAdmin(ctx);
  sendJson(ctx.res, 200, { logs: listRuntimeLogs() });
});

router.get('/api/admin/users', async (ctx) => {
  requireAdmin(ctx);
  const users = listAdminUsers();
  const cooldowns = await getAdminCooldowns();
  sendJson(ctx.res, 200, { users, cooldown: cooldowns.identity });
});

router.post('/api/admin/users/:id/role', async (ctx) => {
  const admin = requireOwner(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const reason = cleanText(body.reason, 500, '修改原因');
  const before = findUserForEmail(ctx.params.id);
  const users = await setUserRole(ctx.params.id, String(body.role || ''), admin);
  const after = users.find((user) => user.id === ctx.params.id) || null;
  if (before && after && before.role !== after.role) {
    const changeText = after.role === 'admin' ? '管理员权限已开通' : '管理员权限已取消';
    await addUserNotice(after.id, {
      type: 'account',
      title: '账号权限已变更',
      body: `你的 FanAiri 账号：${changeText}`,
      reason,
    });
    if (after.email) {
      sendEmailInBackground(
        sendAccountChangeEmail({
          email: after.email,
          displayName: after.displayName,
          changes: [changeText],
          reason,
          operator: operatorLabel(admin),
        }),
      );
    }
  }
  sendJson(ctx.res, 200, { users });
});

router.post('/api/admin/users/:id/ban', async (ctx) => {
  const admin = requireAdmin(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const banned = Boolean(body.banned);
  const reason = banned ? cleanText(body.reason, 500, '封禁原因') : '';
  const before = findUserForEmail(ctx.params.id);
  const users = await setUserBanned(ctx.params.id, banned, admin, reason);
  const after = users.find((user) => user.id === ctx.params.id) || null;
  if (before && after && Boolean(before.banned) !== Boolean(after.banned)) {
    await addUserNotice(after.id, {
      type: 'moderation',
      title: after.banned ? '账号已被封禁' : '账号封禁已解除',
      body: after.banned
        ? '你的 FanAiri 账号已被管理员封禁'
        : '你的 FanAiri 账号封禁已解除，现在可以重新登录',
      reason: after.banned ? after.bannedReason || '' : '',
    });
    if (after.email) {
      sendEmailInBackground(
        sendAccountStatusEmail({
          email: after.email,
          displayName: after.displayName,
          title: after.banned ? 'FanAiri 账号已被封禁' : 'FanAiri 账号封禁已解除',
          lines: after.banned
            ? [
                '你的 FanAiri 账号已被管理员封禁',
                `封禁原因：${after.bannedReason || '未填写'}`,
                '封禁期间你无法登录或使用账号功能',
              ]
            : ['你的 FanAiri 账号封禁已解除，现在可以重新登录'],
          operator: operatorLabel(admin),
        }),
      );
    }
  }
  sendJson(ctx.res, 200, { users });
});

router.post('/api/admin/users/:id/badge', async (ctx) => {
  const admin = requireAdmin(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const reason = cleanText(body.reason, 500, '修改原因');
  const badge = String(body.badge || '');
  const value = Boolean(body.value);
  const before = findUserForEmail(ctx.params.id);
  const users = await setUserBadge(ctx.params.id, badge, value, admin);
  const after = users.find((user) => user.id === ctx.params.id) || null;
  if (before && after && Boolean(before[badge]) !== Boolean(after[badge])) {
    const label = badge === 'sponsor' ? '赞助者' : badge;
    const changeText = `${label}标识已${value ? '开通' : '取消'}`;
    await addUserNotice(after.id, {
      type: 'account',
      title: '账号徽章已变更',
      body: `你的 FanAiri 账号：${changeText}`,
      reason,
    });
    if (after.email) {
      sendEmailInBackground(
        sendAccountChangeEmail({
          email: after.email,
          displayName: after.displayName,
          changes: [changeText],
          reason,
          operator: operatorLabel(admin),
        }),
      );
    }
  }
  sendJson(ctx.res, 200, { users });
});

router.delete('/api/admin/users/:id', async (ctx) => {
  const body = await readJson(ctx.req, 4 * 1024);
  const reason = cleanText(body.reason, 500, '删除原因');
  const before = findUserForEmail(ctx.params.id);
  const owner = await requireOwnerPassword(ctx, body.password);
  const users = await deleteUser(ctx.params.id, owner);
  if (before?.email) {
    sendEmailInBackground(
      sendAccountStatusEmail({
        email: before.email,
        displayName: before.displayName,
        title: 'FanAiri 账号已被删除',
        lines: [
          '你的 FanAiri 账号已被站长删除，账号数据将无法恢复',
          `删除原因：${reason}`,
        ],
        operator: operatorLabel(owner),
      }),
    );
  }
  sendJson(ctx.res, 200, { users });
});

router.get('/api/admin/ai-config', async (ctx) => {
  requireAdmin(ctx);
  const [config, audit] = await Promise.all([getAiConfigForAdmin(), getAiAuditStatus()]);
  sendJson(ctx.res, 200, { ...config, audit });
});

router.post('/api/admin/ai-config', async (ctx) => {
  const body = await readJson(ctx.req, 8 * 1024);
  await requireOwnerPassword(ctx, body.password);
  const config = await saveAiConfig({
    enabled: Boolean(body.enabled),
    endpoint: body.endpoint,
    apiKey: body.apiKey,
    model: body.model,
    imageEnabled: Boolean(body.imageEnabled),
    imageEndpoint: body.imageEndpoint,
    imageApiKey: body.imageApiKey,
    imageModel: body.imageModel,
  });
  sendJson(ctx.res, 200, config);
});

router.post('/api/admin/ai-config/test', async (ctx) => {
  requireOwner(ctx);
  const verdict = await moderateText(
    '这是 FanAiri 后台发送的 AI 审核连通性测试文本：今天也要开心地支持爱莉！',
    '后台 AI 连通性测试',
  );
  sendJson(ctx.res, 200, { verdict });
});

router.get('/api/admin/works', async (ctx) => {
  requireAdmin(ctx);
  const rawStatus = ctx.url.searchParams.get('status');
  const status = ['all', 'pending', 'approved', 'rejected'].includes(rawStatus) ? rawStatus : 'all';
  const works = await listAdminWorks({ status });
  sendJson(ctx.res, 200, { works });
});

router.delete('/api/admin/works/:id', async (ctx) => {
  const user = requireAdmin(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const reason = cleanText(body.reason, 500, '删除原因');
  const work = await getWork(ctx.params.id, user);
  const result = await deleteWork(ctx.params.id, user);
  try {
    await removeWorkComments(ctx.params.id);
  } catch (error) {
    console.error('[work-comments] cleanup failed', error);
  }
  if (work.author?.id) {
    const title = work.title || '未命名作品';
    await addUserNotice(work.author.id, {
      type: 'moderation',
      title: '插画已被删除',
      body: `你的插画「${title}」已被管理员删除`,
      reason,
    });
    const owner = findUserForEmail(work.author.id);
    if (owner?.email) {
      sendEmailInBackground(
        sendContentDeletionEmail({
          email: owner.email,
          displayName: owner.displayName,
          kind: '插画',
          title,
          reason,
          operator: operatorLabel(user),
        }),
      );
    }
  }
  sendJson(ctx.res, 200, result);
});

router.get('/api/admin/reports', async (ctx) => {
  requireAdmin(ctx);
  const rawStatus = ctx.url.searchParams.get('status');
  const status = ['all', 'pending', 'resolved', 'dismissed'].includes(rawStatus)
    ? rawStatus
    : 'pending';
  const reports = await listReports({ status });
  sendJson(ctx.res, 200, { reports });
});

router.post('/api/admin/reports/:id', async (ctx) => {
  const user = requireAdmin(ctx);
  const body = await readJson(ctx.req, 8 * 1024);
  const action = String(body.action || '');
  const reasonInput = String(body.reason || '');
  if (!['ignore', 'delete', 'ban'].includes(action)) {
    throw new HttpError(400, '未知的举报处理操作', 'invalid_report_action');
  }
  const existing = (await listReports({ status: 'all' })).find(
    (item) => item.id === ctx.params.id,
  );
  if (!existing) throw new HttpError(404, '举报记录不存在', 'report_not_found');
  if (existing.status !== 'pending') {
    throw new HttpError(409, '这条举报已经处理过了', 'report_already_handled');
  }
  const kind = existing.targetType === 'work' ? '插画' : '帖子';
  const title =
    existing.targetTitle || (existing.targetType === 'work' ? '未命名作品' : '无标题帖子');
  let cleanReason = '';
  if (action === 'delete') {
    cleanReason = cleanText(reasonInput, 500, '删除原因');
    if (existing.targetType === 'work') {
      let deleted = true;
      try {
        await deleteWork(existing.targetId, user);
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) deleted = false;
        else throw error;
      }
      if (deleted) {
        try {
          await removeWorkComments(existing.targetId);
        } catch (error) {
          console.error('[work-comments] cleanup failed', error);
        }
      }
    } else {
      try {
        await deletePost(existing.targetId, user);
      } catch (error) {
        if (!(error instanceof HttpError && error.status === 404)) throw error;
      }
    }
  } else if (action === 'ban') {
    cleanReason = cleanText(reasonInput, 500, '封禁原因');
    if (!existing.targetAuthorId) {
      throw new HttpError(400, '举报记录缺少内容作者信息', 'missing_report_author');
    }
    await setUserBanned(existing.targetAuthorId, true, user, cleanReason);
  } else {
    cleanReason = cleanText(reasonInput, 500, '忽略说明', { required: false });
  }

  const report = await resolveReport(existing.id, {
    action,
    reason: cleanReason,
    actor: user,
  });
  const outcome = action === 'ignore' ? 'ignored' : action === 'delete' ? 'deleted' : 'banned';
  const operator = operatorLabel(user);
  const targetPath =
    existing.targetType === 'work'
      ? `/illustrations?work=${encodeURIComponent(existing.targetId)}`
      : `/posts?post=${encodeURIComponent(existing.targetId)}`;
  const reporterTitle =
    action === 'ignore'
      ? '举报已处理'
      : action === 'delete'
        ? '举报已处理：内容已删除'
        : '举报已处理：账号已封禁';
  const reporterBody =
    action === 'ignore'
      ? `你举报的${kind}「${title}」经核查未发现违规，举报已忽略`
      : action === 'delete'
        ? `你举报的${kind}「${title}」已被删除`
        : `你举报的${kind}「${title}」已处理，相关内容作者账号已被封禁`;
  await addUserNotice(existing.reporterId, {
    type: 'report',
    title: reporterTitle,
    body: reporterBody,
    reason: cleanReason || (action === 'ignore' ? '经核查未发现违规' : ''),
    url: action === 'ignore' ? targetPath : '',
  });
  const reporter = findUserForEmail(existing.reporterId);
  if (reporter?.email) {
    sendEmailInBackground(
      sendReportResultEmail({
        email: reporter.email,
        displayName: reporter.displayName,
        audience: 'reporter',
        outcome,
        targetKind: kind,
        targetTitle: title,
        reason: cleanReason,
        operator,
        url: absoluteCommunityUrl(targetPath),
      }),
    );
  }

  if (existing.targetAuthorId && action === 'delete') {
    await addUserNotice(existing.targetAuthorId, {
      type: 'moderation',
      title: `${kind}已被删除`,
      body: `你的${kind}「${title}」因违反社区规范已被删除`,
      reason: cleanReason,
    });
    const owner = findUserForEmail(existing.targetAuthorId);
    if (owner?.email) {
      sendEmailInBackground(
        sendReportResultEmail({
          email: owner.email,
          displayName: owner.displayName,
          audience: 'owner',
          outcome: 'deleted',
          targetKind: kind,
          targetTitle: title,
          reason: cleanReason,
          operator,
        }),
      );
    }
  }

  if (existing.targetAuthorId && action === 'ban') {
    await addUserNotice(existing.targetAuthorId, {
      type: 'moderation',
      title: '账号已被封禁',
      body: '你的 FanAiri 账号因相关举报已被封禁',
      reason: cleanReason,
    });
    const owner = findUserForEmail(existing.targetAuthorId);
    if (owner?.email) {
      sendEmailInBackground(
        sendAccountStatusEmail({
          email: owner.email,
          displayName: owner.displayName,
          title: 'FanAiri 账号已被封禁',
          lines: [
            '你的 FanAiri 账号因相关举报已被管理员封禁',
            `封禁原因：${cleanReason}`,
            '封禁期间你无法登录或使用账号功能',
          ],
          operator,
        }),
      );
    }
  }

  sendJson(ctx.res, 200, { report });
});

router.get('/api/admin/posts', async (ctx) => {
  const user = requireAdmin(ctx);
  const posts = await listAdminPosts({ query: ctx.url.searchParams.get('q') || '', viewer: user });
  sendJson(ctx.res, 200, { posts });
});

router.delete('/api/admin/posts/:id', async (ctx) => {
  const user = requireAdmin(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const reason = cleanText(body.reason, 500, '删除原因');
  const post = await getPost(ctx.params.id);
  const result = await deletePost(ctx.params.id, user);
  if (post.authorId) {
    const title = post.title || '无标题帖子';
    await addUserNotice(post.authorId, {
      type: 'moderation',
      title: '帖子已被删除',
      body: `你的帖子「${title}」已被管理员删除`,
      reason,
    });
    const owner = findUserForEmail(post.authorId);
    if (owner?.email) {
      sendEmailInBackground(
        sendContentDeletionEmail({
          email: owner.email,
          displayName: owner.displayName,
          kind: '帖子',
          title,
          reason,
          operator: operatorLabel(user),
        }),
      );
    }
  }
  sendJson(ctx.res, 200, result);
});

router.post('/api/admin/announcements', async (ctx) => {
  const user = requireAdmin(ctx);
  const body = await readJson(ctx.req, 32 * 1024);
  const announcement = await createAnnouncement({
    actor: user,
    title: body.title,
    body: body.body,
    pinned: Boolean(body.pinned),
  });
  sendJson(ctx.res, 201, { announcement });
});

router.post('/api/admin/announcements/image', async (ctx) => {
  requireAdmin(ctx);
  const body = await readJson(ctx.req, 12 * 1024 * 1024);
  const result = await saveAnnouncementImage(body.image);
  sendJson(ctx.res, 201, result);
});

router.post('/api/admin/announcements/:id', async (ctx) => {
  requireAdmin(ctx);
  const body = await readJson(ctx.req, 32 * 1024);
  const announcement = await updateAnnouncement(ctx.params.id, {
    title: body.title,
    body: body.body,
    pinned: Boolean(body.pinned),
  });
  sendJson(ctx.res, 200, { announcement });
});

router.delete('/api/admin/announcements/:id', async (ctx) => {
  requireAdmin(ctx);
  const result = await deleteAnnouncement(ctx.params.id);
  sendJson(ctx.res, 200, result);
});

router.post('/api/admin/announcements/:id/pin', async (ctx) => {
  requireAdmin(ctx);
  const body = await readJson(ctx.req, 4 * 1024);
  const announcement = Object.prototype.hasOwnProperty.call(body, 'pinned')
    ? await setAnnouncementPinned(ctx.params.id, Boolean(body.pinned))
    : await toggleAnnouncementPin(ctx.params.id);
  sendJson(ctx.res, 200, { announcement });
});

router.get('/api/admin/mails', async (ctx) => {
  requireAdmin(ctx);
  const [mails, cooldowns] = await Promise.all([listAdminMails(), getAdminCooldowns()]);
  sendJson(ctx.res, 200, { mails, cooldown: cooldowns.mail });
});

router.post('/api/admin/mails', async (ctx) => {
  const user = requireAdmin(ctx);
  const body = await readJson(ctx.req, 64 * 1024);
  const ids = Array.isArray(body.recipientIds)
    ? [...new Set(body.recipientIds.map((id) => String(id || '')).filter(Boolean))]
    : [];
  if (!ids.length) throw new HttpError(400, '请选择要发送的用户', 'no_recipients');
  const users = listAdminUsers();
  const selected = ids
    .map((id) => users.find((item) => item.id === id))
    .filter(Boolean);
  if (selected.some((item) => item.email && item.mailNotifications === false)) {
    throw new HttpError(
      400,
      '选中的用户中包含已关闭「接收邮件通知」的用户，请刷新后重试',
      'mail_notifications_disabled',
    );
  }
  const recipients = selected
    .filter((item) => item.email)
    .map((item) => ({
      id: item.id,
      username: item.username,
      displayName: item.displayName,
      email: item.email,
    }));
  if (!recipients.length) {
    throw new HttpError(400, '选中的用户都没有绑定邮箱', 'no_email_recipients');
  }
  const result = await withMailCooldown(() =>
    sendAdminMails({
      actor: user,
      operatorLabel: operatorLabel(user),
      subject: body.subject,
      body: body.body,
      recipients,
    }),
  );
  sendJson(ctx.res, 201, result);
});

router.get('/api/admin/chat', async (ctx) => {
  const user = requireAdmin(ctx);
  const messages = await listMessages({ limit: 500, viewer: user });
  sendJson(ctx.res, 200, { messages });
});

router.delete('/api/admin/chat/:id', async (ctx) => {
  const user = requireAdmin(ctx);
  const result = await deleteMessage(ctx.params.id, user);
  sendJson(ctx.res, 200, result);
});

const ASSET_EXT = new Set([
  ...IMAGE_EXT,
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.woff',
  '.woff2',
  '.ico',
  '.txt',
  '.map',
  '.skel',
]);

const ADMIN_DIR = path.join(ROOT, 'admin');
const ADMIN_PAGES = new Map([
  ['/admin', 'overview'],
  ['/admin/', 'overview'],
  ['/admin/index.html', 'overview'],
  ['/admin/overview', 'overview'],
  ['/admin/overview.html', 'overview'],
  ['/admin/images', 'reports'],
  ['/admin/images.html', 'reports'],
  ['/admin/reports', 'reports'],
  ['/admin/reports.html', 'reports'],
  ['/admin/illustrations', 'illustrations'],
  ['/admin/illustrations.html', 'illustrations'],
  ['/admin/posts', 'posts'],
  ['/admin/posts.html', 'posts'],
  ['/admin/chat', 'chat'],
  ['/admin/chat.html', 'chat'],
  ['/admin/users', 'users'],
  ['/admin/users.html', 'users'],
  ['/admin/announcements', 'announcements'],
  ['/admin/announcements.html', 'announcements'],
  ['/admin/mail', 'mail'],
  ['/admin/mail.html', 'mail'],
  ['/admin/ai', 'ai'],
  ['/admin/ai.html', 'ai'],
  ['/admin/logs', 'logs'],
  ['/admin/logs.html', 'logs'],
]);
// 生产后台只通过 admin.fanairi.top/<page> 访问，不再暴露 /admin 路径
const ADMIN_HOST_PAGES = new Map([
  ['/', 'overview'],
  ['/index.html', 'overview'],
  ['/overview', 'overview'],
  ['/overview.html', 'overview'],
  ['/images', 'reports'],
  ['/images.html', 'reports'],
  ['/reports', 'reports'],
  ['/reports.html', 'reports'],
  ['/illustrations', 'illustrations'],
  ['/illustrations.html', 'illustrations'],
  ['/posts', 'posts'],
  ['/posts.html', 'posts'],
  ['/chat', 'chat'],
  ['/chat.html', 'chat'],
  ['/users', 'users'],
  ['/users.html', 'users'],
  ['/announcements', 'announcements'],
  ['/announcements.html', 'announcements'],
  ['/mail', 'mail'],
  ['/mail.html', 'mail'],
  ['/ai', 'ai'],
  ['/ai.html', 'ai'],
  ['/logs', 'logs'],
  ['/logs.html', 'logs'],
]);

const CHIBI_ORIGIN = process.env.CHIBI_ORIGIN || 'https://chibi.fanairi.top';
const COMMUNITY_ORIGIN = process.env.COMMUNITY_ORIGIN || 'https://community.fanairi.top';
const MAIN_ORIGIN = process.env.MAIN_ORIGIN || 'https://airi.fanairi.top';
const NAV_ORIGIN = process.env.NAV_ORIGIN || 'https://fanairi.top';
const ACCOUNT_ORIGIN = process.env.ACCOUNT_ORIGIN || 'https://account.fanairi.top';
const DOCS_ORIGIN = process.env.DOCS_ORIGIN || 'https://docs.fanairi.top';
const PLAYGROUND_ORIGIN = process.env.PLAYGROUND_ORIGIN || 'https://playground.fanairi.top';
const SHARED_COOKIE_DOMAIN = process.env.SHARED_COOKIE_DOMAIN || '.fanairi.top';
const DOCS_PAGE_ROUTES = new Map([
  ['/privacy', 'docs/privacy.html'],
  ['/privacy/', 'docs/privacy.html'],
  ['/privacy.html', 'docs/privacy.html'],
  ['/docs/privacy', 'docs/privacy.html'],
  ['/docs/privacy.html', 'docs/privacy.html'],
  ['/terms', 'docs/terms.html'],
  ['/terms/', 'docs/terms.html'],
  ['/terms.html', 'docs/terms.html'],
  ['/docs/terms', 'docs/terms.html'],
  ['/docs/terms.html', 'docs/terms.html'],
  ['/community-guidelines', 'docs/community-guidelines.html'],
  ['/community-guidelines/', 'docs/community-guidelines.html'],
  ['/community-guidelines.html', 'docs/community-guidelines.html'],
  ['/docs/community-guidelines', 'docs/community-guidelines.html'],
  ['/docs/community-guidelines.html', 'docs/community-guidelines.html'],
  ['/copyright', 'docs/copyright.html'],
  ['/copyright/', 'docs/copyright.html'],
  ['/copyright.html', 'docs/copyright.html'],
  ['/docs/copyright', 'docs/copyright.html'],
  ['/docs/copyright.html', 'docs/copyright.html'],
  ['/minor-protection', 'docs/minor-protection.html'],
  ['/minor-protection/', 'docs/minor-protection.html'],
  ['/minor-protection.html', 'docs/minor-protection.html'],
  ['/docs/minor-protection', 'docs/minor-protection.html'],
  ['/docs/minor-protection.html', 'docs/minor-protection.html'],
]);
const WORLD_PAGE_ROUTES = new Map([
  ['/home', 'sekai/home.html'],
  ['/home/', 'sekai/home.html'],
  ['/home.html', 'sekai/home.html'],
  ['/mychibi', 'sekai/home.html'],
  ['/mychibi/', 'sekai/home.html'],
  ['/mychibi.html', 'sekai/home.html'],
]);
const ACCOUNT_PAGE_ROUTES = new Map([
  ['/login', 'account/login.html'],
  ['/login/', 'account/login.html'],
  ['/login.html', 'account/login.html'],
  ['/signup', 'account/signup.html'],
  ['/signup/', 'account/signup.html'],
  ['/signup.html', 'account/signup.html'],
  ['/recover', 'account/recover.html'],
  ['/recover/', 'account/recover.html'],
  ['/recover.html', 'account/recover.html'],
  ['/reset', 'account/recover.html'],
  ['/reset/', 'account/recover.html'],
  ['/reset.html', 'account/recover.html'],
  ['/account/recover', 'account/recover.html'],
  ['/account/recover/', 'account/recover.html'],
  ['/account/recover.html', 'account/recover.html'],
  ['/account/reset', 'account/recover.html'],
  ['/account/reset/', 'account/recover.html'],
  ['/account/reset.html', 'account/recover.html'],
  ['/account/login', 'account/login.html'],
  ['/account/login/', 'account/login.html'],
  ['/account/login.html', 'account/login.html'],
  ['/account/signup', 'account/signup.html'],
  ['/account/signup/', 'account/signup.html'],
  ['/account/signup.html', 'account/signup.html'],
]);
const PLAYGROUND_PAGE_ROUTES = new Map([
  ['/playground', { file: 'playground/index.html', canonical: '/' }],
  ['/playground/', { file: 'playground/index.html', canonical: '/' }],
  ['/playground/index.html', { file: 'playground/index.html', canonical: '/' }],
  ['/playground/rank', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/playground/rank/', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/playground/rank.html', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/playground/news', { file: 'playground/news.html', canonical: '/news' }],
  ['/playground/news/', { file: 'playground/news.html', canonical: '/news' }],
  ['/playground/news.html', { file: 'playground/news.html', canonical: '/news' }],
  ['/rank', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/rank/', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/rank.html', { file: 'playground/rank.html', canonical: '/rank' }],
  ['/chibijump', { file: 'playground/chibijump/index.html', canonical: '/chibijump' }],
  ['/chibijump/', { file: 'playground/chibijump/index.html', canonical: '/chibijump' }],
  ['/chibijump/index.html', { file: 'playground/chibijump/index.html', canonical: '/chibijump' }],
  ['/playground/chibijump', { file: 'playground/chibijump/index.html', canonical: '/chibijump' }],
  ['/playground/chibijump/', { file: 'playground/chibijump/index.html', canonical: '/chibijump' }],
  ['/flappychibi', { file: 'playground/flappychibi/index.html', canonical: '/flappychibi' }],
  ['/flappychibi/', { file: 'playground/flappychibi/index.html', canonical: '/flappychibi' }],
  ['/flappychibi/index.html', { file: 'playground/flappychibi/index.html', canonical: '/flappychibi' }],
  ['/playground/flappychibi', { file: 'playground/flappychibi/index.html', canonical: '/flappychibi' }],
  ['/playground/flappychibi/', { file: 'playground/flappychibi/index.html', canonical: '/flappychibi' }],
  ['/chibidino', { file: 'playground/chibidino/index.html', canonical: '/chibidino' }],
  ['/chibidino/', { file: 'playground/chibidino/index.html', canonical: '/chibidino' }],
  ['/chibidino/index.html', { file: 'playground/chibidino/index.html', canonical: '/chibidino' }],
  ['/playground/chibidino', { file: 'playground/chibidino/index.html', canonical: '/chibidino' }],
  ['/playground/chibidino/', { file: 'playground/chibidino/index.html', canonical: '/chibidino' }],
  ['/chibitower', { file: 'playground/chibitower/index.html', canonical: '/chibitower' }],
  ['/chibitower/', { file: 'playground/chibitower/index.html', canonical: '/chibitower' }],
  ['/chibitower/index.html', { file: 'playground/chibitower/index.html', canonical: '/chibitower' }],
  ['/playground/chibitower', { file: 'playground/chibitower/index.html', canonical: '/chibitower' }],
  ['/playground/chibitower/', { file: 'playground/chibitower/index.html', canonical: '/chibitower' }],
]);
const COMMUNITY_PAGE_ROUTES = new Map([
  ['/community', 'community/illustrations.html'],
  ['/community/', 'community/illustrations.html'],
  ['/community/nav', 'community/nav.html'],
  ['/community/nav/', 'community/nav.html'],
  ['/community/nav.html', 'community/nav.html'],
  ['/community/illustrations', 'community/illustrations.html'],
  ['/community/illustrations.html', 'community/illustrations.html'],
  ['/community/posts', 'community/posts.html'],
  ['/community/posts.html', 'community/posts.html'],
  ['/community/forum', 'community/forum.html'],
  ['/community/forum.html', 'community/forum.html'],
  ['/community/news', 'community/news.html'],
  ['/community/news.html', 'community/news.html'],
  ['/community/my-works', 'community/my-works.html'],
  ['/community/my-works.html', 'community/my-works.html'],
  ['/community/my-likes', 'community/my-likes.html'],
  ['/community/my-likes/', 'community/my-likes.html'],
  ['/community/my-likes.html', 'community/my-likes.html'],
  ['/community/messages', 'community/messages.html'],
  ['/community/messages.html', 'community/messages.html'],
  ['/illustrations', 'community/illustrations.html'],
  ['/illustrations.html', 'community/illustrations.html'],
  ['/posts', 'community/posts.html'],
  ['/posts.html', 'community/posts.html'],
  ['/forum', 'community/forum.html'],
  ['/forum.html', 'community/forum.html'],
  ['/news', 'community/news.html'],
  ['/news.html', 'community/news.html'],
  ['/my-works', 'community/my-works.html'],
  ['/my-works.html', 'community/my-works.html'],
  ['/my-likes', 'community/my-likes.html'],
  ['/my-likes/', 'community/my-likes.html'],
  ['/my-likes.html', 'community/my-likes.html'],
  ['/messages', 'community/messages.html'],
  ['/messages.html', 'community/messages.html'],
]);
const LEGACY_COMMUNITY_PATHS = new Map([
  ['/illustrations', '/illustrations'],
  ['/illustrations.html', '/illustrations'],
  ['/posts', '/posts'],
  ['/posts.html', '/posts'],
  ['/forum', '/forum'],
  ['/forum.html', '/forum'],
  ['/my-works', '/my-works'],
  ['/my-works.html', '/my-works'],
  ['/my-likes', '/my-likes'],
  ['/my-likes.html', '/my-likes'],
  ['/messages', '/messages'],
  ['/messages.html', '/messages'],
  ['/community/nav', '/'],
  ['/community/nav/', '/'],
  ['/community/nav.html', '/'],
  ['/community/my-likes', '/my-likes'],
  ['/community/my-likes/', '/my-likes'],
  ['/community/my-likes.html', '/my-likes'],
]);
const LEGACY_WORLD_PATHS = new Set([
  '/sekai',
  '/sekai/',
  '/sekai/home',
  '/sekai/home/',
  '/sekai/home.html',
]);
const LEGACY_CHIBI_PATHS = new Set(['/chibi', '/chibi/', '/chibi.html']);

function worldPathFor(pathname) {
  return pathname.startsWith('/mychibi') ? '/mychibi' : '/home';
}

function requestHostname(req) {
  return String(req.headers.host || '').split(':')[0].toLowerCase();
}

function isSiteAuthHost(hostname) {
  return (
    hostname === 'fanairi.top' ||
    hostname === 'www.fanairi.top' ||
    hostname === 'airi.fanairi.top' ||
    hostname === 'community.fanairi.top' ||
    hostname === 'chibi.fanairi.top' ||
    hostname === 'playground.fanairi.top' ||
    hostname === 'account.fanairi.top'
  );
}

function sharedCookieDomain(req) {
  return isSiteAuthHost(requestHostname(req)) ? SHARED_COOKIE_DOMAIN : '';
}

function readSessionToken(req) {
  const cookies = parseCookies(req);
  const hostname = requestHostname(req);
  if (hostname.startsWith('admin.')) return cookies[SESSION_COOKIE] || '';
  if (isSiteAuthHost(hostname)) return cookies[SITE_SESSION_COOKIE] || cookies[SESSION_COOKIE] || '';
  return cookies[SESSION_COOKIE] || '';
}

function setSessionCookie(res, req, token) {
  setCookie(res, SESSION_COOKIE, token, { maxAge: SESSION_TTL_MS / 1000 });
  const domain = sharedCookieDomain(req);
  if (domain) {
    setCookie(res, SITE_SESSION_COOKIE, token, {
      maxAge: SESSION_TTL_MS / 1000,
      domain,
    });
  }
}

function clearSessionCookie(res, req) {
  clearCookie(res, SESSION_COOKIE);
  const domain = sharedCookieDomain(req);
  if (domain) clearCookie(res, SITE_SESSION_COOKIE, { domain });
}

const PAGE_ROUTES = new Map([
  ['/trivia', 'trivia.html'],
  ['/trivia.html', 'trivia.html'],
  ['/cards', 'cards.html'],
  ['/cards.html', 'cards.html'],
  ['/music', 'music.html'],
  ['/music.html', 'music.html'],
  ['/news', 'news.html'],
  ['/news.html', 'news.html'],
  ['/activities', 'activities.html'],
  ['/activities.html', 'activities.html'],
  ['/comic', 'comic.html'],
  ['/comic.html', 'comic.html'],
  ['/friends', 'friends.html'],
  ['/friends.html', 'friends.html'],
  ['/nav', 'nav.html'],
  ['/nav.html', 'nav.html'],
  ['/sekai', 'sekai/home.html'],
  ['/sekai/', 'sekai/home.html'],
  ['/sekai/home', 'sekai/home.html'],
  ['/sekai/home.html', 'sekai/home.html'],
  ['/docs', 'docs/privacy.html'],
  ['/docs/', 'docs/privacy.html'],
  ['/docs/index.html', 'docs/privacy.html'],
  ['/docs/privacy', 'docs/privacy.html'],
  ['/privacy', 'docs/privacy.html'],
  ['/docs/terms', 'docs/terms.html'],
  ['/terms', 'docs/terms.html'],
  ['/docs/community-guidelines', 'docs/community-guidelines.html'],
  ['/community-guidelines', 'docs/community-guidelines.html'],
  ['/docs/copyright', 'docs/copyright.html'],
  ['/copyright', 'docs/copyright.html'],
  ['/docs/minor-protection', 'docs/minor-protection.html'],
  ['/minor-protection', 'docs/minor-protection.html'],
]);

const STATIC_MOUNTS = [
  { prefix: '/assets/', base: path.join(ROOT, 'assets'), allowed: ASSET_EXT, cache: 'no-cache' },
  {
    prefix: '/account/',
    base: path.join(ROOT, 'account'),
    allowed: new Set([...ASSET_EXT]),
    cache: 'no-cache',
  },
  {
    prefix: '/community/',
    base: path.join(ROOT, 'community'),
    allowed: ASSET_EXT,
    cache: 'no-cache',
  },
  {
    prefix: '/playground/',
    base: path.join(ROOT, 'playground'),
    allowed: ASSET_EXT,
    cache: 'no-cache',
  },
  {
    prefix: '/admin/res/',
    base: RES_DIR,
    allowed: new Set([...IMAGE_EXT, ...AUDIO_EXT, ...VIDEO_EXT, '.pdf', '.zip', '.ttf', '.otf']),
    cache: 'public, max-age=60',
  },
  {
    prefix: '/admin/user-avatar/',
    base: AVATARS_DIR,
    allowed: IMAGE_EXT,
    cache: 'public, max-age=300',
  },
  {
    prefix: '/admin/user-art/',
    base: ILLUS_DIR,
    allowed: IMAGE_EXT,
    cache: 'public, max-age=300',
  },
  {
    prefix: '/admin/post-image/',
    base: POST_IMG_DIR,
    allowed: new Set([...IMAGE_EXT]),
    cache: 'public, max-age=86400',
  },
  {
    prefix: '/admin/announcement-img/',
    base: ANNOUNCEMENT_IMG_DIR,
    allowed: new Set([...IMAGE_EXT]),
    cache: 'public, max-age=86400',
  },
  {
    prefix: '/admin/cover-art/',
    base: COVERS_DIR,
    allowed: IMAGE_EXT,
    cache: 'public, max-age=86400',
  },
  {
    prefix: '/docs/',
    base: path.join(ROOT, 'docs'),
    allowed: new Set([...ASSET_EXT, '.md', '.txt']),
    cache: 'no-cache',
  },
  {
    prefix: '/sekai/',
    base: path.join(ROOT, 'sekai'),
    allowed: new Set([...ASSET_EXT, '.json', '.skel', '.txt']),
    cache: 'public, max-age=300',
  },
  { prefix: '/admin/', base: ADMIN_DIR, allowed: ASSET_EXT, cache: 'no-cache' },
  {
    prefix: '/announcement-img/',
    base: ANNOUNCEMENT_IMG_DIR,
    allowed: new Set([...IMAGE_EXT]),
    cache: 'public, max-age=86400',
  },
  {
    prefix: '/post-image/',
    base: POST_IMG_DIR,
    allowed: new Set([...IMAGE_EXT]),
    cache: 'public, max-age=86400',
  },
  {
    prefix: '/res/',
    base: RES_DIR,
    allowed: new Set([...IMAGE_EXT, ...AUDIO_EXT, ...VIDEO_EXT, '.pdf', '.zip', '.ttf', '.otf']),
    cache: 'public, max-age=60',
  },
  { prefix: '/cover-art/', base: COVERS_DIR, allowed: IMAGE_EXT, cache: 'public, max-age=86400' },
  { prefix: '/user-avatar/', base: AVATARS_DIR, allowed: IMAGE_EXT, cache: 'public, max-age=300' },
  { prefix: '/user-art/', base: ILLUS_DIR, allowed: IMAGE_EXT, cache: 'public, max-age=300' },
];

async function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const host = String(req.headers.host || '');
  const hostname = host.split(':')[0].toLowerCase();
  const localHost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost');
  const navHost = hostname === 'fanairi.top' || hostname === 'www.fanairi.top';
  const mainHost = hostname === 'airi.fanairi.top' || localHost;
  const communityHost = hostname === 'community.fanairi.top';
  const chibiHost = hostname === 'chibi.fanairi.top';
  const accountHost = hostname === 'account.fanairi.top';
  const docsHost = hostname === 'docs.fanairi.top';
  const playgroundHost = hostname === 'playground.fanairi.top';
  const searchSuffix = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const worldFile = WORLD_PAGE_ROUTES.get(pathname);
  const communityFile = COMMUNITY_PAGE_ROUTES.get(pathname);
  const accountFile = ACCOUNT_PAGE_ROUTES.get(pathname);
  const playgroundPage = PLAYGROUND_PAGE_ROUTES.get(pathname);

  const redirect = (location) => {
    res.writeHead(302, { Location: location });
    res.end();
    return true;
  };

  const docsCanonicalPath = (value) => {
    if (value === '/docs' || value === '/docs/' || value === '/docs/index.html') return '/privacy';
    const file = DOCS_PAGE_ROUTES.get(value);
    if (!file) return '';
    return `/${path.basename(file, '.html')}`;
  };

  // 静态资源优先匹配；没有扩展名的页面路径留给下面的页面路由
  if ((hostname === 'airi.fanairi.top' || navHost) && (worldFile || LEGACY_WORLD_PATHS.has(pathname))) {
    return redirect(`${CHIBI_ORIGIN}${worldPathFor(pathname)}`);
  }
  if (localHost && LEGACY_WORLD_PATHS.has(pathname)) {
    return redirect(worldPathFor(pathname));
  }

  for (const mount of STATIC_MOUNTS) {
    if (!pathname.startsWith(mount.prefix)) continue;
    const relative = pathname.slice(mount.prefix.length);
    const target = safeResolve(mount.base, relative);
    if (!target || !mount.allowed.has(extOf(target))) continue;
    const contentType =
      mount.prefix === '/res/' && relative.startsWith('videos/')
        ? VIDEO_MIME[extOf(target)]
        : undefined;
    await serveFile(req, res, target, { cacheControl: mount.cache, contentType });
    return true;
  }

  if (pathname === '/footer.html') {
    await serveFile(req, res, path.join(ROOT, 'footer.html'));
    return true;
  }

  if (pathname === '/favicon.ico') {
    await serveFile(req, res, path.join(ROOT, 'assets/img/icon.svg'), {
      cacheControl: 'public, max-age=86400',
      contentType: 'image/svg+xml',
    });
    return true;
  }

  if (docsHost) {
    if (pathname === '/' || pathname === '/docs' || pathname === '/docs/' || pathname === '/index.html') {
      return redirect('/privacy');
    }
    if (pathname === '/nav' || pathname === '/nav/') return redirect(`${NAV_ORIGIN}/`);
    if (pathname === '/api' || pathname.startsWith('/api/')) return false;
    if (pathname.startsWith('/docs/')) {
      const canonical = docsCanonicalPath(pathname);
      if (canonical) return redirect(canonical);
    }
    const docsFile = DOCS_PAGE_ROUTES.get(pathname);
    if (docsFile) {
      await serveFile(req, res, path.join(ROOT, docsFile));
      return true;
    }
    return false;
  }

  const accountPath =
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname === '/login' ||
    pathname === '/login/' ||
    pathname === '/login.html' ||
    pathname === '/signup' ||
    pathname === '/signup/' ||
    pathname === '/signup.html' ||
    pathname === '/recover' ||
    pathname === '/recover/' ||
    pathname === '/recover.html' ||
    pathname === '/reset' ||
    pathname === '/reset/' ||
    pathname === '/reset.html';

  if (accountHost) {
    if (pathname === '/' || pathname === '/index.html') return redirect('/account/login');
    if (pathname === '/account' || pathname === '/account/') return redirect('/account/login');
    if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin/')) {
      res.writeHead(404);
      res.end();
      return true;
    }
    if (pathname.startsWith('/docs/') || pathname === '/docs') {
      return redirect(`${DOCS_ORIGIN}${docsCanonicalPath(pathname) || '/privacy'}`);
    }
    if (accountFile) {
      await serveFile(req, res, path.join(ROOT, accountFile));
      return true;
    }
    if (pathname.startsWith('/account/')) {
      await serveFile(req, res, path.join(ROOT, 'account/profile.html'));
      return true;
    }
    if (pathname === '/nav') return redirect(`${NAV_ORIGIN}/`);
    if (pathname === '/api' || pathname.startsWith('/api/')) return false;
    return false;
  }

  if (accountPath) {
    if (localHost) {
      if (pathname === '/account' || pathname === '/account/') return redirect('/account/login');
      if (accountFile) {
        await serveFile(req, res, path.join(ROOT, accountFile));
        return true;
      }
      if (pathname.startsWith('/account/')) {
        await serveFile(req, res, path.join(ROOT, 'account/profile.html'));
        return true;
      }
    }
    return redirect(`${ACCOUNT_ORIGIN}${pathname}${searchSuffix}`);
  }

  if (hostname === 'www.fanairi.top' && pathname === '/') {
    return redirect(`${NAV_ORIGIN}/`);
  }

  if (playgroundHost) {
    if (pathname === '/' || pathname === '/index.html') {
      await serveFile(req, res, path.join(ROOT, 'playground/index.html'));
      return true;
    }
    if (
      pathname === '/playground' ||
      pathname === '/playground/' ||
      pathname === '/playground/index.html'
    ) {
      return redirect('/');
    }
    if (pathname === '/news' || pathname === '/news/' || pathname === '/news.html') {
      await serveFile(req, res, path.join(ROOT, 'playground/news.html'));
      return true;
    }
    if (
      pathname === '/playground/news' ||
      pathname === '/playground/news/' ||
      pathname === '/playground/news.html'
    ) {
      return redirect('/news');
    }
    if (playgroundPage) {
      await serveFile(req, res, path.join(ROOT, playgroundPage.file));
      return true;
    }
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return redirect(`${DOCS_ORIGIN}${docsCanonicalPath(pathname) || '/privacy'}`);
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) return false;
    return false;
  }

  if (communityHost) {
    if (pathname === '/' || pathname === '/index.html') {
      await serveFile(req, res, path.join(ROOT, 'community/nav.html'));
      return true;
    }
    if (
      pathname === '/community/nav' ||
      pathname === '/community/nav/' ||
      pathname === '/community/nav.html' ||
      pathname === '/nav' ||
      pathname === '/nav/' ||
      pathname === '/nav.html'
    ) {
      return redirect('/');
    }
    if (communityFile) {
      await serveFile(req, res, path.join(ROOT, communityFile));
      return true;
    }
    if (pathname === '/community' || pathname === '/community/') return redirect('/');
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return redirect(`${DOCS_ORIGIN}${docsCanonicalPath(pathname) || '/privacy'}`);
    }
    return false;
  }

  if (navHost) {
    // 导航域名的 API 请求交给后续 Router 处理，不进行页面域名跳转
    if (pathname.startsWith('/api/')) return false;

    if (pathname === '/' || pathname === '/index.html' || pathname === '/nav' || pathname === '/nav.html') {
      await serveFile(req, res, path.join(ROOT, 'nav.html'));
      return true;
    }
    if (LEGACY_COMMUNITY_PATHS.has(pathname)) {
      return redirect(`${COMMUNITY_ORIGIN}${LEGACY_COMMUNITY_PATHS.get(pathname)}${searchSuffix}`);
    }
    if (LEGACY_CHIBI_PATHS.has(pathname)) {
      return redirect(`${CHIBI_ORIGIN}/mychibi`);
    }
    if (LEGACY_WORLD_PATHS.has(pathname) || worldFile) {
      return redirect(`${CHIBI_ORIGIN}${worldPathFor(pathname)}`);
    }
    if (playgroundPage) {
      return redirect(`${PLAYGROUND_ORIGIN}${playgroundPage.canonical}`);
    }
    return redirect(`${MAIN_ORIGIN}${pathname}${searchSuffix}`);
  }

  if (chibiHost) {
    if (pathname === '/' || pathname === '/index.html') return redirect('/home');
    if (LEGACY_COMMUNITY_PATHS.has(pathname)) {
      return redirect(`${COMMUNITY_ORIGIN}${LEGACY_COMMUNITY_PATHS.get(pathname)}${searchSuffix}`);
    }
    if (pathname === '/news' || pathname === '/news/' || pathname === '/news.html') {
      await serveFile(req, res, path.join(ROOT, 'sekai/news.html'));
      return true;
    }
    if (worldFile) {
      await serveFile(req, res, path.join(ROOT, worldFile));
      return true;
    }
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return redirect(`${DOCS_ORIGIN}${docsCanonicalPath(pathname) || '/privacy'}`);
    }
    return false;
  }

  if (localHost && pathname.startsWith('/community') && communityFile) {
    await serveFile(req, res, path.join(ROOT, communityFile));
    return true;
  }

  if (mainHost) {
    if (!localHost) {
      const docsTarget = docsCanonicalPath(pathname);
      if (docsTarget) return redirect(`${DOCS_ORIGIN}${docsTarget}${searchSuffix}`);
    }
    if (playgroundPage) {
      if (localHost) {
        await serveFile(req, res, path.join(ROOT, playgroundPage.file));
        return true;
      }
      return redirect(`${PLAYGROUND_ORIGIN}${playgroundPage.canonical}`);
    }
    if (LEGACY_COMMUNITY_PATHS.has(pathname)) {
      const target = LEGACY_COMMUNITY_PATHS.get(pathname);
      return redirect(
        localHost
          ? `/community${target}${searchSuffix}`
          : `${COMMUNITY_ORIGIN}${target}${searchSuffix}`,
      );
    }
    if (LEGACY_CHIBI_PATHS.has(pathname)) {
      return redirect(localHost ? '/mychibi' : `${CHIBI_ORIGIN}/mychibi`);
    }
    if (worldFile) {
      if (localHost) {
        await serveFile(req, res, path.join(ROOT, worldFile));
        return true;
      }
      return redirect(`${CHIBI_ORIGIN}${worldPathFor(pathname)}`);
    }
    if (LEGACY_WORLD_PATHS.has(pathname)) {
      return redirect(localHost ? worldPathFor(pathname) : `${CHIBI_ORIGIN}${worldPathFor(pathname)}`);
    }
    if (pathname === '/sekai/news' || pathname === '/sekai/news/') {
      await serveFile(req, res, path.join(ROOT, 'sekai/news.html'));
      return true;
    }
    if (pathname === '/nav' || pathname === '/nav.html') {
      await serveFile(req, res, path.join(ROOT, 'nav.html'));
      return true;
    }
    if (pathname === '/') {
      await serveFile(req, res, path.join(ROOT, 'index.html'));
      return true;
    }
    const detailPageMatch = /^\/(cards|activities)\/([^/]+)\/?$/.exec(pathname);
    if (detailPageMatch) {
      await serveFile(req, res, path.join(ROOT, `${detailPageMatch[1]}.html`));
      return true;
    }
    const pageFile = PAGE_ROUTES.get(pathname) || DOCS_PAGE_ROUTES.get(pathname);
    if (pageFile) {
      await serveFile(req, res, path.join(ROOT, pageFile));
      return true;
    }
    return false;
  }

  return false;
}

function isLocalHostname(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  );
}

async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const hostname = requestHostname(req);
  const localHostname = isLocalHostname(hostname);
  const adminHost = hostname === 'admin.fanairi.top';

  if (hostname === 'account.fanairi.top' && pathname.startsWith('/admin')) {
    throw new HttpError(404, '页面不存在', 'not_found');
  }
  if (hostname === 'docs.fanairi.top' && pathname.startsWith('/admin')) {
    throw new HttpError(404, '页面不存在', 'not_found');
  }
  if (adminHost) {
    if (pathname.startsWith('/admin/') && ADMIN_PAGES.has(pathname)) {
      res.writeHead(302, { Location: pathname.replace(/^\/admin/, '') || '/overview' });
      res.end();
      return;
    }
    if (pathname === '/admin') {
      res.writeHead(302, { Location: '/overview' });
      res.end();
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(302, { Location: '/overview' });
      res.end();
      return;
    }
  }

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    recordVisit({ ip: getClientIp(req), userAgent: req.headers['user-agent'] || '' });
  }

  let adminView = null;
  if (adminHost) {
    const clean = pathname.replace(/\/+$/, '') || '/';
    adminView = ADMIN_HOST_PAGES.get(clean) || null;
  } else if (localHostname) {
    adminView = ADMIN_PAGES.get(pathname) || null;
  } else if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    // 生产环境移除各站点下的 /admin 入口
    throw new HttpError(404, '页面不存在', 'not_found');
  }
  if (adminView && (req.method === 'GET' || req.method === 'HEAD')) {
    const token = readSessionToken(req);
    const user = getSessionUserByToken(token);
    sendHtml(
      res,
      200,
      renderAdminPage(adminView, {
        authenticated: isAdmin(user),
        user,
        base: adminHost ? '' : '/admin',
      }),
      'no-store',
      req.method === 'HEAD',
    );
    return;
  }

  if (await handleStatic(req, res, pathname)) return;
  if (!pathname.startsWith('/api/')) throw new HttpError(404, '页面不存在', 'not_found');

  const matched = router.match(req.method, pathname);
  if (!matched) throw new HttpError(404, '接口不存在', 'not_found');

  const token = readSessionToken(req);
  const user = getSessionUserByToken(token);

  await matched.handler({ req, res, url, params: matched.params, token, user });
}

function shouldSkipRequestLog(pathname) {
  return pathname === '/api/admin/logs';
}

function logRequest(req, res, startedAt) {
  let pathname = '';
  try {
    pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
  } catch {
    return;
  }
  if (!pathname.startsWith('/api/') || shouldSkipRequestLog(pathname)) return;
  const status = Number(res.statusCode) || 500;
  const isRead = req.method === 'GET' || req.method === 'HEAD';
  if (isRead && status < 400) return;
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
  recordLog(
    level,
    `${req.method || 'GET'} ${pathname} → ${status} · ${Math.max(0, Date.now() - startedAt)}ms`,
  );
}

const server = http.createServer((req, res) => {
  const startedAt = Date.now();
  handleRequest(req, res)
    .then(() => logRequest(req, res, startedAt))
    .catch((error) => {
      sendError(res, error);
      logRequest(req, res, startedAt);
    });
});

server.on('clientError', (error, socket) => {
  if (!socket.writable) return;
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.requestTimeout = 60 * 1000;
server.headersTimeout = 65 * 1000;

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n收到 ${signal}，正在保存会话与统计数据…`);
  recordLog('info', `收到 ${signal}，服务正在关闭，正在保存运行日志`);
  finalizeRuntimeLogsSync();
  finalizeAiUsageLogSync();
  server.close();
  try {
    await Promise.all([
      flushAuth(),
      flushMetrics(),
      flushSystemHistory(),
    ]);
  } catch (error) {
    console.error('[shutdown]', error);
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('exit', () => {
  finalizeRuntimeLogsSync();
  finalizeAiUsageLogSync();
});
process.on('unhandledRejection', (reason) => console.error('[unhandled]', reason));

async function main() {
  await ensureDirs();
  await initRuntimeLogs();
  initAiSessionAudit();
  installConsoleCapture();
  await initAuth();
  await initMetrics();
  await initSystemHistory();
  await getLibrary();
  server.listen(PORT, HOST, () => {
    console.log('爱莉！');
  });
}

main().catch((error) => {
  console.error('[startup]', error);
  process.exit(1);
});


