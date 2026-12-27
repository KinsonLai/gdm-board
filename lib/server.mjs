// Live design-board server: serves the board page and keeps the browser in sync with a .gdm file.
// GET  /api/board   -> { text, version, file }
// PUT  /api/board   <- { text, base }  (409 if base is stale, 422 if the markup has errors)
// GET  /api/assets  -> the adapter's inventory: project files, sprite atlases, bundled files, code files (404 without an adapter)
// GET  /files/...   -> project files inside the adapter's asset folders (read-only), for thumbnails and sound previews
// GET  /api/events  -> Server-Sent Events: "change" whenever the file changes on disk (MCP, editor, git…), "assets" when asset folders change
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
export const WEB_DIR = path.resolve(here, '..', 'web');
const GDM_JS = path.join(here, 'gdm.js');
const GDM = createRequire(import.meta.url)(GDM_JS);

const MIME = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.gdm': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const sha = t => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);

/** Writes text to file atomically (temp file + rename), so readers never see half a file. */
export function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try { fs.writeFileSync(tmp, text, 'utf8'); fs.renameSync(tmp, file); }
  catch (e) { try { fs.unlinkSync(tmp); } catch { /* nothing to clean */ } throw e; }
}

/**
 * Starts the board server. settings: { file, port, host, adapter } (see config.mjs).
 * Resolves to { server, url, close() } once listening.
 */
export function startServer({ file: boardFile, port = 18960, host = '127.0.0.1', adapter = null, log = console.log }) {
  // Only a missing file reads as an empty board; other errors must surface, not look empty.
  const read = () => { try { return fs.readFileSync(boardFile, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
  const fileLabel = path.basename(boardFile);
  let lastVersion; try { lastVersion = sha(read()); } catch { lastVersion = sha(''); }
  const clients = new Set();
  const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const notify = (event, data) => { const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) { try { c.write(msg); } catch { clients.delete(c); } } };
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', String(host).toLowerCase()]);
  const watchers = [], timers = new Set();

  function broadcast() {
    let version; try { version = sha(read()); } catch { return; } // unreadable right now; the next change retries
    if (version === lastVersion) return;
    lastVersion = version;
    notify('change', { version, file: fileLabel });
  }
  const serveFile = (req, res, fp, extraHeaders = {}) => fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extraHeaders });
    res.end(req.method === 'HEAD' ? undefined : data);
  });

  async function handleRequest(req, res) {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    // Only answer requests addressed to this machine (blocks DNS rebinding from web pages).
    const h = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
    if (!allowedHosts.has(h)) { res.writeHead(403); return res.end('Forbidden host'); }

    if (url.pathname === '/api/board' && req.method === 'GET') {
      const text = read();
      return send(res, 200, { text, version: sha(text), file: fileLabel });
    }
    if (url.pathname === '/api/board' && req.method === 'PUT') {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 5e6) { send(res, 413, { error: 'Too large' }); res.on('finish', () => req.destroy()); return; } chunks.push(chunk); }
      let j; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'Bad JSON' }); }
      if (!j || typeof j !== 'object' || typeof j.text !== 'string') return send(res, 400, { error: 'Expected JSON { text, base }' });
      const current = read(), cv = sha(current);
      if (j.base && j.base !== cv) return send(res, 409, { error: 'The file changed on disk', text: current, version: cv, file: fileLabel });
      const p = GDM.parse(j.text);
      if (p.errors.length) return send(res, 422, { error: `Line ${p.errors[0].line}: ${p.errors[0].message}`, errors: p.errors });
      const text = GDM.serialize(p.doc);
      writeAtomic(boardFile, text);
      lastVersion = sha(text);
      notify('change', { version: lastVersion, file: fileLabel });
      return send(res, 200, { version: lastVersion, file: fileLabel });
    }
    if (url.pathname === '/api/assets' && req.method === 'GET') {
      if (!adapter) return send(res, 404, { error: 'No asset adapter configured' });
      try { return send(res, 200, { ...adapter.scan(), adapter: { name: adapter.name, assetDirs: adapter.assetDirs, bundleFile: adapter.bundleFile || null } }); }
      catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (url.pathname.startsWith('/files/')) {
      let rel; try { rel = decodeURIComponent(url.pathname.slice('/files/'.length)); } catch { rel = ''; }
      const fp = adapter && (adapter.fileFor ? adapter.fileFor(rel) : null);
      if (!fp) { res.writeHead(404); return res.end('Not found'); }
      return serveFile(req, res, fp, { 'Content-Security-Policy': 'sandbox' });
    }
    if (url.pathname === '/api/events') {
      if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      clients.add(res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { clearInterval(ping); clients.delete(res); } }, 25000);
      ping.unref();
      req.on('close', () => { clearInterval(ping); clients.delete(res); });
      return;
    }
    // the board page and its scripts
    if (url.pathname === '/gdm.js') return serveFile(req, res, GDM_JS);
    let rel; try { rel = decodeURIComponent(url.pathname); } catch { rel = '/'; }
    if (rel === '/') rel = '/index.html';
    const fp = path.resolve(WEB_DIR, '.' + rel);
    if (!fp.startsWith(WEB_DIR + path.sep)) { res.writeHead(404); return res.end('Not found'); }
    serveFile(req, res, fp);
  }
  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(e => { if (!res.headersSent) send(res, 500, { error: e.message }); else res.destroy(); });
  });

  function watch() {
    let t;
    try {
      const w = fs.watch(path.dirname(boardFile), (ev, name) => {
        if (name && name !== path.basename(boardFile)) return;
        clearTimeout(t); timers.delete(t); t = setTimeout(() => { timers.delete(t); broadcast(); }, 120); timers.add(t);
      });
      w.on('error', () => {}); watchers.push(w);
    } catch { const iv = setInterval(broadcast, 1000); timers.add(iv); }
    // tell browsers when files in the asset folders are added, removed or replaced
    let at;
    for (const d of adapter ? adapter.assetDirs : []) {
      try {
        const w = fs.watch(path.resolve(adapter.root || path.dirname(boardFile), d), { recursive: true }, () => {
          clearTimeout(at); timers.delete(at); at = setTimeout(() => { timers.delete(at); notify('assets', {}); }, 300); timers.add(at);
        });
        w.on('error', () => {}); watchers.push(w);
      } catch { /* folder missing or recursive watch unsupported: the board rescans on reload */ }
    }
  }

  return new Promise((resolve, reject) => {
    server.once('error', e => reject(e.code === 'EADDRINUSE' ? new Error(`Port ${port} is busy. Is the board already running? Try --port ${port + 1}.`) : e));
    server.listen(port, host, () => {
      watch();
      const actual = server.address().port;
      const url = `http://${host === '127.0.0.1' || host === '0.0.0.0' ? 'localhost' : host}:${actual}/`;
      log && log(`Design board: ${url}   (editing ${path.relative(process.cwd(), boardFile) || boardFile}${adapter ? `, assets: ${adapter.name}` : ''})`);
      resolve({
        server, url, port: actual,
        close: () => new Promise(r => { watchers.forEach(w => w.close()); timers.forEach(x => { clearTimeout(x); clearInterval(x); }); for (const c of clients) c.end(); server.close(() => r()); }),
      });
    });
  });
}
