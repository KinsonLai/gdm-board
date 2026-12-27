// `gdm-board init`: drop a starter board, config and (optionally) MCP wiring into a game project.
// Detects the engine from marker files so the asset adapter is right from the first run.
// Never overwrites an existing board or config unless force is set; existing MCP configs
// (.mcp.json for Claude Code, .cursor/mcp.json for Cursor) are merged, not replaced, and a
// conflicting "game-design-board" entry is left alone unless force.
import fs from 'node:fs';
import path from 'node:path';

export function detectEngine(root) {
  const has = rel => fs.existsSync(path.join(root, rel));
  if (has('project.godot')) return 'godot';
  if (has('Assets') && has('ProjectSettings')) return 'unity';
  if (has('pubspec.yaml')) return 'flutter';
  return 'generic';
}

/**
 * @param {string} root project folder
 * @param {{starterText: string, mcpCommand?: string[], force?: boolean, mcp?: boolean}} opts
 *   mcpCommand: argv that starts the MCP server, e.g. ['npx','-y','-p','gdm-board','gdm-board-mcp']
 * @returns {{engine: string, created: string[], skipped: string[], notes: string[]}}
 */
export function initProject(root, { starterText, mcpCommand, force = false, mcp = true } = {}) {
  const engine = detectEngine(root);
  const created = [], skipped = [], notes = [];
  const exists = file => { try { fs.lstatSync(file); return true; } catch { return false; } }; // dangling symlinks count
  const writeNew = (rel, text) => {
    const file = path.join(root, rel);
    if (exists(file) && !force) { skipped.push(rel); return false; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // 'wx' refuses to follow a pre-planted symlink when not forcing.
    fs.writeFileSync(file, text, force ? undefined : { flag: 'wx' });
    created.push(rel);
    return true;
  };

  writeNew('game-design.gdm', starterText);
  writeNew('gdm-board.config.json', JSON.stringify({ file: 'game-design.gdm', adapter: engine }, null, 2) + '\n');

  if (mcp && mcpCommand?.length) {
    // Claude Code reads .mcp.json, Cursor reads .cursor/mcp.json; same shape.
    for (const rel of ['.mcp.json', '.cursor/mcp.json']) mergeMcpConfig(rel);
  }
  function mergeMcpConfig(rel) {
    const file = path.join(root, rel);
    let config = {};
    let existed = false;
    try { const st = fs.lstatSync(file); existed = st.isFile() || st.isSymbolicLink(); } catch { /* absent */ }
    if (existed) {
      try { config = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch { notes.push(`${rel} exists but is not valid JSON; left untouched. Add the game-design-board server by hand.`); return; }
      if (config === null || typeof config !== 'object' || Array.isArray(config) ||
          (config.mcpServers !== undefined && (typeof config.mcpServers !== 'object' || !config.mcpServers || Array.isArray(config.mcpServers)))) {
        notes.push(`${rel} exists but is not an MCP config object; left untouched. Add the game-design-board server by hand.`);
        return;
      }
    }
    config.mcpServers = config.mcpServers || {};
    if (config.mcpServers['game-design-board'] && !force) { skipped.push(`${rel} (game-design-board already configured)`); return; }
    config.mcpServers['game-design-board'] = { command: mcpCommand[0], args: mcpCommand.slice(1) };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
    created.push(existed ? `${rel} (merged)` : rel);
  }
  return { engine, created, skipped, notes };
}
