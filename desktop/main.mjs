// gdm-board desktop: an Electron window with a project explorer, editor tabs and the design board.
// The window loads gdm://app/shell/index.html. Files reach the page only through the IPC calls below,
// and only for paths inside the open folder or files the user picked in a dialog.
import { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell, net, nativeTheme } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { readConfigFile, resolveAdapter, CONFIG_FILE } from '../lib/config.mjs';
import { writeAtomic } from '../lib/server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(here, '..');
const GDM = createRequire(import.meta.url)(path.join(PKG, 'lib', 'gdm.js'));
const VERSION = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version;
const ROUTES = { shell: path.join(here, 'shell'), web: path.join(PKG, 'web') };
const sha = t => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);
const TEXT_MAX = 8 * 1024 * 1024;

if (process.env.GDM_DESKTOP_USER_DATA) app.setPath('userData', path.resolve(process.env.GDM_DESKTOP_USER_DATA));   // for tests

protocol.registerSchemesAsPrivileged([{ scheme: 'gdm', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/* ---------- Saved state: recent folders and files, last session, settings ---------- */
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
let state = { recent: [], session: null, settings: { autoSave: false, theme: 'system', sidebarWidth: 260, zoom: 1.15 } };
function loadState() { try { const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); state = { ...state, ...s, settings: { ...state.settings, ...(s.settings || {}) } }; } catch { /* first run */ } }
function saveState() { try { fs.mkdirSync(path.dirname(stateFile()), { recursive: true }); writeAtomic(stateFile(), JSON.stringify(state, null, 2)); } catch { /* not fatal */ } }
function addRecent(p, kind) {
  state.recent = [{ path: p, kind }, ...state.recent.filter(r => r.path !== p)].slice(0, 12);
  saveState(); buildMenu();
}

/* ---------- Access: the open folder plus files the user picked ---------- */
let win = null, folder = null;
const picked = new Set();
const norm = p => path.resolve(String(p || ''));
const inside = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r)); };
function allowed(p) {
  p = norm(p);
  if (folder && inside(p, folder)) return p;
  if (picked.has(p)) return p;
  throw new Error('Not inside the open folder: ' + p);
}
const allowedDir = p => { p = norm(p); if (folder && inside(p, folder)) return p; if ([...picked].some(f => path.dirname(f) === p)) return p; throw new Error('Not inside the open folder: ' + p); };

/* ---------- Watching ---------- */
let watchers = [], pending = new Set(), flushT = null;
function queue(p) { pending.add(p); clearTimeout(flushT); flushT = setTimeout(() => { const list = [...pending]; pending.clear(); win?.webContents.send('fs:changed', list); }, 150); }
function rewatch() {
  watchers.forEach(w => w.close()); watchers = [];
  const add = (dir, recursive) => {
    try {
      watchers.push(fs.watch(dir, { recursive }, (ev, name) => {
        if (!name) return queue(dir);
        const p = path.join(dir, String(name));
        if (/[\\/]\.git([\\/]|$)/.test(p) || /\.\d+\.tmp$/.test(p)) return;
        queue(p);
      }));
    } catch { /* missing folder or no recursive watch on this platform */ }
  };
  if (folder) add(folder, true);
  for (const d of new Set([...picked].map(f => path.dirname(f)))) if (!folder || !inside(d, folder)) add(d, false);
}

/* ---------- Boards: the asset adapter that belongs to each .gdm file ---------- */
const boards = new Map();   // key -> { file, adapter }
async function boardContext(file) {
  let dir = path.dirname(file), cfg = null;
  const stop = folder && inside(file, folder) ? folder : path.parse(dir).root;
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_FILE))) { cfg = readConfigFile(dir); break; }
    if (dir === stop || path.dirname(dir) === dir) break;
    dir = path.dirname(dir);
  }
  const base = cfg ? cfg.dir : (folder && inside(file, folder) ? folder : path.dirname(file));
  const root = path.resolve(base, (cfg && cfg.config.root) || '.');
  const adapter = await resolveAdapter(cfg ? cfg.config.adapter : 'auto', root, (cfg && cfg.config.adapterOptions) || {});
  const key = sha(file);
  boards.set(key, { file, adapter });
  return { key, adapter, configFile: cfg ? cfg.file : null, root };
}

