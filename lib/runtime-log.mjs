import fsp from 'node:fs/promises';
import path from 'node:path';
import { format } from 'node:util';
import { USR_DIR } from './store.mjs';

export const RUNTIME_LOG_FILE = path.join(USR_DIR, 'runtime.log');

const MAX_MESSAGE_LENGTH = 8000;
const buffer = [];
let appendChain = Promise.resolve();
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

function persist(entry) {
  const line = `${JSON.stringify(entry)}\n`;
  const write = async () => {
    await fsp.appendFile(RUNTIME_LOG_FILE, line, 'utf8');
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
  persist(entry);
  return entry;
}

/** 返回本次服务启动后的全部日志，最新在前 */
export function listRuntimeLogs() {
  return buffer.slice().reverse();
}

/** 导出本次服务启动后的全部日志，按时间正序 */
export function exportRuntimeLogs() {
  return buffer
    .map((entry) => `${entry.at} [${entry.level.toUpperCase()}] ${entry.message}`)
    .join('\n');
}

export function flushRuntimeLogs() {
  return appendChain;
}

export async function initRuntimeLogs() {
  await fsp.mkdir(USR_DIR, { recursive: true }).catch(() => {});
  buffer.length = 0;
  recordLog('info', '服务已启动，开始记录运行日志');
}

/**
 * 接管 console 输出，写入运行日志；原始输出仍会照常打印到 stdout
 * 只应在服务启动流程中调用一次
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
