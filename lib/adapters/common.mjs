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
    else if (e.isFile()) { const st = fs.statSync(full); out.push({ path: rel, size: st.size, mtime: Math.round(st.mtimeMs) }); }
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
    if (!f.path.endsWith('.json') || f.size > 5e6) continue;
    let j; try { j = JSON.parse(fs.readFileSync(path.join(root, f.path), 'utf8')); } catch { continue; }
    if (!j || typeof j.sheets !== 'object' || !j.sheets) continue;
    for (const [name, sh] of Object.entries(j.sheets)) {
      if (!sh || !sh.path || typeof sh.frames !== 'object') continue;
      atlases[sh.path] = { name, manifest: f.path, cellW: sh.cellW || null, cellH: sh.cellH || null, frames: sh.frames };
    }
  }
  return atlases;
}

/** Files under several folders, sorted by path. */
export function scanDirs(root, dirs) {
  const files = [];
  for (const d of dirs) walk(root, path.join(root, d), files);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Source files for the "ref" picker: files under dirs whose extension is in exts. */
export function scanCode(root, dirs, exts) {
  const set = new Set(exts.map(e => e.toLowerCase()));
  return scanDirs(root, dirs).map(f => f.path).filter(p => set.has(path.extname(p).toLowerCase()));
}

/** Absolute path for a project-relative file if it lies inside one of dirs, else null (no escaping the project). */
export function fileInside(root, dirs, rel) {
  const full = path.resolve(root, String(rel || ''));
  return dirs.some(d => full.startsWith(path.resolve(root, d) + path.sep)) ? full : null;
}
