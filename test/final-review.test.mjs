// Regression tests from the final agy clean review (playground/export/adapters/init/config/lint).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { exportHtml, exportMarkdown, exportSvg, safeColor } from '../lib/export.mjs';
import { parseArgs, loadSettings } from '../lib/config.mjs';
import { initProject } from '../lib/init.mjs';
import godot from '../lib/adapters/godot.mjs';
import unity from '../lib/adapters/unity.mjs';
import { tmpDir } from './helpers.mjs';

const GDM = createRequire(import.meta.url)('../lib/gdm.js');
const playground = createRequire(import.meta.url)('../playground/playground-lib.js');
const write = (dir, rel, text = 'x') => {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
};

test('export: hostile colors cannot inject CSS or external requests', () => {
  const { doc } = GDM.parse('@board "T"; area#a { action#x; } @loop core { path: x -> x; }');
  doc.areas[0].color = 'red; background-image: url(https://attacker.example/t)';
  doc.loops[0].color = 'url(https://attacker.example/t)';
  for (const out of [exportHtml(doc), exportSvg(doc)]) {
    assert.doesNotMatch(out, /attacker\.example/);
    assert.doesNotMatch(out, /background-image/);
  }
  assert.equal(safeColor('#3a78c4'), '#3a78c4');
  assert.equal(safeColor('red'), '#888');
});

test('export: markdown escapes fallback type/status, svg defs come first, control chars stripped', () => {
  const { doc } = GDM.parse('@board "T"; area#a { action#x; action#y; } @loop core { path: x -> y -> x; }');
  doc.cards[0].type = '<img onerror=alert(1)>';
  doc.cards[0].status = 'a|b';
  const md = exportMarkdown(doc);
  assert.doesNotMatch(md, /(?<!\\)<img onerror/);
  assert.match(md, /a\\\|b/);
  const svg = exportSvg(doc);
  assert.ok(svg.indexOf('<defs>') < svg.indexOf('<line'), 'defs before lines');
  doc.title = 'bad\x01title';
  assert.doesNotMatch(exportSvg(doc), /\x01/);
});

