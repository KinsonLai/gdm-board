// MCP server: protocol basics and a few tools end to end against a temporary board file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMcp } from '../lib/mcp.mjs';
import { tmpDir, fixture } from './helpers.mjs';

function setup() {
  const dir = tmpDir(), file = path.join(dir, 'board.gdm');
  fs.writeFileSync(file, fixture('comments.gdm'));
  const sent = [];
  const mcp = createMcp({ file, adapter: null, write: m => sent.push(m) });
  let id = 0;
  const call = (method, params) => { mcp.handle({ jsonrpc: '2.0', id: ++id, method, params }); return sent.find(m => m.id === id); };
  const tool = (name, args = {}) => call('tools/call', { name, arguments: args }).result;
  return { file, call, tool };
}

test('initialize and tools/list', () => {
  const { call } = setup();
  const init = call('initialize', { protocolVersion: '2025-06-18' }).result;
  assert.equal(init.serverInfo.name, 'gdm-board');
  assert.match(init.instructions, /GDM 2/);
  const tools = call('tools/list').result.tools;
  assert.ok(tools.length >= 40);
  for (const t of ['board_overview', 'add_card', 'connect', 'add_loop', 'apply_ops', 'edit_markup', 'audit_assets']) assert.ok(tools.some(x => x.name === t), t);
  assert.equal(call('nope/method').error.code, -32601);
});

test('structured edits save the file and keep comments', () => {
  const { file, tool } = setup();
  assert.match(tool('add_card', { area: 'core', title: 'Wall jump', type: 'action', status: 'idea' }).content[0].text, /Added wall_jump/);
  assert.match(tool('connect', { from: 'jump', to: 'wall_jump' }).content[0].text, /Added jump -(flow-)?> wall_jump/);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /action#wall_jump idea;/);
  assert.match(text, /\/\/ feel is everything/);
  assert.match(text, /\/\* End of file note \*\//);
});

test('invalid edits return isError and leave the file untouched', () => {
  const { file, tool } = setup();
  const before = fs.readFileSync(file, 'utf8');
  const r = tool('update_card', { id: 'jump', milestone: 'v9' });
  const r2 = tool('replace_markup', { text: 'area#a { action#x { bogus: 1; } }' });
  assert.ok(r.isError || r2.isError);
  assert.match(r2.content[0].text, /Not saved/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('edit_markup keeps comments now', () => {
  const { file, tool } = setup();
  tool('edit_markup', { old_text: 'currency#stars @alpha;', new_text: 'currency#stars @alpha shipped;' });
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /currency#stars shipped @alpha; \/\/ collected in levels/);
});

test('asset tools explain when no adapter is configured', () => {
  const { tool } = setup();
  const r = tool('audit_assets');
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /No asset adapter/);
});

test('the gdm-board-mcp binary answers over stdio', async () => {
  const dir = tmpDir(), file = path.join(dir, 'b.gdm');
  fs.writeFileSync(file, fixture('minimal.gdm'));
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'gdm-board-mcp.mjs');
  const child = spawn(process.execPath, [bin, file, '--adapter', 'none'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'board_overview', arguments: {} } }) + '\n');
  child.stdin.end();
  await new Promise(r => child.on('close', r));
  const msg = JSON.parse(out.trim().split('\n')[0]);
  assert.match(msg.result.content[0].text, /3 cards, 3 arrows/);
});
