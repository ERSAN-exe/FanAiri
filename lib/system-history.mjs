import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { USR_DIR, readJson, writeJsonAtomic, withLock } from './store.mjs';

const execFileAsync = promisify(execFile);

const HISTORY_FILE = path.join(USR_DIR, 'system-history.json');
const SAMPLE_MS = 1000;
const PERSIST_MS = 5 * 60 * 1000;
const MAX_RAW_SAMPLES = 3600; // 约 1 小时（1 秒采样）
const MAX_MINUTE_BUCKETS = 2 * 24 * 60; // 48 小时
const MAX_HOUR_BUCKETS = 90 * 24; // 90 天
const MAX_DAY_BUCKETS = 370; // 约 1 年

export const SYSTEM_RANGES = {
  '1min': { label: '1 分钟', durationMs: 60 * 1000, source: 'raw', sampleMs: SAMPLE_MS },
  '1h': { label: '1 小时', durationMs: 60 * 60 * 1000, source: 'raw', sampleMs: SAMPLE_MS },
  '1d': { label: '1 天', durationMs: 24 * 60 * 60 * 1000, source: 'minutes', sampleMs: 60 * 1000 },
  '1w': { label: '1 周', durationMs: 7 * 24 * 60 * 60 * 1000, source: 'hours', sampleMs: 60 * 60 * 1000 },
  '1m': { label: '1 个月', durationMs: 30 * 24 * 60 * 60 * 1000, source: 'hours', sampleMs: 60 * 60 * 1000 },
  '1y': { label: '1 年', durationMs: 365 * 24 * 60 * 60 * 1000, source: 'days', sampleMs: 24 * 60 * 60 * 1000 },
};

const state = {
  startedAt: null,
  samples: [],
  minutes: {},
  hours: {},
  days: {},
};

let initialized = false;
let sampleTimer = null;
let saveTimer = null;
let sampling = false;
let previousCpuTimes = readCpuTimes();
let previousNetwork = null;

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function readCpuTimes() {
  return os.cpus().reduce(
    (total, cpu) => {
      const times = cpu.times || {};
      total.idle += Number(times.idle) || 0;
      total.all +=
        (Number(times.user) || 0) +
        (Number(times.nice) || 0) +
        (Number(times.sys) || 0) +
        (Number(times.irq) || 0) +
        (Number(times.idle) || 0);
      return total;
    },
    { idle: 0, all: 0 },
  );
}

function cpuUsagePercent(previous, current) {
  const total = current.all - previous.all;
  const idle = current.idle - previous.idle;
  if (!(total > 0)) return 0;
  return round1(Math.min(100, Math.max(0, (1 - idle / total) * 100)));
}

export async function readNetworkCounters() {
  if (process.platform === 'darwin') return readMacNetworkCounters();
  try {
    const raw = await fsp.readFile('/proc/net/dev', 'utf8');
    const names = [];
    let rx = 0;
    let tx = 0;
    for (const line of raw.split('\n').slice(2)) {
      const [rawName, rawValues] = line.split(':');
      if (!rawName || !rawValues) continue;
      const name = rawName.trim();
      if (!name || name === 'lo') continue;
      const values = rawValues.trim().split(/\s+/).map(Number);
      if (values.length < 9) continue;
      names.push(name);
      rx += values[0] || 0;
      tx += values[8] || 0;
    }
    return { at: Date.now(), names, rx, tx };
  } catch {
    return null;
  }
}

async function readMacNetworkCounters() {
  try {
    const { stdout } = await execFileAsync('netstat', ['-ib'], {
      timeout: 3000,
      maxBuffer: 1024 * 1024,
    });
    const interfaces = new Map();
    for (const line of stdout.split('\n').slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 11) continue;
      const name = parts[0].replace(/\*$/, '');
      if (!name || /^(lo|utun|awdl|llw|gif|stf|bridge|ap|anpi)/i.test(name)) continue;
      const rx = Number(parts[6]);
      const tx = Number(parts[9]);
      if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
      const previous = interfaces.get(name) || { rx: 0, tx: 0 };
      interfaces.set(name, {
        rx: Math.max(previous.rx, rx),
        tx: Math.max(previous.tx, tx),
      });
    }
    let rx = 0;
    let tx = 0;
    for (const item of interfaces.values()) {
      rx += item.rx;
      tx += item.tx;
    }
    return { at: Date.now(), names: [...interfaces.keys()], rx, tx };
  } catch {
    return null;
  }
}

function pruneMap(map, maxEntries) {
  const keys = Object.keys(map)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  for (const key of keys.slice(0, Math.max(0, keys.length - maxEntries))) delete map[key];
}

