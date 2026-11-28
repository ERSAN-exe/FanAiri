import fsp from 'node:fs/promises';
import path from 'node:path';
import { EVENTS_DIR } from './store.mjs';
import { MORE_MORE_JUMP_EVENTS } from './event-data.mjs';
import { getLibrary } from './library.mjs';
import { ensureThumb, thumbFileName } from './thumbs.mjs';

function resUrl(relative) {
  const safe = String(relative)
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `/res/events/${safe}`;
}

function thumbRelative(relative) {
  return `.thumbs/${thumbFileName(relative)}`;
}

async function exists(file) {
  try {
    await fsp.access(file);
    return true;
  } catch {
    return false;
  }
}

export async function buildEvents() {
  const library = await getLibrary();
  const normalizeKey = (value) => String(value || '').normalize('NFC');
  const songs = new Map(
    (library.songs || []).map((song) => [normalizeKey(song.file), song]),
  );
  const events = [];

  for (const info of MORE_MORE_JUMP_EVENTS) {
    const dir = path.join(EVENTS_DIR, info.folder);
    const bannerCandidates = [
      'banner_event_story.png',
      `event_${info.eventId}_event_story_banner.png`,
      `event_${info.eventId}_banner.png`,
      'WLbanner.png',
      'banner.png',
    ];
    let bannerName = '';
    for (const candidate of bannerCandidates) {
      if (await exists(path.join(dir, candidate))) {
        bannerName = candidate;
        break;
      }
    }
    if (!bannerName) continue;
    const bgCandidates = [
      'bg.png',
      `event_${info.eventId}_banner.png`,
      'WLbanner.png',
      'banner.png',
      `event_${info.eventId}_event_story_banner.png`,
    ];
    let bgName = '';
    for (const candidate of bgCandidates) {
      if (await exists(path.join(dir, candidate))) {
        bgName = candidate;
        break;
      }
    }
    const logoCandidates = ['logo.png', `event_${info.eventId}_logo.png`];
    let logoName = '';
    for (const candidate of logoCandidates) {
      if (await exists(path.join(dir, candidate))) {
        logoName = candidate;
        break;
      }
    }
    const bannerRelative = `${info.folder}/${bannerName}`;
    const bgRelative = bgName ? `${info.folder}/${bgName}` : '';
    const logoRelative = logoName ? `${info.folder}/${logoName}` : '';
    await Promise.all(
      [bannerRelative, bgRelative, logoRelative]
        .filter(Boolean)
        .map((relative) =>
          ensureThumb(
            path.join(EVENTS_DIR, relative),
            path.join(EVENTS_DIR, thumbRelative(relative)),
            { maxEdge: 720, quality: 74 },
          ),
        ),
    );
    const song =
      info.category === 'box' && info.songFile
        ? songs.get(normalizeKey(info.songFile)) || null
        : null;
    events.push({
      id: info.eventId,
      folder: info.folder,
      name: info.nameZh,
      nameZh: info.nameZh,
      nameEn: info.nameEn,
      nameJp: info.nameJp,
      attribute: info.attribute,
      category: info.category || 'box',
      period: info.period,
      startAt: info.startAt || '',
      endAt: info.endAt || '',
      summary: info.summary,
      bannerUrl: resUrl(bannerRelative),
      bannerThumb: resUrl(thumbRelative(bannerRelative)),
      bgUrl: bgRelative ? resUrl(bgRelative) : '',
      bgThumb: bgRelative ? resUrl(thumbRelative(bgRelative)) : '',
      logoUrl: logoRelative ? resUrl(logoRelative) : '',
      logoThumb: logoRelative ? resUrl(thumbRelative(logoRelative)) : '',
      song: song
        ? {
            title: song.title || info.songTitle,
            file: song.file,
            url: song.url,
            artist: song.artist || '',
            duration: song.duration || 0,
            cover: song.cover || null,
          }
        : null,
      sekaiUrl: `https://sekai.best/event/${info.eventId}`,
    });
  }

  return events.sort((a, b) => b.id - a.id);
}
