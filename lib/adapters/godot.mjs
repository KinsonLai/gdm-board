// Godot preset: a Godot project keeps assets anywhere under res:// (the project root),
// so by default the whole project is scanned for asset files, skipping the .godot cache,
// *.import / *.uid sidecars and scripts (scripts go to the "ref" picker instead).
// Options: { "assetDirs": ["assets", "art"], "codeDirs": ["scripts"] }
import path from 'node:path';
import { scanDirs, scanCode, readAtlases, fileInside } from './common.mjs';

const ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif', '.bmp',
  '.ogg', '.wav', '.mp3', '.flac', '.ttf', '.otf', '.woff', '.woff2',
  '.tres', '.res', '.tscn', '.scn', '.json', '.csv', '.txt', '.md', '.glb', '.gltf', '.obj', '.mp4', '.webm', '.ogv']);
const isSidecar = p => /\.(import|uid)$/i.test(p);
const cleanRel = rel => String(rel || '').replace(/\\/g, '/').replace(/\/+$/, '').replace(/\/\.$/, '');
const hidden = rel => cleanRel(rel).split('/').some(seg => seg.startsWith('.') || seg === 'node_modules');

export default function godot(root, options = {}) {
  const assetDirs = options.assetDirs || ['.'];
  const codeDirs = options.codeDirs || ['.'];
  return {
    name: 'godot',
    root,
    assetDirs,
    bundleFile: 'project.godot',
    scan() {
      const files = scanDirs(root, assetDirs)
        .filter(f => !isSidecar(f.path) && ASSET_EXTS.has(path.extname(f.path).toLowerCase()));
      return {
        root, files, atlases: readAtlases(root, files), bundled: null,
        code: scanCode(root, codeDirs, ['.gd', '.cs', '.gdshader']),
      };
    },
    fileFor: rel => {
      const clean = cleanRel(rel);
      if (!clean || isSidecar(clean) || hidden(clean) || !ASSET_EXTS.has(path.extname(clean).toLowerCase())) return null;
      return fileInside(root, assetDirs, clean);
    },
  };
}
