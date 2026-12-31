import crypto from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  USR_DIR,
  USERS_DIR,
  AVATARS_DIR,
  SESSIONS_FILE,
  readJson,
  writeJsonAtomic,
  writeBufferAtomic,
  listFiles,
  newId,
  isoNow,
  withLock,
  cleanText,
  ensureDirs,
  removeIfExists,
} from './store.mjs';
import { HttpError } from './http.mjs';
import { ADMIN_SEED } from './admin-seed.mjs';
import { normalizeEmail } from './email.mjs';
import { withIdentityChangeCooldown } from './admin-cooldown.mjs';

const scryptAsync = promisify(crypto.scrypt);
const AVATAR_DATA_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;
const AVATAR_MAX_BYTES = 8 * 1024 * 1024;
const AVATAR_EXT = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' };
const IDENTITY_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = 'fa_session';
export const SITE_SESSION_COOKIE = 'fa_site_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ONLINE_TTL_MS = 5 * 60 * 1000;
export const AVATAR_COLORS = ['#FFAACC', '#33CCBB', '#88DD44', '#FFCCAA', '#99CCFF', '#99EEDD'];

const usersById = new Map();
const idsByUsername = new Map();
const userIdsByEmail = new Map();
const retiredUsernames = new Set();
const RETIRED_USERNAMES_FILE = path.join(USR_DIR, 'retired-usernames.json');

async function loadRetiredUsernames() {
  const raw = await readJson(RETIRED_USERNAMES_FILE, []);
  retiredUsernames.clear();
  if (!Array.isArray(raw)) return;
  raw.forEach((name) => {
    const key = String(name || '').trim().toLowerCase();
    if (key) retiredUsernames.add(key);
  });
}

async function retireUsername(username) {
  const key = String(username || '').trim().toLowerCase();
  if (!key) return;
  await withLock('retired-usernames', async () => {
    if (retiredUsernames.has(key)) return;
    retiredUsernames.add(key);
    await writeJsonAtomic(RETIRED_USERNAMES_FILE, [...retiredUsernames].sort());
  });
}

function emailKey(value) {
  if (!value) return '';
  try {
    return normalizeEmail(value);
  } catch {
    return '';
  }
}

/** 根据现有账号重建邮箱索引，避免历史重复邮箱删除一个后误释放邮箱占用 */
function buildEmailIndex() {
  userIdsByEmail.clear();
  for (const user of usersById.values()) {
    const key = emailKey(user.email);
    if (key) userIdsByEmail.set(key, user.id);
  }
}

/** 查找邮箱所属账号，直接遍历账号确保任何历史重复邮箱都不会被漏检 */
function findEmailOwnerId(email, excludeUserId = '') {
  const target = normalizeEmail(email);
  for (const user of usersById.values()) {
    if (excludeUserId && user.id === excludeUserId) continue;
    if (emailKey(user.email) === target) return user.id;
  }
  return '';
}
/** key 是会话令牌的 SHA-256，value 为 { userId, createdAt, lastSeenAt, expiresAt } */
let sessions = new Map();
let initialized = false;
let saveTimer = null;
let cleanupTimer = null;

const rateBuckets = new Map();

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function pickAvatarColor(seed) {
  const digest = crypto.createHash('sha1').update(String(seed)).digest();
  return AVATAR_COLORS[digest[0] % AVATAR_COLORS.length];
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

async function ensureSeedAdmin() {
  const key = ADMIN_SEED.username.toLowerCase();
  const existingId = idsByUsername.get(key);
  if (existingId) {
    const user = usersById.get(existingId);
    if (!user) return null;
    let changed = false;
    if (user.role !== 'admin') {
      user.role = 'admin';
      changed = true;
    }
    if (user.displayName !== ADMIN_SEED.displayName) {
      user.displayName = ADMIN_SEED.displayName;
      changed = true;
    }
    if (
      !user.password ||
      user.password.algo !== ADMIN_SEED.password.algo ||
      user.password.salt !== ADMIN_SEED.password.salt ||
      user.password.hash !== ADMIN_SEED.password.hash
    ) {
      user.password = ADMIN_SEED.password;
      changed = true;
    }
    if (changed) {
      await withLock(`user:${user.id}`, () =>
        writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
      );
    }
    return user;
  }

  const user = {
    id: newId('u'),
    username: ADMIN_SEED.username,
    displayName: ADMIN_SEED.displayName,
    password: ADMIN_SEED.password,
    role: 'admin',
    avatarColor: pickAvatarColor(key),
    bio: '',
    mailNotifications: true,
    createdAt: isoNow(),
    lastLoginAt: isoNow(),
  };
  await withLock('users', async () => {
    if (idsByUsername.has(key)) return;
    await writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user);
    usersById.set(user.id, user);
    idsByUsername.set(key, user.id);
  });
  return user;
}

