#!/usr/bin/env node
// gdm-board: live game design board for a .gdm file.
//   npx gdm-board [file.gdm] [--port 18960] [--host 127.0.0.1] [--adapter auto|generic|flutter|none|./adapter.mjs]
//                 [--config gdm-board.config.json] [--open] [--no-create]
// If the board file does not exist it is created from a small example board (unless --no-create).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadSettings, parseArgs } from '../lib/config.mjs';
import { startServer } from '../lib/server.mjs';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const { flags } = parseArgs(argv);

if (flags.help || flags.h) {
  console.log(`gdm-board ${createRequire(import.meta.url)('../package.json').version}: a live, CSS-style game design board.

Usage: gdm-board [file.gdm] [options]

  file.gdm            Board file (default: "file" in gdm-board.config.json, else game-design.gdm)
  --port <n>          Port (default 18960)
  --host <name>       Interface to listen on (default 127.0.0.1)
  --adapter <name>    Asset adapter: auto (default), generic, flutter, none, or ./my-adapter.mjs
  --config <path>     Config file (default: gdm-board.config.json in this folder)
  --open              Open the board in your browser
  --no-create         Do not create the board file when it is missing

MCP server for AI agents: gdm-board-mcp [file.gdm] (same options for file, config and adapter).
Spec: ${path.join(pkgDir, 'docs', 'GDM.md')}`);
  process.exit(0);
}

let settings;
try { settings = await loadSettings({ argv }); } catch (e) { console.error(e.message); process.exit(1); }

if (!fs.existsSync(settings.file)) {
  if (flags.create === false) { console.error(`No board file at ${settings.file}`); process.exit(1); }
  fs.mkdirSync(path.dirname(settings.file), { recursive: true });
  fs.copyFileSync(path.join(pkgDir, 'examples', 'starter.gdm'), settings.file);
  console.log(`Created ${path.relative(process.cwd(), settings.file) || settings.file} from the starter board.`);
}

try {
  const { url } = await startServer(settings);
  if (flags.open) {
    const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
  console.log('Press Ctrl+C to stop.');
} catch (e) { console.error(e.message); process.exit(1); }
