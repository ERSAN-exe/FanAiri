import fsp from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export class HttpError extends Error {
  constructor(status, message, code = 'error') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export const VIDEO_MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mkv': 'video/x-matroska',
};

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob: https://img.shields.io",
  "media-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "script-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

export function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  };
}

export function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** 服务端直接输出 HTML，避免后台页面只依赖前端脚本生成内容 */
export function sendHtml(res, status, html, cacheControl = 'no-store', headOnly = false) {
  const body = Buffer.from(html);
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': cacheControl,
  });
  res.end(headOnly ? undefined : body);
}

export function sendTextFile(res, status, text, filename) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Content-Disposition': `attachment; filename="${String(filename).replace(/["\\]/g, '')}"`,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export function sendError(res, error, logger = console) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const status = error instanceof HttpError ? error.status : 500;
  if (status >= 500) logger.error?.('[server]', error);
  sendJson(res, status, {
    error: error instanceof HttpError ? error.message : '服务器开小差了，请稍后再试',
    code: error?.code || 'internal_error',
  });
}

export async function readJson(req, maxBytes = 64 * 1024) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('application/json')) {
    throw new HttpError(415, '请求需要 application/json 格式', 'unsupported_media_type');
  }
  const chunks = [];
  let total = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      tooLarge = true;
      continue;
    }
    chunks.push(chunk);
  }
  if (tooLarge) throw new HttpError(413, '提交内容过大', 'payload_too_large');
  if (!total) return {};
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, '请求数据不是合法的 JSON', 'invalid_json');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, '请求数据结构不正确', 'invalid_json');
  }
  return data;
}

export function parseCookies(req) {
  const header = req.headers.cookie;
  const result = {};
  if (!header) return result;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    let value = part.slice(index + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      /* 保留原始值 */
    }
    result[name] = value;
  }
  return result;
}

function appendSetCookie(res, cookie) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookie]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookie]);
  }
}

export function setCookie(res, name, value, options = {}) {
  const {
    maxAge,
    httpOnly = true,
    sameSite = 'Lax',
    path = '/',
    domain = '',
    secure = process.env.COOKIE_SECURE === '1',
  } = options;
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`];
  if (domain) parts.push(`Domain=${domain}`);
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.floor(maxAge)}`);
  if (httpOnly) parts.push('HttpOnly');
  if (sameSite) parts.push(`SameSite=${sameSite}`);
  if (secure) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function clearCookie(res, name, options = {}) {
  const {
    path = '/',
    domain = '',
    secure = process.env.COOKIE_SECURE === '1',
  } = typeof options === 'string' ? { path: options } : options;
  const parts = [`${name}=`, `Path=${path}`, 'Max-Age=0', 'HttpOnly', 'SameSite=Lax'];
  if (domain) parts.push(`Domain=${domain}`);
  if (secure) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

function isLoopback(address) {
  if (!address) return false;
  const normalized = String(address).replace(/^::ffff:/i, '');
  return normalized === '127.0.0.1' || normalized === '::1';
}

export function getClientIp(req) {
  const remote = req.socket?.remoteAddress || 'unknown';

  if (process.env.TRUST_PROXY !== '1') return remote;
  if (!isLoopback(remote)) return remote;

  // Nginx 必须用 proxy_set_header X-Real-IP $remote_addr 覆盖该请求头；
  // 不能信任客户端自行传入的 X-Forwarded-For
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (net.isIP(realIp)) return realIp;

  return remote;
}

export function safeResolve(root, relative) {
  let decoded;
  try {
    decoded = decodeURIComponent(relative);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const normalizedRoot = path.resolve(root);
  const target = path.resolve(normalizedRoot, `.${path.sep}${decoded}`);
  if (target !== normalizedRoot && !target.startsWith(`${normalizedRoot}${path.sep}`)) {
    return null;
  }
  return target;
}

/**
 * 静态文件服务
 */
export async function serveFile(req, res, filePath, options = {}) {
  const { cacheControl = 'no-cache', contentType = null } = options;
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    throw new HttpError(404, '文件不存在', 'not_found');
  }
  if (!stat.isFile()) throw new HttpError(404, '文件不存在', 'not_found');

  const ext = path.extname(filePath).toLowerCase();
  const type = contentType || MIME[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = {
    ...securityHeaders(),
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'Last-Modified': stat.mtime.toUTCString(),
    ETag: etag,
  };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  const range = req.headers.range;

  if (range) {
    const found = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!found) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    const hasStart = found[1] !== '';
    const hasEnd = found[2] !== '';
    if (!hasStart && !hasEnd) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    if (hasStart && !hasEnd) {
      start = Number(found[1]);
      end = stat.size - 1;
    } else if (!hasStart && hasEnd) {
      const suffix = Number(found[2]);
      start = Math.max(0, stat.size - suffix);
      end = stat.size - 1;
    } else {
      start = Number(found[1]);
      end = Number(found[2]);
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    end = Math.min(end, stat.size - 1);
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }

  headers['Content-Length'] = String(end - start + 1);
  res.writeHead(status, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(filePath, { start, end });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

