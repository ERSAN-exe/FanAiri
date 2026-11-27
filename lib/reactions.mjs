import path from 'node:path';
import { RES_DIR, listFiles } from './store.mjs';

const REACTIONS_DIR = path.join(RES_DIR, 'items', 'reactions');
const FILE_PATTERN = /^reaction(\d{5})\.(?:png|jpe?g|webp|gif)$/i;

let cached = null;
let cachedAt = 0;
const CACHE_MS = 4000;

/** 读取 res/items/reactions 目录中的表情包编号，新增文件后无需改前端常量 */
export async function listReactionIds() {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  const files = await listFiles(REACTIONS_DIR, (name) => FILE_PATTERN.test(name));
  const ids = [...new Set(files.map((name) => Number(FILE_PATTERN.exec(name)[1])))]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);
  cached = ids;
  cachedAt = Date.now();
  return ids;
}
