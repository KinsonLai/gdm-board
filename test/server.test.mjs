// Board server: live file API, stale-save protection, validation, host check and file serving limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { startServer } from '../lib/server.mjs';
import generic from '../lib/adapters/generic.mjs';
import { tmpDir, fixture } from './helpers.mjs';

function request(port, method, p, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: 'localhost', ...headers } }, res => {
      let data = ''; res.setEncoding('utf8');
      res.on('data', c => { data += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(data); } catch {} resolve({ status: res.statusCode, text: data, json, type: res.headers['content-type'] }); });
    });
    req.on('error', reject);
    if (body !== undefined) req.end(typeof body === 'string' ? body : JSON.stringify(body)); else req.end();
  });
}

async function withServer(fn, { adapter = true } = {}) {
  const dir = tmpDir();
  const file = path.join(dir, 'board.gdm');
  fs.writeFileSync(file, fixture('comments.gdm'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'logo.png'), 'PNG');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'nope');
  const s = await startServer({ file, port: 0, adapter: adapter ? generic(dir) : null, log: null });
  try { await fn({ port: s.port, file, dir }); } finally { await s.close(); }
}

test('GET /api/board returns the text and a version', () => withServer(async ({ port }) => {
  const r = await request(port, 'GET', '/api/board');
  assert.equal(r.status, 200);
  assert.match(r.json.text, /Comment test/);
  assert.match(r.json.version, /^[0-9a-f]{12}$/);
  assert.equal(r.json.file, 'board.gdm');
}));

test('PUT saves canonical text, keeps comments, and writes atomically', () => withServer(async ({ port, file }) => {
  const { json: cur } = await request(port, 'GET', '/api/board');
  const text = cur.text.replace('action#jump', 'action#jump building');
  const r = await request(port, 'PUT', '/api/board', { text, base: cur.version });
  assert.equal(r.status, 200);
  const saved = fs.readFileSync(file, 'utf8');
  assert.match(saved, /action#jump building/);
  assert.match(saved, /\/\/ feel is everything/);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(f => f.endsWith('.tmp')), []);
}));

test('PUT with a stale base is refused with 409 and the current text', () => withServer(async ({ port, file }) => {
  const { json: cur } = await request(port, 'GET', '/api/board');
  fs.appendFileSync(file, '\n// edited elsewhere\n');
  const r = await request(port, 'PUT', '/api/board', { text: cur.text, base: cur.version });
  assert.equal(r.status, 409);
  assert.match(r.json.text, /edited elsewhere/);
  assert.match(fs.readFileSync(file, 'utf8'), /edited elsewhere/);
}));

test('PUT with errors is refused with 422 and the file is untouched', () => withServer(async ({ port, file }) => {
  const before = fs.readFileSync(file, 'utf8');
  const r = await request(port, 'PUT', '/api/board', { text: 'area#a { action#x { bogus: 1; } }' });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /Line 1: Unknown property "bogus"/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.equal((await request(port, 'PUT', '/api/board', '{not json')).status, 400);
}));

test('requests for another host name are refused (DNS rebinding)', () => withServer(async ({ port }) => {
  assert.equal((await request(port, 'GET', '/api/board', undefined, { Host: 'evil.example' })).status, 403);
}));

test('project files are served only from the asset folders', () => withServer(async ({ port }) => {
  const ok = await request(port, 'GET', '/files/assets/logo.png');
  assert.equal(ok.status, 200);
  assert.equal(ok.type, 'image/png');
  assert.equal((await request(port, 'GET', '/files/secret.txt')).status, 404);
  assert.equal((await request(port, 'GET', '/files/assets/..%2Fsecret.txt')).status, 404);
  assert.equal((await request(port, 'GET', '/files/assets/../secret.txt')).status, 404);
  assert.equal((await request(port, 'GET', '/..%2F..%2Fpackage.json')).status, 404);
}));

test('the board page, gdm.js and the inventory are served', () => withServer(async ({ port }) => {
  const page = await request(port, 'GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.text, /<script src="gdm.js">/);
  assert.match((await request(port, 'GET', '/gdm.js')).text, /Game Design Markup/);
  const inv = await request(port, 'GET', '/api/assets');
  assert.deepEqual(inv.json.files.map(f => f.path), ['assets/logo.png']);
  assert.equal(inv.json.adapter.name, 'generic');
}));

test('without an adapter the inventory is 404 and no files are served', () => withServer(async ({ port }) => {
  assert.equal((await request(port, 'GET', '/api/assets')).status, 404);
  assert.equal((await request(port, 'GET', '/files/assets/logo.png')).status, 404);
}, { adapter: false }));
