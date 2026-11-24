import os from 'node:os';
import { listAdminUsers, onlineUsers } from './auth.mjs';
import { listWorks } from './works.mjs';
import { countMessages, listMessages } from './chat.mjs';
import { getMetricsSnapshot } from './metrics.mjs';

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
      loadavg: os.loadavg().map((value) => Math.round(value * 100) / 100),
      memory: {
        rss: memory.rss,
        heapUsed: memory.heapUsed,
        heapTotal: memory.heapTotal,
      },
      systemMemory: {
        free: os.freemem(),
        total: os.totalmem(),
      },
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