function addAggregate(map, bucketMs, sample, maxEntries) {
  const bucketAt = Math.floor(sample.t / bucketMs) * bucketMs;
  const key = String(bucketAt);
  let entry = map[key];
  if (!entry) {
    entry = {
      t: bucketAt,
      n: 0,
      cpu: 0,
      memory: 0,
      memoryService: 0,
      memoryOther: 0,
      rx: 0,
      tx: 0,
      rxN: 0,
      txN: 0,
    };
    map[key] = entry;
  }
  entry.n += 1;
  entry.cpu += sample.cpu;
  entry.memory += sample.memory;
  entry.memoryService += sample.memoryService;
  entry.memoryOther += sample.memoryOther;
  if (Number.isFinite(sample.rx)) {
    entry.rx += sample.rx;
    entry.rxN += 1;
  }
  if (Number.isFinite(sample.tx)) {
    entry.tx += sample.tx;
    entry.txN += 1;
  }
  pruneMap(map, maxEntries);
}

async function collectSample() {
  if (sampling) return;
  sampling = true;
  try {
    const currentCpu = readCpuTimes();
    const cpu = cpuUsagePercent(previousCpuTimes, currentCpu);
    previousCpuTimes = currentCpu;
    const totalMemory = os.totalmem();
    const usedMemory = Math.max(0, totalMemory - os.freemem());
    const rssMemory = Math.max(0, Number(process.memoryUsage().rss) || 0);
    const serviceMemory = Math.min(usedMemory, rssMemory);
    const memory = totalMemory > 0 ? round1((usedMemory / totalMemory) * 100) : 0;
    const memoryService =
      totalMemory > 0 ? Math.min(memory, round1((serviceMemory / totalMemory) * 100)) : 0;
    const memoryOther = round1(Math.max(0, memory - memoryService));
    const network = await readNetworkCounters();
    let rx = null;
    let tx = null;
    if (network && previousNetwork && network.at > previousNetwork.at) {
      const elapsed = Math.max(1, (network.at - previousNetwork.at) / 1000);
      rx = Math.max(0, (network.rx - previousNetwork.rx) / elapsed);
      tx = Math.max(0, (network.tx - previousNetwork.tx) / elapsed);
    } else if (network) {
      rx = 0;
      tx = 0;
    }
    previousNetwork = network;
    const sample = { t: Date.now(), cpu, memory, memoryService, memoryOther, rx, tx };
    state.samples.push(sample);
    if (state.samples.length > MAX_RAW_SAMPLES) {
      state.samples.splice(0, state.samples.length - MAX_RAW_SAMPLES);
    }
    addAggregate(state.minutes, 60 * 1000, sample, MAX_MINUTE_BUCKETS);
    addAggregate(state.hours, 60 * 60 * 1000, sample, MAX_HOUR_BUCKETS);
    addAggregate(state.days, 24 * 60 * 60 * 1000, sample, MAX_DAY_BUCKETS);
    schedulePersist();
  } finally {
    sampling = false;
  }
}

function normalizeAggregate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const t = Number(raw.t);
  const n = Number(raw.n);
  if (!Number.isFinite(t) || !Number.isFinite(n) || n <= 0) return null;
  const memory = Number(raw.memory) || 0;
  const memoryService = Number.isFinite(Number(raw.memoryService)) ? Number(raw.memoryService) : 0;
  const memoryOther = Number.isFinite(Number(raw.memoryOther))
    ? Number(raw.memoryOther)
    : Math.max(0, memory - memoryService);
  return {
    t,
    n,
    cpu: Number(raw.cpu) || 0,
    memory,
    memoryService,
    memoryOther,
    rx: Number(raw.rx) || 0,
    tx: Number(raw.tx) || 0,
    rxN: Number(raw.rxN) || 0,
    txN: Number(raw.txN) || 0,
  };
}

function normalizeMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const value of Object.values(raw)) {
    const entry = normalizeAggregate(value);
    if (entry) result[String(entry.t)] = entry;
  }
  return result;
}

function aggregatePoint(entry) {
  const count = Math.max(1, entry.n);
  return {
    t: entry.t,
    cpu: round1(entry.cpu / count),
    memory: round1(entry.memory / count),
    memoryService: round1(entry.memoryService / count),
    memoryOther: round1(entry.memoryOther / count),
    rx: entry.rxN > 0 ? Math.round(entry.rx / entry.rxN) : null,
    tx: entry.txN > 0 ? Math.round(entry.tx / entry.txN) : null,
  };
}

