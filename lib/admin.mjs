import fsp from 'node:fs/promises';
import os from 'node:os';
import { ROOT } from './store.mjs';
import { listAdminUsers, onlineUsers } from './auth.mjs';
import { listWorks } from './works.mjs';
import { countMessages, listMessages } from './chat.mjs';
import { getMetricsSnapshot } from './metrics.mjs';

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

let previousCpuTimes = readCpuTimes();

function cpuUsagePercent() {
  const current = readCpuTimes();
  const previous = previousCpuTimes;
  previousCpuTimes = current;
  const total = current.all - previous.all;
  const idle = current.idle - previous.idle;
  if (!(total > 0)) return 0;
  return Math.round(Math.min(100, Math.max(0, (1 - idle / total) * 100)) * 10) / 10;
}

async function diskUsage() {
  try {
    const stats = await fsp.statfs(ROOT);
    const blockSize = Number(stats.bsize) || 0;
    const total = Number(stats.blocks) * blockSize;
    const free = Number(stats.bavail || stats.bfree) * blockSize;
    if (!(total > 0)) return null;
    const used = Math.max(0, total - free);
    return {
      total,
      free,
      used,
      usedPercent: Math.round((used / total) * 1000) / 10,
    };
  } catch {
    return null;
  }
}

export async function listAdminWorks({ status = 'all' } = {}) {
  const works = await listWorks({ sort: 'new', includeAll: true, viewer: null });
  return status === 'all' ? works : works.filter((work) => work.status === status);
}

export async function getAdminStats() {
  const [works, chat, chatCount] = await Promise.all([
    listWorks({ sort: 'new', includeAll: true, viewer: null }),
    listMessages({ limit: 500, viewer: null }),
    countMessages(),
  ]);
  const users = listAdminUsers();
  const metrics = getMetricsSnapshot();
  const memory = process.memoryUsage();
  const cpus = os.cpus();
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  const usedMemory = Math.max(0, totalMemory - freeMemory);
  const disk = await diskUsage();
  const cpuUsage = cpuUsagePercent();

  return {
    generatedAt: new Date().toISOString(),
    server: {
      uptimeSeconds: Math.round(process.uptime()),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      cpuCount: cpus.length,
      cpuModel: cpus[0]?.model || '',
      cpuUsagePercent: cpuUsage,
      loadavg: os.loadavg().map((value) => Math.round(value * 100) / 100),
      memory: {
        rss: memory.rss,
        heapUsed: memory.heapUsed,
        heapTotal: memory.heapTotal,
      },
      systemMemory: {
        free: freeMemory,
        total: totalMemory,
        used: usedMemory,
        usedPercent: totalMemory > 0 ? Math.round((usedMemory / totalMemory) * 1000) / 10 : 0,
      },
      disk,
    },
    metrics,
    counts: {
      users: users.length,
      online: onlineUsers().length,
      works: {
        total: works.length,
        pending: works.filter((work) => work.status === 'pending').length,
        approved: works.filter((work) => work.status === 'approved').length,
        rejected: works.filter((work) => work.status === 'rejected').length,
      },
      chat: {
        messages: chatCount,
      },
    },
    recent: {
      users: users.slice(0, 8),
      works: works.slice(0, 8),
      chat: chat.slice(-8).reverse(),
    },
  };
}
