import path from 'node:path';
import {
  USR_DIR,
  readJson,
  writeJsonAtomic,
  withLock,
  isoNow,
} from './store.mjs';
import { HttpError } from './http.mjs';

const COOLDOWN_FILE = path.join(USR_DIR, 'admin-cooldowns.json');
export const MAIL_COOLDOWN_MS = 60 * 60 * 1000;
export const IDENTITY_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

async function readCooldownState() {
  const raw = await readJson(COOLDOWN_FILE, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function formatCooldownDuration(ms) {
  const totalSeconds = Math.max(1, Math.ceil(Number(ms || 0) / 1000));
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const totalMinutes = Math.ceil(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
}

function cooldownInfo(changedAt, cooldownMs) {
  const stamp = Date.parse(changedAt || '');
  const remaining = Number.isFinite(stamp) && stamp > 0 ? Math.max(0, stamp + cooldownMs - Date.now()) : 0;
  return {
    active: remaining > 0,
    until: remaining > 0 ? new Date(stamp + cooldownMs).toISOString() : '',
    remainingMs: remaining,
  };
}

export async function getAdminCooldowns() {
  const state = await readCooldownState();
  return {
    mail: cooldownInfo(state.mailSentAt, MAIL_COOLDOWN_MS),
    identity: cooldownInfo(state.identityChangedAt, IDENTITY_CHANGE_COOLDOWN_MS),
  };
}

/** 所有管理员共享的 1 小时邮件发送冷却 */
export async function withMailCooldown(task) {
  return withLock('admin-cooldowns', async () => {
    const state = await readCooldownState();
    const cooldown = cooldownInfo(state.mailSentAt, MAIL_COOLDOWN_MS);
    if (cooldown.active) {
      throw new HttpError(
        429,
        `邮件发送冷却中，请约 ${formatCooldownDuration(cooldown.remainingMs)} 后再试（所有管理员共享）`,
        'mail_cooldown',
      );
    }
    const result = await task();
    if (result?.sent !== false) {
      state.mailSentAt = isoNow();
      await writeJsonAtomic(COOLDOWN_FILE, state);
    }
    return result;
  });
}

/** 所有管理员共享的 24 小时用户身份修改冷却 */
export async function withIdentityChangeCooldown(task) {
  return withLock('admin-cooldowns', async () => {
    const state = await readCooldownState();
    const cooldown = cooldownInfo(state.identityChangedAt, IDENTITY_CHANGE_COOLDOWN_MS);
    if (cooldown.active) {
      throw new HttpError(
        429,
        `用户身份修改冷却中，请约 ${formatCooldownDuration(cooldown.remainingMs)} 后再试（所有管理员共享）`,
        'identity_change_cooldown',
      );
    }
    const result = await task();
    state.identityChangedAt = isoNow();
    await writeJsonAtomic(COOLDOWN_FILE, state);
    return result;
  });
}
