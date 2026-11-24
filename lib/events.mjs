import fsp from 'node:fs/promises';
import path from 'node:path';
import { EVENTS_DIR } from './store.mjs';
import { MORE_MORE_JUMP_EVENTS } from './event-data.mjs';
import { getLibrary } from './library.mjs';

function resUrl(relative) {
  const safe = String(relative)
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `/res/events/${safe}`;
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
    const banner = path.join(dir, 'banner_event_story.png');
    if (!(await exists(banner))) continue;
    const bg = path.join(dir, 'bg.png');
    const logo = path.join(dir, 'logo.png');
    const song = songs.get(normalizeKey(info.songFile)) || null;
    events.push({
      id: info.eventId,
      folder: info.folder,
      name: info.nameZh,
      nameZh: info.nameZh,
      nameEn: info.nameEn,
      nameJp: info.nameJp,
      attribute: info.attribute,
      period: info.period,
      summary: info.summary,
      bannerUrl: resUrl(`${info.folder}/banner_event_story.png`),
      bgUrl: (await exists(bg)) ? resUrl(`${info.folder}/bg.png`) : '',
      logoUrl: (await exists(logo)) ? resUrl(`${info.folder}/logo.png`) : '',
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
