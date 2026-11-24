import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { COVERS_DIR, exists, writeBufferAtomic } from './store.mjs';

const metadataCache = new Map();

const COVER_MIME_EXT = new Map([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/bmp', 'bmp'],
  ['image/avif', 'avif'],
]);

async function readAt(handle, length, position) {
  if (length <= 0) return Buffer.alloc(0);
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
    if (!bytesRead) break;
    offset += bytesRead;
  }
  return offset === length ? buffer : buffer.subarray(0, offset);
}

async function readExact(handle, length, position) {
  const buffer = await readAt(handle, length, position);
  if (buffer.length !== length) throw new Error('FLAC 元数据不完整');
  return buffer;
}

function readUInt32LE(buffer, offset) {
  return buffer.readUInt32LE(offset);
}

function parseStreamInfo(block) {
  if (block.length < 34) return null;
  const sampleRate = (block[10] << 12) | (block[11] << 4) | (block[12] >> 4);
  const channels = ((block[12] >> 1) & 0x07) + 1;
  const bitsPerSample = (((block[12] & 0x01) << 4) | (block[13] >> 4)) + 1;
  const totalSamples = (block[13] & 0x0f) * 0x100000000 + block.readUInt32BE(14);
  return {
    sampleRate,
    channels,
    bitsPerSample,
    totalSamples,
    duration: sampleRate ? totalSamples / sampleRate : 0,
    md5: block.subarray(18, 34).toString('hex'),
    minBlockSize: block.readUInt16BE(0),
    maxBlockSize: block.readUInt16BE(2),
    minFrameSize: block.readUIntBE(4, 3),
    maxFrameSize: block.readUIntBE(7, 3),
  };
}

function parseVorbisComment(block) {
  let offset = 0;
  if (block.length < 8) return { vendor: '', tags: [] };
  const vendorLength = readUInt32LE(block, offset);
  offset += 4;
  if (vendorLength > block.length - offset) return { vendor: '', tags: [] };
  const vendor = block.subarray(offset, offset + vendorLength).toString('utf8');
  offset += vendorLength;
  if (offset + 4 > block.length) return { vendor, tags: [] };
  const count = readUInt32LE(block, offset);
  offset += 4;
  const tags = [];
  const max = Math.min(count, 2000);
  for (let index = 0; index < max; index += 1) {
    if (offset + 4 > block.length) break;
    const length = readUInt32LE(block, offset);
    offset += 4;
    if (!length || offset + length > block.length) {
      offset += length;
      continue;
    }
    const entry = block.subarray(offset, offset + length).toString('utf8');
    offset += length;
    const separator = entry.indexOf('=');
    if (separator <= 0) continue;
    const key = entry.slice(0, separator).toUpperCase();
    const value = entry.slice(separator + 1);
    tags.push({ key, value });
  }
  return { vendor, tags };
}

function parsePicture(block) {
  let offset = 0;
  if (block.length < 32) return null;
  const type = block.readUInt32BE(offset);
  offset += 4;
  const mimeLength = block.readUInt32BE(offset);
  offset += 4;
  if (mimeLength > block.length - offset) return null;
  const mime = block.subarray(offset, offset + mimeLength).toString('ascii');
  offset += mimeLength;
  if (offset + 4 > block.length) return null;
  const descriptionLength = block.readUInt32BE(offset);
  offset += 4;
  if (descriptionLength > block.length - offset) return null;
  const description = block.subarray(offset, offset + descriptionLength).toString('utf8');
  offset += descriptionLength;
  if (offset + 20 > block.length) return null;
  const width = block.readUInt32BE(offset);
  const height = block.readUInt32BE(offset + 4);
  const depth = block.readUInt32BE(offset + 8);
  const colors = block.readUInt32BE(offset + 12);
  const dataLength = block.readUInt32BE(offset + 16);
  offset += 20;
  if (dataLength > block.length - offset) return null;
  return {
    type,
    mime,
    description,
    width,
    height,
    depth,
    colors,
    data: block.subarray(offset, offset + dataLength),
  };
}

