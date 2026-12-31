import path from 'node:path';
import fsp from 'node:fs/promises';
import {
  RES_DIR,
  IMAGE_EXT,
  AUDIO_EXT,
  VIDEO_EXT,
  listFiles,
  readJson,
  extOf,
} from './store.mjs';
import { readFlacMetadata } from './flac.mjs';
import { findAiriBoxSong } from './airi-box-songs.mjs';
import { getSekaiCardId } from './sekai-data.mjs';
import { getSekaiCardDetails } from './sekai-card-details.mjs';
import { getSekaiCardMeta } from './sekai-card-meta.mjs';
import { ensureThumb, thumbFileName } from './thumbs.mjs';
import { getSekaiCardCn } from './sekai-card-cn.mjs';

const CARDS_DIR = path.join(RES_DIR, 'Cards');
const SONGS_DIR = path.join(RES_DIR, 'songs');
const ITEMS_DIR = path.join(RES_DIR, 'items');
const PICTURES_DIR = path.join(RES_DIR, 'pictures');
const VIDEOS_DIR = path.join(RES_DIR, 'videos');

const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const HERO_HINT = /hero|portrait|standing|main|cover|立绘|主视觉|全身/i;


const SIDE_RULES = [
  { side: 'untrained', suffix: /(?:特训前|未特训|花前)$/ },
  { side: 'trained', suffix: /(?:特训后|特训后|花后|花後)$/ },
  { side: 'untrained', suffix: /(?:untrained|unawakened)$/i },
  { side: 'trained', suffix: /(?:trained|awakened)$/i },
  { side: 'untrained', suffix: /(?:^|[ _.-])u$/i },
  { side: 'trained', suffix: /(?:^|[ _.-])t$/i },
];


const GENERIC_BASE = /^(?:花|花前|花后|花後|card|cover|img|image|立绘|卡面|icon|\d+)$/i;
const RARITY_FOLDER = /^(?:[1-5]\s*(?:star|★)|[★☆][1-5])$/i;

const LAYOUT_FOLDER = /^(?:untrained|trained|unawakened|awakened|特训前|特训后|未觉醒|觉醒|花前|花后|花後)$/i;

let cache = null;
let cacheKey = '';

async function walkFiles(dir, relative = '') {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  entries.sort((a, b) => collator.compare(a.name, b.name));
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(path.join(dir, entry.name), rel)));
    } else if (entry.isFile()) {
      files.push({ rel, name: entry.name, full: path.join(dir, entry.name) });
    }
  }
  return files;
}

async function treeStamp(dir) {
  const files = await walkFiles(dir);
  let totalSize = 0;
  let maxMtime = 0;
  for (const file of files) {
    try {
      const stat = await fsp.stat(file.full);
      totalSize += stat.size;
      maxMtime = Math.max(maxMtime, Math.floor(stat.mtimeMs));
    } catch {

    }
  }
  return `${files.length}:${totalSize}:${maxMtime}`;
}

async function fileStamp(file) {
  try {
    const stat = await fsp.stat(file);
    return `${stat.size}:${Math.floor(stat.mtimeMs)}`;
  } catch {
    return '0';
  }
}

async function stamp() {
  const parts = await Promise.all([
    treeStamp(CARDS_DIR),
    treeStamp(SONGS_DIR),
    treeStamp(ITEMS_DIR),
    treeStamp(PICTURES_DIR),
    treeStamp(VIDEOS_DIR),
    fileStamp(path.join(CARDS_DIR, 'meta.json')),
    fileStamp(path.join(SONGS_DIR, 'meta.json')),
  ]);
  return parts.join('|');
}

async function collect(dir, extensions = IMAGE_EXT) {
  const files = await listFiles(dir, (name) => !name.startsWith('.') && extensions.has(extOf(name)));
  return files.sort((a, b) => collator.compare(a, b));
}

function resUrl(relative) {
  const safe = String(relative)
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `/res/${safe}`;
}

/** 卡面列表使用自动生成的缩略图；缩略图缺失时前端会自动回退原图 */
function cardThumbUrl(entry) {
  if (!entry) return null;
  return resUrl(`Cards/.thumbs/${thumbFileName(entry.file)}`);
}

