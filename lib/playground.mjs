import path from 'node:path';
import {
  USR_DIR,
  readJson,
  writeJsonAtomic,
  withLock,
  isoNow,
} from './store.mjs';
import { getPublicUser } from './auth.mjs';
import { HttpError } from './http.mjs';

const SCORES_FILE = path.join(USR_DIR, 'playground-scores.json');
const USER_ID_PATTERN = /^u_[a-z0-9]+$/;
const MAX_SCORE = 1_000_000;
const MAX_ROWS_PER_BOARD = 500;

export const PLAYGROUND_GAMES = {
  chibijump: {
    name: 'ChibiJUMP',
    difficulties: {
      easy: { label: '简单', note: '更宽的落板 · 更慢的移动速度' },
      normal: { label: '普通', note: '标准落板与移动速度' },
      hard: { label: '困难', note: '窄落板 · 高速移动' },
    },
  },
  flappychibi: {
    name: 'FlappyChibi',
    difficulties: {
      normal: { label: '经典', note: '经典飞行挑战' },
    },
  },
  chibidino: {
    name: 'ChibiDino',
    difficulties: {
      normal: { label: '经典', note: '无尽奔跑挑战' },
    },
  },
  chibitower: {
    name: '叠叠乐',
    difficulties: {
      normal: { label: '经典', note: '叠得越高越好' },
    },
  },
};

function normalizeScoreRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [game, difficulties] of Object.entries(PLAYGROUND_GAMES)) {
    const rawGame = raw[game];
    if (!rawGame || typeof rawGame !== 'object' || Array.isArray(rawGame)) continue;
    const gameRecord = {};
    for (const difficulty of Object.keys(difficulties.difficulties)) {
      const rawBoard = rawGame[difficulty];
      if (!rawBoard || typeof rawBoard !== 'object' || Array.isArray(rawBoard)) continue;
      const board = {};
      for (const [userId, rawEntry] of Object.entries(rawBoard)) {
        if (!USER_ID_PATTERN.test(userId)) continue;
        const best = Math.floor(Number(rawEntry?.best));
        if (!Number.isFinite(best) || best < 0) continue;
        board[userId] = {
          best: Math.min(MAX_SCORE, best),
          updatedAt: typeof rawEntry?.updatedAt === 'string' ? rawEntry.updatedAt : '',
        };
      }
      if (Object.keys(board).length) gameRecord[difficulty] = board;
    }
    if (Object.keys(gameRecord).length) result[game] = gameRecord;
  }
  return result;
}

async function readScores() {
  return normalizeScoreRecord(await readJson(SCORES_FILE, {}));
}

function sortedBoard(board) {
  return Object.entries(board || {})
    .map(([userId, entry]) => ({ userId, ...entry }))
    .sort((a, b) => {
      if (b.best !== a.best) return b.best - a.best;
      return (Date.parse(a.updatedAt || 0) || 0) - (Date.parse(b.updatedAt || 0) || 0);
    });
}

function publicBoard(board, viewerId = '') {
  const rows = sortedBoard(board).slice(0, MAX_ROWS_PER_BOARD);
  return rows.map((entry, index) => ({
    rank: index + 1,
    userId: entry.userId,
    user: getPublicUser(entry.userId),
    best: entry.best,
    updatedAt: entry.updatedAt || '',
    mine: Boolean(viewerId && entry.userId === viewerId),
  }));
}

export async function getPlaygroundScores(viewer = null) {
  const record = await readScores();
  const viewerId = viewer?.id || '';
  const boards = {};
  const me = {};
  for (const [game, config] of Object.entries(PLAYGROUND_GAMES)) {
    boards[game] = {};
    me[game] = {};
    for (const difficulty of Object.keys(config.difficulties)) {
      const rawBoard = record[game]?.[difficulty] || {};
      const rows = publicBoard(rawBoard, viewerId);
      boards[game][difficulty] = rows;
      const mine = viewerId ? rows.find((row) => row.mine) : null;
      me[game][difficulty] = mine
        ? { best: mine.best, rank: mine.rank, updatedAt: mine.updatedAt }
        : { best: record[game]?.[difficulty]?.[viewerId]?.best ?? null, rank: null, updatedAt: '' };
    }
  }
  return {
    games: Object.fromEntries(
      Object.entries(PLAYGROUND_GAMES).map(([gameId, config]) => [
        gameId,
        {
          name: config.name,
          difficulties: Object.entries(config.difficulties).map(([id, item]) => ({ id, ...item })),
        },
      ]),
    ),
    boards,
    me,
    viewer: viewer ? getPublicUser(viewer.id) : null,
  };
}

export async function submitPlaygroundScore({ userId, game, difficulty, score }) {
  if (!USER_ID_PATTERN.test(String(userId || ''))) {
    throw new HttpError(401, '请先登录后再提交成绩', 'unauthorized');
  }
  const gameConfig = PLAYGROUND_GAMES[game];
  if (!gameConfig || !gameConfig.difficulties[difficulty]) {
    throw new HttpError(400, '未知的小游戏或难度', 'invalid_game');
  }
  const numericScore = Math.floor(Number(score));
  if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > MAX_SCORE) {
    throw new HttpError(400, '成绩数据无效', 'invalid_score');
  }
  return withLock('playground-scores', async () => {
    const record = await readScores();
    const board = (record[game] ||= {})[difficulty] ||= {};
    const previous = Number(board[userId]?.best);
    const previousBest = Number.isFinite(previous) && previous >= 0 ? previous : 0;
    const improved = numericScore > previousBest;
    if (improved) {
      board[userId] = { best: numericScore, updatedAt: isoNow() };
      await writeJsonAtomic(SCORES_FILE, record);
    }
    const rows = publicBoard(board, userId);
    const mine = rows.find((row) => row.mine);
    const best = Math.max(previousBest, numericScore);
    const rank = improved ? mine?.rank || rows.findIndex((row) => row.userId === userId) + 1 : null;
    return {
      game,
      difficulty,
      score: numericScore,
      previousBest: improved ? previousBest : previousBest,
      best,
      improved,
      rank: rank && rank > 0 ? rank : null,
      mine,
      board: rows,
    };
  });
}