export async function initAuth() {
  if (initialized) return;
  await ensureDirs();
  await loadRetiredUsernames();
  const files = await listFiles(USERS_DIR, (name) => name.endsWith('.json') && !name.startsWith('.'));
  for (const file of files) {
    const record = await readJson(path.join(USERS_DIR, file), null);
    if (!record || typeof record.id !== 'string' || typeof record.username !== 'string') continue;
    usersById.set(record.id, record);
    idsByUsername.set(record.username.toLowerCase(), record.id);
  }
  buildEmailIndex();

  const stored = await readJson(SESSIONS_FILE, {});
  if (stored && typeof stored === 'object') {
    const now = Date.now();
    for (const [key, session] of Object.entries(stored)) {
      if (!session || typeof session !== 'object') continue;
      if (!usersById.has(session.userId)) continue;
      if (!session.expiresAt || Date.parse(session.expiresAt) < now) continue;
      sessions.set(key, session);
    }
  }
  await ensureSeedAdmin();
  initialized = true;

  cleanupTimer = setInterval(() => {
    pruneSessions();
    pruneRateBuckets();
  }, 10 * 60 * 1000);
  cleanupTimer.unref?.();
}

export async function flushAuth() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await persistSessions();
}

function schedulePersist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistSessions().catch((error) => console.error('[sessions]', error));
  }, 250);
  saveTimer.unref?.();
}

async function persistSessions() {
  const data = Object.fromEntries(sessions.entries());
  await withLock('sessions', () => writeJsonAtomic(SESSIONS_FILE, data));
}

function pruneSessions() {
  const now = Date.now();
  let changed = false;
  for (const [key, session] of sessions.entries()) {
    if (Date.parse(session.expiresAt) < now) {
      sessions.delete(key);
      changed = true;
    }
  }
  if (changed) schedulePersist();
}

export function pruneRateBuckets() {
  const now = Date.now();
  for (const [key, stamps] of rateBuckets.entries()) {
    const alive = stamps.filter((stamp) => now - stamp < 60 * 60 * 1000);
    if (alive.length) rateBuckets.set(key, alive);
    else rateBuckets.delete(key);
  }
}


export function consume(key, limit, windowMs) {
  const now = Date.now();
  const stamps = (rateBuckets.get(key) || []).filter((stamp) => now - stamp < windowMs);
  if (stamps.length >= limit) {
    rateBuckets.set(key, stamps);
    return false;
  }
  stamps.push(now);
  rateBuckets.set(key, stamps);
  return true;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return { algo: 'scrypt', salt, hash: derived.toString('hex') };
}

async function verifyPassword(password, record) {
  if (!record || record.algo !== 'scrypt' || typeof record.salt !== 'string' || typeof record.hash !== 'string') {
    return false;
  }
  const expected = Buffer.from(record.hash, 'hex');
  const derived = Buffer.from(await scryptAsync(password, record.salt, expected.length || 64));
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

/** 供敏感后台操作二次验证当前登录账号的密码 */
export async function verifyUserPassword(userId, password) {
  const user = usersById.get(String(userId || ''));
  if (!user || typeof password !== 'string' || !password) return false;
  return verifyPassword(password, user.password);
}

function cleanDisplayName(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, '请填写昵称', 'invalid_display_name');
  }
  const text = Array.from(value)
    .map((char) => {
      const code = char.codePointAt(0);
      return code < 32 || code === 127 ? ' ' : char;
    })
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
  const length = [...text].length;
  if (length < 2 || length > 10) {
    throw new HttpError(400, '昵称需为 2–10 个字', 'invalid_display_name');
  }
  return text;
}

