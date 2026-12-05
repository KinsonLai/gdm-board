// Generic adapter: works for any engine. Scans asset folders (default "assets") and source folders
// (default: whichever of src, lib, scripts, Scripts, Assets/Scripts exist) for the "ref" picker.
// Options (gdm-board.config.json → "adapterOptions"):
//   { "assetDirs": ["assets"], "codeDirs": ["src"], "codeExtensions": [".ts", ".gd"] }
import fs from 'node:fs';
import path from 'node:path';
import { scanDirs, scanCode, readAtlases, fileInside } from './common.mjs';

export const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cs', '.gd', '.lua', '.py', '.dart', '.rs', '.go', '.c', '.cc', '.cpp', '.h', '.hpp', '.java', '.kt', '.swift', '.hx'];
const CODE_DIRS = ['src', 'lib', 'scripts', 'Scripts', 'Assets/Scripts', 'Source'];

export default function generic(root, options = {}) {
  const assetDirs = options.assetDirs || ['assets'];
  const codeDirs = options.codeDirs || CODE_DIRS.filter(d => fs.existsSync(path.join(root, d)));
  const exts = options.codeExtensions || CODE_EXTENSIONS;
  return {
    name: 'generic',
    root,
    assetDirs,
    bundleFile: null,
    scan() {
      const files = scanDirs(root, assetDirs);
      return { root, files, atlases: readAtlases(root, files), bundled: null, code: scanCode(root, codeDirs, exts) };
    },
    fileFor: rel => fileInside(root, assetDirs, rel),
  };
}
