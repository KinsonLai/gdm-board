// Revised-plan round: Cursor MCP config in init, before/after lint export,
// GitHub Action lint command, opt-in MCP compact mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { initProject } from '../lib/init.mjs';
import { exportBeforeAfter, lintDiff } from '../lib/export.mjs';
import { createMcp, COMPACT_TOOLS } from '../lib/mcp.mjs';
import { GDM, tmpDir, parseOk } from './helpers.mjs';

const starter = fs.readFileSync(new URL('../examples/starter.gdm', import.meta.url), 'utf8');
const write = (dir, rel, text = 'x') => {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const opts = { starterText: starter, mcpCommand: ['node', 'mcp.mjs'] };

test('init on fresh Godot/Unity/Flutter/plain projects wires Claude Code and Cursor', () => {
  const cases = [
    ['godot', d => write(d, 'project.godot')],
    ['unity', d => { write(d, 'Assets/.keep'); write(d, 'ProjectSettings/.keep'); }],
    ['flutter', d => write(d, 'pubspec.yaml')],
    ['generic', () => {}],
  ];
  for (const [engine, setup] of cases) {
    const dir = tmpDir(); setup(dir);
    const r = initProject(dir, opts);
    assert.equal(r.engine, engine);
    for (const rel of ['.mcp.json', '.cursor/mcp.json']) {
      const cfg = JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
      assert.equal(cfg.mcpServers['game-design-board'].command, 'node', `${engine} ${rel}`);
    }
    const again = initProject(dir, opts);
    assert.deepEqual(again.created, [], `${engine} second init creates nothing`);
  }
});

test('init merges existing .cursor/mcp.json, preserves other servers, leaves broken JSON', () => {
  const dir = tmpDir();
  write(dir, '.cursor/mcp.json', JSON.stringify({ mcpServers: { other: { command: 'x' } } }));
  initProject(dir, opts);
  const merged = JSON.parse(fs.readFileSync(path.join(dir, '.cursor/mcp.json'), 'utf8'));
  assert.ok(merged.mcpServers.other && merged.mcpServers['game-design-board']);

  const broken = tmpDir();
  write(broken, '.cursor/mcp.json', '{ nope');
  const r = initProject(broken, opts);
  assert.equal(fs.readFileSync(path.join(broken, '.cursor/mcp.json'), 'utf8'), '{ nope');
  assert.match(r.notes.join(' '), /\.cursor\/mcp\.json.*not valid JSON/);
  // Claude Code config still written even though Cursor's is broken.
  assert.ok(fs.existsSync(path.join(broken, '.mcp.json')));
});

const BEFORE = `@board "Broken economy";
area#game {
  action#mine "Mine gems";
  currency#gems;
}
@arrows { mine -gain-> gems; }
`;
const AFTER = `@board "Broken economy";
area#game {
  action#mine "Mine gems";
  currency#gems;
  action#upgrade "Upgrade pickaxe";
}
@loop core { path: mine -> gems -> upgrade -> mine; }
@arrows { mine -gain-> gems -spend-> upgrade -> mine; }
`;

test('before/after export reports the lint warning that was fixed', () => {
  const before = parseOk(BEFORE).doc, after = parseOk(AFTER).doc;
  const d = lintDiff(before, after);
  assert.ok(d.before.some(m => /[Gg]ems/.test(m)), `before lint mentions gems: ${d.before}`);
  assert.ok(d.fixed.length >= 1);
  assert.deepEqual(d.introduced, []);
  const md = exportBeforeAfter(before, after, 'md');
  assert.match(md, /design lint, before → after/);
  assert.match(md, /Fixed \(\d+\)/);
  assert.match(md, /[Gg]ems/);
  const html = exportBeforeAfter(before, after, 'html');
  assert.match(html, /<!doctype html>/);
  assert.doesNotMatch(html, /<script/);
});

test('export --before/--after CLI works without a default board file', () => {
  const dir = tmpDir();
  write(dir, 'old.gdm', BEFORE); write(dir, 'new.gdm', AFTER);
  const bin = new URL('../bin/gdm-board.mjs', import.meta.url).pathname;
  const out = execFileSync('node', [bin, 'export', '--before', 'old.gdm', '--after', 'new.gdm', '--format', 'md'],
    { cwd: dir, encoding: 'utf8' });
  assert.match(out, /Fixed/);
});

test('the exact lint command the GitHub Action runs: clean board passes, strict fails on warnings', () => {
  const bin = new URL('../bin/gdm-board.mjs', import.meta.url).pathname;
  const example = new URL('../examples/lighthouse/game-design.gdm', import.meta.url).pathname;
  const ok = execFileSync('node', [bin, 'lint', example, '--strict'], { encoding: 'utf8' });
  assert.match(ok, /No design-lint warnings/);
  const dir = tmpDir(); write(dir, 'broken.gdm', BEFORE);
  assert.throws(
    () => execFileSync('node', [bin, 'lint', path.join(dir, 'broken.gdm'), '--strict'], { encoding: 'utf8' }),
    e => e.status === 1 && /warning/.test(e.stdout));
  const lax = execFileSync('node', [bin, 'lint', path.join(dir, 'broken.gdm')], { encoding: 'utf8' });
  assert.match(lax, /warning/);
  const action = fs.readFileSync(new URL('../action/action.yml', import.meta.url), 'utf8');
  assert.match(action, /bin\/gdm-board\.mjs" lint/);
});

test('MCP compact mode exposes 8 tools, default stays full, compact calls work', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'game-design.gdm');
  fs.writeFileSync(file, starter);
  const run = compact => {
    const msgs = [];
    const mcp = createMcp({ file, compact, write: m => msgs.push(m) });
    mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    return { mcp, list: msgs[0].result.tools, msgs };
  };
  const full = run(false);
  assert.equal(full.list.length, 40);
  const compact = run(true);
  assert.deepEqual(compact.list.map(t => t.name).sort(), [...COMPACT_TOOLS].sort());
  assert.equal(compact.list.length, 8);
  assert.ok(compact.list.every(t => t.annotations && t.inputSchema));
  compact.mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'validate', arguments: {} } });
  const res = compact.msgs.at(-1).result;
  assert.ok(!res.isError, JSON.stringify(res));
  compact.mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'add_card', arguments: {} } });
  assert.equal(compact.msgs.at(-1).error.code, -32602);
});
