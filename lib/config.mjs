// Settings shared by the board server and the MCP server.
// Precedence: command-line flags > environment variables > gdm-board.config.json > defaults.
//
// gdm-board.config.json (in the folder you run from, or given with --config):
//   {
//     "file": "design/game-design.gdm",   // the board file, relative to the config file
//     "port": 18960,
//     "adapter": "flutter",               // "auto" (default) | "generic" | "flutter" | "none" | "./my-adapter.mjs"
//     "adapterOptions": { "assetDirs": ["assets"] }
//   }
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import generic from './adapters/generic.mjs';
import flutter from './adapters/flutter.mjs';

export const CONFIG_FILE = 'gdm-board.config.json';
export const DEFAULTS = { file: 'game-design.gdm', port: 18960, host: '127.0.0.1', adapter: 'auto' };
const PRESETS = { generic, flutter };

/** Parses --name value / --name=value / --flag and positional arguments. */
export function parseArgs(argv) {
  const flags = {}, positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const name = a.slice(2), next = argv[i + 1];
    if (name.startsWith('no-')) flags[name.slice(3)] = false;
    else if (next !== undefined && !next.startsWith('--')) { flags[name] = next; i++; }
    else flags[name] = true;
  }
  return { flags, positional };
}

/** Reads the config file; returns { config, dir } (dir = folder paths in it are relative to). */
export function readConfigFile(cwd, explicit) {
  const file = explicit ? path.resolve(cwd, explicit) : path.join(cwd, CONFIG_FILE);
  if (!fs.existsSync(file)) {
    if (explicit) throw new Error(`Config file not found: ${file}`);
    return { config: {}, dir: cwd, file: null };
  }
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file}: ${e.message}`); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error(`${file}: expected a JSON object`);
  const known = new Set(['$schema', 'file', 'port', 'host', 'adapter', 'adapterOptions', 'root']);
  const unknown = Object.keys(config).filter(k => !known.has(k));
  if (unknown.length) throw new Error(`${file}: unknown setting${unknown.length > 1 ? 's' : ''} ${unknown.join(', ')}. Settings: ${[...known].filter(k => k !== '$schema').join(', ')}`);
  return { config, dir: path.dirname(file), file };
}

/** Picks the adapter: a preset name, "none", "auto", or a path to a module whose default export is (root, options) => adapter. */
export async function resolveAdapter(spec, root, options = {}) {
  spec = spec || 'auto';
  if (spec === 'none') return null;
  if (spec === 'auto') {
    if (fs.existsSync(path.join(root, 'pubspec.yaml'))) return flutter(root, options);
    return generic(root, options);
  }
  if (PRESETS[spec]) return PRESETS[spec](root, options);
  if (/^\.{0,2}[\\/]|\.m?js$/.test(spec)) {
    const mod = await import(pathToFileURL(path.resolve(root, spec)).href);
    const make = mod.default || mod.createAdapter;
    if (typeof make !== 'function') throw new Error(`Adapter ${spec} must export a default function (root, options) => adapter`);
    const a = await make(root, options);
    if (!a || typeof a.scan !== 'function' || !Array.isArray(a.assetDirs)) throw new Error(`Adapter ${spec} must return { name, assetDirs: [...], scan() }`);
    return a;
  }
  throw new Error(`Unknown adapter "${spec}". Use auto, generic, flutter, none, or a path to an adapter module (./my-adapter.mjs)`);
}

/**
 * Resolves all settings. Returns { root, file, port, host, adapter, configFile }.
 * root = the project folder (where the config file is, else cwd); file is absolute.
 */
export async function loadSettings({ argv = [], env = process.env, cwd = process.cwd() } = {}) {
  const { flags, positional } = parseArgs(argv);
  const { config, dir, file: configFile } = readConfigFile(cwd, flags.config);
  const root = path.resolve(dir, flags.root || config.root || '.');
  const fileArg = positional[0] || flags.file || env.GDM_FILE;
  const file = fileArg ? path.resolve(cwd, fileArg) : path.resolve(dir, config.file || DEFAULTS.file);
  const port = Number(flags.port || env.GDM_BOARD_PORT || env.BOARD_PORT || config.port || DEFAULTS.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid port "${flags.port || config.port}"`);
  const host = flags.host || config.host || DEFAULTS.host;
  const adapter = await resolveAdapter(flags.adapter || env.GDM_ADAPTER || config.adapter, root, config.adapterOptions || {});
  return { root, file, port, host, adapter, configFile, flags, positional };
}
