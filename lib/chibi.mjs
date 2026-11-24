import path from 'node:path';
import { USR_DIR, isoNow, readJson, writeJsonAtomic, withLock } from './store.mjs';
import { HttpError } from './http.mjs';

const CHIBI_FILE = path.join(USR_DIR, 'chibi.json');

export const CHIBI_COSTUMES = {
  normal: {
    label: '校服',
    spine: 'sd_07airi_normal',
  },
  cloth001: {
    label: '私服',
    spine: 'sd_07airi_cloth001',
  },
  unit: {
    label: '组合服装',
    spine: 'sd_07airi_unit',
  },
};

const COSTUME_IDS = new Set(Object.keys(CHIBI_COSTUMES));

function normalizeCostume(value) {
  const id = String(value || '').trim();
  if (!COSTUME_IDS.has(id)) {
    throw new HttpError(400, '请选择有效的爱莉服装', 'invalid_costume');
  }
  return id;
}

function normalizeRecord(raw, userId) {
  if (!raw || typeof raw !== 'object') return null;
  const costume = COSTUME_IDS.has(raw.costume) ? raw.costume : 'normal';
  const affection = Number(raw.affection);
  const interactions = Number(raw.interactions);
  return {
    userId,
    costume,
    affection: Number.isFinite(affection) && affection > 0 ? Math.floor(affection) : 0,
    interactions: Number.isFinite(interactions) && interactions > 0 ? Math.floor(interactions) : 0,
    adoptedAt: typeof raw.adoptedAt === 'string' ? raw.adoptedAt : isoNow(),
    lastInteractionAt: typeof raw.lastInteractionAt === 'string' ? raw.lastInteractionAt : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : isoNow(),
    adopted: true,
  };
}

async function readRecords() {
  const raw = await readJson(CHIBI_FILE, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
}

export async function getChibi(userId) {
  const records = await readRecords();
  return normalizeRecord(records[userId], userId);
}

export async function listChibisForUsers(userIds) {
  const records = await readRecords();
  const result = new Map();
  for (const userId of userIds) {
    const record = normalizeRecord(records[userId], userId);
    if (record) result.set(userId, record);
  }
  return result;
}

export async function adoptChibi(userId, costume) {
  const nextCostume = normalizeCostume(costume);
  return withLock('chibi', async () => {
    const records = await readRecords();
    const previous = normalizeRecord(records[userId], userId);
    const now = isoNow();
    const record = {
      ...(previous || {
        userId,
        affection: 0,
        interactions: 0,
        adoptedAt: now,
        lastInteractionAt: null,
      }),
      userId,
      costume: nextCostume,
      updatedAt: now,
    };
    records[userId] = record;
    await writeJsonAtomic(CHIBI_FILE, records);
    return record;
  });
}

export async function addChibiAffection(userId, { amount = 1, countInteraction = false } = {}) {
  return withLock('chibi', async () => {
    const records = await readRecords();
    const previous = normalizeRecord(records[userId], userId);
    if (!previous) return null;
    const gain = Math.max(1, Math.floor(Number(amount) || 1));
    const record = {
      ...previous,
      affection: previous.affection + gain,
      interactions: previous.interactions + (countInteraction ? 1 : 0),
      lastInteractionAt: isoNow(),
      updatedAt: isoNow(),
    };
    records[userId] = record;
    await writeJsonAtomic(CHIBI_FILE, records);
    return record;
  });
}

export async function feedChibi(userId) {
  return addChibiAffection(userId, { amount: 2, countInteraction: true });
}

export async function interactChibi(userId) {
  return withLock('chibi', async () => {
    const records = await readRecords();
    const previous = normalizeRecord(records[userId], userId);
    if (!previous) throw new HttpError(404, '这个用户还没有领养爱莉', 'chibi_not_found');
    const record = {
      ...previous,
      affection: previous.affection + 1,
      interactions: previous.interactions + 1,
      lastInteractionAt: isoNow(),
      updatedAt: isoNow(),
    };
    records[userId] = record;
    await writeJsonAtomic(CHIBI_FILE, records);
    return record;
  });
}