function averageOf(rows, key) {
  const values = rows.map((row) => row[key]).filter((value) => Number.isFinite(value));
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function downsample(rows, maxPoints = 180) {
  if (rows.length <= maxPoints) return rows;
  const result = [];
  for (let index = 0; index < maxPoints; index += 1) {
    const start = Math.floor((index * rows.length) / maxPoints);
    const end = Math.max(start + 1, Math.floor(((index + 1) * rows.length) / maxPoints));
    const slice = rows.slice(start, end);
    const rx = averageOf(slice, 'rx');
    const tx = averageOf(slice, 'tx');
    result.push({
      t: slice[Math.floor(slice.length / 2)].t,
      cpu: round1(averageOf(slice, 'cpu') || 0),
      memory: round1(averageOf(slice, 'memory') || 0),
      memoryService: round1(averageOf(slice, 'memoryService') || 0),
      memoryOther: round1(averageOf(slice, 'memoryOther') || 0),
      rx: rx === null ? null : Math.round(rx),
      tx: tx === null ? null : Math.round(tx),
    });
  }
  return result;
}

function rawPoints(from) {
  return state.samples
    .filter((sample) => sample.t >= from)
    .map((sample) => ({ ...sample }));
}

function bucketPoints(map, from) {
  return Object.values(map)
    .filter((entry) => Number(entry.t) >= from)
    .sort((a, b) => a.t - b.t)
    .map(aggregatePoint);
}

export async function initSystemHistory() {
  if (initialized) return;
  const stored = await readJson(HISTORY_FILE, null);
  if (stored && typeof stored === 'object') {
    state.startedAt =
      typeof stored.startedAt === 'string' ? stored.startedAt : new Date().toISOString();
    state.samples = Array.isArray(stored.samples)
      ? stored.samples
          .filter((sample) => sample && Number.isFinite(Number(sample.t)))
          .map((sample) => ({
            t: Number(sample.t),
            cpu: round1(sample.cpu),
            memory: round1(sample.memory),
            memoryService: round1(sample.memoryService),
            memoryOther: Number.isFinite(Number(sample.memoryOther))
              ? round1(sample.memoryOther)
              : Math.max(0, round1(sample.memory) - round1(sample.memoryService)),
            rx:
              sample.rx === null || sample.rx === undefined || sample.rx === ''
                ? null
                : Number.isFinite(Number(sample.rx))
                  ? Number(sample.rx)
                  : null,
            tx:
              sample.tx === null || sample.tx === undefined || sample.tx === ''
                ? null
                : Number.isFinite(Number(sample.tx))
                  ? Number(sample.tx)
                  : null,
          }))
          .slice(-MAX_RAW_SAMPLES)
      : [];
    state.minutes = normalizeMap(stored.minutes);
    state.hours = normalizeMap(stored.hours);
    state.days = normalizeMap(stored.days);
    pruneMap(state.minutes, MAX_MINUTE_BUCKETS);
    pruneMap(state.hours, MAX_HOUR_BUCKETS);
    pruneMap(state.days, MAX_DAY_BUCKETS);
  } else {
    state.startedAt = new Date().toISOString();
  }
  initialized = true;
  await collectSample().catch((error) => console.error('[system-history]', error));
  sampleTimer = setInterval(() => {
    collectSample().catch((error) => console.error('[system-history]', error));
  }, SAMPLE_MS);
  sampleTimer.unref?.();
}

async function persist() {
  await withLock('system-history', () =>
    writeJsonAtomic(HISTORY_FILE, {
      startedAt: state.startedAt || new Date().toISOString(),
      samples: state.samples,
      minutes: state.minutes,
      hours: state.hours,
      days: state.days,
    }),
  );
}

function schedulePersist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persist().catch((error) => console.error('[system-history]', error));
  }, PERSIST_MS);
  saveTimer.unref?.();
}

export async function flushSystemHistory() {
  if (sampleTimer) {
    clearInterval(sampleTimer);
    sampleTimer = null;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await persist();
}

export function getSystemHistory(range = '1h') {
  const key = Object.prototype.hasOwnProperty.call(SYSTEM_RANGES, range) ? range : '1h';
  const config = SYSTEM_RANGES[key];
  const now = Date.now();
  const from = now - config.durationMs;
  let rows;
  if (config.source === 'raw') rows = rawPoints(from);
  else if (config.source === 'minutes') rows = bucketPoints(state.minutes, from);
  else if (config.source === 'hours') rows = bucketPoints(state.hours, from);
  else rows = bucketPoints(state.days, from);
  const points = downsample(rows);
  return {
    range: key,
    label: config.label,
    from,
    to: now,
    sampleMs: config.sampleMs,
    generatedAt: new Date(now).toISOString(),
    networkAvailable: points.some((point) => point.rx !== null || point.tx !== null),
    points,
  };
}