/* ---------- gdm:// ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm' };
async function serve(fp) {
  if (!fp || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) return new Response('Not found', { status: 404 });
  const res = await net.fetch(pathToFileURL(fp).href);
  return new Response(res.body, { status: 200, headers: { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' } });
}
function handleProtocol(req) {
  const url = new URL(req.url);
  if (url.host !== 'app') return new Response('Not found', { status: 404 });
  const parts = url.pathname.split('/').slice(1).map(decodeURIComponent);
  const [top, ...rest] = parts;
  if (top === 'web' && rest.join('/') === 'gdm.js') return serve(path.join(PKG, 'lib', 'gdm.js'));
  if (ROUTES[top]) {
    const fp = path.resolve(ROUTES[top], rest.join('/') || 'index.html');
    return inside(fp, ROUTES[top]) ? serve(fp) : new Response('Not found', { status: 404 });
  }
  if (top === 'files') {          // gdm://app/files/<board key>/<asset path>: files in that board's asset folders
    const b = boards.get(rest[0]);
    const fp = b && b.adapter && b.adapter.fileFor ? b.adapter.fileFor(rest.slice(1).join('/')) : null;
    return serve(fp);
  }
  if (top === 'raw') {            // gdm://app/raw/<absolute path>: image previews of files in the open folder
    try { return serve(allowed(rest.join('/'))); } catch { return new Response('Forbidden', { status: 403 }); }
  }
  return new Response('Not found', { status: 404 });
}

/* ---------- IPC ---------- */
function looksBinary(buf) { const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return true; return false; }
const STARTER = () => fs.readFileSync(path.join(PKG, 'examples', 'starter.gdm'), 'utf8');
const NEW_BOARD = name => GDM.serialize(GDM.emptyDoc(name || 'New board'));

