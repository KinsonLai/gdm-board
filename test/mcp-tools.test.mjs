// Every MCP tool exercised end to end, tool annotations, protocol/argument
// validation, and server regressions (PUT body handling, sandboxed /files/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createMcp } from '../lib/mcp.mjs';
import { startServer } from '../lib/server.mjs';
import { tmpDir } from './helpers.mjs';

const BOARD = `@board "Tool test";
:root { --price: 5 coins; }
@milestone v0.1 "First" building;
area#harbor "Harbor" {
  action#fish "Fish" @v0.1 { desc: "Costs var(--price)"; }
  currency#coins;
}
area#tower "Tower" { system#lamp "Lamp"; }
@loop core "Core" { path: fish -> coins -> fish; }
assets#art "Art" {
  image#coin_icon "Coin" @v0.1 url("assets/coin.png") { for: coins; }
}
`;

function setup({ adapter = true } = {}) {
  const dir = tmpDir(), file = path.join(dir, 'board.gdm');
  fs.writeFileSync(file, BOARD);
  const fake = {
    name: 'fake', root: dir, assetDirs: ['assets'], bundleFile: null,
    scan: () => ({
      files: [
        { path: 'assets/coin.png', size: 3, mtime: 0 },
        { path: 'assets/extra.png', size: 3, mtime: 0 },
      ],
      atlases: {}, bundled: null, code: [],
    }),
    fileFor: rel => (rel === 'coin.png' ? file : null),
  };
  const sent = [];
  const mcp = createMcp({ file, adapter: adapter ? fake : null, write: m => sent.push(m) });
  let id = 0;
  const call = (method, params) => { mcp.handle({ jsonrpc: '2.0', id: ++id, method, params }); return sent.find(m => m.id === id); };
  const exercised = new Set();
  const tool = (name, args = {}) => { exercised.add(name); return call('tools/call', { name, arguments: args }).result; };
  const ok = (name, args, pattern) => {
    const r = tool(name, args);
    assert.ok(!r.isError, `${name}: ${r.content[0].text}`);
    if (pattern) assert.match(r.content[0].text, pattern, name);
    return r.content[0].text;
  };
  return { dir, file, fake, sent, mcp, call, tool, ok, exercised };
}