function cleanBio(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new HttpError(400, '请填写简介', 'invalid_bio');
  }
  const text = Array.from(value.replace(/\r\n?/g, '\n'))
    .map((char) => {
      const code = char.codePointAt(0);
      return code === 10 ? '\n' : code < 32 || code === 127 ? ' ' : char;
    })
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if ([...text].length > 200) {
    throw new HttpError(400, '简介不能超过 200 个字', 'invalid_bio');
  }
  return text;
}

function assertCredentials(username, password) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9]{3,20}$/.test(username.trim())) {
    throw new HttpError(400, '用户名需为 3–20 位英文或数字', 'invalid_username');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    throw new HttpError(400, '密码需要 8–72 位', 'invalid_password');
  }
}

export async function register({ username, displayName, password, email }) {
  const rawName = typeof username === 'string' ? username.trim() : '';
  assertCredentials(rawName, password);
  const name = rawName;
  const key = name.toLowerCase();
  const cleanEmail = normalizeEmail(email);
  const display = cleanDisplayName(displayName);
  const passwordRecord = await hashPassword(password);
  const user = {
    id: newId('u'),
    username: name,
    displayName: display,
    email: cleanEmail,
    password: passwordRecord,
    role: 'user',
    banned: false,
    sponsor: false,
    artist: false,
    avatarColor: pickAvatarColor(key),
    avatarUrl: '',
    bio: '',
    mailNotifications: true,
    createdAt: isoNow(),
    lastLoginAt: isoNow(),
  };
  await withLock('users', async () => {
    if (idsByUsername.has(key) || retiredUsernames.has(key)) {
      throw new HttpError(
        409,
        retiredUsernames.has(key) ? '这个用户名曾被注销账号使用过，不能再注册啦' : '这个用户名已经被注册啦',
        'username_taken',
      );
    }
    if (findEmailOwnerId(cleanEmail)) {
      throw new HttpError(409, '这个邮箱已经被使用啦', 'email_taken');
    }
    await writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user);
    usersById.set(user.id, user);
    idsByUsername.set(key, user.id);
    userIdsByEmail.set(cleanEmail, user.id);
  });
  return user;
}

export async function login({ username, password }) {
  const rawName = typeof username === 'string' ? username.trim() : '';
  if (!rawName || typeof password !== 'string' || !password) {
    throw new HttpError(400, '请填写用户名和密码', 'invalid_input');
  }
  const normalizedName = rawName.toLowerCase();
  const usernameKey = normalizedName.replace(/^@+/, '');
  const id = idsByUsername.get(usernameKey) || userIdsByEmail.get(normalizedName);
  const user = id ? usersById.get(id) : null;
  const ok = user ? await verifyPassword(password, user.password) : false;
  if (!ok) {
    throw new HttpError(401, '用户名 / 邮箱或密码不正确', 'invalid_credentials');
  }
  if (user.banned) {
    throw new HttpError(403, '该账号已被封禁，请联系站长', 'account_banned');
  }
  user.lastLoginAt = isoNow();
  await withLock(`user:${user.id}`, () => writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user));
  return user;
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  sessions.set(hashToken(token), {
    userId,
    createdAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  });
  schedulePersist();
  return token;
}

export function getSessionUserByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const key = hashToken(token);
  const session = sessions.get(key);
  if (!session) return null;
  if (Date.parse(session.expiresAt) < Date.now()) {
    sessions.delete(key);
    schedulePersist();
    return null;
  }
  const user = usersById.get(session.userId);
  if (!user || user.banned) {
    sessions.delete(key);
    schedulePersist();
    return null;
  }
  if (Date.now() - Date.parse(session.lastSeenAt) > 30 * 1000) {
    session.lastSeenAt = isoNow();
    session.expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    schedulePersist();
  }
  return user;
}