function prettify(value) {
  const text = String(value || '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || '未命名';
}

function prettifySong(base) {
  return prettify(String(base).replace(/^\d{1,3}[\s._-]+/, ''));
}

function splitSide(baseName) {
  const clean = baseName.replace(/[ _.-]+$/, '');
  for (const rule of SIDE_RULES) {
    const found = rule.suffix.exec(clean);
    if (!found) continue;
    return {
      side: rule.side,
      base: clean.slice(0, found.index).replace(/[ _.-]+$/, '').trim(),
    };
  }
  return { side: null, base: clean };
}

function cleanDirRel(dirRel) {
  return String(dirRel || '')
    .split('/')
    .filter((part) => part && !LAYOUT_FOLDER.test(part))
    .join('/');
}

function parentTitle(dirRel) {
  const parts = String(dirRel || '')
    .split('/')
    .filter((part) => part && !LAYOUT_FOLDER.test(part) && !RARITY_FOLDER.test(part));
  return parts.length ? parts[parts.length - 1] : '';
}

function parseReleaseAt(value) {
  const text = String(value || '').replace(/\//g, '-').trim();
  const stamp = Date.parse(text);
  return Number.isFinite(stamp) ? stamp : 0;
}

function detectRarity(source) {
  const text = String(source || '').toLowerCase();
  const found =
    /(?:^|[^0-9])([1-5])\s*(?:star|★)/i.exec(text) ||
    /(?:star|rarity|rare)[\s_-]*([1-5])/i.exec(text) ||
    /(?:^|[^a-z0-9])r([1-5])(?:[^a-z0-9]|$)/i.exec(text);
  return found ? Number(found[1]) : null;
}

function pickOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  for (const key of ['cards', 'songs', 'items']) {
    if (raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) return raw[key];
  }
  return raw;
}

async function buildCards() {
  const overrides = pickOverrides(await readJson(path.join(CARDS_DIR, 'meta.json'), {}));
  const entries = new Map();

  const add = (relative, base, dirRel, side) => {
    const cardDir = cleanDirRel(dirRel);
    const folderTitle = parentTitle(dirRel);
    const titleHint =
      side && (!base || GENERIC_BASE.test(base)) ? folderTitle || base : base || folderTitle;

    const keySource = side
      ? base && !GENERIC_BASE.test(base)
        ? `${cardDir}/${base}`
        : cardDir || base
      : `${cardDir}/${base}`;
    const baseKey =
      keySource.replace(/^\/+|\/+$/g, '').toLowerCase().replace(/\s+/g, ' ').trim() ||
      String(base || '').toLowerCase();

    let key = baseKey;
    let record = entries.get(key);
    if (record) {
      const slot = side || (record.untrained ? 'trained' : 'untrained');
      if (record[slot]) {
        let index = 2;
        while (entries.has(`${baseKey}#${index}`)) index += 1;
        key = `${baseKey}#${index}`;
        record = null;
      }
    }
    if (!record) {
      record = { key, baseKey, titleHint, untrained: null, trained: null };
      entries.set(key, record);
    }
    if (!record.titleHint || GENERIC_BASE.test(record.titleHint)) record.titleHint = titleHint;

    const slot = side || (record.untrained ? 'trained' : 'untrained');
    record[slot] = { url: resUrl(`Cards/${relative}`), file: relative };
  };

  const files = await walkFiles(CARDS_DIR);
  await Promise.all(
    files
      .filter((file) => IMAGE_EXT.has(extOf(file.name)))
      .map((file) =>
        ensureThumb(file.full, path.join(CARDS_DIR, '.thumbs', thumbFileName(file.rel)), {
          maxEdge: 480,
          quality: 72,
        }),
      ),
  );
  for (const file of files) {
    if (!IMAGE_EXT.has(extOf(file.name))) continue;
    const segments = file.rel.replace(/\.[^.]+$/, '').split('/');
    const rawBase = segments.pop() || '';
    const dirRel = segments.join('/');
    const { side, base } = splitSide(rawBase);
    add(file.rel, base, dirRel, side);
  }

  return [...entries.values()]
    .map((record) => {
      const source = record.untrained || record.trained;
      const sourceName = source ? source.file : '';
      const override =
        overrides[sourceName] ||
        overrides[sourceName.replace(/\.[^.]+$/, '')] ||
        overrides[record.baseKey] ||
        overrides[record.key] ||
        {};
      const hasBoth = Boolean(record.untrained && record.trained);
      const baseTitle = prettify(record.titleHint);
      const title = override.title || baseTitle;
      const sekaiCardId = getSekaiCardId(baseTitle) || getSekaiCardId(title);
      const details = getSekaiCardDetails(sekaiCardId);
      const cn = getSekaiCardCn(sekaiCardId);
      const meta = getSekaiCardMeta(sekaiCardId, title);
      return {
        id: record.key,
        title: cn?.name || title,
        rarity: override.rarity ?? detectRarity(`${sourceName} ${record.key}`),
        untrained: record.untrained ? record.untrained.url : null,
        trained: record.trained ? record.trained.url : null,
        untrainedThumb: cardThumbUrl(record.untrained),
        trainedThumb: cardThumbUrl(record.trained),
        single: !hasBoth,
        birthday: /(^|\/)birthday(\/|$)/i.test(sourceName),
        sekaiCardId,
        sekaiUrl: sekaiCardId ? `https://sekai.best/card/${sekaiCardId}` : '',
        attr: details?.attr || '',
        releaseAt: details?.releaseAt || '',
        cardType: meta?.cardType || '未知',
        hasHair: Boolean(meta?.hasHair),
        eventId: details?.eventId || null,
        eventName: cn?.eventName || details?.eventName || '',
        skillName: cn?.skillName || details?.skillName || '',
        skillMax: cn?.skillMax || details?.skillMax || '',
        trainedSkillName: cn?.trainedSkillName || details?.trainedSkillName || '',
        trainedSkillMax: cn?.trainedSkillMax || details?.trainedSkillMax || '',
      };
    })
    .sort((a, b) => {

   
      const releaseA = parseReleaseAt(a.releaseAt);
      const releaseB = parseReleaseAt(b.releaseAt);
      if (releaseA !== releaseB) return releaseB - releaseA;
      const rarityA = a.rarity ?? 0;
      const rarityB = b.rarity ?? 0;
      if (rarityA !== rarityB) return rarityB - rarityA;
      return collator.compare(a.title, b.title) || collator.compare(a.id, b.id);
    });
}

async function buildSongs() {
  const overrides = pickOverrides(await readJson(path.join(SONGS_DIR, 'meta.json'), {}));
  const files = await collect(SONGS_DIR, AUDIO_EXT);
  const songs = await Promise.all(
    files.map(async (file, index) => {
      const base = file.replace(/\.[^.]+$/, '');
      const override = overrides[file] || overrides[base] || {};
      let metadata = null;
      if (extOf(file) === '.flac') {
        try {
          metadata = await readFlacMetadata(path.join(SONGS_DIR, file));
        } catch (error) {
          console.error(`[flac] ${file}:`, error.message);
        }
      }
      const title = override.title || (metadata && metadata.title) || prettifySong(base);
      const box = findAiriBoxSong(base, title, metadata && metadata.title);
      return {
        id: `song_${index}`,
        title,
        artist: (metadata && metadata.artist) || '',
        album: (metadata && metadata.album) || '',
        duration: (metadata && metadata.duration) || 0,
        cover: (metadata && metadata.coverUrl) || null,
        metadata,
        file,
        url: resUrl(`songs/${file}`),
        boxNumber: box ? box.boxNumber : 0,
        boxLabel: box ? box.label : '',
        eventId: box ? box.eventId : null,
        eventName: box ? box.eventName : '',
        releasedAt: box ? box.releasedAt : '',
      };
    }),
  );
  // 爱莉箱曲按最新一箱到最早一箱排列
  return songs.sort((a, b) => {
    if (a.boxNumber && b.boxNumber) return b.boxNumber - a.boxNumber;
    if (a.boxNumber) return -1;
    if (b.boxNumber) return 1;
    return collator.compare(a.title, b.title) || collator.compare(a.file, b.file);
  });
}

async function buildItems() {
  const files = await collect(ITEMS_DIR);
  return files.map((file, index) => ({
    id: `item_${index}`,
    title: prettify(file.replace(/\.[^.]+$/, '')),
    url: resUrl(`items/${file}`),
  }));
}

async function buildPictures() {
  const files = await collect(PICTURES_DIR);
  return files.map((file, index) => ({
    id: `picture_${index}`,
    title: prettify(file.replace(/\.[^.]+$/, '')),
    file,
    kind: 'picture',
    url: resUrl(`pictures/${file}`),
  }));
}

async function buildVideos() {
  const files = await collect(VIDEOS_DIR, VIDEO_EXT);
  return files.map((file, index) => ({
    id: `video_${index}`,
    title: prettify(file.replace(/\.[^.]+$/, '')),
    file,
    kind: 'video',
    url: resUrl(`videos/${file}`),
  }));
}

export async function getLibrary() {
  const nextKey = await stamp();
  if (cache && nextKey === cacheKey) return cache;

  const [cards, songs, items, pictures, videos] = await Promise.all([
    buildCards(),
    buildSongs(),
    buildItems(),
    buildPictures(),
    buildVideos(),
  ]);
  const heroItem = items.find((item) => HERO_HINT.test(item.title)) || items[0];
  const heroCard =
    cards.find((card) => card.untrained && card.rarity === 4) ||
    cards.find((card) => card.untrained) ||
    cards.find((card) => card.trained);
  const heroCardThumb = heroCard
    ? heroCard.untrained
      ? heroCard.untrainedThumb
      : heroCard.trainedThumb
    : null;
  const hero = heroItem?.url || heroCard?.untrained || heroCard?.trained || null;
  const heroThumb = heroItem?.url || heroCardThumb || hero;

  cache = {
    generatedAt: new Date().toISOString(),
    hero,
    heroThumb,
    cards,
    songs,
    items,
    pictures,
    videos,
    counts: {
      cards: cards.length,
      songs: songs.length,
      items: items.length,
      pictures: pictures.length,
      videos: videos.length,
    },
  };
  cacheKey = nextKey;
  return cache;
}
