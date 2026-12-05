// Flutter preset: assets under assets/, bundling checked against pubspec.yaml, "ref" picker lists lib/**/*.dart.
// Options: { "assetDirs": ["assets"], "codeDirs": ["lib"], "pubspec": "pubspec.yaml" }
import fs from 'node:fs';
import path from 'node:path';
import { scanDirs, scanCode, readAtlases, fileInside } from './common.mjs';

/** Every path pubspec.yaml mentions under the asset folders (asset folders, font files, launcher icon…). */
export function readBundled(root, pubspec = 'pubspec.yaml', assetDirs = ['assets']) {
  let text = '';
  try { text = fs.readFileSync(path.join(root, pubspec), 'utf8'); } catch { return null; }
  const found = new Set();
  const escape = d => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`((?:${assetDirs.map(escape).join('|')})/[^\\s'"#]+)`);
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const m = line.match(re);
    if (m) found.add(m[1]);
  }
  return [...found];
}

export default function flutter(root, options = {}) {
  const assetDirs = options.assetDirs || ['assets'];
  const codeDirs = options.codeDirs || ['lib'];
  const pubspec = options.pubspec || 'pubspec.yaml';
  return {
    name: 'flutter',
    root,
    assetDirs,
    bundleFile: pubspec,
    scan() {
      const files = scanDirs(root, assetDirs);
      return { root, files, atlases: readAtlases(root, files), bundled: readBundled(root, pubspec, assetDirs), code: scanCode(root, codeDirs, ['.dart']) };
    },
    fileFor: rel => fileInside(root, assetDirs, rel),
  };
}