export function touchSession(token) {
  if (!token) return null;
  const key = hashToken(token);
  const session = sessions.get(key);
  if (!session) return null;
  session.lastSeenAt = isoNow();
  session.expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  schedulePersist();
  return session;
}

export function destroySession(token) {
  if (!token) return;
  if (sessions.delete(hashToken(token))) schedulePersist();
}

export function onlineUsers() {
  const now = Date.now();
  const latest = new Map();
  for (const session of sessions.values()) {
    if (now - Date.parse(session.lastSeenAt) > ONLINE_TTL_MS) continue;
    const user = usersById.get(session.userId);
    if (!user || user.testAccount) continue;
    const previous = latest.get(user.id);
    if (!previous || Date.parse(previous.lastSeenAt) < Date.parse(session.lastSeenAt)) {
      latest.set(user.id, { ...publicUser(user), lastSeenAt: session.lastSeenAt });
    }
  }
  return [...latest.values()].sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
}

export function isAdmin(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const admin = (process.env.ADMIN_USER || '').trim().toLowerCase();
  return Boolean(admin && String(user.username).toLowerCase() === admin);
}

export function isOwner(user) {
  return Boolean(
    user && String(user.username || '').toLowerCase() === String(ADMIN_SEED.username).toLowerCase(),
  );
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl || '',
    bio: user.bio || '',
    createdAt: user.createdAt,
    role: user.role || 'user',
    isAdmin: isAdmin(user),
    isOwner: isOwner(user),
    isSponsor: Boolean(user.sponsor),
    isTestAccount: Boolean(user.testAccount),
  };
}

/** 仅返回给账号本人的资料 */
export function accountUser(user) {
  if (!user) return null;
  return {
    ...publicUser(user),
    email: user.email || '',
    mailNotifications: user.mailNotifications !== false,
  };
}

export function getPublicUser(id) {
  const user = usersById.get(id);
  if (!user) {
    return {
      id,
      username: 'unknown',
      displayName: '已注销用户',
      avatarColor: '#99EEDD',
      avatarUrl: '',
      bio: '',
      role: 'user',
      isAdmin: false,
    };
  }
  return publicUser(user);
}

export function findUserByEmail(email) {
  let target;
  try {
    target = normalizeEmail(email);
  } catch {
    return null;
  }
  const id = userIdsByEmail.get(target);
  return id ? usersById.get(id) || null : null;
}

export async function isEmailTaken(email) {
  const target = normalizeEmail(email);
  return Boolean(findEmailOwnerId(target));
}

export async function resetPasswordByEmail(email, password) {
  const user = findUserByEmail(email);
  if (!user) {
    throw new HttpError(400, '邮箱或验证码不正确', 'invalid_email');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    throw new HttpError(400, '密码需要 8–72 位', 'invalid_password');
  }
  user.password = await hashPassword(password);
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  invalidateUserSessions(user.id);
  return true;
}

export function getAccountUser(userId) {
  return accountUser(usersById.get(userId));
}

export async function updateDisplayName(userId, displayName) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  user.displayName = cleanDisplayName(displayName);
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  return accountUser(user);
}

export async function updateBio(userId, bio) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  user.bio = cleanBio(bio);
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  return accountUser(user);
}

export async function updateMailNotifications(userId, enabled) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  user.mailNotifications = Boolean(enabled);
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  return accountUser(user);
}

export async function changePassword(userId, newPassword) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
    throw new HttpError(400, '新密码需要 8–72 位', 'invalid_password');
  }
  user.password = await hashPassword(newPassword);
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  return accountUser(user);
}

