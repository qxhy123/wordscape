import http from 'node:http';
import {createReadStream, existsSync, readFileSync, renameSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Zero-dependency local LAN server + local JSON state sync for Mac/iPad/iPhone browsers.
// Serves the built 言洲 app (app/dist, build with `cd app && npm run build`) at /, and the repo root for
// private course data and media (app/public/data/private, sentence audio…) so 资源源 can point at this server.
// Usage: node scripts/serve.mjs [--port=8765] [--host=0.0.0.0]

const root = fileURLToPath(new URL('../', import.meta.url));
const appRoot = path.join(root, 'app/dist');
const port = Number(process.argv.find(a => a.startsWith('--port='))?.slice(7)) || 8765;
const host = process.argv.find(a => a.startsWith('--host='))?.slice(7) || '0.0.0.0';
const stateFile = path.join(root, 'user-data.json');
const MAX_BODY = 35 * 1024 * 1024;
const ALLOWED_PREFIXES = ['nce-', 'jp-'];
const EXCLUDED_KEYS = new Set(['nce-ai-coach-v1']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2'
};

function sendJSON(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(body);
}

function readState() {
  if (!existsSync(stateFile)) return {ok: true, updatedAt: 0, data: {}};
  try {
    const parsed = JSON.parse(readFileSync(stateFile, 'utf8'));
    return {ok: true, updatedAt: Number(parsed.updatedAt) || 0, data: parsed.data && typeof parsed.data === 'object' ? parsed.data : {}};
  } catch {
    return {ok: true, updatedAt: 0, data: {}};
  }
}

function handleSync(req, res) {
  if (req.method === 'GET') {
    sendJSON(res, 200, readState());
    return;
  }
  if (req.method === 'POST') {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_BODY) { req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
          sendJSON(res, 400, {ok: false, error: '无效的同步数据结构'});
          return;
        }
        const current = readState().data;
        const merged = {...current};
        let count = 0;
        for (const [key, value] of Object.entries(parsed.data)) {
          if (EXCLUDED_KEYS.has(key) || !ALLOWED_PREFIXES.some(p => key.startsWith(p))) continue;
          if (typeof value === 'string') {
            merged[key] = value;
            count++;
          }
        }
        const updatedAt = Date.now();
        const tmp = `${stateFile}.tmp`;
        writeFileSync(tmp, JSON.stringify({format: 'nce-platform-sync-v1', updatedAt, data: merged}, null, 2));
        renameSync(tmp, stateFile);
        sendJSON(res, 200, {ok: true, updatedAt, keyCount: count});
      } catch (error) {
        sendJSON(res, 400, {ok: false, error: error.message || 'JSON 解析失败'});
      }
    });
    return;
  }
  sendJSON(res, 405, {ok: false, error: 'Method Not Allowed'});
}

function serveStatic(req, res, pathname) {
  let clean = '/';
  try { clean = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end('Bad Request'); return; }
  const rel = clean.replace(/^\/+/, '');
  // 先找构建好的前端，再回落到仓库根目录（课程数据与录音）。
  const inApp = path.resolve(appRoot, rel);
  const full = inApp.startsWith(appRoot) && existsSync(inApp) ? inApp : path.resolve(root, rel);
  if (!full.startsWith(root) || rel.startsWith('.git') || rel === 'user-data.json' || rel === 'user-data.json.tmp') {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let target = full;
  if (existsSync(target) && statSync(target).isDirectory()) target = path.join(target, 'index.html');
  if (!existsSync(target) || !statSync(target).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const stat = statSync(target);
  const ext = path.extname(target).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) { res.writeHead(416); res.end(); return; }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, {'Content-Range': `bytes */${stat.size}`});
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(target, {start, end}).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes'
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(target).pipe(res);
}

function lanUrls() {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}/`);
      }
    }
  }
  return urls;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/lan') {
    sendJSON(res, 200, {ok: true, port, local: `http://localhost:${port}/`, lan: lanUrls()});
    return;
  }
  if (url.pathname === '/api/sync') {
    handleSync(req, res);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end('Method Not Allowed');
    return;
  }
  serveStatic(req, res, url.pathname);
});

server.listen(port, host, () => {
  console.log(`\n语言学习工作台本地服务已启动：`);
  console.log(`  本机访问：http://localhost:${port}/`);
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`  局域网（手机/iPad）：http://${net.address}:${port}/`);
      }
    }
  }
  console.log(`  跨设备同步数据落盘位置：${stateFile}\n`);
});
