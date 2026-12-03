import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store.mjs';

const DATA_FILE = path.join(ROOT, 'sekai', 'data', 'characters.json');

function loadCharacters() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const SEKAI_CHARACTERS = loadCharacters();
export const SEKAI_CHARACTER_BY_ID = new Map(
  SEKAI_CHARACTERS.map((character) => [Number(character.id), character]),
);
export const SEKAI_SPINE_INDEX = new Map();
for (const character of SEKAI_CHARACTERS) {
  for (const costume of character.costumes || []) {
    SEKAI_SPINE_INDEX.set(costume.spine, { character, costume });
  }
}

export const AIRI_ID = 7;
export const AIRI_COSTUME_SPINES = {
  normal: 'sd_07airi_normal',
  cloth001: 'sd_07airi_cloth001',
  unit: 'sd_07airi_unit',
};

export function characterById(value) {
  return SEKAI_CHARACTER_BY_ID.get(Number(value)) || null;
}

export function costumeBySpine(spine) {
  return SEKAI_SPINE_INDEX.get(String(spine || '')) || null;
}

export function firstCostume(characterId) {
  return characterById(characterId)?.costumes?.[0] || null;
}

export function airiCostumeId(spine) {
  for (const [id, value] of Object.entries(AIRI_COSTUME_SPINES)) {
    if (value === spine) return id;
  }
  return '';
}

export function characterFoodPath(character) {
  return `/sekai/res/food/${encodeURIComponent(character?.english || 'airi')}.png`;
}
