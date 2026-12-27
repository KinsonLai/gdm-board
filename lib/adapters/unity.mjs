// Unity preset: assets live under Assets/ (every file has a .meta sidecar, which is skipped),
// scripts are C# under Assets/, and files under Assets/Resources or Assets/StreamingAssets are
// the ones Unity bundles by path, so those count as "bundled" for the asset audit.
// Options: { "assetDirs": ["Assets"], "codeDirs": ["Assets"] }
import { scanDirs, scanCode, readAtlases, fileInside } from './common.mjs';

const isMeta = p => /\.meta$/i.test(p);
const cleanRel = rel => String(rel || '').replace(/\\/g, '/').replace(/\/+$/, '').replace(/\/\.$/, '');
const hidden = rel => cleanRel(rel).split('/').some(seg => seg.startsWith('.') || seg === 'node_modules');
// Unity bundles any Assets/**/Resources/ folder, plus the top-level StreamingAssets.
const isBundled = p => /^Assets\//.test(p) && (/(^|\/)Resources\//.test(p) || /^Assets\/StreamingAssets\//.test(p));

export default function unity(root, options = {}) {
  const assetDirs = options.assetDirs || ['Assets'];
  const codeDirs = options.codeDirs || ['Assets'];
  return {
    name: 'unity',
    root,
    assetDirs,
    bundleFile: null,
    scan() {
      const files = scanDirs(root, assetDirs).filter(f => !isMeta(f.path));
      return {
        root, files, atlases: readAtlases(root, files),
        bundled: files.map(f => f.path).filter(isBundled),
        code: scanCode(root, codeDirs, ['.cs']),
      };
    },
    fileFor: rel => {
      const clean = cleanRel(rel);
      if (!clean || isMeta(clean) || hidden(clean)) return null;
      return fileInside(root, assetDirs, clean);
    },
  };
}