const api = {
  'app:info': () => ({ version: VERSION, platform: process.platform, folder, settings: state.settings, recent: state.recent.filter(r => fs.existsSync(r.path)), session: state.session, sep: path.sep }),
  'app:setSettings': (s) => { state.settings = { ...state.settings, ...s }; saveState(); buildMenu(); if (s.theme) nativeTheme.themeSource = s.theme; return state.settings; },
  'app:saveSession': (session) => { state.session = session; saveState(); },
  'app:setTitle': (t) => { if (win) win.setTitle(String(t || 'GDM Board')); },
  'app:setDirty': (d) => { if (win && process.platform === 'darwin') win.setDocumentEdited(!!d); },
  'app:confirmed-close': () => { closing = true; win?.close(); },

  'dialog:openFolder': async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : setFolder(r.filePaths[0]);
  },
  'dialog:openFile': async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Design boards', extensions: ['gdm'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled) return [];
    r.filePaths.forEach(f => { picked.add(norm(f)); addRecent(norm(f), 'file'); });
    rewatch();
    return r.filePaths.map(norm);
  },
  'dialog:saveAs': async (suggested) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: suggested || (folder ? path.join(folder, 'untitled.gdm') : 'untitled.gdm'), filters: [{ name: 'Design boards', extensions: ['gdm'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePath) return null;
    const p = norm(r.filePath); picked.add(p); rewatch(); return p;
  },
  'dialog:unsaved': async (names) => {
    const list = names.slice(0, 6).join('\n') + (names.length > 6 ? `\n…and ${names.length - 6} more` : '');
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Save', "Don't save", 'Cancel'], defaultId: 0, cancelId: 2, noLink: true,
      message: names.length === 1 ? `Save changes to ${names[0]}?` : `Save changes to ${names.length} files?`, detail: (names.length > 1 ? list + '\n\n' : '') + 'Your changes are lost if you do not save them.' });
    return ['save', 'discard', 'cancel'][r.response];
  },
  'dialog:conflict': async (name) => {
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Overwrite', 'Reload from disk', 'Cancel'], defaultId: 2, cancelId: 2, noLink: true,
      message: `${name} changed on disk since you opened it.`, detail: 'Overwrite it with your version, or reload the version on disk and lose your changes.' });
    return ['overwrite', 'reload', 'cancel'][r.response];
  },
  'dialog:confirm': async (message, detail, ok) => {
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: [ok || 'OK', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true, message, detail });
    return r.response === 0;
  },

  'folder:open': (p) => setFolder(p),
  // Reopens what was open last time, or an entry of the recent list: both are places the user chose before.
  'app:restoreSession': () => {
    const s = state.session; if (!s) return null;
    if (s.folder && fs.existsSync(s.folder)) { folder = norm(s.folder); buildMenu(); }
    for (const t of s.tabs || []) if (t && fs.existsSync(t) && (!folder || !inside(norm(t), folder))) picked.add(norm(t));
    rewatch();
    return { ...s, folder };
  },
  'recent:open': (p) => {
    const r = state.recent.find(x => x.path === p);
    if (!r || !fs.existsSync(p)) throw new Error('No longer there: ' + p);
    if (r.kind === 'folder') return { kind: 'folder', path: setFolder(p) };
    picked.add(norm(p)); addRecent(norm(p), 'file'); rewatch();
    return { kind: 'file', path: norm(p) };
  },
  'folder:close': () => { folder = null; rewatch(); buildMenu(); state.session = null; saveState(); return null; },

  'fs:list': (dir) => {
    dir = allowedDir(dir);
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(d => d.name !== '.git' && d.name !== '.DS_Store')
      .map(d => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() }))
      .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  },
  'fs:read': (p) => {
    p = allowed(p);
    const st = fs.statSync(p);
    if (st.size > TEXT_MAX) return { path: p, binary: true, size: st.size, tooBig: true };
    const buf = fs.readFileSync(p);
    if (looksBinary(buf)) return { path: p, binary: true, size: st.size };
    const text = buf.toString('utf8');
    return { path: p, text, version: sha(text), size: st.size, eol: /\r\n/.test(text) ? 'CRLF' : 'LF' };
  },
  'fs:write': (p, text, base, force) => {
    p = allowed(p);
    text = String(text);
    let cur = null; try { cur = fs.readFileSync(p, 'utf8'); } catch { /* new file */ }
    if (!force && base && cur !== null && sha(cur) !== base) return { conflict: true, text: cur, version: sha(cur) };
    if (/\.gdm$/i.test(p)) {
      const r = GDM.parse(text);
      if (r.errors.length) return { error: `Line ${r.errors[0].line}: ${r.errors[0].message}` };
    }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    writeAtomic(p, text);
    return { version: sha(text) };
  },
  'fs:create': (p, kind, name) => {
    p = allowed(p);
    if (fs.existsSync(p)) throw new Error(`${path.basename(p)} already exists`);
    if (kind === 'folder') fs.mkdirSync(p, { recursive: true });
    else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, kind === 'board' ? NEW_BOARD(name) : kind === 'starter' ? STARTER() : '', { flag: 'wx' }); }
    return p;
  },
  'fs:rename': (from, to) => {
    from = allowed(from); to = allowed(to);
    if (fs.existsSync(to) && from.toLowerCase() !== to.toLowerCase()) throw new Error(`${path.basename(to)} already exists`);
    fs.renameSync(from, to);
    return to;
  },
  'fs:trash': async (p) => { p = allowed(p); if (folder && p === folder) throw new Error('Close the folder instead of deleting it'); await shell.trashItem(p); return true; },
  'fs:reveal': (p) => { shell.showItemInFolder(allowed(p)); },
  'fs:exists': (p) => { try { return fs.existsSync(allowed(p)); } catch { return false; } },
  'fs:findBoards': () => {
    if (!folder) return [];
    const out = [], skip = new Set(['node_modules', '.git', 'build', 'dist', '.dart_tool', 'Library', 'Temp']);
    (function walk(d, depth) {
      if (depth > 8 || out.length > 500) return;
      let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (e.isDirectory()) { if (!skip.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name), depth + 1); }
        else if (/\.gdm$/i.test(e.name)) out.push(path.join(d, e.name));
      }
    })(folder, 0);
    return out;
  },
  'fs:quickList': () => {
    if (!folder) return [];
    const out = [], skip = new Set(['node_modules', '.git', 'build', 'dist', '.dart_tool', 'Library', 'Temp', '.idea', '.vscode']);
    (function walk(d, depth) {
      if (depth > 10 || out.length > 5000) return;
      let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (e.isDirectory()) { if (!skip.has(e.name)) walk(path.join(d, e.name), depth + 1); }
        else out.push(path.join(d, e.name));
      }
    })(folder, 0);
    return out;
  },

  'board:context': async (file) => {
    file = allowed(file);
    const { key, adapter, configFile, root } = await boardContext(file);
    if (!adapter) return { key, inventory: null, configFile, assetRoots: [] };
    const inv = { ...adapter.scan(), adapter: { name: adapter.name, assetDirs: adapter.assetDirs, bundleFile: adapter.bundleFile || null } };
    return { key, inventory: inv, configFile, assetRoots: adapter.assetDirs.map(d => path.resolve(adapter.root || root, d)) };
  },
  'board:starterText': () => STARTER(),
};