export async function changeEmail(userId, email) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  const target = normalizeEmail(email);
  if (findEmailOwnerId(target, user.id)) {
    throw new HttpError(409, '这个邮箱已经被使用啦', 'email_taken');
  }
  await withLock('users', async () => {
    if (findEmailOwnerId(target, user.id)) {
      throw new HttpError(409, '这个邮箱已经被使用啦', 'email_taken');
    }
    user.email = target;
    buildEmailIndex();
    await writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user);
  });
  return accountUser(user);
}

export async function updateAvatar(userId, image) {
  const user = usersById.get(userId);
  if (!user) throw new HttpError(404, '用户不存在', 'user_not_found');
  if (typeof image !== 'string' || image.length > AVATAR_MAX_BYTES * 1.4) {
    throw new HttpError(413, '头像图片过大，请压缩后再上传', 'image_too_large');
  }
  const found = AVATAR_DATA_PATTERN.exec(image.trim());
  if (!found) {
    throw new HttpError(400, '仅支持 PNG / JPEG / WebP / GIF 头像', 'invalid_image');
  }
  const declared = found[1];
  let buffer;
  try {
    buffer = Buffer.from(found[2], 'base64');
  } catch {
    throw new HttpError(400, '头像数据损坏，请重新选择文件', 'invalid_image');
  }
  if (!buffer.length) throw new HttpError(400, '头像内容为空', 'invalid_image');
  if (buffer.length > AVATAR_MAX_BYTES) {
    throw new HttpError(413, '头像不能超过 8MB', 'image_too_large');
  }
  const sniffed = sniffImage(buffer);
  if (!sniffed || sniffed !== declared) {
    throw new HttpError(400, '头像格式校验失败', 'invalid_image');
  }
  const file = `${newId('a')}.${AVATAR_EXT[sniffed] || 'png'}`;
  const oldFile = user.avatarUrl ? path.basename(user.avatarUrl) : '';
  await writeBufferAtomic(path.join(AVATARS_DIR, file), buffer);
  user.avatarUrl = `/user-avatar/${encodeURIComponent(file)}`;
  await withLock(`user:${user.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${user.id}.json`), user),
  );
  if (oldFile) await removeIfExists(path.join(AVATARS_DIR, oldFile));
  return accountUser(user);
}

function invalidateUserSessions(userId) {
  let changed = false;
  for (const [key, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(key);
      changed = true;
    }
  }
  if (changed) schedulePersist();
}

function assertManageableUser(target, actor) {
  if (!target) throw new HttpError(404, '用户不存在', 'user_not_found');
  if (target.id === actor.id) {
    throw new HttpError(400, '不能对自己的账号执行这个操作', 'invalid_target');
  }
  if (String(target.username).toLowerCase() === String(ADMIN_SEED.username).toLowerCase()) {
    throw new HttpError(400, '不能修改内置站长账号', 'protected_admin');
  }
}

function assertIdentityChangeAllowed(target) {
  const changedAt = Date.parse(target.identityChangedAt || '');
  if (!Number.isFinite(changedAt) || changedAt <= 0) return;
  const remaining = changedAt + IDENTITY_CHANGE_COOLDOWN_MS - Date.now();
  if (remaining > 0) {
    const hours = Math.max(1, Math.ceil(remaining / (60 * 60 * 1000)));
    throw new HttpError(
      429,
      `身份修改后 24 小时内不能再次修改，请约 ${hours} 小时后再试`,
      'identity_change_cooldown',
    );
  }
}

export async function setUserRole(id, role, actor) {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  if (!isOwner(actor)) throw new HttpError(403, '只有站长可以修改用户角色', 'owner_required');
  if (!['admin', 'user'].includes(role)) {
    throw new HttpError(400, '未知的用户角色', 'invalid_role');
  }
  const target = usersById.get(id);
  assertManageableUser(target, actor);
  if (target.role === role) return listAdminUsers();
  return withIdentityChangeCooldown(async () => {
    assertIdentityChangeAllowed(target);
    target.role = role;
    target.identityChangedAt = isoNow();
    await withLock(`user:${target.id}`, () =>
      writeJsonAtomic(path.join(USERS_DIR, `${target.id}.json`), target),
    );
    return listAdminUsers();
  });
}

