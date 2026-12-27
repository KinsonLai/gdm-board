// `gdm-board init` project setup and the playground's templates / share links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { detectEngine, initProject } from '../lib/init.mjs';
import { tmpDir } from './helpers.mjs';

const require = createRequire(import.meta.url);
const GDM = require('../lib/gdm.js');
const playground = require('../playground/playground-lib.js');
const starter = fs.readFileSync(new URL('../examples/starter.gdm', import.meta.url), 'utf8');
const write = (dir, rel, text = 'x') => {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};

test('detectEngine reads marker files', () => {
  const godot = tmpDir(); write(godot, 'project.godot');
  const unity = tmpDir(); write(unity, 'Assets/.keep'); write(unity, 'ProjectSettings/.keep');
  const flutter = tmpDir(); write(flutter, 'pubspec.yaml');
  assert.equal(detectEngine(godot), 'godot');
  assert.equal(detectEngine(unity), 'unity');
  assert.equal(detectEngine(flutter), 'flutter');
  assert.equal(detectEngine(tmpDir()), 'generic');
});

test('init creates board, config and MCP wiring, and never clobbers', () => {
  const dir = tmpDir();
  write(dir, 'project.godot');
  const opts = { starterText: starter, mcpCommand: ['npx', '-y', '-p', 'gdm-board', 'gdm-board-mcp'] };
  const first = initProject(dir, opts);
  assert.equal(first.engine, 'godot');
  assert.deepEqual(first.created.sort(), ['.cursor/mcp.json', '.mcp.json', 'game-design.gdm', 'gdm-board.config.json']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'gdm-board.config.json'), 'utf8')).adapter, 'godot');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers['game-design-board'].command, 'npx');
  assert.deepEqual(GDM.parse(fs.readFileSync(path.join(dir, 'game-design.gdm'), 'utf8')).errors, []);

  fs.writeFileSync(path.join(dir, 'game-design.gdm'), '@board "Mine";');
  const second = initProject(dir, opts);
  assert.deepEqual(second.created, []);
  assert.equal(fs.readFileSync(path.join(dir, 'game-design.gdm'), 'utf8'), '@board "Mine";');
});

test('init merges into an existing .mcp.json and leaves broken JSON alone', () => {
  const dir = tmpDir();
  write(dir, '.mcp.json', JSON.stringify({ mcpServers: { other: { command: 'x' } } }));
  initProject(dir, { starterText: starter, mcpCommand: ['node', 'mcp.mjs'] });
  const merged = JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8'));
  assert.ok(merged.mcpServers.other && merged.mcpServers['game-design-board']);

  const broken = tmpDir();
  write(broken, '.mcp.json', '{ nope');
  const r = initProject(broken, { starterText: starter, mcpCommand: ['node', 'mcp.mjs'] });
  assert.equal(fs.readFileSync(path.join(broken, '.mcp.json'), 'utf8'), '{ nope');
  assert.match(r.notes.join(' '), /not valid JSON/);
});

test('every playground template parses clean and lints clean of economy errors', () => {
  for (const [key, t] of Object.entries(playground.TEMPLATES)) {
    const { doc, errors } = GDM.parse(t.text);
    assert.deepEqual(errors, [], key);
    assert.ok(doc.loops.length >= 1 && doc.cards.length >= 5, key);
    const bad = GDM.lint(doc).filter(w => /currency/.test(w.code));
    assert.deepEqual(bad, [], `${key}: ${bad.map(w => w.message).join('; ')}`);
  }
});

test('share links round-trip unicode boards', () => {
  const text = '@board "燈塔 🗼"; area#a { action#x "釣魚"; }';
  const code = playground.encodeShare(text);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.equal(playground.decodeShare(code), text);
});

test('playground page is static: loads the zero-dependency library, no server calls', () => {
  const html = fs.readFileSync(new URL('../playground/index.html', import.meta.url), 'utf8');
  assert.match(html, /src="\.\.\/lib\/gdm\.js"/);
  assert.match(html, /src="playground-lib\.js"/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest|WebSocket/);
});
