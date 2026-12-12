import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';
import { ROOT } from './store.mjs';

export const LOG_DIR = path.join(ROOT, 'logs');

const MAX_MESSAGE_LENGTH = 8000;
const buffer = [];
let consoleCaptured = false;
let runtimeLogFile = '';
let runtimeStartedAt = null;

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
  if (!runtimeLogFile) return;
  try {
    fs.appendFileSync(runtimeLogFile, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    /* 日志目录不可写时保持服务可用，错误会通过控制台继续输出 */
  }
}

export function formatLogStamp(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  const pad = (number) => String(number).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}_${pad(
    value.getHours(),
  )}-${pad(value.getMinutes())}-${pad(value.getSeconds())}`;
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
  return Promise.resolve();
}

export async function initRuntimeLogs() {
  try {
    await fsp.mkdir(LOG_DIR, { recursive: true });
    fs.accessSync(LOG_DIR, fs.constants.W_OK);
  } catch (error) {
    console.error(`[runtime-log] 无法写入日志目录 ${LOG_DIR}：${error.message}`);
  }
  runtimeStartedAt = new Date();
  runtimeLogFile = path.join(LOG_DIR, `${formatLogStamp(runtimeStartedAt)}-运行中.log`);
  buffer.length = 0;
  recordLog('info', '服务已启动，开始记录运行日志');
}

function availableLogPathSync(startStamp, stopStamp) {
  const base = `${startStamp}-${stopStamp}`;
  let candidate = path.join(LOG_DIR, `${base}.log`);
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(LOG_DIR, `${base}-${index}.log`);
    index += 1;
  }
  return candidate;
}

/**
 * 关闭服务时把本次运行日志重命名为「启动时间-停止时间.log」
 * 运行中的临时文件名使用「启动时间-运行中.log」，避免进程被强制终止时产生误导性的停止时间
 */
export function finalizeRuntimeLogsSync(stopAt = new Date()) {
  if (!runtimeLogFile || !runtimeStartedAt) return null;
  const startStamp = formatLogStamp(runtimeStartedAt);
  const stopStamp = formatLogStamp(stopAt instanceof Date ? stopAt : new Date(stopAt));
  try {
    fs.appendFileSync(
      runtimeLogFile,
      `${JSON.stringify({
        at: new Date().toISOString(),
        level: 'info',
        message: '服务已停止，运行日志写入完成',
      })}\n`,
      'utf8',
    );
  } catch {
    /* 保留原日志文件，不能因为关闭提示写入失败而阻塞退出 */
  }
  const finalPath = availableLogPathSync(startStamp, stopStamp);
  try {
    fs.renameSync(runtimeLogFile, finalPath);
    runtimeLogFile = finalPath;
    runtimeStartedAt = null;
    return finalPath;
  } catch {
    runtimeStartedAt = null;
    return runtimeLogFile;
  }
}

export async function finalizeRuntimeLogs(stopAt = new Date()) {
  return finalizeRuntimeLogsSync(stopAt);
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
