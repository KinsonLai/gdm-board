// Static export (html/md/svg) and design lint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { exportHtml, exportMarkdown, exportSvg, escapeHtml } from '../lib/export.mjs';

const GDM = createRequire(import.meta.url)('../lib/gdm.js');
const lighthouse = () => {
  const { doc, errors } = GDM.parse(fs.readFileSync(new URL('../examples/lighthouse/game-design.gdm', import.meta.url), 'utf8'));
  assert.deepEqual(errors, []);
  return doc;
};

test('html export is self-contained and contains loops, areas and cards', () => {
  const html = exportHtml(lighthouse());
  assert.match(html, /Tiny Lighthouse/);
  assert.match(html, /Keep the light on/);
  assert.match(html, /Catch fish/);
  assert.match(html, /Harbor/);
  assert.doesNotMatch(html, /<script|src=|href="http[^"]*\.css/);
});

test('exports escape hostile text instead of emitting it raw', () => {
  const { doc } = GDM.parse('@board "<script>alert(1)</script>";\narea#a { action#x "<img onerror=alert(1)>" { desc: "a & b"; } }');
  for (const out of [exportHtml(doc), exportSvg(doc)]) {
    assert.doesNotMatch(out, /<script>alert/);
    assert.doesNotMatch(out, /<img onerror/);
    assert.match(out, /&lt;script&gt;/);
  }
  assert.equal(escapeHtml('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
});

test('markdown export has loop cycles and a status table', () => {
  const md = exportMarkdown(lighthouse());
  assert.match(md, /# Tiny Lighthouse/);
  assert.match(md, /Keep the light on.*Catch fish → Coins/);
  assert.match(md, /\| Catch fish \| Player action \| Shipped \| v0\.1 \|/);
});

test('svg export draws each loop as a cycle', () => {
  const svg = exportSvg(lighthouse());
  assert.match(svg, /^<svg /);
  assert.match(svg, /Keep the light on/);
  assert.match(svg, /Catch fish/);
  assert.match(svg, /marker-end/);
});

test('lint flags dead-end and unearned currencies and orphan cards', () => {
  const { doc } = GDM.parse(`@board "T";
    area#a { action#grind; currency#gems; currency#keys; system#lonely; action#spend_keys; }
    @arrows { grind -gain-> gems; keys -spend-> spend_keys; }`);
  const codes = GDM.lint(doc).map(w => w.code).sort();
  assert.deepEqual(codes, ['dead-end-currency', 'orphan-card', 'unearned-currency']);
});

test('lint is quiet on a healthy economy and ignores cut cards', () => {
  const doc = lighthouse();
  const codes = GDM.lint(doc).map(w => w.code);
  assert.ok(!codes.includes('dead-end-currency'), codes.join(','));
  const { doc: cut } = GDM.parse('@board "T"; area#a { system#old cut; }');
  assert.deepEqual(GDM.lint(cut), []);
});

test('lint flags an empty loop', () => {
  const { doc } = GDM.parse('@board "T"; @loop core "Core"; area#a { action#x; } @arrows { x -> x; }');
  assert.ok(GDM.lint(doc).some(w => w.code === 'empty-loop'));
});
