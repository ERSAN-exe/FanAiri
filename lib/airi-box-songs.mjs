/**
 * 桃井爱莉焦点活动（箱活）箱曲映射 
 * 数据依据 Project SEKAI master DB 的 eventMusics / events 与 Sekaipedia 的
 * MORE MORE JUMP! 活动列表整理；顺序为从第一箱到最新一箱 
 */
export const AIRI_BOX_SONGS = [
  {
    boxNumber: 1,
    label: '一箱曲',
    eventId: 5,
    eventName: '此时此地再次启程！',
    title: 'モア！ジャンプ！モア！',
    releasedAt: '2020-11-19',
  },
  {
    boxNumber: 2,
    label: '二箱曲',
    eventId: 31,
    eventName: 'Happy lovely everyday!',
    title: 'アイスドロップ',
    releasedAt: '2021-08-18',
  },
  {
    boxNumber: 3,
    label: '三箱曲',
    eventId: 67,
    eventName: '在蓝天下追逐光芒',
    title: 'パラソルサイダー',
    releasedAt: '2022-08-10',
  },
  {
    boxNumber: 4,
    label: '四箱曲',
    eventId: 92,
    eventName: 'Re-tie Friendship',
    title: 'ももいろの鍵',
    releasedAt: '2023-04-21',
  },
  {
    boxNumber: 5,
    label: '五箱曲',
    eventId: 138,
    eventName: 'Chase my IDEAL IDOL！',
    title: 'キラー',
    releasedAt: '2024-07-31',
  },
  {
    boxNumber: 6,
    label: '六箱曲',
    eventId: 168,
    eventName: 'Cheer with my Heart!',
    title: 'イレヴンス',
    releasedAt: '2025-05-23',
  },
  {
    boxNumber: 7,
    label: '七箱曲',
    eventId: 198,
    eventName: 'Open up new horizons！',
    title: 'カラフルファンデーション',
    releasedAt: '2026-03-10',
  },
];

export function normalizeSongKey(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s!！?？.,，、:：;；'"“”‘’\-–—_・·]+/g, '');
}

const BOX_BY_KEY = new Map(
  AIRI_BOX_SONGS.map((song) => [normalizeSongKey(song.title), song]),
);

export function findAiriBoxSong(...values) {
  for (const value of values) {
    const found = BOX_BY_KEY.get(normalizeSongKey(value));
    if (found) return found;
  }
  return null;
}
