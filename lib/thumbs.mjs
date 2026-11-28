import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from './store.mjs';

const SCRIPT = path.join(ROOT, 'scripts', 'generate-thumb.py');
const PYTHON = process.env.PYTHON || process.env.PYTHON_BIN || 'python3';
const DISABLED = process.env.THUMBNAILS === '0';
const MAX_CONCURRENT = Math.max(1, Number(process.env.THUMB_CONCURRENCY) || 2);
const jobs = new Map();
const queue = [];
let active = 0;
let readyPromise = null;
let warned = false;

function warn(message) {
  if (warned) return;
  warned = true;
  console.warn(`[thumbnails] ${message}`);
}

function runProcess(args) {
  return new Promise((resolve, reject) => {
    let stderr = '';
    let settled = false;
    const child = spawn(PYTHON, args, { cwd: ROOT });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('缩略图生成超时'));
    }, 30000);
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.on('error', finish);
    child.on('close', (code) => {
      if (code === 0) finish();
      else finish(new Error(stderr.trim() || `退出码 ${code}`));
    });
  });
}

function checkProcessor() {
  if (!readyPromise) {
    readyPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (!ok) warn('未找到可用的 Pillow，缩略图生成已跳过，前端会自动回退原图');
        resolve(ok);
      };
      const child = spawn(PYTHON, ['-c', 'import PIL'], { cwd: ROOT });
      child.on('error', () => finish(false));
      child.on('close', (code) => finish(code === 0));
    });
  }
  return readyPromise;
}

function drainQueue() {
  while (active < MAX_CONCURRENT && queue.length) {
    const item = queue.shift();
    active += 1;
    item
      .task()
      .then(item.resolve, item.reject)
      .finally(() => {
        active -= 1;
        drainQueue();
      });
  }
}

function schedule(task) {
  return new Promise((resolve, reject) => {
    queue.push({ task, resolve, reject });
    drainQueue();
  });
}

/** 生成单张 WebP 缩略图；已存在且比源文件新时直接复用 */
export async function ensureThumb(source, target, { maxEdge = 720, quality = 74 } = {}) {
  if (DISABLED) return null;

  let sourceStat;
  try {
    sourceStat = await fsp.stat(source);
  } catch {
    return null;
  }
  if (!sourceStat.isFile() || sourceStat.size <= 0) return null;

  try {
    const targetStat = await fsp.stat(target);
    if (targetStat.isFile() && targetStat.size > 0 && targetStat.mtimeMs >= sourceStat.mtimeMs) {
      return target;
    }
  } catch {
    /* 目标不存在，需要生成 */
  }

  if (!(await checkProcessor())) return null;
  if (jobs.has(target)) return jobs.get(target);
  const job = schedule(() => runProcess([SCRIPT, source, target, String(maxEdge), String(quality)]))
    .then(() => target)
    .catch((error) => {
      warn(`缩略图生成失败（${path.basename(source)}）：${error.message}`);
      return null;
    })
    .finally(() => jobs.delete(target));
  jobs.set(target, job);
  return job;
}

/** 将文件名 / 相对路径的扩展名替换为 .webp */
export function thumbFileName(file) {
  const text = String(file || '');
  const ext = path.extname(text);
  return `${ext ? text.slice(0, -ext.length) : text}.webp`;
}