async function saveCover(picture) {
  const mime = String(picture.mime || '').toLowerCase();
  const extension = COVER_MIME_EXT.get(mime);
  if (!extension || !picture.data.length) return null;
  const hash = crypto.createHash('sha256').update(picture.data).digest('hex').slice(0, 32);
  const filename = `${hash}.${extension}`;
  const target = path.join(COVERS_DIR, filename);
  if (!(await exists(target))) await writeBufferAtomic(target, picture.data);
  return {
    url: `/cover-art/${filename}`,
    meta: {
      mime: picture.mime,
      width: picture.width,
      height: picture.height,
      depth: picture.depth,
      size: picture.data.length,
    },
  };
}

function firstValue(tags, keys) {
  for (const key of keys) {
    const found = tags.find((tag) => tag.key === key);
    if (found && found.value) return found.value;
  }
  return '';
}

function allValues(tags, key) {
  return tags.filter((tag) => tag.key === key).map((tag) => tag.value);
}

function numberPair(value, totalValue) {
  let number = null;
  let total = null;
  if (typeof value === 'string') {
    const found = /^\s*(\d+)(?:\s*\/\s*(\d+))?/.exec(value);
    if (found) {
      number = Number(found[1]);
      if (found[2]) total = Number(found[2]);
    }
  }
  if (total === null && totalValue) {
    const parsed = Number.parseInt(totalValue, 10);
    if (Number.isFinite(parsed)) total = parsed;
  }
  return { number, total };
}

function buildMetadata({ streamInfo, tags, vendor, pictures, fileSize }) {
  const artists = allValues(tags, 'ARTIST');
  const albumArtist = firstValue(tags, ['ALBUMARTIST', 'ALBUM ARTIST', 'ENSEMBLE']);
  const artist = firstValue(tags, ['ARTIST', 'ALBUMARTIST', 'PERFORMER']) || albumArtist;
  const date = firstValue(tags, ['DATE', 'YEAR', 'ORIGINALDATE']);
  const yearMatch = /\b(\d{4})\b/.exec(date);
  const track = numberPair(
    firstValue(tags, ['TRACKNUMBER', 'TRACK']),
    firstValue(tags, ['TRACKTOTAL', 'TOTALTRACKS']),
  );
  const disc = numberPair(
    firstValue(tags, ['DISCNUMBER', 'DISC']),
    firstValue(tags, ['DISCTOTAL', 'TOTALDISCS']),
  );
  const genreValues = allValues(tags, 'GENRE');

  return {
    format: 'FLAC',
    vendor,
    tags,
    title: firstValue(tags, ['TITLE', 'SONG']),
    artist,
    artists: artists.length ? artists : artist ? [artist] : [],
    album: firstValue(tags, ['ALBUM']),
    albumArtist,
    date,
    year: yearMatch ? yearMatch[1] : '',
    genre: genreValues[0] || '',
    genres: genreValues,
    trackNumber: track.number,
    trackTotal: track.total,
    discNumber: disc.number,
    discTotal: disc.total,
    composer: firstValue(tags, ['COMPOSER']),
    lyricist: firstValue(tags, ['LYRICIST', 'TEXT', 'WRITER']),
    comment: firstValue(tags, ['COMMENT', 'DESCRIPTION']),
    description: firstValue(tags, ['DESCRIPTION']),
    lyrics: firstValue(tags, [
      'LYRICS',
      'UNSYNCEDLYRICS',
      'UNSYNCED LYRICS',
      'LYRIC',
    ]),
    copyright: firstValue(tags, ['COPYRIGHT', 'LICENSE']),
    isrc: firstValue(tags, ['ISRC']),
    bpm: firstValue(tags, ['BPM']),
    publisher: firstValue(tags, ['ORGANIZATION', 'PUBLISHER', 'LABEL']),
    language: firstValue(tags, ['LANGUAGE']),
    encoder: firstValue(tags, ['ENCODER', 'ENCODED-BY', 'ENCODED_BY']),
    sampleRate: streamInfo ? streamInfo.sampleRate : null,
    channels: streamInfo ? streamInfo.channels : null,
    bitsPerSample: streamInfo ? streamInfo.bitsPerSample : null,
    totalSamples: streamInfo ? streamInfo.totalSamples : null,
    duration: streamInfo ? streamInfo.duration : 0,
    md5: streamInfo ? streamInfo.md5 : '',
    minBlockSize: streamInfo ? streamInfo.minBlockSize : null,
    maxBlockSize: streamInfo ? streamInfo.maxBlockSize : null,
    minFrameSize: streamInfo ? streamInfo.minFrameSize : null,
    maxFrameSize: streamInfo ? streamInfo.maxFrameSize : null,
    fileSize,
    hasCover: pictures.length > 0,
    coverUrl: null,
    cover: null,
    pictures: pictures.map((picture) => ({
      type: picture.type,
      mime: picture.mime,
      description: picture.description,
      width: picture.width,
      height: picture.height,
      depth: picture.depth,
      size: picture.data.length,
    })),
  };
}

