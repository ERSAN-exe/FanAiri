import fsp from 'node:fs/promises';
import path from 'node:path';
import { COMIC_DIR, COMIC_EXT, extOf } from './store.mjs';

const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });

function prettify(value) {
  const text = String(value || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || '未命名';
}

function resUrl(relative) {
  const safe = String(relative)
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `/res/comic/${safe}`;
}

async function walk(dir, relative = '') {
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
      files.push(...(await walk(path.join(dir, entry.name), rel)));
    } else if (entry.isFile() && COMIC_EXT.has(extOf(entry.name))) {
      files.push({ rel, name: entry.name });
    }
  }
  return files;
}

/** 按目录分章，读取 res/comic 中的漫画图片（也兼容 PDF） */
export async function buildComics() {
  const files = await walk(COMIC_DIR);
  const groups = new Map();

  for (const file of files) {
    const dir = path.posix.dirname(file.rel);
    const key = dir === '.' ? '' : dir;
    if (!groups.has(key)) {
      groups.set(key, {
        id: key || 'root',
        title: key ? prettify(key.split('/').pop()) : '四格漫画',
        pages: [],
      });
    }
    groups.get(key).pages.push({
      id: file.rel,
      title: prettify(file.name),
      url: resUrl(file.rel),
      kind: extOf(file.name) === '.pdf' ? 'pdf' : 'image',
    });
  }

  const ordered = [...groups.values()].sort((a, b) => {
    if (a.id === 'root') return -1;
    if (b.id === 'root') return 1;
    return collator.compare(a.title, b.title);
  });

  return { groups: ordered, total: files.length };
}
