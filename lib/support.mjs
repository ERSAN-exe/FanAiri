import { SUPPORT_FILE, readJson, writeJsonAtomic, withLock, isoNow } from './store.mjs';

const EMPTY = { count: 0, updatedAt: null };

function normalize(raw) {
  const count = Number(raw && raw.count);
  return {
    count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
    updatedAt: raw && typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

export async function getSupport() {
  return normalize(await readJson(SUPPORT_FILE, EMPTY));
}

export async function addSupport() {
  return withLock('support', async () => {
    const current = await getSupport();
    const next = { count: current.count + 1, updatedAt: isoNow() };
    await writeJsonAtomic(SUPPORT_FILE, next);
    return next;
  });
}
