// Godot and Unity asset adapters, plus auto-detection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings } from '../lib/config.mjs';
import { tmpDir } from './helpers.mjs';

const write = (dir, rel, text = 'x') => {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};

test('auto picks Godot from project.godot and skips sidecars and cache', async () => {
  const dir = tmpDir();
  write(dir, 'project.godot', '[application]\nconfig/name="Test"\n');
  write(dir, 'art/hero.png'); write(dir, 'art/hero.png.import');
  write(dir, 'audio/theme.ogg'); write(dir, 'scripts/player.gd'); write(dir, 'scripts/player.gd.uid');
  write(dir, 'scenes/main.tscn'); write(dir, '.godot/imported/hero.png');
  write(dir, 'README.md', '# hi');
  const { adapter } = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.equal(adapter.name, 'godot');
  const inv = adapter.scan();
  assert.deepEqual(inv.files.map(f => f.path), ['art/hero.png', 'audio/theme.ogg', 'README.md', 'scenes/main.tscn']);
  assert.deepEqual(inv.code, ['scripts/player.gd']);
  assert.ok(adapter.fileFor('art/hero.png'));
  assert.equal(adapter.fileFor('art/hero.png.import'), null);
  assert.equal(adapter.fileFor('../outside.png'), null);
});

test('auto picks Unity from Assets + ProjectSettings, skips .meta, marks Resources bundled', async () => {
  const dir = tmpDir();
  write(dir, 'ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 2022.3.0f1\n');
  write(dir, 'Assets/Art/hero.png'); write(dir, 'Assets/Art/hero.png.meta');
  write(dir, 'Assets/Resources/ui/icon.png'); write(dir, 'Assets/StreamingAssets/intro.mp4');
  write(dir, 'Assets/Scripts/Player.cs'); write(dir, 'Assets/Scripts/Player.cs.meta');
  const { adapter } = await loadSettings({ argv: [], env: {}, cwd: dir });
  assert.equal(adapter.name, 'unity');
  const inv = adapter.scan();
  assert.deepEqual(inv.files.map(f => f.path), [
    'Assets/Art/hero.png', 'Assets/Resources/ui/icon.png', 'Assets/Scripts/Player.cs', 'Assets/StreamingAssets/intro.mp4',
  ]);
  assert.deepEqual(inv.bundled.sort(), ['Assets/Resources/ui/icon.png', 'Assets/StreamingAssets/intro.mp4']);
  assert.deepEqual(inv.code, ['Assets/Scripts/Player.cs']);
  assert.equal(adapter.fileFor('Assets/Art/hero.png.meta'), null);
  assert.equal(adapter.fileFor('ProjectSettings/ProjectVersion.txt'), null);
});

test('godot and unity can be named explicitly', async () => {
  for (const name of ['godot', 'unity']) {
    const { adapter } = await loadSettings({ argv: ['--adapter', name], env: {}, cwd: tmpDir() });
    assert.equal(adapter.name, name);
  }
});
