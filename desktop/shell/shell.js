'use strict';
/* The desktop shell: explorer, editor tabs (boards, text, images), File commands, status bar.
   All file access goes through window.gdmHost (desktop/preload.cjs). */
const host = window.gdmHost;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const call = (name, ...a) => host.call(name, ...a);

let SEP = '\\';
const base = p => String(p).split(/[\\/]/).pop();
const dirOf = p => { const s = String(p); const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')); return i > 0 ? s.slice(0, i) : s; };
const join = (d, n) => d.replace(/[\\/]+$/, '') + SEP + n;
const rel = p => folder && p.startsWith(folder) ? p.slice(folder.length + 1) : p;
const ext = p => { const m = /\.([^.\\/]+)$/.exec(p || ''); return m ? m[1].toLowerCase() : ''; };
const samePath = (a, b) => a && b && (SEP === '\\' ? a.toLowerCase() === b.toLowerCase() : a === b);
const under = (p, d) => p && d && (samePath(p, d) || (SEP === '\\' ? p.toLowerCase().startsWith(d.toLowerCase() + SEP) : p.startsWith(d + SEP)));

const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg']);
const CODE = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'dart', 'gd', 'cs', 'lua', 'py', 'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'sh', 'ps1']);
const LANG = { gdm: 'GDM', json: 'JSON', md: 'Markdown', txt: 'Plain Text', js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', ts: 'TypeScript', dart: 'Dart', yaml: 'YAML', yml: 'YAML', html: 'HTML', css: 'CSS', gd: 'GDScript', cs: 'C#', lua: 'Lua', py: 'Python', toml: 'TOML', xml: 'XML', sh: 'Shell', ps1: 'PowerShell' };
const kindOf = p => ext(p) === 'gdm' ? 'board' : IMAGE.has(ext(p)) ? 'image' : 'text';

const SVG = {
  chev: '<svg viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg>',
  file: '<svg class="ic" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  code: '<svg class="ic code" viewBox="0 0 24 24"><path d="m9 8-4 4 4 4M15 8l4 4-4 4"/></svg>',
  board: '<svg class="ic board" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><path d="M10 6.5h4M17.5 10v4"/></svg>',
  image: '<svg class="ic image" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 9"/></svg>',
  folder: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  x: '<svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
};
const iconFor = (p, dir) => dir ? SVG.folder : ext(p) === 'gdm' ? SVG.board : IMAGE.has(ext(p)) ? SVG.image : CODE.has(ext(p)) ? SVG.code : SVG.file;

/* ---------- State ---------- */
let folder = null, settings = { autoSave: false, theme: 'system', sidebarWidth: 260 }, recent = [], version = '', platform = 'win32';
const dirCache = new Map();          // dir -> entries
const expanded = new Set();
let selPath = null;
let editing = null;                  // { mode: 'new'|'rename', kind, dir, path }
const tabs = [];
let active = null, untitledN = 0, tabSeq = 0;

/* ---------- Startup ---------- */
(async function start() {
  const info = await call('app:info');
  SEP = info.sep; settings = info.settings; recent = info.recent; version = info.version; platform = info.platform;
  document.getElementById('ide').style.setProperty('--side-w', (settings.sidebarWidth || 260) + 'px');
  const launch = await call('app:launchPath');
  if (launch && launch.kind === 'folder') await openFolder(launch.path);
  else {
    const s = await call('app:restoreSession');
    if (s && s.folder) await openFolder(s.folder, true);
    if (s && s.tabs) for (const p of s.tabs) { try { if (await call('fs:exists', p)) await openPath(p, { quiet: true }); } catch { /* skip */ } }
    if (s && s.active) { const t = tabs.find(t => samePath(t.path, s.active)); if (t) activate(t); }
    if (launch && launch.kind === 'file') await openPath(launch.path);
  }
  renderAll();
})();

function renderAll() { renderSide(); renderTabs(); renderWelcome(); renderStatus(); updateTitle(); }
function updateTitle() {
  const t = activeTab();
  const title = [t ? (t.dirty ? '● ' : '') + t.name : null, folder ? base(folder) : null, 'GDM Board'].filter(Boolean).join(' - ');
  call('app:setTitle', title);
  const tt = document.getElementById('tbTitle'); if (tt) tt.textContent = folder ? base(folder) : t ? t.name : 'GDM Board';
  call('app:setDirty', tabs.some(t => t.dirty));
}
function saveSession() { call('app:saveSession', { folder, tabs: tabs.filter(t => t.path).map(t => t.path), active: activeTab()?.path || null }); }

/* ---------- Folder and explorer ---------- */
async function openFolder(p, quiet) {
  try { folder = await call('folder:open', p); }
  catch (e) { return notify(e.message, true); }
  dirCache.clear(); expanded.clear(); selPath = null;
  await loadDir(folder);
  recent = (await call('app:info')).recent;
  showSide('explorer');
  if (!quiet) saveSession();
  renderAll();
}
async function closeFolder() {
  const dirty = tabs.filter(t => t.dirty);
  if (dirty.length && !(await confirmUnsaved(dirty))) return;
  for (const t of [...tabs]) dropTab(t);
  folder = await call('folder:close');
  dirCache.clear(); expanded.clear();
  renderAll(); saveSession();
}
async function loadDir(dir) {
  try { dirCache.set(dir, await call('fs:list', dir)); }
  catch { dirCache.delete(dir); }
}
function renderSide() {
  $('#noFolder').hidden = !!folder;
  $('#folderHead').hidden = !folder; $('#tree').hidden = !folder;
  if (folder) { $('#folderName').textContent = base(folder); $('#folderName').title = folder; }
  renderTree();
  if (!$('#sideBoards').hidden) renderBoards();
}
function renderTree() {
  const tree = $('#tree');
  if (!folder) { tree.innerHTML = ''; return; }
  const dirtySet = new Set(tabs.filter(t => t.dirty && t.path).map(t => t.path));
  const rows = [];
  const inputRow = (depth, value, isDir) => `<div class="node${editing.error ? ' err' : ''}" style="padding-left:${8 + depth * 12}px"><span class="tw"></span>${iconFor(value, isDir)}<input id="treeInput" value="${esc(value)}" spellcheck="false" aria-label="Name"></div>${editing.error ? `<div class="node-err">${esc(editing.error)}</div>` : ''}`;
  (function walk(dir, depth) {
    if (editing && editing.mode === 'new' && samePath(editing.dir, dir)) rows.push(inputRow(depth, editing.value, editing.kind === 'folder'));
    for (const e of dirCache.get(dir) || []) {
      if (editing && editing.mode === 'rename' && samePath(editing.path, e.path)) { rows.push(inputRow(depth, editing.value, e.dir)); continue; }
      const open = e.dir && expanded.has(e.path);
      rows.push(`<div class="node${e.dir ? ' dir' : ''}${open ? ' open' : ''}${samePath(selPath, e.path) ? ' sel' : ''}${dirtySet.has(e.path) ? ' dirty' : ''}" data-path="${esc(e.path)}" data-dir="${e.dir ? 1 : ''}" style="padding-left:${8 + depth * 12}px" role="treeitem" title="${esc(rel(e.path))}"><span class="tw">${e.dir ? SVG.chev : ''}</span>${iconFor(e.path, e.dir)}<span class="nm">${esc(e.name)}</span></div>`);
      if (open) walk(e.path, depth + 1);
    }
  })(folder, 0);
  tree.innerHTML = rows.join('') || '<div class="side-empty"><p class="muted">This folder is empty.</p></div>';
  const inp = $('#treeInput');
  if (inp) {
    inp.focus();
    const dot = inp.value.lastIndexOf('.');
    inp.setSelectionRange(0, editing.kind !== 'folder' && dot > 0 ? dot : inp.value.length);
    inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); commitEdit(); } if (ev.key === 'Escape') { editing = null; renderTree(); $('#tree').focus(); } ev.stopPropagation(); };
    inp.oninput = () => { editing.value = inp.value; };
    inp.onblur = () => setTimeout(() => { if (editing && document.activeElement !== $('#treeInput')) { if (editing.value.trim() && !editing.error) commitEdit(); else { editing = null; renderTree(); } } }, 0);
  }
}
async function toggleDir(p, force) {
  const open = force ?? !expanded.has(p);
  if (open) { expanded.add(p); if (!dirCache.has(p)) await loadDir(p); } else expanded.delete(p);
  renderTree();
}
$('#tree').addEventListener('click', async ev => {
  const n = ev.target.closest('.node[data-path]'); if (!n) return;
  selPath = n.dataset.path;
  if (n.dataset.dir) await toggleDir(selPath);
  else { renderTree(); openPath(selPath); }
});
$('#tree').addEventListener('contextmenu', ev => {
  ev.preventDefault();
  const n = ev.target.closest('.node[data-path]');
  if (n) { selPath = n.dataset.path; renderTree(); }
  const p = n ? n.dataset.path : folder, isDir = n ? !!n.dataset.dir : true;
  const dir = isDir ? p : dirOf(p);
  menu(ev.clientX, ev.clientY, [
    ['New Board…', () => startNew('board', dir)],
    ['New File…', () => startNew('file', dir)],
    ['New Folder…', () => startNew('folder', dir)],
    null,
    ...(n ? [['Open', () => isDir ? toggleDir(p, true) : openPath(p)]] : []),
    [platform === 'darwin' ? 'Reveal in Finder' : 'Reveal in File Explorer', () => call('fs:reveal', p)],
    ['Copy Path', () => navigator.clipboard.writeText(p)],
    ['Copy Relative Path', () => navigator.clipboard.writeText(rel(p))],
    ...(n ? [null, ['Rename…', () => startRename(p), 'F2'], ['Delete', () => trash(p), 'Del']] : []),
  ]);
});
$('#tree').addEventListener('keydown', async ev => {
  if (ev.target.id === 'treeInput') return;
  const nodes = [...document.querySelectorAll('#tree .node[data-path]')];
  const i = nodes.findIndex(n => samePath(n.dataset.path, selPath));
  const cur = nodes[i];
  const pick = n => { if (!n) return; selPath = n.dataset.path; renderTree(); $('#tree .node.sel')?.scrollIntoView({ block: 'nearest' }); };
  if (ev.key === 'ArrowDown') { ev.preventDefault(); pick(nodes[Math.min(nodes.length - 1, i + 1)] || nodes[0]); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); pick(nodes[Math.max(0, i - 1)]); }
  else if (ev.key === 'ArrowRight' && cur?.dataset.dir) { ev.preventDefault(); await toggleDir(selPath, true); }
  else if (ev.key === 'ArrowLeft' && cur) { ev.preventDefault(); if (cur.dataset.dir && expanded.has(selPath)) await toggleDir(selPath, false); else if (!samePath(dirOf(selPath), folder)) { selPath = dirOf(selPath); renderTree(); } }
  else if (ev.key === 'Enter' && cur) { ev.preventDefault(); if (cur.dataset.dir) await toggleDir(selPath); else openPath(selPath); }
  else if (ev.key === 'F2' && cur) { ev.preventDefault(); startRename(selPath); }
  else if (ev.key === 'Delete' && cur) { ev.preventDefault(); trash(selPath); }
});
function targetDir() {
  if (!selPath) return folder;
  const n = document.querySelector(`#tree .node[data-path="${CSS.escape(selPath)}"]`);
  return n && n.dataset.dir ? selPath : dirOf(selPath);
}
async function startNew(kind, dir) {
  if (!folder) return notify('Open a folder first, or use File > New Board for an unsaved board.');
  dir = dir || targetDir();
  if (!samePath(dir, folder)) { expanded.add(dir); if (!dirCache.has(dir)) await loadDir(dir); }
  editing = { mode: 'new', kind, dir, value: kind === 'board' ? 'new-board.gdm' : kind === 'folder' ? 'new-folder' : 'untitled.txt', error: null };
  showSide('explorer');
  renderTree();
}
function startRename(p) { editing = { mode: 'rename', kind: 'rename', path: p, value: base(p), error: null }; renderTree(); }
function nameProblem(name) {
  if (!name.trim()) return 'A name is required.';
  if (/[\\/:*?"<>|]/.test(name)) return 'A name cannot contain \\ / : * ? " < > |';
  if (/^\.+$/.test(name)) return 'That name is reserved.';
  return null;
}
async function commitEdit() {
  const e = editing; if (!e) return;
  const name = e.value.trim();
  const prob = nameProblem(name);
  if (prob) { e.error = prob; renderTree(); return; }
  try {
    if (e.mode === 'new') {
      const p = join(e.dir, name);
      editing = null;
      const kind = e.kind === 'board' && ext(name) !== 'gdm' ? 'file' : e.kind;
      await call('fs:create', p, kind, name.replace(/\.gdm$/i, '').replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase()));
      await loadDir(e.dir);
      selPath = p;
      if (kind === 'folder') expanded.add(p);
      renderTree();
      if (kind !== 'folder') openPath(p);
    } else {
      if (name === base(e.path)) { editing = null; return renderTree(); }
      const to = join(dirOf(e.path), name);
      editing = null;
      await call('fs:rename', e.path, to);
      for (const t of tabs) if (t.path && under(t.path, e.path)) { t.path = to + t.path.slice(e.path.length); t.name = base(t.path); }
      if (expanded.has(e.path)) { expanded.delete(e.path); expanded.add(to); }
      dirCache.delete(e.path);
      await loadDir(dirOf(e.path));
      selPath = to;
      renderAll(); saveSession();
    }
  } catch (err) {
    editing = e; e.error = cleanErr(err); renderTree();
  }
}
async function trash(p) {
  const isDir = !!(dirCache.get(dirOf(p)) || []).find(x => samePath(x.path, p) && x.dir);
  const ok = await call('dialog:confirm', `Delete ${base(p)}?`, `${isDir ? 'The folder and everything in it' : 'The file'} will be moved to the ${SEP === '\\' ? 'Recycle Bin' : 'Trash'}.`, 'Move to ' + (SEP === '\\' ? 'Recycle Bin' : 'Trash'));
  if (!ok) return;
  try { await call('fs:trash', p); } catch (e) { return notify(cleanErr(e), true); }
  for (const t of tabs.filter(t => t.path && under(t.path, p))) { if (t.dirty) { t.deleted = true; } else dropTab(t); }
  dirCache.delete(p); expanded.delete(p);
  await loadDir(dirOf(p));
  selPath = null; renderAll(); saveSession();
}
const cleanErr = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

/* Boards view: every .gdm file in the folder */
async function renderBoards() {
  const el = $('#boards');
  if (!folder) { el.innerHTML = '<p>Open a folder to list its boards.</p>'; return; }
  const list = await call('fs:findBoards');
  el.innerHTML = (list.length ? list.map(p => `<div class="node${samePath(activeTab()?.path, p) ? ' sel' : ''}" data-path="${esc(p)}" title="${esc(rel(p))}">${SVG.board}<span class="nm">${esc(base(p))}</span><span class="dir">${esc(rel(dirOf(p)) === dirOf(p) ? '' : rel(dirOf(p)))}</span></div>`).join('') : '<p>No .gdm files in this folder yet.</p>')
    + '<p><button class="btn block" data-cmd="newBoardIn">New Board</button></p>';
}
$('#boards').addEventListener('click', ev => { const n = ev.target.closest('.node[data-path]'); if (n) openPath(n.dataset.path); });
function showSide(which) {
  $('#ide').classList.remove('no-side');
  document.querySelectorAll('.act[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === which));
  $('#sideExplorer').hidden = which !== 'explorer';
  $('#sideBoards').hidden = which !== 'boards';
  if (which === 'boards') renderBoards();
}
document.querySelectorAll('.act[data-side]').forEach(b => b.onclick = () => {
  const ide = $('#ide');
  if (b.classList.contains('on') && !ide.classList.contains('no-side')) { ide.classList.add('no-side'); return; }
  showSide(b.dataset.side);
});
$('#actSettings').onclick = ev => {
  const r = ev.currentTarget.getBoundingClientRect();
  menu(r.right + 4, r.bottom - 140, [
    [`${settings.autoSave ? '✓ ' : ''}Auto Save`, () => setSetting({ autoSave: !settings.autoSave })],
    null,
    ...['system', 'light', 'dark'].map(t => [`${settings.theme === t ? '✓ ' : ''}${t === 'system' ? 'Match system theme' : t === 'light' ? 'Light theme' : 'Dark theme'}`, () => setSetting({ theme: t })]),
    null,
    ['Keyboard Shortcuts', () => showShortcuts()],
  ]);
};
async function setSetting(s) { settings = await call('app:setSettings', s); renderStatus(); }

// Resizing the sidebar
(function sash() {
  const s = $('#sash'); let x0 = 0, w0 = 0;
  s.onpointerdown = ev => { s.setPointerCapture(ev.pointerId); s.classList.add('drag'); x0 = ev.clientX; w0 = $('#sidebar').getBoundingClientRect().width; document.body.style.cursor = 'col-resize'; tabs.forEach(t => t.frame && (t.frame.style.pointerEvents = 'none')); };
  s.onpointermove = ev => { if (!s.classList.contains('drag')) return; const w = Math.max(170, Math.min(600, w0 + ev.clientX - x0)); $('#ide').style.setProperty('--side-w', w + 'px'); };
  s.onpointerup = ev => { s.classList.remove('drag'); document.body.style.cursor = ''; tabs.forEach(t => t.frame && (t.frame.style.pointerEvents = '')); setSetting({ sidebarWidth: Math.round($('#sidebar').getBoundingClientRect().width) }); };
})();

/* ---------- Tabs and editors ---------- */
const activeTab = () => tabs.find(t => t.id === active) || null;
async function openPath(p, { quiet } = {}) {
  const have = tabs.find(t => samePath(t.path, p));
  if (have) { activate(have); return have; }
  let r;
  try { r = await call('fs:read', p); }
  catch (e) { if (!quiet) notify(cleanErr(e), true); return null; }
  const kind = r.binary ? (IMAGE.has(ext(p)) ? 'image' : 'binary') : kindOf(p) === 'image' && ext(p) !== 'svg' ? 'binary' : kindOf(p) === 'image' ? 'image' : kindOf(p);
  const t = newTab({ path: p, name: base(p), kind, version: r.version, eol: r.eol, size: r.size, tooBig: r.tooBig });
  activate(t);                          // visible first, so the board lays out at its real size
  await mountEditor(t, r.text ?? '');
  if (t.id === active) activate(t);
  saveSession();
  return t;
}
function newTab(o) {
  const t = { id: ++tabSeq, path: null, name: 'Untitled', kind: 'text', dirty: false, version: null, savedText: '', ...o };
  const el = document.createElement('div'); el.className = 'editor'; el.hidden = true;
  $('#editors').appendChild(el); t.el = el;
  const i = tabs.findIndex(x => x.id === active);
  tabs.splice(i < 0 ? tabs.length : i + 1, 0, t);
  return t;
}
async function mountEditor(t, text) {
  if (t.kind === 'board') return mountBoard(t, text);
  if (t.kind === 'image') {
    t.el.innerHTML = `<div class="preview"><img alt="${esc(t.name)}" src="gdm://app/raw/${encodeURIComponent(t.path)}"></div>`;
    const img = t.el.querySelector('img');
    img.onload = () => { t.dims = `${img.naturalWidth} × ${img.naturalHeight}`; if (img.naturalWidth <= 256) { img.classList.add('pixel'); img.style.width = Math.min(img.naturalWidth * 4, 1024) + 'px'; } renderStatus(); };
    return;
  }
  if (t.kind === 'binary') {
    t.el.innerHTML = `<div class="binary"><div><p>${t.tooBig ? 'This file is too large to open here.' : 'This file is not shown because it is binary or uses an unsupported text encoding.'}</p><button class="btn" data-act="reveal">Reveal in File Explorer</button></div></div>`;
    t.el.querySelector('[data-act=reveal]').onclick = () => call('fs:reveal', t.path);
    return;
  }
  // text
  t.el.innerHTML = '<div class="code"><div class="gut" aria-hidden="true"></div><textarea spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-label="Text editor"></textarea></div>';
  const ta = t.el.querySelector('textarea'), gut = t.el.querySelector('.gut');
  t.ta = ta; ta.value = text; t.savedText = text;
  let lines = 0;
  const lineNums = () => { const n = ta.value.split('\n').length; if (n !== lines) { lines = n; gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); } };
  lineNums();
  ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; });
  ta.addEventListener('input', () => { lineNums(); markDirty(t, ta.value !== t.savedText); });
  const cursor = () => { if (t.id === active) renderStatus(); };
  ta.addEventListener('keyup', cursor); ta.addEventListener('click', cursor); ta.addEventListener('select', cursor);
  ta.addEventListener('keydown', ev => {
    if (ev.key === 'Tab' && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
      if (s === e && !ev.shiftKey) { document.execCommand('insertText', false, '  '); return; }
      const ls = v.lastIndexOf('\n', s - 1) + 1, block = v.slice(ls, e);
      const out = ev.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
      ta.setSelectionRange(ls, e); document.execCommand('insertText', false, out); ta.setSelectionRange(ls, ls + out.length);
    }
    if (ev.key === 'Enter' && !ev.ctrlKey) {
      const s = ta.selectionStart, v = ta.value, ls = v.lastIndexOf('\n', s - 1) + 1;
      const ind = /^[ \t]*/.exec(v.slice(ls, s))[0];
      if (ind) { ev.preventDefault(); document.execCommand('insertText', false, '\n' + ind); }
    }
  });
}
function mountBoard(t, text) {
  return new Promise(resolve => {
    const f = document.createElement('iframe');
    f.src = 'gdm://app/web/index.html?desktop=1';
    f.title = t.name;
    t.frame = f; t.el.appendChild(f);
    f.addEventListener('load', async () => {
      const ctx = t.path ? await call('board:context', t.path).catch(e => { notify(cleanErr(e), true); return null; }) : null;
      t.ctx = ctx;
      t.board = f.contentWindow.gdmDesktop;
      const res = await t.board.open(text, boardHooks(t));
      t.savedText = t.board.getText();
      t.errors = res.errors;
      if (res.errors) showBar(t, `This file has ${res.errors} error${res.errors > 1 ? 's' : ''}. The Markup tab lists them; the board will not save until they are fixed.`, [], true);
      renderStatus();
      resolve();
    }, { once: true });
  });
}
function boardHooks(t) {
  return {
    assetBase: t.ctx ? `gdm://app/files/${t.ctx.key}/` : '',
    inventory: async () => { if (!t.path) return null; try { t.ctx = await call('board:context', t.path); return t.ctx.inventory; } catch { return null; } },
    hasAdapter: () => !!(t.ctx && t.ctx.inventory),
    onChange: () => { markDirty(t, t.board.getText() !== t.savedText); if (t.id === active) renderStatus(); },
    onSave: () => save(t),
  };
}
function markDirty(t, d) {
  if (t.dirty === d) { if (d) autoSave(t); return; }
  t.dirty = d;
  renderTabs(); renderTree(); updateTitle();
  if (d) autoSave(t);
}
function autoSave(t) {
  if (!settings.autoSave || !t.path) return;
  clearTimeout(t.autoT);
  t.autoT = setTimeout(() => { if (t.dirty) save(t, { auto: true }); }, 1000);
}
function activate(t) {
  if (!t) return;
  active = t.id;
  for (const x of tabs) x.el.hidden = x !== t;
  renderTabs(); renderWelcome(); renderStatus(); updateTitle();
  if (t.path && folder && under(t.path, folder)) { selPath = t.path; revealInTree(t.path); }
  if (t.ta) t.ta.focus();
  else if (t.frame) t.frame.focus();
  saveSession();
}
async function revealInTree(p) {
  let d = dirOf(p); const chain = [];
  while (folder && under(d, folder) && !samePath(d, folder)) { chain.unshift(d); d = dirOf(d); }
  for (const c of chain) { expanded.add(c); if (!dirCache.has(c)) await loadDir(c); }
  renderTree();
  $('#tree .node.sel')?.scrollIntoView({ block: 'nearest' });
}
function renderTabs() {
  const bar = $('#tabbar');
  const names = {}; tabs.forEach(t => names[t.name] = (names[t.name] || 0) + 1);
  bar.innerHTML = tabs.map(t => `<div class="tab${t.id === active ? ' on' : ''}${t.dirty ? ' dirty' : ''}${t.deleted ? ' deleted' : ''}" data-id="${t.id}" role="tab" aria-selected="${t.id === active}" title="${esc(t.path || t.name)}">${t.kind === 'board' ? SVG.board : t.kind === 'image' ? SVG.image : t.path ? iconFor(t.path) : SVG.file}<span class="nm">${esc(t.name)}</span>${names[t.name] > 1 && t.path ? `<span class="hint">${esc(base(dirOf(t.path)))}</span>` : ''}<button class="x" data-close="${t.id}" aria-label="Close ${esc(t.name)}">${SVG.x}</button></div>`).join('');
  bar.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
$('#tabbar').addEventListener('click', ev => {
  const x = ev.target.closest('[data-close]');
  if (x) { ev.stopPropagation(); return closeTab(tabs.find(t => t.id === +x.dataset.close)); }
  const t = ev.target.closest('.tab'); if (t) activate(tabs.find(x => x.id === +t.dataset.id));
});
$('#tabbar').addEventListener('auxclick', ev => { if (ev.button !== 1) return; const t = ev.target.closest('.tab'); if (t) closeTab(tabs.find(x => x.id === +t.dataset.id)); });
$('#tabbar').addEventListener('contextmenu', ev => {
  const el = ev.target.closest('.tab'); if (!el) return;
  ev.preventDefault();
  const t = tabs.find(x => x.id === +el.dataset.id);
  menu(ev.clientX, ev.clientY, [
    ['Close', () => closeTab(t), 'Ctrl+W'],
    ['Close Others', () => closeMany(tabs.filter(x => x !== t))],
    ['Close All', () => closeMany([...tabs])],
    null,
    ...(t.path ? [['Copy Path', () => navigator.clipboard.writeText(t.path)], ['Reveal in File Explorer', () => call('fs:reveal', t.path)]] : []),
  ]);
});
$('#tabbar').addEventListener('wheel', ev => { if (ev.deltaY) { ev.currentTarget.scrollLeft += ev.deltaY; ev.preventDefault(); } }, { passive: false });
async function closeTab(t) {
  if (!t) return;
  if (t.dirty) {
    const r = await call('dialog:unsaved', [t.name]);
    if (r === 'cancel') return false;
    if (r === 'save' && !(await save(t))) return false;
  }
  dropTab(t); saveSession();
  return true;
}
async function closeMany(list) {
  const dirty = list.filter(t => t.dirty);
  if (dirty.length && !(await confirmUnsaved(dirty))) return;
  list.forEach(dropTab); saveSession();
}
function dropTab(t) {
  const i = tabs.indexOf(t); if (i < 0) return;
  clearTimeout(t.autoT);
  tabs.splice(i, 1); t.el.remove();
  if (active === t.id) { const n = tabs[i] || tabs[i - 1]; active = n ? n.id : null; if (n) return activate(n); }
  renderAll();
}
async function confirmUnsaved(dirty) {
  const r = await call('dialog:unsaved', dirty.map(t => t.name));
  if (r === 'cancel') return false;
  if (r === 'save') { for (const t of dirty) if (!(await save(t))) return false; }
  return true;
}

/* ---------- New, open, save ---------- */
async function newBoard() {
  const t = newTab({ name: `Untitled-${++untitledN}.gdm`, kind: 'board', dirty: false });
  activate(t);
  await mountBoard(t, GDM.serialize(GDM.emptyDoc('New board')));
  t.savedText = '';                     // unsaved until it has a file
  t.dirty = true;
  activate(t);
}
async function newTextFile() {
  const t = newTab({ name: `Untitled-${++untitledN}`, kind: 'text' });
  await mountEditor(t, '');
  activate(t);
}
async function openFileDialog() {
  const list = await call('dialog:openFile');
  for (const p of list) await openPath(p);
  recent = (await call('app:info')).recent; renderWelcome();
}
async function openFolderDialog() {
  const dirty = tabs.filter(t => t.dirty);
  const p = await call('dialog:openFolder');
  if (!p) return;
  if (folder && !samePath(p, folder)) {
    if (dirty.length && !(await confirmUnsaved(dirty))) return;
    for (const t of [...tabs]) dropTab(t);
  }
  await openFolder(p);
}
async function openRecent(r) {
  try {
    const res = await call('recent:open', r.path);
    if (res.kind === 'folder') {
      if (folder && !samePath(res.path, folder)) { const dirty = tabs.filter(t => t.dirty); if (dirty.length && !(await confirmUnsaved(dirty))) return; for (const t of [...tabs]) dropTab(t); }
      await openFolder(res.path);
    } else await openPath(res.path);
  } catch (e) { notify(cleanErr(e), true); }
}
const textOf = t => t.kind === 'board' ? t.board.getText() : t.ta ? t.ta.value : null;
async function save(t, { as = false, auto = false } = {}) {
  t = t || activeTab();
  if (!t || !['board', 'text'].includes(t.kind) || t.saving) return false;
  if (!t.dirty && !as && t.path && !t.deleted) return true;
  let text = textOf(t);
  if (text == null) return false;
  let p = t.path, force = false;
  if (!p || as) {
    const suggest = t.path || (folder ? join(folder, t.kind === 'board' ? GDM.slug(t.board?.stats().title || 'design board').replace(/_/g, '-') + '.gdm' : t.name) : t.name);
    p = await call('dialog:saveAs', suggest);
    if (!p) return false;
    force = true;
  }
  if (t.kind === 'text' && t.eol === 'CRLF') text = text.replace(/\r?\n/g, '\r\n');
  t.saving = true;
  let r;
  try { r = await call('fs:write', p, text, force ? null : t.version, force || t.deleted); }
  catch (e) { t.saving = false; notify(cleanErr(e), true); return false; }
  t.saving = false;
  if (r.conflict) {
    if (auto) { showConflictBar(t, r); return false; }
    const c = await call('dialog:conflict', t.name);
    if (c === 'cancel') return false;
    if (c === 'reload') { await reloadFromDisk(t, r.text, r.version); return false; }
    r = await call('fs:write', p, text, null, true);
  }
  if (r.error) { notify(`${t.name} was not saved. ${r.error}`, true); return false; }
  const moved = !samePath(p, t.path);
  t.path = p; t.name = base(p); t.version = r.version; t.deleted = false;
  t.savedText = t.kind === 'board' ? t.board.getText() : t.ta.value;
  hideBar(t);
  if (moved && t.kind === 'board') { t.ctx = await call('board:context', p).catch(() => null); t.board.setHooks(boardHooks(t)); t.board.assetsChanged(); }
  t.dirty = false;
  if (moved && folder && under(p, folder)) { await loadDir(dirOf(p)); }
  renderAll(); saveSession();
  return true;
}
async function saveAll() { for (const t of tabs.filter(t => t.dirty)) await save(t); }
async function reloadFromDisk(t, text, ver) {
  if (text == null) { const r = await call('fs:read', t.path); text = r.text; ver = r.version; }
  t.version = ver;
  if (t.kind === 'board') { t.board.applyExternal(text); t.savedText = t.board.getText(); }
  else if (t.ta) { const s = t.ta.selectionStart, top = t.ta.scrollTop; t.ta.value = text; t.savedText = text; t.ta.dispatchEvent(new Event('input')); t.ta.setSelectionRange(Math.min(s, text.length), Math.min(s, text.length)); t.ta.scrollTop = top; }
  t.dirty = false; t.deleted = false; hideBar(t);
  renderAll();
}

/* Notice bars inside an editor */
function showBar(t, msg, actions, isErr) {
  hideBar(t);
  const b = document.createElement('div'); b.className = 'bar' + (isErr ? ' err' : '');
  b.innerHTML = `${SVG.warn.replace('<svg', '<svg width="16" height="16"')}<span>${esc(msg)}</span>` + actions.map((a, i) => `<button class="btn" data-i="${i}">${esc(a[0])}</button>`).join('') + `<button class="tool" data-i="x" aria-label="Dismiss">${SVG.x}</button>`;
  b.onclick = ev => { const k = ev.target.closest('[data-i]')?.dataset.i; if (k == null) return; if (k === 'x') return hideBar(t); actions[+k][1](); };
  t.el.prepend(b); t.barEl = b;
}
function hideBar(t) { t.barEl?.remove(); t.barEl = null; }
function showConflictBar(t, r) {
  showBar(t, `${t.name} changed on disk while you were editing it.`, [
    ['Reload from disk', () => reloadFromDisk(t)],
    ['Keep mine', () => { t.version = r.version; hideBar(t); }],
  ]);
}

/* ---------- Watching the folder ---------- */
host.onFsChanged(async list => {
  // refresh listed folders that changed
  const dirs = new Set();
  for (const p of list) { if (dirCache.has(p)) dirs.add(p); const d = dirOf(p); if (dirCache.has(d)) dirs.add(d); }
  for (const d of dirs) await loadDir(d);
  if (dirs.size && !editing) renderTree();
  if (!$('#sideBoards').hidden && list.some(p => ext(p) === 'gdm')) renderBoards();
  // open editors
  for (const t of tabs) {
    if (t.path && list.some(p => samePath(p, t.path))) await externalChange(t);
    if (t.kind === 'board' && t.ctx && t.ctx.assetRoots && list.some(p => t.ctx.assetRoots.some(r => under(p, r)))) {
      clearTimeout(t.assetT); t.assetT = setTimeout(() => t.board && t.board.assetsChanged(), 300);
    }
  }
});
async function externalChange(t) {
  if (t.saving) return;
  let r;
  try { r = await call('fs:read', t.path); } catch { r = null; }
  if (!r || r.missing) {
    if (await call('fs:exists', t.path)) return;
    t.deleted = true; renderTabs(); return;
  }
  if (t.deleted) { t.deleted = false; renderTabs(); }
  if (r.version === t.version || r.binary) return;
  if (!t.dirty) { await reloadFromDisk(t, r.text, r.version); return; }
  showConflictBar(t, r);
}

/* ---------- Welcome page ---------- */
function renderWelcome() {
  const w = $('#welcome');
  w.hidden = tabs.length > 0;
  if (w.hidden) return;
  const rec = recent.slice(0, 8);
  w.innerHTML = `<h1>GDM Board</h1><p class="lead">Plan a game as a graph of features, loops and assets, kept in plain-text .gdm files.</p>
  <div class="wl-cols"><div>
    <h2>Start</h2>
    <ul class="wl-list">
      <li><button class="lnk" data-cmd="newBoard">${SVG.board}New Board</button></li>
      <li><button class="lnk" data-cmd="openFile">${SVG.file}Open File…</button></li>
      <li><button class="lnk" data-cmd="openFolder">${SVG.folder}Open Folder…</button></li>
      ${folder ? `<li><button class="lnk" data-cmd="newStarter">${SVG.board}New board from the example</button></li>` : ''}
    </ul>
    <h2>Recent</h2>
    <ul class="wl-list">${rec.length ? rec.map((r, i) => `<li><button class="lnk" data-recent="${i}">${r.kind === 'folder' ? SVG.folder : SVG.board}${esc(base(r.path))}</button><span class="dir">${esc(dirOf(r.path))}</span></li>`).join('') : '<li class="dir">Folders and boards you open appear here.</li>'}</ul>
  </div><div>
    <h2>Keyboard</h2>
    ${shortcutsHTML()}
  </div></div>`;
}
const SHORTCUTS = [
  ['Ctrl+N', 'New board'], ['Ctrl+O', 'Open file'], ['Ctrl+Shift+O', 'Open folder'], ['Ctrl+P', 'Go to file'],
  ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+W', 'Close editor'], ['Ctrl+Tab', 'Next editor'], ['Ctrl+B', 'Toggle sidebar'],
  ['N', 'Add a card (board)'], ['Ctrl+K', 'Find a card (board)'], ['[  ]', 'Switch board views'], ['F2', 'Rename in explorer'],
];
const keyName = k => platform === 'darwin' ? k.replace(/Ctrl(?!\+Tab)/g, 'Cmd') : k;   // Ctrl+Tab stays Ctrl on macOS
const shortcutsHTML = () => `<dl class="keys">${SHORTCUTS.map(([k, d]) => `<dt>${keyName(k).split('+').map(x => `<kbd>${esc(x)}</kbd>`).join('+')}</dt><dd style="margin:0">${esc(d)}</dd>`).join('')}</dl>`;
function showShortcuts() { notify(null, false, `<b>Keyboard shortcuts</b>${shortcutsHTML()}`, 12000); }
$('#welcome').addEventListener('click', ev => { const r = ev.target.closest('[data-recent]'); if (r) openRecent(recent.slice(0, 8)[+r.dataset.recent]); });

async function newStarter() {
  if (!folder) return;
  let name = 'game-design.gdm', i = 1;
  while (await call('fs:exists', join(folder, name))) name = `game-design-${++i}.gdm`;
  const p = join(folder, name);
  await call('fs:create', p, 'starter');
  await loadDir(folder); renderTree();
  openPath(p);
}

/* ---------- Status bar ---------- */
function renderStatus() {
  const t = activeTab();
  const L = [], R = [];
  if (folder) L.push(`<span class="sb" title="${esc(folder)}">${SVG.folder.replace('class="ic"', '')}${esc(base(folder))}</span>`);
  if (t && t.kind === 'board' && t.board) {
    const s = t.board.stats();
    L.push(`<span class="sb">${s.areas} areas · ${s.cards} cards · ${s.arrows} arrows · ${s.loops} loops</span>`);
    if (t.errors) L.push(`<span class="sb err">${SVG.warn}${t.errors} error${t.errors > 1 ? 's' : ''}</span>`);
    R.push(`<span class="sb" title="${t.ctx && t.ctx.configFile ? esc(t.ctx.configFile) : 'No gdm-board.config.json found: using the auto adapter'}">Assets: ${t.ctx && t.ctx.inventory ? esc(t.ctx.inventory.adapter.name) : 'none'}</span>`);
  }
  if (t && t.ta) {
    const v = t.ta.value, s = t.ta.selectionStart, e = t.ta.selectionEnd;
    const before = v.slice(0, s), ln = before.split('\n').length, col = s - before.lastIndexOf('\n');
    R.push(`<span class="sb">Ln ${ln}, Col ${col}${e > s ? ` (${e - s} selected)` : ''}</span>`, '<span class="sb">Spaces: 2</span>', '<span class="sb">UTF-8</span>', `<span class="sb">${t.eol || 'LF'}</span>`);
  }
  if (t && t.kind === 'image' && t.dims) R.push(`<span class="sb">${t.dims}</span>`);
  if (t && t.size != null && t.kind !== 'text' && t.kind !== 'board') R.push(`<span class="sb">${fmtSize(t.size)}</span>`);
  if (t) R.push(`<span class="sb">${t.kind === 'board' ? 'GDM' : t.kind === 'image' ? 'Image' : t.kind === 'binary' ? 'Binary' : LANG[ext(t.path || t.name)] || 'Plain Text'}</span>`);
  R.push(`<button class="sb" data-cmd="toggleAutoSave" title="Save files automatically a second after each change">Auto Save: ${settings.autoSave ? 'on' : 'off'}</button>`);
  $('#sbLeft').innerHTML = L.join(''); $('#sbRight').innerHTML = R.join('');
}
const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';

/* ---------- Context menu, quick open, notifications ---------- */
function menu(x, y, items) {
  const m = $('#ctx');
  m.innerHTML = items.map((it, i) => it ? `<button data-i="${i}" role="menuitem">${esc(it[0])}${it[2] ? `<kbd>${esc(it[2])}</kbd>` : ''}</button>` : '<hr>').join('');
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  m.querySelector('button')?.focus();
  m.onclick = ev => { const b = ev.target.closest('[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i][1](); };
}
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#ctx')) $('#ctx').hidden = true; if (!ev.target.closest('.pal-box')) $('#palette').hidden = true; });
window.addEventListener('blur', () => { $('#ctx').hidden = true; });
$('#ctx').addEventListener('keydown', ev => {
  const bs = [...$('#ctx').querySelectorAll('button')], i = bs.indexOf(document.activeElement);
  if (ev.key === 'ArrowDown') { ev.preventDefault(); bs[(i + 1) % bs.length].focus(); }
  if (ev.key === 'ArrowUp') { ev.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
  if (ev.key === 'Escape') { $('#ctx').hidden = true; }
});

let palFiles = [], palIdx = 0;
async function quickOpen() {
  if (!folder) return notify('Open a folder to search its files.');
  $('#palette').hidden = false;
  const inp = $('#palInput'); inp.value = ''; inp.focus();
  palFiles = (await call('fs:quickList')).map(p => ({ p, r: rel(p) }));
  palIdx = 0; renderPal();
}
function fuzzy(q, s) {
  if (!q) return { score: 0, hits: [] };
  const lq = q.toLowerCase(), ls = s.toLowerCase(), hits = [];
  let j = 0, score = 0, last = -2;
  for (let i = 0; i < ls.length && j < lq.length; i++) if (ls[i] === lq[j]) { hits.push(i); score += i === last + 1 ? 3 : 1; if (i === 0 || /[\\/._-]/.test(s[i - 1])) score += 2; last = i; j++; }
  return j === lq.length ? { score: score - s.length * 0.01, hits } : null;
}
function renderPal() {
  const q = $('#palInput').value.trim();
  const list = palFiles.map(f => { const nm = base(f.p), m = fuzzy(q, nm) || (q.includes('/') || q.includes('\\') ? fuzzy(q, f.r) : null); return m ? { ...f, nm, m: fuzzy(q, nm), s: m.score } : null; })
    .filter(Boolean).sort((a, b) => b.s - a.s || a.r.length - b.r.length).slice(0, 60);
  palIdx = Math.min(palIdx, Math.max(0, list.length - 1));
  const hl = (s, m) => { if (!m || !m.hits.length) return esc(s); const set = new Set(m.hits); return [...s].map((c, i) => set.has(i) ? `<mark>${esc(c)}</mark>` : esc(c)).join(''); };
  $('#palList').innerHTML = list.length ? list.map((f, i) => `<div class="pal-item${i === palIdx ? ' on' : ''}" data-p="${esc(f.p)}" role="option">${iconFor(f.p)}<span>${hl(f.nm, f.m)}</span><span class="dir">${esc(rel(dirOf(f.p)) === dirOf(f.p) ? '' : rel(dirOf(f.p)))}</span></div>`).join('') : '<div class="pal-empty">No matching files.</div>';
  $('#palList .pal-item.on')?.scrollIntoView({ block: 'nearest' });
}
$('#palInput').addEventListener('input', () => { palIdx = 0; renderPal(); });
$('#palInput').addEventListener('keydown', ev => {
  const n = $('#palList').querySelectorAll('.pal-item').length;
  if (ev.key === 'ArrowDown') { ev.preventDefault(); palIdx = Math.min(n - 1, palIdx + 1); renderPal(); }
  if (ev.key === 'ArrowUp') { ev.preventDefault(); palIdx = Math.max(0, palIdx - 1); renderPal(); }
  if (ev.key === 'Escape') { $('#palette').hidden = true; }
  if (ev.key === 'Enter') { const it = $('#palList .pal-item.on'); if (it) { $('#palette').hidden = true; openPath(it.dataset.p); } }
});
$('#palList').addEventListener('click', ev => { const it = ev.target.closest('.pal-item'); if (it) { $('#palette').hidden = true; openPath(it.dataset.p); } });

let notifyT;
function notify(msg, isErr, html, ms) {
  const n = $('#notify');
  n.className = 'notify' + (isErr ? ' err' : '');
  if (html) n.innerHTML = html; else n.textContent = msg;
  n.hidden = false;
  clearTimeout(notifyT); notifyT = setTimeout(() => n.hidden = true, ms || (isErr ? 7000 : 3500));
}
$('#notify').onclick = () => { $('#notify').hidden = true; };

/* ---------- Commands ---------- */
const COMMANDS = {
  newBoard, newFile: newTextFile, openFile: openFileDialog, openFolder: openFolderDialog, quickOpen, newStarter,
  save: () => save(activeTab()), saveAs: () => save(activeTab(), { as: true }), saveAll,
  closeTab: () => closeTab(activeTab()), closeFolder,
  newBoardIn: () => startNew('board'), newFileIn: () => startNew('file'), newFolderIn: () => startNew('folder'),
  refresh: async () => { for (const d of [...dirCache.keys()]) await loadDir(d); renderTree(); },
  refreshBoards: () => renderBoards(),
  collapse: () => { expanded.clear(); renderTree(); },
  toggleAutoSave: () => setSetting({ autoSave: !settings.autoSave }),
  showExplorer: () => showSide('explorer'), showBoards: () => showSide('boards'),
  toggleSidebar: () => $('#ide').classList.toggle('no-side'),
  shortcuts: showShortcuts,
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-cmd]'); if (b && COMMANDS[b.dataset.cmd]) COMMANDS[b.dataset.cmd](); });
host.onMenu(async (cmd, arg) => {
  if (COMMANDS[cmd]) return COMMANDS[cmd](arg);
  if (cmd === 'openRecent') return openRecent(arg);
  if (cmd === 'openFolderPath') return openFolder(arg);
  if (cmd === 'openFilePath') return openPath(arg);
  if (cmd === 'settings') { settings = (await call('app:info')).settings; return renderStatus(); }
  if (cmd === 'nextTab') { if (!tabs.length) return; const i = tabs.findIndex(t => t.id === active); return activate(tabs[(i + arg + tabs.length) % tabs.length]); }
  if (cmd === 'requestClose') {
    const dirty = tabs.filter(t => t.dirty);
    if (dirty.length && !(await confirmUnsaved(dirty))) return;
    saveSession();
    return call('app:confirmed-close');
  }
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { $('#ctx').hidden = true; $('#palette').hidden = true; }
});

/* ---------- Title bar: menus from the main process, window title, caption-button colours ---------- */
let menuItems = [], openMenu = -1;
const accel = a => !a ? '' : a.replace(/CmdOrCtrl|CommandOrControl/g, platform === 'darwin' ? 'Cmd' : 'Ctrl').replace(/Plus/g, '+');
async function loadMenus() {
  const m = await call('menu:model'); if (!m) return;
  menuItems = m.items;
  $('#tbMenus').innerHTML = platform === 'darwin' ? '' : menuItems.map((it, i) => `<button class="tb-menu" data-menu="${i}" role="menuitem" aria-haspopup="true">${esc(it.label)}</button>`).join('');
}
function closeMenus() {
  openMenu = -1; $('#tbDrop').hidden = true; $('#tbDrop').innerHTML = '';
  document.querySelectorAll('.tb-menu.open').forEach(b => b.classList.remove('open'));
}
function popHTML(items) {
  return items.map((it, i) => it.type === 'separator' ? '<hr>' :
    `<button data-i="${i}" role="menuitem"${it.enabled ? '' : ' disabled'}><span class="ck">${it.checked ? SVG.check : ''}</span><span class="lb">${esc(it.label)}</span>${it.submenu ? `<svg class="sub" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg>` : it.accelerator ? `<kbd>${esc(accel(it.accelerator))}</kbd>` : ''}</button>`).join('');
}
function showPop(items, x, y, level, alignRight) {
  const drop = $('#tbDrop');
  drop.querySelectorAll('.tb-pop').forEach(p => { if (+p.dataset.level >= level) p.remove(); });
  const pop = document.createElement('div');
  pop.className = 'tb-pop'; pop.dataset.level = level; pop.setAttribute('role', 'menu');
  pop.innerHTML = popHTML(items); drop.appendChild(pop);
  const r = pop.getBoundingClientRect();
  let left = alignRight != null && x + r.width > innerWidth - 4 ? alignRight - r.width : x;
  pop.style.left = Math.max(4, Math.min(left, innerWidth - r.width - 4)) + 'px';
  pop.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  pop._items = items;
  return pop;
}
function openTop(i, focusFirst) {
  const b = $(`.tb-menu[data-menu="${i}"]`); if (!b) return;
  closeMenus(); openMenu = i; b.classList.add('open');
  $('#tbDrop').hidden = false;
  const r = b.getBoundingClientRect();
  const pop = showPop(menuItems[i].submenu || [], r.left, r.bottom + 2, 0);
  if (focusFirst) pop.querySelector('button:not(:disabled)')?.focus();
}
function openSub(btn, focusFirst) {
  const pop = btn.closest('.tb-pop'), it = pop._items[+btn.dataset.i];
  pop.querySelectorAll('button.open').forEach(x => x.classList.remove('open'));
  if (!it || !it.submenu || !it.enabled) { $('#tbDrop').querySelectorAll('.tb-pop').forEach(p => { if (+p.dataset.level > +pop.dataset.level) p.remove(); }); return; }
  btn.classList.add('open');
  const r = btn.getBoundingClientRect();
  const sub = showPop(it.submenu, r.right + 2, r.top - 5, +pop.dataset.level + 1, r.left - 2);
  if (focusFirst) sub.querySelector('button:not(:disabled)')?.focus();
}
$('#tbMenus').addEventListener('click', ev => { const b = ev.target.closest('[data-menu]'); if (!b) return; +b.dataset.menu === openMenu ? closeMenus() : openTop(+b.dataset.menu); });
$('#tbMenus').addEventListener('mouseover', ev => { const b = ev.target.closest('[data-menu]'); if (b && openMenu >= 0 && +b.dataset.menu !== openMenu) openTop(+b.dataset.menu); });
$('#tbMenus').addEventListener('keydown', ev => {
  const b = ev.target.closest('[data-menu]'); if (!b) return;
  const n = menuItems.length, i = +b.dataset.menu;
  if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openTop(i, true); }
  if (ev.key === 'ArrowRight') { ev.preventDefault(); $(`.tb-menu[data-menu="${(i + 1) % n}"]`).focus(); }
  if (ev.key === 'ArrowLeft') { ev.preventDefault(); $(`.tb-menu[data-menu="${(i - 1 + n) % n}"]`).focus(); }
});
document.addEventListener('pointerdown', ev => { if (openMenu >= 0 && !ev.target.closest('.tb-pop, .tb-menu')) closeMenus(); });
$('#tbDrop').addEventListener('mouseover', ev => { const b = ev.target.closest('.tb-pop button'); if (b && !b.disabled) { b.focus({ preventScroll: true }); openSub(b); } });
$('#tbDrop').addEventListener('click', ev => {
  const b = ev.target.closest('.tb-pop button'); if (!b || b.disabled) return;
  const it = b.closest('.tb-pop')._items[+b.dataset.i];
  if (it.submenu) return openSub(b, true);
  closeMenus(); call('menu:invoke', it.id);
});
$('#tbDrop').addEventListener('keydown', ev => {
  const b = document.activeElement?.closest?.('.tb-pop button'); if (!b) return;
  const pop = b.closest('.tb-pop'), bs = [...pop.querySelectorAll('button:not(:disabled)')], k = bs.indexOf(b), lvl = +pop.dataset.level;
  if (ev.key === 'ArrowDown') { ev.preventDefault(); bs[(k + 1) % bs.length].focus(); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); bs[(k - 1 + bs.length) % bs.length].focus(); }
  else if (ev.key === 'ArrowRight') { ev.preventDefault(); const it = pop._items[+b.dataset.i]; if (it.submenu) openSub(b, true); else openTop((openMenu + 1) % menuItems.length, true); }
  else if (ev.key === 'ArrowLeft') { ev.preventDefault(); if (lvl > 0) { const parent = $('#tbDrop').querySelector(`.tb-pop[data-level="${lvl - 1}"] button.open`); pop.remove(); parent?.classList.remove('open'); parent?.focus(); } else openTop((openMenu - 1 + menuItems.length) % menuItems.length, true); }
  else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); b.click(); }
  else if (ev.key === 'Escape') { ev.preventDefault(); const i = openMenu; closeMenus(); $(`.tb-menu[data-menu="${i}"]`)?.focus(); }
});
window.addEventListener('blur', closeMenus);
window.addEventListener('resize', closeMenus);
// Alt alone focuses the menu bar, as in VS Code on Windows and Linux
let altDown = false;
document.addEventListener('keydown', ev => { altDown = ev.key === 'Alt' && !ev.repeat; }, true);
document.addEventListener('keyup', ev => {
  if (ev.key === 'Alt' && altDown && platform !== 'darwin') { ev.preventDefault(); if (openMenu >= 0) closeMenus(); else $('.tb-menu')?.focus(); }
  altDown = false;
}, true);
function syncTitleBar() {
  const cs = getComputedStyle(document.documentElement);
  call('win:titleBar', { color: cs.getPropertyValue('--bg-activity').trim(), symbolColor: cs.getPropertyValue('--fg').trim() });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTitleBar);
(async () => {
  const info = await call('app:info');
  platform = info.platform;
  document.documentElement.classList.toggle('mac', platform === 'darwin');
  await loadMenus(); syncTitleBar();
})();
host.onMenu(cmd => { if (cmd === 'menuChanged') loadMenus(); });
