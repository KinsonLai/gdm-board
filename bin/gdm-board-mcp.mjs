#!/usr/bin/env node
// gdm-board-mcp: MCP server (stdio) so AI agents can read and edit the board.
//   gdm-board-mcp [file.gdm] [--config gdm-board.config.json] [--adapter …]   (env GDM_FILE also works)
// Register it with your agent, e.g. in .mcp.json:
//   { "mcpServers": { "game-design-board": { "command": "npx", "args": ["-y", "-p", "gdm-board", "gdm-board-mcp"] } } }
import { loadSettings } from '../lib/config.mjs';
import { runStdio } from '../lib/mcp.mjs';

try { runStdio(await loadSettings({ argv: process.argv.slice(2) })); }
catch (e) { process.stderr.write(e.message + '\n'); process.exit(1); }
