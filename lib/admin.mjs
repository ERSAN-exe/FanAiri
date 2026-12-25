import fsp from 'node:fs/promises';
import os from 'node:os';
import { ROOT } from './store.mjs';
import { listAdminUsers, onlineUsers } from './auth.mjs';
import { listWorks } from './works.mjs';
import { countMessages, listMessages } from './chat.mjs';
import { listAdminPosts } from './posts.mjs';
import { getMetricsSnapshot } from './metrics.mjs';
import { readNetworkCounters as readSystemNetworkCounters } from './system-history.mjs';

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
let previousNetworkCounters = null;

function cpuUsagePercent() {
  const current = readCpuTimes();
  const previous = previousCpuTimes;
  previousCpuTimes = current;
  const total = current.all - previous.all;
  const idle = current.idle - previous.idle;
  if (!(total > 0)) return 0;
  return Math.round(Math.min(100, Math.max(0, (1 - idle / total) * 100)) * 10) / 10;
}

function networkInterfaces() {
  return Object.entries(os.networkInterfaces())
    .map(([name, addresses]) => ({
      name,
      addresses: (addresses || [])
        .filter((address) => address && !address.internal)
        .map((address) => address.address),
    }))
    .filter((item) => item.addresses.length);
}

async function readNetworkCounters() {
  return readSystemNetworkCounters();
}

async function networkCapacity(names) {
  let totalMbps = 0;
  for (const name of names) {
    try {
      const value = Number((await fsp.readFile(`/sys/class/net/${name}/speed`, 'utf8')).trim());
      if (Number.isFinite(value) && value > 0) totalMbps += value;
    } catch {
      /* 某些虚拟网卡没有 speed 文件 */
    }
  }
  return totalMbps;
}

async function networkUsage() {
  const interfaces = networkInterfaces();
  const online = interfaces.length > 0;
  const current = await readNetworkCounters();
  if (!current) {
    return {
      available: false,
      online,
      interfaces,
      rxBytesPerSecond: 0,
      txBytesPerSecond: 0,
      totalBytesPerSecond: 0,
      capacityMbps: 0,
      usagePercent: null,
    };
  }

  const previous = previousNetworkCounters;
  previousNetworkCounters = current;
  let rxBytesPerSecond = 0;
  let txBytesPerSecond = 0;
  if (previous && current.at > previous.at) {
    const elapsed = Math.max(1, (current.at - previous.at) / 1000);
    rxBytesPerSecond = Math.max(0, (current.rx - previous.rx) / elapsed);
    txBytesPerSecond = Math.max(0, (current.tx - previous.tx) / elapsed);
  }
  const totalBytesPerSecond = rxBytesPerSecond + txBytesPerSecond;
  const measuredCapacityMbps = await networkCapacity(current.names);
  const capacityMbps = measuredCapacityMbps > 0 ? measuredCapacityMbps : 1000;
  const totalMbps = (totalBytesPerSecond * 8) / 1_000_000;
  return {
    available: true,
    online,
    interfaces,
    interfaceNames: current.names,
    rxBytesPerSecond,
    txBytesPerSecond,
    totalBytesPerSecond,
    capacityMbps,
    usagePercent: Math.round(Math.min(100, (totalMbps / capacityMbps) * 100) * 10) / 10,
  };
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

export async function getServerStatus() {
  const memory = process.memoryUsage();
  const cpus = os.cpus();
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  const usedMemory = Math.max(0, totalMemory - freeMemory);
  const serviceMemory = Math.min(usedMemory, Math.max(0, Number(memory.rss) || 0));
  const otherMemory = Math.max(0, usedMemory - serviceMemory);
  const usedPercent = totalMemory > 0 ? Math.round((usedMemory / totalMemory) * 1000) / 10 : 0;
  const servicePercent =
    totalMemory > 0
      ? Math.min(usedPercent, Math.round((serviceMemory / totalMemory) * 1000) / 10)
      : 0;
  const otherPercent = Math.round(Math.max(0, usedPercent - servicePercent) * 10) / 10;
  const disk = await diskUsage();
  const network = await networkUsage();
  return {
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
    cpuCount: cpus.length,
    cpuModel: cpus[0]?.model || '',
    cpuUsagePercent: cpuUsagePercent(),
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
      usedPercent,
      serviceUsed: serviceMemory,
      servicePercent,
      otherUsed: otherMemory,
      otherPercent,
    },
    disk,
    network,
  };
}

export async function getAdminStats() {
  const [works, chat, chatCount, posts] = await Promise.all([
    listWorks({ sort: 'new', includeAll: true, viewer: null }),
    listMessages({ limit: 500, viewer: null }),
    countMessages(),
    listAdminPosts({ viewer: null }),
  ]);
  const users = listAdminUsers();
  const countedUsers = users.filter((user) => !user.testAccount);
  const metrics = getMetricsSnapshot();
  const server = await getServerStatus();

  return {
    generatedAt: new Date().toISOString(),
    server,
    metrics,
    counts: {
      users: countedUsers.length,
      online: onlineUsers().length,
      works: {
        total: works.length,
        pending: works.filter((work) => work.status === 'pending').length,
        approved: works.filter((work) => work.status === 'approved').length,
        rejected: works.filter((work) => work.status === 'rejected').length,
      },
      posts: {
        total: posts.length,
      },
      chat: {
        messages: chatCount,
      },
    },
    recent: {
      users: countedUsers.slice(0, 8),
      works: works.slice(0, 8),
      chat: chat.slice(-8).reverse(),
    },
  };
}
