#!/usr/bin/env node
// Starts the desktop app: gdm-board-desktop [folder or .gdm file]
// Needs the electron package next to gdm-board (it is a dev dependency, so it is there in a clone after npm install).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let electron;
try { electron = require('electron'); } catch { electron = null; }
if (typeof electron !== 'string') {
  console.error('The desktop app needs Electron. Either install a release build from https://github.com/KinsonLai/gdm-board/releases,\nor run it from a clone of the repository: npm install, then npm run desktop.');
  process.exit(1);
}
const main = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'desktop', 'main.mjs');
const args = process.argv.slice(2).map(a => a.startsWith('-') ? a : path.resolve(a));
const child = spawn(electron, [main, ...args], { stdio: 'inherit', windowsHide: false });
child.on('exit', code => process.exit(code ?? 0));
