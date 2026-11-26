import fsp from 'node:fs/promises';
import path from 'node:path';
import { format } from 'node:util';
import { USR_DIR } from './store.mjs';

export const RUNTIME_LOG_FILE = path.join(USR_DIR, 'runtime.log');
export const MAX_RUNTIME_LOG_ENTRIES = 600;

const MAX_MESSAGE_LENGTH = 8000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const buffer = [];
let appendChain = Promise.resolve();
let writesSinceCompact = 0;
let consoleCaptured = false;

function normalizeLevel(level) {
  const value = String(level || 'info').toLowerCase();
  if (['info', 'warn', 'error', 'debug'].includes(value)) return value;
  return 'info';
}

function normalizeMessage(message) {
  const text = String(message ?? '').replace(/\r\n/g, '\n').trim();
  if (text.length <= MAX_MESSAGE_LENGTH) return text;
  return `${text.slice(0, MAX_MESSAGE_LENGTH)}…（已截断）`;
}

function parseEntry(line) {
  if (!line) return null;
  try {
    const parsed = JSON.parse(line);
    if (!parsed || !parsed.at || !parsed.message) return null;
    return {
      at: String(parsed.at),
      level: normalizeLevel(parsed.level),
      message: normalizeMessage(parsed.message),
    };
  } catch {
    return null;
  }
}

async function readTail(file, maxBytes) {
  let handle;
  try {
    handle = await fsp.open(file, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size <= 0) return { raw: '', truncated: false };
    const start = Math.max(0, stat.size - maxBytes);
    const length = Math.min(maxBytes, stat.size - start);
    const chunk = Buffer.alloc(length);
    await handle.read(chunk, 0, length, start);
    return { raw: chunk.toString('utf8'), truncated: start > 0 };
  } catch {
    return { raw: '', truncated: false };
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function compactLogFile() {
  let stat;
  try {
    stat = await fsp.stat(RUNTIME_LOG_FILE);
  } catch {
    return;
  }
  if (stat.size <= MAX_FILE_BYTES) return;
  const { raw } = await readTail(RUNTIME_LOG_FILE, MAX_FILE_BYTES);
  const lines = raw
    .split('\n')
    .filter(Boolean)
    .map(parseEntry)
    .filter(Boolean)
    .slice(-MAX_RUNTIME_LOG_ENTRIES);
  await fsp
    .writeFile(RUNTIME_LOG_FILE, `${lines.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8')
    .catch(() => {});
}

function persist(entry) {
  const line = `${JSON.stringify(entry)}\n`;
  const write = async () => {
    await fsp.appendFile(RUNTIME_LOG_FILE, line, 'utf8');
    writesSinceCompact += 1;
    if (writesSinceCompact >= 500) {
      writesSinceCompact = 0;
      await compactLogFile();
    }
  };
  appendChain = appendChain.then(write, write).catch(() => {});
}

export function recordLog(level, message) {
  const text = normalizeMessage(message);
  if (!text) return null;
  const entry = {
    at: new Date().toISOString(),
    level: normalizeLevel(level),
    message: text,
  };
  buffer.push(entry);
  if (buffer.length > MAX_RUNTIME_LOG_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_RUNTIME_LOG_ENTRIES);
  }
  persist(entry);
  return entry;
}

export function listRuntimeLogs({ limit = 200 } = {}) {
  const count = Math.min(
    MAX_RUNTIME_LOG_ENTRIES,
    Math.max(1, Number(limit) || 200),
  );
  return buffer.slice(-count).reverse();
}

export function flushRuntimeLogs() {
  return appendChain;
}

export async function initRuntimeLogs() {
  await fsp.mkdir(USR_DIR, { recursive: true }).catch(() => {});
  const { raw, truncated } = await readTail(RUNTIME_LOG_FILE, MAX_FILE_BYTES);
  if (!raw) return;
  let lines = raw.split('\n').filter(Boolean);
  if (truncated && lines.length) lines = lines.slice(1);
  const entries = lines
    .map(parseEntry)
    .filter(Boolean)
    .slice(-MAX_RUNTIME_LOG_ENTRIES);
  if (entries.length) buffer.unshift(...entries);
  if (truncated) await compactLogFile();
}

/**
 * 接管 console 输出，写入运行日志；原始输出仍会照常打印到 stdout。
 * 只应在服务启动流程中调用一次。
 */
export function installConsoleCapture() {
  if (consoleCaptured) return;
  consoleCaptured = true;
  const levels = {
    log: 'info',
    info: 'info',
    warn: 'warn',
    error: 'error',
    debug: 'debug',
  };
  for (const [method, level] of Object.entries(levels)) {
    const original = console[method];
    if (typeof original !== 'function') continue;
    console[method] = (...args) => {
      let message;
      try {
        message = format(...args);
      } catch {
        message = args.map((arg) => String(arg)).join(' ');
      }
      recordLog(level, message);
      original.apply(console, args);
    };
  }
}