test('every tool carries MCP annotations, exposed via tools/list', () => {
  const { call } = setup();
  const tools = call('tools/list').result.tools;
  assert.equal(tools.length, 40);
  for (const t of tools) {
    assert.ok(t.annotations, t.name);
    for (const k of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'])
      assert.equal(typeof t.annotations[k], 'boolean', `${t.name}.${k}`);
    assert.equal(t.annotations.openWorldHint, false, t.name);
    if (t.annotations.readOnlyHint) {
      assert.equal(t.annotations.destructiveHint, false, t.name);
      assert.equal(t.annotations.idempotentHint, true, t.name);
    }
  }
  const byName = Object.fromEntries(tools.map(t => [t.name, t.annotations]));
  for (const n of ['board_overview', 'list_cards', 'get_card', 'list_assets', 'get_asset', 'audit_assets', 'list_milestones', 'list_vars', 'get_markup', 'validate', 'language_reference'])
    assert.equal(byName[n].readOnlyHint, true, n);
  for (const n of ['delete_card', 'delete_area', 'delete_loop', 'delete_asset', 'delete_asset_group', 'delete_milestone', 'delete_var', 'disconnect', 'apply_ops', 'edit_markup', 'replace_markup'])
    assert.equal(byName[n].destructiveHint, true, n);
  for (const n of ['add_card', 'add_area', 'add_loop', 'add_asset', 'add_asset_group', 'add_milestone'])
    assert.deepEqual([byName[n].readOnlyHint, byName[n].destructiveHint, byName[n].idempotentHint], [false, false, false], n);
  assert.equal(byName.update_card.idempotentHint, true);
  assert.equal(byName.set_var.idempotentHint, true);
});

test('every MCP tool works end to end', () => {
  const { file, call, ok, exercised } = setup();
  ok('board_overview', {}, /Tool test/);
  ok('list_cards', { area: 'harbor' }, /fish/);
  ok('list_cards', { milestone: 'v0.1' }, /fish/);
  ok('get_card', { id: 'fish' }, /Fish/);
  ok('add_card', { area: 'harbor', title: 'Sell fish', id: 'sell' }, /Added sell/);
  ok('update_card', { id: 'sell', status: 'building' }, /Updated sell/);
  ok('connect', { from: 'sell', to: 'coins', kind: 'gain' }, /sell -gain-> coins/);
  ok('update_arrow', { from: 'sell', to: 'coins', label: 'profit' }, /profit/);
  ok('disconnect', { from: 'sell', to: 'coins' }, /Removed sell -> coins/);
  ok('add_area', { name: 'Events', id: 'events' }, /Added area events/);
  ok('update_area', { id: 'events', name: 'Live events' }, /updated/);
  ok('add_loop', { name: 'Daily', id: 'daily', path: ['fish', 'coins'], closed: false }, /Added loop daily/);
  ok('update_loop', { id: 'daily', name: 'Daily loop' }, /Daily loop/);
  ok('delete_loop', { id: 'daily' }, /Deleted loop daily/);
  ok('apply_ops', { ops: [
    { op: 'add_card', args: { area: 'events', title: 'Temp card', id: 'temp' } },
    { op: 'connect', args: { from: 'fish', to: 'temp' } },
    { op: 'update_arrow', args: { from: 'fish', to: 'temp', reverse: true } },
  ] }, /3\. Updated temp -> fish/);
  ok('delete_card', { id: 'temp' }, /Deleted temp/);
  ok('list_assets', {}, /coin_icon/);
  ok('list_assets', { milestone: 'v0.1' }, /coin_icon/);
  ok('get_asset', { id: 'coin_icon' }, /assets\/coin\.png \(3 bytes\)/);
  ok('add_asset', { group: 'art', title: 'Gem', id: 'gem' }, /Added gem/);
  ok('update_asset', { id: 'gem', status: 'building' }, /Updated gem/);
  ok('link_assets', { card: 'fish', assets: ['gem'] }, /Linked gem to fish/);
  ok('add_asset_group', { name: 'Audio', id: 'audio' }, /Added asset group audio/);
  ok('update_asset_group', { id: 'audio', name: 'Sound' }, /updated/);
  ok('delete_asset_group', { id: 'audio' }, /Deleted asset group audio/);
  ok('delete_asset', { id: 'gem' }, /Removed asset gem/);
  ok('audit_assets', {}, /Untracked/);
  ok('track_untracked', { match: 'extra' }, /Tracked 1 asset/);
  ok('list_milestones', {}, /v0\.1/);
  ok('add_milestone', { id: 'v0.2', name: 'Second' }, /Added milestone v0\.2/);
  ok('update_milestone', { id: 'v0.2', name: 'Second release' }, /Second release/);
  ok('delete_milestone', { id: 'v0.2' }, /Deleted milestone v0\.2/);
  ok('list_vars', {}, /--price: 5 coins/);
  ok('set_var', { name: '--price', value: '6 coins' }, /--price: 6 coins/);
  ok('rename_var', { name: '--price', newName: '--cost' }, /Renamed to --cost/);
  ok('delete_var', { name: '--cost' }, /Deleted --cost/);
  const markup = ok('get_markup', {}, /Tool test/);
  ok('edit_markup', { old_text: '"Sell fish"', new_text: '"Sell fish!"' }, /Saved/);
  ok('validate', {}, /Valid:/);
  ok('language_reference', {}, /GDM|area/);
  ok('replace_markup', { text: markup.replace('Sell fish', 'Sell fish!') }, /Saved/);
  ok('delete_area', { id: 'events' }, /Deleted area events/);
  assert.match(fs.readFileSync(file, 'utf8'), /extra/);
  const listed = call('tools/list').result.tools.map(t => t.name).sort();
  assert.deepEqual([...exercised].sort(), listed, 'this test must exercise every listed tool');
});

test('protocol and argument validation fail loudly, notifications stay silent', () => {
  const { sent, mcp, call, tool } = setup();
  const before = sent.length;
  mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  mcp.handle({ jsonrpc: '2.0', method: 'tools/list' }); // notification form: no id
  mcp.handle(null); mcp.handle('junk'); mcp.handle(42);
  assert.equal(sent.length, before);
  assert.equal(call('initialize', null).result.protocolVersion, '2025-06-18');
  assert.equal(call('initialize', { protocolVersion: '1999-01-01' }).result.protocolVersion, '2025-06-18');
  assert.equal(call('initialize', { protocolVersion: '2024-11-05' }).result.protocolVersion, '2024-11-05');
  assert.match(tool('get_card', {}).content[0].text, /Missing required argument "id"/);
  assert.equal(tool('get_card', {}).isError, true);
  assert.match(tool('get_card', { id: 'fish', titel: 'x' }).content[0].text, /Unknown argument "titel"/);
  assert.match(tool('get_card', { id: 7 }).content[0].text, /must be string/);
  assert.match(tool('add_card', { area: 'harbor', title: 'X', status: 'bogus' }).content[0].text, /must be one of/);
  assert.match(tool('apply_ops', {}).content[0].text, /Missing required argument "ops"/);
  assert.match(tool('edit_markup', { old_text: '', new_text: 'x' }).content[0].text, /must not be empty/);
});

test('get_asset without an adapter still reports board metadata', () => {
  const { ok } = setup({ adapter: false });
  ok('get_asset', { id: 'coin_icon' }, /existence not checked/);
});

test('an unreadable board file errors instead of looking empty and being overwritten', () => {
  const dir = tmpDir(); // a directory where the file should be: read fails with EISDIR, not ENOENT
  const sent = [];
  const mcp = createMcp({ file: dir, adapter: null, write: m => sent.push(m) });
  mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_card', arguments: { area: 'a', title: 'X' } } });
  assert.equal(sent[0].result.isError, true);
  assert.ok(fs.statSync(dir).isDirectory());
});

test('server: PUT validates text, survives split multi-byte chars, /files/ is sandboxed', async () => {
  const { file, fake } = setup();
  const { url, port, close } = await startServer({ file, port: 0, host: '127.0.0.1', adapter: fake, log: null });
  try {
    const before = fs.readFileSync(file, 'utf8');
    let r = await fetch(url + 'api/board', { method: 'PUT', body: JSON.stringify({ base: 'x' }) });
    assert.equal(r.status, 400);
    assert.equal(fs.readFileSync(file, 'utf8'), before);

    // Send the JSON body in two writes that split a multi-byte character.
    const text = '@board "燈塔 · → 🎣";\narea#harbor { action#fish; }\n';
    const body = Buffer.from(JSON.stringify({ text }), 'utf8');
    const cut = body.indexOf(0xe7) + 1; // inside the first CJK character
    const status = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/board', method: 'PUT' }, res => {
        res.resume(); res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.write(body.subarray(0, cut));
      setTimeout(() => req.end(body.subarray(cut)), 20);
    });
    assert.equal(status, 200);
    assert.match(fs.readFileSync(file, 'utf8'), /燈塔 · → 🎣/);

    r = await fetch(url + 'files/coin.png');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), 'sandbox');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    await r.text();

    r = await fetch(url + 'api/events', { method: 'HEAD' });
    assert.equal(r.status, 405);
  } finally { await close(); }
});