export async function setUserBanned(id, banned, actor, reason = '') {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  const target = usersById.get(id);
  assertManageableUser(target, actor);
  const nextBanned = Boolean(banned);
  if (Boolean(target.banned) === nextBanned) return listAdminUsers();
  if (nextBanned) target.bannedReason = cleanText(reason, 500, '封禁原因');
  else delete target.bannedReason;
  target.banned = nextBanned;
  await withLock(`user:${target.id}`, () =>
    writeJsonAtomic(path.join(USERS_DIR, `${target.id}.json`), target),
  );
  if (target.banned) invalidateUserSessions(target.id);
  return listAdminUsers();
}

export async function setUserBadge(id, badge, value, actor) {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  if (badge !== 'sponsor') {
    throw new HttpError(400, '未知的用户标识', 'invalid_badge');
  }
  const target = usersById.get(id);
  assertManageableUser(target, actor);
  const nextValue = Boolean(value);
  if (Boolean(target[badge]) === nextValue) return listAdminUsers();
  return withIdentityChangeCooldown(async () => {
    assertIdentityChangeAllowed(target);
    target[badge] = nextValue;
    target.identityChangedAt = isoNow();
    await withLock(`user:${target.id}`, () =>
      writeJsonAtomic(path.join(USERS_DIR, `${target.id}.json`), target),
    );
    return listAdminUsers();
  });
}

async function removeUserRecord(target) {
  await withLock(`user:${target.id}`, async () => {
    await removeIfExists(path.join(USERS_DIR, `${target.id}.json`));
    if (target.avatarUrl) {
      await removeIfExists(path.join(AVATARS_DIR, path.basename(target.avatarUrl)));
    }
    usersById.delete(target.id);
    idsByUsername.delete(target.username.toLowerCase());
    // 保留用户名占用，避免已注销用户的用户名被重新注册
    await retireUsername(target.username);
    buildEmailIndex();
    invalidateUserSessions(target.id);
  });
}

export async function deleteUser(id, actor) {
  if (!isAdmin(actor)) throw new HttpError(403, '需要管理员权限', 'forbidden');
  if (!isOwner(actor)) throw new HttpError(403, '只有站长可以删除用户', 'owner_required');
  const target = usersById.get(id);
  assertManageableUser(target, actor);
  if (target.testAccount) {
    throw new HttpError(400, '测试账号不能被删除', 'test_account_protected');
  }
  await removeUserRecord(target);
  return listAdminUsers();
}

/** 用户主动注销账号；已发布内容会保留并显示为「已注销用户」 */
export async function deleteOwnAccount(userId) {
  const target = usersById.get(userId);
  if (!target) throw new HttpError(404, '用户不存在', 'user_not_found');
  if (isOwner(target)) {
    throw new HttpError(400, '站长账号不能删除', 'protected_admin');
  }
  if (target.testAccount) {
    throw new HttpError(400, '测试账号不能被删除', 'test_account_protected');
  }
  await removeUserRecord(target);
  return true;
}

export function listAdminUsers() {
  return [...usersById.values()]
    .map((user) => ({
      ...publicUser(user),
      email: user.email || '',
      mailNotifications: user.mailNotifications !== false,
      banned: Boolean(user.banned),
      bannedReason: user.bannedReason || '',
      sponsor: Boolean(user.sponsor),
      testAccount: Boolean(user.testAccount),
      identityChangedAt: user.identityChangedAt || '',
      lastLoginAt: user.lastLoginAt,
    }))
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
}

export function userCount() {
  let count = 0;
  for (const user of usersById.values()) {
    if (!user.testAccount) count += 1;
  }
  return count;
}

export function listSponsors() {
  return [...usersById.values()]
    .filter((user) => Boolean(user.sponsor) && !user.banned)
    .map((user) => publicUser(user))
    .sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || ''), 'zh-CN'));
}

