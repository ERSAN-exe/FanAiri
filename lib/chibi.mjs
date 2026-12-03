import path from 'node:path';
import { USR_DIR, isoNow, readJson, writeJsonAtomic, withLock } from './store.mjs';
import { HttpError } from './http.mjs';
import {
  AIRI_COSTUME_SPINES,
  AIRI_ID,
  airiCostumeId,
  characterById,
  costumeBySpine,
  firstCostume,
} from './sekai-characters.mjs';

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

function normalizeRecord(raw, userId) {
  if (!raw || typeof raw !== 'object') return null;
  let characterId = Number(raw.characterId);
  let spine = String(raw.spine || '').trim();
  const legacyCostume = String(raw.costume || '').trim();
  if (!characterById(characterId)) {
    characterId = AIRI_ID;
    spine = AIRI_COSTUME_SPINES[legacyCostume] || firstCostume(AIRI_ID)?.spine || '';
  }
  let found = costumeBySpine(spine);
  if (!found || Number(found.character.id) !== characterId) {
    found = firstCostume(characterId);
    spine = found?.spine || AIRI_COSTUME_SPINES.normal;
  }
  characterId = found ? Number(found.character.id) : AIRI_ID;
  const affection = Number(raw.affection);
  const interactions = Number(raw.interactions);
  return {
    userId,
    characterId,
    spine,
    costume: airiCostumeId(spine),
    affection: Number.isFinite(affection) && affection > 0 ? Math.floor(affection) : 0,
    interactions: Number.isFinite(interactions) && interactions > 0 ? Math.floor(interactions) : 0,
    adoptedAt: typeof raw.adoptedAt === 'string' ? raw.adoptedAt : isoNow(),
    lastInteractionAt: typeof raw.lastInteractionAt === 'string' ? raw.lastInteractionAt : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : isoNow(),
    adopted: true,
  };
}

function normalizeSelection(selection = {}) {
  let characterId = Number(selection.characterId);
  let spine = String(selection.spine || '').trim();
  const legacyCostume = String(selection.costume || '').trim();
  if (!characterById(characterId)) {
    characterId = AIRI_ID;
    spine = AIRI_COSTUME_SPINES[legacyCostume] || firstCostume(AIRI_ID)?.spine || '';
  }
  let found = costumeBySpine(spine);
  if (!found || Number(found.character.id) !== characterId) {
    found = firstCostume(characterId);
  }
  if (!found) throw new HttpError(400, '请选择有效的角色和服装', 'invalid_costume');
  return {
    characterId: Number(found.character.id),
    spine: found.costume.spine,
    costume: airiCostumeId(found.costume.spine),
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

export async function adoptChibi(userId, selection) {
  const next = normalizeSelection(selection);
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
      characterId: next.characterId,
      spine: next.spine,
      costume: next.costume,
      updatedAt: now,
    };
    records[userId] = record;
    await writeJsonAtomic(CHIBI_FILE, records);
    return normalizeRecord(record, userId);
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
    return normalizeRecord(record, userId);
  });
}

export async function feedChibi(userId) {
  return addChibiAffection(userId, { amount: 2, countInteraction: true });
}

export async function interactChibi(userId) {
  return withLock('chibi', async () => {
    const records = await readRecords();
    const previous = normalizeRecord(records[userId], userId);
    if (!previous) throw new HttpError(404, '这个用户还没有领养小人', 'chibi_not_found');
    const record = {
      ...previous,
      affection: previous.affection + 1,
      interactions: previous.interactions + 1,
      lastInteractionAt: isoNow(),
      updatedAt: isoNow(),
    };
    records[userId] = record;
    await writeJsonAtomic(CHIBI_FILE, records);
    return normalizeRecord(record, userId);
  });
}
