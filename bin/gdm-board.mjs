#!/usr/bin/env node
// gdm-board: live game design board for a .gdm file.
//   npx gdm-board [file.gdm] [--port 18960] [--host 127.0.0.1] [--adapter auto|generic|godot|unity|flutter|none|./adapter.mjs]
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
const { flags, positional } = parseArgs(argv);

if (flags.help || flags.h) {
  console.log(`gdm-board ${createRequire(import.meta.url)('../package.json').version}: a live, CSS-style game design board.

Usage: gdm-board [file.gdm] [options]

  file.gdm            Board file (default: "file" in gdm-board.config.json, else game-design.gdm)
  --port <n>          Port (default 18960)
  --host <name>       Interface to listen on (default 127.0.0.1)
  --adapter <name>    Asset adapter: auto (default), generic, godot, unity, flutter, none, or ./my-adapter.mjs
  --config <path>     Config file (default: gdm-board.config.json in this folder)
  --open              Open the board in your browser
  --no-create         Do not create the board file when it is missing


  gdm-board init [--no-mcp] [--force]   Set up this project: starter board, config (engine
                                        auto-detected: Godot/Unity/Flutter/generic) and .mcp.json
  gdm-board export [file.gdm] [--format html|md|svg] [--out path]
                                        Shareable snapshot for PRs and devlogs (default: stdout, html)
  gdm-board export --before old.gdm --after new.gdm [--format md|html] [--out path]
                                        "Lint caught this" before/after design-lint report
  gdm-board lint [file.gdm] [--strict]  Design lint: dead-end currencies, orphan cards, empty loops

MCP server for AI agents: gdm-board-mcp [file.gdm] (same options for file, config and adapter).
Spec: ${path.join(pkgDir, 'docs', 'GDM.md')}`);
  process.exit(0);
}


// Subcommands that do not start the server: init / export / lint.
if (['init', 'export', 'lint'].includes(positional[0])) {
  const cmd = positional[0];
  try {
    if (cmd === 'init') {
      const { initProject } = await import('../lib/init.mjs');
      const starterText = fs.readFileSync(path.join(pkgDir, 'examples', 'starter.gdm'), 'utf8');
      const r = initProject(process.cwd(), {
        starterText, force: !!flags.force, mcp: flags.mcp !== false,
        // From an npm install the portable npx form works; from a clone, point at this checkout
        // so the wiring works today instead of after the first npm publish.
        mcpCommand: pkgDir.includes('node_modules')
          ? ['npx', '-y', '-p', 'gdm-board', 'gdm-board-mcp']
          : ['node', path.join(pkgDir, 'bin', 'gdm-board-mcp.mjs')],
      });
      console.log(`Detected engine: ${r.engine}`);
      r.created.forEach(f => console.log(`  created  ${f}`));
      r.skipped.forEach(f => console.log(`  skipped  ${f} (already exists; --force to overwrite)`));
      r.notes.forEach(n => console.log(`  note     ${n}`));
      console.log('Next: gdm-board --open   (your AI agent can edit the same file through the MCP server in .mcp.json / .cursor/mcp.json)');
    } else {
      const { createRequire: req } = await import('node:module');
      const GDM = req(import.meta.url)('../lib/gdm.js');
      let configFile = 'game-design.gdm';
      try {
        const { readConfigFile } = await import('../lib/config.mjs');
        const { config, dir } = readConfigFile(process.cwd(), flags.config);
        if (config.file) configFile = path.resolve(dir, config.file);
      } catch (e) { if (flags.config) throw e; }
      const file = positional[1] || flags.file ? path.resolve(positional[1] || flags.file) : configFile;
      const parsed = (flags.before || flags.after) ? { doc: null, errors: [] } : GDM.parse(fs.readFileSync(file, 'utf8'));
      if (parsed.errors.length) {
        parsed.errors.forEach(e => console.error(`error line ${e.line}: ${e.message}`));
        process.exit(1);
      }
      if (cmd === 'lint') {
        const warnings = GDM.lint(parsed.doc);
        warnings.forEach(w => console.log(`⚠ ${w.message}`));
        console.log(warnings.length ? `${warnings.length} design-lint warning(s).` : 'No design-lint warnings. The graph holds together.');
        if (flags.strict && warnings.length) process.exit(1);
      } else if (flags.before || flags.after) {
        if (!flags.before || !flags.after) { console.error('export --before and --after must be given together.'); process.exit(1); }
        const { exportBeforeAfter } = await import('../lib/export.mjs');
        const format = String(flags.format || 'md').toLowerCase();
        if (!['md', 'markdown', 'html'].includes(format)) { console.error(`Unknown format "${format}" for before/after. Use md or html.`); process.exit(1); }
        const parseFile = f => { const p = GDM.parse(fs.readFileSync(path.resolve(f), 'utf8')); if (p.errors.length) { p.errors.forEach(e => console.error(`error ${f} line ${e.line}: ${e.message}`)); process.exit(1); } return p.doc; };
        const text = exportBeforeAfter(parseFile(flags.before), parseFile(flags.after), format === 'html' ? 'html' : 'md');
        if (flags.out) { fs.writeFileSync(path.resolve(flags.out), text); console.log(`Wrote ${flags.out} (${format}, ${text.length} bytes)`); }
        else process.stdout.write(text);
      } else {
        const { EXPORTERS } = await import('../lib/export.mjs');
        const format = String(flags.format || 'html').toLowerCase();
        if (!EXPORTERS[format]) { console.error(`Unknown format "${format}". Use html, md or svg.`); process.exit(1); }
        const text = EXPORTERS[format](parsed.doc);
        if (flags.out) { fs.writeFileSync(path.resolve(flags.out), text); console.log(`Wrote ${flags.out} (${format}, ${text.length} bytes)`); }
        else process.stdout.write(text);
      }
    }
  } catch (e) { console.error(e.message); process.exit(1); }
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
