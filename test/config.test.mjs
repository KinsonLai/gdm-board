// Settings and asset adapters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, parseArgs } from '../lib/config.mjs';
import { tmpDir } from './helpers.mjs';

const write = (dir, rel, text = '') => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

test('parseArgs reads flags, --no- flags and positionals', () => {
  assert.deepEqual(parseArgs(['board.gdm', '--port', '5', '--open', '--no-create', '--host=0.0.0.0']), {
    flags: { port: '5', open: true, create: false, host: '0.0.0.0' }, positional: ['board.gdm'],
  });
});

test('defaults in an empty folder', async () => {
  const dir = tmpDir();
  const s = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.equal(s.file, path.join(dir, 'game-design.gdm'));
  assert.equal(s.port, 18960);
  assert.equal(s.host, '127.0.0.1');
  assert.equal(s.adapter.name, 'generic');
});

test('config file, then env, then flags', async () => {
  const dir = tmpDir();
  write(dir, 'gdm-board.config.json', JSON.stringify({ file: 'design/plan.gdm', port: 4000, adapter: 'none' }));
  let s = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.deepEqual([s.file, s.port, s.adapter], [path.join(dir, 'design', 'plan.gdm'), 4000, null]);
  s = await loadSettings({ argv: [], env: { GDM_BOARD_PORT: '4001', GDM_FILE: 'x.gdm' }, cwd: dir });
  assert.deepEqual([s.file, s.port], [path.join(dir, 'x.gdm'), 4001]);
  s = await loadSettings({ argv: ['y.gdm', '--port', '4002', '--adapter', 'generic'], env: { GDM_BOARD_PORT: '4001' }, cwd: dir });
  assert.deepEqual([s.file, s.port, s.adapter.name], [path.join(dir, 'y.gdm'), 4002, 'generic']);
});

test('config errors are clear', async () => {
  const dir = tmpDir();
  write(dir, 'gdm-board.config.json', JSON.stringify({ fiel: 'x.gdm' }));
  await assert.rejects(loadSettings({ argv: [], env: {}, cwd: dir }), /unknown setting fiel/);
  write(dir, 'gdm-board.config.json', '{ broken');
  await assert.rejects(loadSettings({ argv: [], env: {}, cwd: dir }), /gdm-board\.config\.json/);
  await assert.rejects(loadSettings({ argv: ['--adapter', 'unreal-ish'], env: {}, cwd: tmpDir() }), /Unknown adapter "unreal-ish"/);
  await assert.rejects(loadSettings({ argv: ['--port', 'abc'], env: {}, cwd: tmpDir() }), /Invalid port/);
});

test('auto picks the Flutter preset when pubspec.yaml exists', async () => {
  const dir = tmpDir();
  write(dir, 'pubspec.yaml', 'flutter:\n  assets:\n    - assets/audio/\n    # - assets/ignored.png\n  fonts:\n    - family: Pixel\n      fonts:\n        - asset: assets/fonts/pixel.ttf\n');
  write(dir, 'assets/audio/coin.wav', 'x');
  write(dir, 'assets/fonts/pixel.ttf', 'x');
  write(dir, 'assets/extra/unbundled.png', 'x');
  write(dir, 'lib/main.dart', 'void main() {}');
  write(dir, 'lib/readme.md', '');
  const { adapter } = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.equal(adapter.name, 'flutter');
  assert.equal(adapter.bundleFile, 'pubspec.yaml');
  const inv = adapter.scan();
  assert.deepEqual(inv.files.map(f => f.path), ['assets/audio/coin.wav', 'assets/extra/unbundled.png', 'assets/fonts/pixel.ttf']);
  assert.deepEqual(inv.bundled.sort(), ['assets/audio/', 'assets/fonts/pixel.ttf']);
  assert.deepEqual(inv.code, ['lib/main.dart']);
});

test('generic adapter: asset folders, atlases, code files and safe paths', async () => {
  const dir = tmpDir();
  write(dir, 'gdm-board.config.json', JSON.stringify({ adapter: 'generic', adapterOptions: { assetDirs: ['art'], codeDirs: ['scripts'], codeExtensions: ['.gd'] } }));
  write(dir, 'art/cats.png', 'x');
  write(dir, 'art/cats.json', JSON.stringify({ sheets: { cats: { path: 'art/cats.png', frames: { mochi_idle: { x: 0, y: 0, w: 8, h: 8 } } } } }));
  write(dir, 'scripts/player.gd', '');
  write(dir, 'scripts/notes.txt', '');
  const { adapter } = await loadSettings({ argv: [], env: {}, cwd: dir });
  const inv = adapter.scan();
  assert.deepEqual(inv.files.map(f => f.path), ['art/cats.json', 'art/cats.png']);
  assert.deepEqual(Object.keys(inv.atlases['art/cats.png'].frames), ['mochi_idle']);
  assert.equal(inv.bundled, null);
  assert.deepEqual(inv.code, ['scripts/player.gd']);
  assert.equal(adapter.fileFor('art/cats.png'), path.join(dir, 'art', 'cats.png'));
  assert.equal(adapter.fileFor('art/../gdm-board.config.json'), null);
  assert.equal(adapter.fileFor('scripts/player.gd'), null);
});

test('a custom adapter module can be plugged in', async () => {
  const dir = tmpDir();
  write(dir, 'my-adapter.mjs', `export default (root, options) => ({ name: 'custom', root, assetDirs: ['content'], scan: () => ({ files: [{ path: 'content/a.png', size: 1 }], atlases: {}, bundled: null, code: [], tag: options.tag }) });`);
  write(dir, 'gdm-board.config.json', JSON.stringify({ adapter: './my-adapter.mjs', adapterOptions: { tag: 'hi' } }));
  const { adapter } = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.equal(adapter.name, 'custom');
  assert.equal(adapter.scan().tag, 'hi');
  write(dir, 'bad.mjs', 'export default () => ({ name: "x" });');
  await assert.rejects(loadSettings({ argv: ['--adapter', './bad.mjs'], env: {}, cwd: dir }), /must return/);
});