function setFolder(p) {
  p = norm(p);
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error('Not a folder: ' + p);
  folder = p; rewatch(); addRecent(p, 'folder');
  return p;
}

for (const [name, fn] of Object.entries(api)) {
  ipcMain.handle(name, async (ev, ...args) => {
    if (!win || ev.sender !== win.webContents) throw new Error('Unknown sender');
    return fn(...args);
  });
}

/* ---------- Menu ---------- */
const send = (cmd, arg) => win?.webContents.send('menu', cmd, arg);
function buildMenu() {
  const mac = process.platform === 'darwin';
  const recent = state.recent.filter(r => fs.existsSync(r.path));
  const tpl = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: '&File', submenu: [
      { label: 'New Board', accelerator: 'CmdOrCtrl+N', click: () => send('newBoard') },
      { label: 'New Text File', accelerator: 'CmdOrCtrl+Alt+N', click: () => send('newFile') },
      { type: 'separator' },
      { label: 'Open File…', accelerator: 'CmdOrCtrl+O', click: () => send('openFile') },
      { label: 'Open Folder…', accelerator: 'CmdOrCtrl+Shift+O', click: () => send('openFolder') },
      { label: 'Open Recent', submenu: recent.length ? [
        ...recent.map(r => ({ label: (r.kind === 'folder' ? '' : '') + r.path, click: () => send('openRecent', r) })),
        { type: 'separator' }, { label: 'Clear Recently Opened', click: () => { state.recent = []; saveState(); buildMenu(); } },
      ] : [{ label: 'Nothing opened yet', enabled: false }] },
      { label: 'Go to File…', accelerator: 'CmdOrCtrl+P', click: () => send('quickOpen') },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
      { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
      { label: 'Save All', accelerator: 'CmdOrCtrl+Alt+S', click: () => send('saveAll') },
      { type: 'separator' },
      { label: 'Auto Save', type: 'checkbox', checked: !!state.settings.autoSave, click: (it) => { api['app:setSettings']({ autoSave: it.checked }); send('settings'); } },
      { type: 'separator' },
      { label: 'Close Editor', accelerator: 'CmdOrCtrl+W', click: () => send('closeTab') },
      { label: 'Close Folder', enabled: !!folder, click: () => send('closeFolder') },
      { type: 'separator' },
      mac ? { role: 'close' } : { label: 'Exit', click: () => win?.close() },
    ] },
    { label: '&Edit', submenu: [
      // shown for reference only: the keys go to the page, so the board keeps its own undo history
      { role: 'undo', registerAccelerator: false }, { role: 'redo', accelerator: 'CmdOrCtrl+Y', registerAccelerator: false },
      { type: 'separator' },
      { role: 'cut', registerAccelerator: false }, { role: 'copy', registerAccelerator: false }, { role: 'paste', registerAccelerator: false },
      { role: 'selectAll', registerAccelerator: false },
    ] },
    { label: '&View', submenu: [
      { label: 'Explorer', accelerator: 'CmdOrCtrl+Shift+E', click: () => send('showExplorer') },
      { label: 'Boards', accelerator: 'CmdOrCtrl+Shift+B', click: () => send('showBoards') },
      { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+B', click: () => send('toggleSidebar') },
      { type: 'separator' },
      { label: 'Next Editor', accelerator: 'Ctrl+Tab', click: () => send('nextTab', 1) },
      { label: 'Previous Editor', accelerator: 'Ctrl+Shift+Tab', click: () => send('nextTab', -1) },
      { type: 'separator' },
      { label: 'Theme', submenu: ['system', 'light', 'dark'].map(t => ({ label: t[0].toUpperCase() + t.slice(1), type: 'radio', checked: state.settings.theme === t, click: () => { api['app:setSettings']({ theme: t }); send('settings'); } })) },
      { type: 'separator' },
      { label: 'Reset Zoom', accelerator: 'CmdOrCtrl+0', click: () => setZoom(1.15) },
      { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => setZoom(zoomNow() + 0.1) },
      { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => setZoom(zoomNow() - 0.1) },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      { label: 'Developer Tools', accelerator: mac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: () => win?.webContents.toggleDevTools() },
    ] },
    { label: '&Help', submenu: [
      { label: 'GDM Language Reference', click: () => shell.openExternal('https://github.com/KinsonLai/gdm-board/blob/main/docs/GDM.md') },
      { label: 'Keyboard Shortcuts', click: () => send('shortcuts') },
      { type: 'separator' },
      { label: 'Report an Issue', click: () => shell.openExternal('https://github.com/KinsonLai/gdm-board/issues') },
      { label: `About GDM Board ${VERSION}`, click: () => dialog.showMessageBox(win, { message: `GDM Board ${VERSION}`, detail: `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}\nMIT License` }) },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
  menuModel = serializeMenu(tpl);
  win?.webContents.send('menu', 'menuChanged');
}

/* The window has no native menu bar (it draws its own title bar), so the same template is sent to the page
   as plain data and clicks come back by id. Roles map to the page's own editing and zoom commands. */
let menuModel = [], menuClicks = new Map();
const ROLE = {
  undo: ['Undo', 'CmdOrCtrl+Z', w => w.undo()], redo: ['Redo', 'CmdOrCtrl+Y', w => w.redo()],
  cut: ['Cut', 'CmdOrCtrl+X', w => w.cut()], copy: ['Copy', 'CmdOrCtrl+C', w => w.copy()], paste: ['Paste', 'CmdOrCtrl+V', w => w.paste()],
  selectAll: ['Select All', 'CmdOrCtrl+A', w => w.selectAll()],
  togglefullscreen: ['Full Screen', 'F11', () => win?.setFullScreen(!win.isFullScreen())],
  close: ['Close Window', 'CmdOrCtrl+W', () => win?.close()],
};
function serializeMenu(tpl) {
  menuClicks = new Map(); let n = 0;
  const walk = items => items.filter(it => it.role !== 'appMenu').map(it => {
    if (it.type === 'separator') return { type: 'separator' };
    const id = 'm' + (++n);
    const r = it.role && ROLE[it.role];
    const out = { id, label: (it.label || (r && r[0]) || '').replace(/&/g, ''), accelerator: it.accelerator || (r && r[1]) || '', enabled: it.enabled !== false, type: it.type || 'normal', checked: !!it.checked };
    if (it.submenu) out.submenu = walk(it.submenu);
    else if (r) menuClicks.set(id, () => win && r[2](win.webContents));
    else if (it.click) menuClicks.set(id, () => it.click({ checked: it.type === 'checkbox' ? !it.checked : true }));
    return out;
  });
  return walk(tpl);
}
ipcMain.handle('menu:model', (ev) => (win && ev.sender === win.webContents ? { items: menuModel, platform: process.platform } : null));
ipcMain.handle('menu:invoke', (ev, id) => { if (!win || ev.sender !== win.webContents) return; const f = menuClicks.get(id); if (f) f(); });
ipcMain.handle('win:titleBar', (ev, c) => {
  if (!win || ev.sender !== win.webContents || process.platform === 'darwin') return;
  overlay = { color: c.color, symbolColor: c.symbolColor }; applyOverlay();
});
// the caption buttons are native, so their height follows the page zoom to line up with the 35px title bar (less its 1px bottom border)
let overlay = null;
function applyOverlay() {
  if (!win || process.platform === 'darwin') return;
  try { win.setTitleBarOverlay({ ...(overlay || {}), height: Math.round(34 * win.webContents.getZoomFactor()) }); } catch {}
}

/* ---------- Zoom: the whole window scales (shell and board together) and the level is remembered ---------- */
const zoomNow = () => (win ? win.webContents.getZoomFactor() : state.settings.zoom || 1.15);
function setZoom(z) {
  z = Math.round(Math.min(2, Math.max(0.7, z)) * 100) / 100;
  state.settings.zoom = z; saveState();
  win?.webContents.setZoomFactor(z); applyOverlay();
}

/* ---------- Window ---------- */
let closing = false;
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 760, minHeight: 480, show: false,
    title: 'GDM Board', backgroundColor: nativeTheme.shouldUseDarkColors ? '#181818' : '#f8f8f8',
    icon: path.join(here, 'icon.png'),
    // VS Code-style: the page draws the title bar; Windows/Linux keep their native caption buttons as an overlay
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 12, y: 10 } } : { titleBarOverlay: { color: nativeTheme.shouldUseDarkColors ? '#1f1f1f' : '#f8f8f8', symbolColor: nativeTheme.shouldUseDarkColors ? '#cccccc' : '#3b3b3b', height: Math.round(34 * (state.settings.zoom || 1.15)) } }),
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.on('close', ev => { if (closing) return; ev.preventDefault(); win.webContents.send('menu', 'requestClose'); });
  win.on('closed', () => { win = null; });
  // links open in the system browser; the app never navigates away from its own pages
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('gdm://app/')) { ev.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('will-frame-navigate', (ev) => { if (!ev.url.startsWith('gdm://app/') && ev.url !== 'about:blank') ev.preventDefault(); });
  // for screenshots and tests: GDM_DESKTOP_ZOOM=0.8 lays the window out as if it were larger
  win.webContents.on('did-finish-load', () => { win.webContents.setZoomFactor(Number(process.env.GDM_DESKTOP_ZOOM) || state.settings.zoom || 1.15); applyOverlay(); });
  win.loadURL('gdm://app/shell/index.html');
}

// A path on the command line opens as a folder or a file: gdm-board-desktop [path]
function argPath(argv) {
  const a = argv.slice(app.isPackaged ? 1 : 2).find(x => !x.startsWith('-'));
  if (!a) return null;
  const p = norm(a);
  return fs.existsSync(p) ? p : null;
}
const launch = { path: null };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (ev, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const p = argPath(argv);
    if (p) openPath(p);
  });
  app.whenReady().then(() => {
    loadState();
    nativeTheme.themeSource = state.settings.theme || 'system';
    protocol.handle('gdm', handleProtocol);
    launch.path = argPath(process.argv);
    buildMenu();
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}

function openPath(p) {
  if (fs.statSync(p).isDirectory()) send('openFolderPath', p);
  else { picked.add(p); rewatch(); send('openFilePath', p); }
}
ipcMain.handle('app:launchPath', (ev) => {
  if (!win || ev.sender !== win.webContents) return null;
  const p = launch.path; launch.path = null;
  if (!p) return null;
  if (fs.statSync(p).isDirectory()) return { kind: 'folder', path: p };
  picked.add(p); rewatch();
  return { kind: 'file', path: p };
});
