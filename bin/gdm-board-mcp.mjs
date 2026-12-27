#!/usr/bin/env node
// gdm-board-mcp: MCP server (stdio) so AI agents can read and edit the board.
//   gdm-board-mcp [file.gdm] [--config gdm-board.config.json] [--adapter …] [--compact]
//   (env GDM_FILE and GDM_MCP_COMPACT=1 also work; --compact exposes 8 high-level tools
//    instead of the full set, for agents where context is tight)
// Register it with your agent, e.g. in .mcp.json (Claude Code) or .cursor/mcp.json (Cursor):
//   { "mcpServers": { "game-design-board": { "command": "npx", "args": ["-y", "-p", "gdm-board", "gdm-board-mcp"] } } }
import { loadSettings } from '../lib/config.mjs';
import { runStdio } from '../lib/mcp.mjs';

const argv = process.argv.slice(2);
const compact = argv.includes('--compact') || /^(1|true|yes)$/i.test(process.env.GDM_MCP_COMPACT || '');
try { runStdio({ ...(await loadSettings({ argv: argv.filter(a => a !== '--compact') })), compact }); }
catch (e) { process.stderr.write(e.message + '\n'); process.exit(1); }