export async function readFlacMetadata(filePath) {
  const stat = await fsp.stat(filePath);
  const cacheKey = `${filePath}:${stat.size}:${Math.floor(stat.mtimeMs)}`;
  if (metadataCache.has(cacheKey)) return metadataCache.get(cacheKey);

  const handle = await fsp.open(filePath, 'r');
  try {
    let offset = 0;
    let header = await readExact(handle, 4, 0);
    if (header.subarray(0, 3).toString('latin1') === 'ID3') {
      const id3 = await readExact(handle, 10, 0);
      const size =
        ((id3[6] & 0x7f) << 21) |
        ((id3[7] & 0x7f) << 14) |
        ((id3[8] & 0x7f) << 7) |
        (id3[9] & 0x7f);
      offset = 10 + size;
      header = await readExact(handle, 4, offset);
    }
    if (header.toString('latin1') !== 'fLaC') throw new Error('不是有效的 FLAC 文件');
    offset += 4;

    let streamInfo = null;
    let vendor = '';
    let tags = [];
    const pictures = [];

    for (let index = 0; index < 256; index += 1) {
      const blockHeader = await readExact(handle, 4, offset);
      offset += 4;
      const last = (blockHeader[0] & 0x80) !== 0;
      const type = blockHeader[0] & 0x7f;
      const length = blockHeader.readUIntBE(1, 3);
      if (length > 16 * 1024 * 1024) throw new Error('FLAC 元数据块过大');
      if (type === 0 || type === 4 || type === 6) {
        const block = await readExact(handle, length, offset);
        if (type === 0) streamInfo = parseStreamInfo(block);
        else if (type === 4) {
          const comment = parseVorbisComment(block);
          vendor = comment.vendor || vendor;
          tags = tags.concat(comment.tags);
        } else {
          const picture = parsePicture(block);
          if (picture) pictures.push(picture);
        }
      }
      offset += length;
      if (last) break;
    }

    const metadata = buildMetadata({
      streamInfo,
      tags,
      vendor,
      pictures,
      fileSize: stat.size,
    });

    const cover =
      pictures.find((picture) => picture.type === 3) ||
      pictures.find((picture) => COVER_MIME_EXT.has(String(picture.mime || '').toLowerCase()));
    if (cover) {
      try {
        const saved = await saveCover(cover);
        if (saved) {
          metadata.coverUrl = saved.url;
          metadata.cover = saved.meta;
        }
      } catch {
        
      }
    }

    if (metadataCache.size > 200) {
      const oldest = metadataCache.keys().next().value;
      if (oldest) metadataCache.delete(oldest);
    }
    metadataCache.set(cacheKey, metadata);
    return metadata;
  } finally {
    await handle.close();
  }
}
