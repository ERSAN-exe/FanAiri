import crypto from 'node:crypto';
import path from 'node:path';
import { USR_DIR, readJson, writeJsonAtomic, withLock } from './store.mjs';

const METRICS_FILE = path.join(USR_DIR, 'metrics.json');
const MAX_DAYS = 31;
const MAX_UNIQUES_PER_DAY = 5000;
const EMPTY_TOTALS = {
  pageViews: 0,
  registrationAttempts: 0,
  registrations: 0,
  loginAttempts: 0,
  logins: 0,
  works: 0,
  messages: 0,
};

function emptyDay() {
  return {
    pageViews: 0,
    uniques: [],
    registrationAttempts: 0,
    registrations: 0,
    loginAttempts: 0,
    logins: 0,
    works: 0,
    messages: 0,
  };
}

const state = {
  startedAt: new Date().toISOString(),
  totals: { ...EMPTY_TOTALS },
  days: {},
};

let initialized = false;
let saveTimer = null;

function dayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeDay(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    ...emptyDay(),
    ...source,
    uniques: Array.isArray(source.uniques)
      ? source.uniques.filter((item) => typeof item === 'string').slice(-MAX_UNIQUES_PER_DAY)
      : [],
  };
}

function ensureDay() {
  const key = dayKey();
  if (!state.days[key]) state.days[key] = emptyDay();
  return state.days[key];
}

function prune() {
  const keys = Object.keys(state.days).sort();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_DAYS))) delete state.days[key];
}

async function persist() {
  prune();
  await withLock('metrics', () => writeJsonAtomic(METRICS_FILE, state));
}

function schedulePersist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persist().catch((error) => console.error('[metrics]', error));
  }, 800);
  saveTimer.unref?.();
}

export async function initMetrics() {
  if (initialized) return;
  const stored = await readJson(METRICS_FILE, null);
  if (stored && typeof stored === 'object' && stored.days && typeof stored.days === 'object') {
    state.startedAt = typeof stored.startedAt === 'string' ? stored.startedAt : state.startedAt;
    state.totals = { ...EMPTY_TOTALS, ...(stored.totals || {}) };
    state.days = {};
    for (const [key, value] of Object.entries(stored.days)) {
      state.days[key] = normalizeDay(value);
    }
    prune();
  }
  initialized = true;
}

export async function flushMetrics() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await persist();
}

function bump(field) {
  const day = ensureDay();
  state.totals[field] = (state.totals[field] || 0) + 1;
  day[field] = (day[field] || 0) + 1;
  schedulePersist();
}

export function recordVisit({ ip, userAgent }) {
  const day = ensureDay();
  state.totals.pageViews = (state.totals.pageViews || 0) + 1;
  day.pageViews = (day.pageViews || 0) + 1;
  const visitor = crypto
    .createHash('sha256')
    .update(`${ip || 'unknown'}|${userAgent || ''}|${dayKey()}`)
    .digest('hex')
    .slice(0, 16);
  if (day.uniques.length < MAX_UNIQUES_PER_DAY && !day.uniques.includes(visitor)) {
    day.uniques.push(visitor);
  }
  schedulePersist();
}

export function recordRegistrationAttempt() {
  bump('registrationAttempts');
}

export function recordRegistrationSuccess() {
  bump('registrations');
}

export function recordLoginAttempt() {
  bump('loginAttempts');
}

export function recordLoginSuccess() {
  bump('logins');
}

export function recordContent(kind) {
  if (kind === 'works' || kind === 'messages') bump(kind);
}

function daySnapshot(key, raw) {
  const day = raw ? normalizeDay(raw) : emptyDay();
  return {
    date: key,
    pageViews: day.pageViews,
    uniqueVisitors: day.uniques.length,
    registrationAttempts: day.registrationAttempts,
    registrations: day.registrations,
    loginAttempts: day.loginAttempts,
    logins: day.logins,
    works: day.works,
    messages: day.messages,
  };
}

export function getMetricsSnapshot() {
  const todayKey = dayKey();
  const today = daySnapshot(todayKey, state.days[todayKey]);
  const days = Object.keys(state.days)
    .sort()
    .slice(-14)
    .map((key) => daySnapshot(key, state.days[key]));
  const totals = { ...EMPTY_TOTALS, ...state.totals };
  totals.registrationFailures = Math.max(
    0,
    (totals.registrationAttempts || 0) - (totals.registrations || 0),
  );
  return {
    startedAt: state.startedAt,
    totals,
    today: {
      ...today,
      registrationFailures: Math.max(
        0,
        (today.registrationAttempts || 0) - (today.registrations || 0),
      ),
    },
    days,
  };
}