test('export: cards outside any area are shown as Unsorted, not dropped', () => {
  const { doc } = GDM.parse('@board "T"; area#a { action#x; }');
  doc.cards.push({ id: 'lost', title: 'Lost card', type: 'action', status: 'idea', area: 'nowhere', desc: '', tag: '' });
  assert.match(exportMarkdown(doc), /## Unsorted[\s\S]*Lost card/);
  assert.match(exportHtml(doc), /Unsorted[\s\S]*Lost card/);
});

test('share links: corrupted or oversized codes throw instead of rendering mojibake', () => {
  assert.throws(() => playground.decodeShare('!!!'));
  assert.throws(() => playground.decodeShare('A'.repeat(200001)));
  assert.throws(() => playground.decodeShare(playground.encodeShare('燈').slice(0, 2) + 'A'));
  assert.equal(playground.decodeShare(playground.encodeShare('@board "燈塔";')), '@board "燈塔";');
});

test('godot fileFor serves only asset files, never dotfiles, scripts or sidecar bypasses', () => {
  const dir = tmpDir();
  write(dir, 'art/hero.png'); write(dir, '.env', 'SECRET=1'); write(dir, 'scripts/player.gd');
  write(dir, 'art/hero.png.import'); write(dir, '.godot/cache.png');
  const a = godot(dir, {});
  assert.ok(a.fileFor('art/hero.png'));
  for (const bad of ['.env', 'scripts/player.gd', 'art/hero.png.import', 'art/hero.png.import/', 'art/hero.png.import/.', '.godot/cache.png', '../outside.png'])
    assert.equal(a.fileFor(bad), null, bad);
});

test('unity fileFor blocks .meta bypasses and dotfiles; nested Resources count as bundled', () => {
  const dir = tmpDir();
  write(dir, 'Assets/Art/hero.png'); write(dir, 'Assets/Art/hero.png.meta');
  write(dir, 'Assets/Game/Resources/level.png'); write(dir, 'Assets/.hidden.png');
  const a = unity(dir, {});
  assert.ok(a.fileFor('Assets/Art/hero.png'));
  assert.equal(a.fileFor('Assets/Art/hero.png.meta/'), null);
  assert.equal(a.fileFor('Assets/.hidden.png'), null);
  assert.ok(a.scan().bundled.includes('Assets/Game/Resources/level.png'));
});

test('adapters: a symlink inside assets cannot escape the project', () => {
  const dir = tmpDir(), outside = tmpDir();
  write(outside, 'secret.png', 'secret');
  write(dir, 'art/ok.png');
  fs.symlinkSync(path.join(outside, 'secret.png'), path.join(dir, 'art', 'link.png'));
  fs.symlinkSync(outside, path.join(dir, 'art-link'));
  const a = godot(dir, {});
  assert.equal(a.fileFor('art/link.png'), null);
  assert.ok(!a.scan().files.some(f => f.path.includes('link')));
  const b = godot(dir, { assetDirs: ['art-link'] });
  assert.deepEqual(b.scan().files, []);
  const c = godot(dir, { assetDirs: ['../outside'] });
  assert.deepEqual(c.scan().files, []);
});

test('init: dangling symlink is not followed or overwritten without force', () => {
  const dir = tmpDir(), outside = tmpDir();
  const target = path.join(outside, 'victim.gdm');
  fs.symlinkSync(target, path.join(dir, 'game-design.gdm'));
  const r = initProject(dir, { starterText: '@board "T";', mcpCommand: ['node', 'mcp.mjs'] });
  assert.ok(r.skipped.includes('game-design.gdm'));
  assert.equal(fs.existsSync(target), false);
});

test('init: non-object .mcp.json is left untouched with a note', () => {
  for (const body of ['null', '"x"', '{"mcpServers": []}']) {
    const dir = tmpDir();
    write(dir, '.mcp.json', body);
    const r = initProject(dir, { starterText: '@board "T";', mcpCommand: ['node', 'mcp.mjs'] });
    assert.equal(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8'), body);
    assert.match(r.notes.join(' '), /not an MCP config object/);
  }
});

test('parseArgs: boolean flags do not swallow positionals, -h is help', () => {
  assert.deepEqual(parseArgs(['--open', 'board.gdm']), { flags: { open: true }, positional: ['board.gdm'] });
  assert.deepEqual(parseArgs(['lint', '--strict', 'board.gdm']), { flags: { strict: true }, positional: ['lint', 'board.gdm'] });
  assert.deepEqual(parseArgs(['-h']), { flags: { help: true }, positional: [] });
  assert.deepEqual(parseArgs(['--no-create=false']), { flags: { create: true }, positional: [] });
});

test('config: prototype names are not adapters, outside adapters refused, port 0 kept', async () => {
  await assert.rejects(loadSettings({ argv: ['--adapter', 'toString'], env: {}, cwd: tmpDir() }), /Unknown adapter/);
  await assert.rejects(loadSettings({ argv: ['--adapter', '../evil.mjs'], env: {}, cwd: tmpDir() }), /outside the project/);
  const s = await loadSettings({ argv: ['--port', '0', '--adapter', 'none'], env: {}, cwd: tmpDir() });
  assert.equal(s.port, 0);
});

test('lint: arrows to cut cards do not hide dead-end currencies or orphans', () => {
  const { doc } = GDM.parse(`@board "T";
    area#a { action#grind; currency#gems; action#shop cut; system#lonely; }
    @arrows { grind -gain-> gems -spend-> shop; lonely -> shop; }`);
  const codes = GDM.lint(doc).map(w => w.code);
  assert.ok(codes.includes('dead-end-currency'), codes.join(','));
  assert.ok(codes.includes('orphan-card'), codes.join(','));
});
