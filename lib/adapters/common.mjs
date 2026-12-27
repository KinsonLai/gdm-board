// Helpers shared by the asset adapters. An adapter tells the board which project files exist,
// so the board can compare the design with reality (missing files, untracked files, sprite atlases…).
import fs from 'node:fs';
import path from 'node:path';

const SKIP = /(^|\/)(\.|node_modules\/?$|Thumbs\.db$|desktop\.ini$)/i;
const toPosix = p => p.split(path.sep).join('/');

/** Every file under dir (recursively), as { path (relative to root, with /), size, mtime }. */
export function walk(root, dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const rel = toPosix(path.relative(root, full));
    if (SKIP.test(rel)) continue;
    if (e.isDirectory()) walk(root, full, out);
    else if (e.isFile()) { try { const st = fs.lstatSync(full); if (st.isFile()) out.push({ path: rel, size: st.size, mtime: Math.round(st.mtimeMs) }); } catch { /* vanished mid-scan */ } }
  }
  return out;
}

/**
 * Sprite atlases: any *.json among files shaped like
 *   { "sheets": { "<name>": { "path": "<image path>", "cellW": 32, "cellH": 32, "frames": { "<frame>": { x, y, w, h } } } } }
 */
export function readAtlases(root, files) {
  const atlases = {};
  for (const f of files) {
    if (!/\.json$/i.test(f.path) || f.size > 5e6) continue;
    let j; try { j = JSON.parse(fs.readFileSync(path.join(root, f.path), 'utf8')); } catch { continue; }
    if (!j || typeof j.sheets !== 'object' || !j.sheets) continue;
    for (const [name, sh] of Object.entries(j.sheets)) {
      if (!sh || typeof sh.path !== 'string' || !sh.frames || typeof sh.frames !== 'object' || ['__proto__', 'constructor', 'prototype'].includes(sh.path)) continue;
      atlases[sh.path] = { name, manifest: f.path, cellW: sh.cellW || null, cellH: sh.cellH || null, frames: sh.frames };
    }
  }
  return atlases;
}

const realOr = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (base, target) => target === base || target.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

/** Files under several folders, sorted by path. Folders escaping root (lexically or via symlink) are skipped. */
export function scanDirs(root, dirs) {
  const files = [];
  const rootReal = realOr(root);
  for (const d of dirs) {
    const dir = path.resolve(root, String(d));
    if (!inside(path.resolve(root), dir) || !inside(rootReal, realOr(dir))) continue;
    walk(root, dir, files);
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Source files for the "ref" picker: files under dirs whose extension is in exts. */
export function scanCode(root, dirs, exts) {
  const set = new Set(exts.map(e => e.toLowerCase()));
  return scanDirs(root, dirs).map(f => f.path).filter(p => set.has(path.extname(p).toLowerCase()));
}

/** Absolute path for a project-relative file if it lies inside one of dirs, else null.
 *  Containment is checked lexically and, when the file exists, by real path, so a
 *  symlink inside an asset folder cannot point the board outside the project. */
export function fileInside(root, dirs, rel) {
  const rootAbs = path.resolve(root);
  const full = path.resolve(rootAbs, String(rel || ''));
  const ok = dirs.some(d => {
    const dir = path.resolve(rootAbs, String(d));
    return inside(rootAbs, dir) && full !== dir && inside(dir, full);
  });
  if (!ok) return null;
  if (fs.existsSync(full) && !inside(realOr(rootAbs), realOr(full))) return null;
  return full;
}
