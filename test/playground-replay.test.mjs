// Scripted agent-edit replay (simulation) + view-only share links.
// The replay story is asserted against the real parser/lint, not just the
// captions: clean -> dead-end currency -> lint flags it -> sink -> clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const GDM = require('../lib/gdm.js');
const playground = require('../playground/playground-lib.js');

const lintCodes = (text) => {
  const { doc, errors } = GDM.parse(text);
  assert.deepEqual(errors, []);
  return GDM.lint(doc).map(w => w.code);
};

test('replay steps all parse, carry captions, and tell the dead-end story', () => {
  const steps = playground.REPLAY_STEPS;
  assert.ok(steps.length >= 4);
  for (const step of steps) {
    assert.equal(typeof step.caption, 'string');
    assert.ok(step.caption.length > 10);
    assert.equal(typeof step.text, 'string');
    assert.ok(step.holdMs > 0);
  }
  // Honestly labelled as a simulation somewhere in the sequence.
  assert.match(steps.map(s => s.caption).join(' '), /simulation/i);
  // Start clean, a middle step is flagged dead-end, final step is clean.
  assert.deepEqual(lintCodes(steps[0].text), []);
  const flagged = steps.slice(1, -1).filter(s => lintCodes(s.text).includes('dead-end-currency'));
  assert.ok(flagged.length >= 1, 'a middle step must trip dead-end-currency');
  assert.deepEqual(lintCodes(steps[steps.length - 1].text), []);
  // The fix is a real sink, not just deleting the currency.
  assert.match(steps[steps.length - 1].text, /currency#pearls/);
  assert.match(steps[steps.length - 1].text, /pearls -spend->/);
});

test('share hashes round-trip in edit and view modes, old #code= still works', () => {
  const text = '@board "燈塔 🗼"; area#a { action#x "釣魚"; }';
  const edit = playground.shareHash(text, 'edit');
  const view = playground.shareHash(text, 'view');
  assert.match(edit, /^#code=[A-Za-z0-9_-]+$/);
  assert.match(view, /^#view=[A-Za-z0-9_-]+$/);
  // Same payload either way; only the mode differs.
  assert.equal(edit.slice('#code='.length), view.slice('#view='.length));
  assert.deepEqual(playground.parseShareHash(edit), { mode: 'edit', code: edit.slice(6), text });
  assert.deepEqual(playground.parseShareHash(view), { mode: 'view', code: view.slice(6), text });
  // Backward compat: a pre-existing #code= link built with encodeShare.
  const legacy = '#code=' + playground.encodeShare(text);
  assert.equal(playground.parseShareHash(legacy).mode, 'edit');
  assert.equal(playground.parseShareHash(legacy).text, text);
  // Default / unknown mode falls back to editable, never silently view-only.
  assert.match(playground.shareHash(text), /^#code=/);
  assert.equal(playground.parseShareHash(''), null);
  assert.equal(playground.parseShareHash('#section'), null);
  assert.equal(playground.parseShareHash(null), null);
});

test('playground page wires replay, view-only mode, star CTA and OG meta', () => {
  const html = fs.readFileSync(new URL('../playground/index.html', import.meta.url), 'utf8');
  assert.match(html, /Replay an agent edit \(simulation\)/);
  assert.match(html, /prefers-reduced-motion/);
  assert.match(html, /View-only shared board/);
  assert.match(html, /Fork to edit/);
  assert.match(html, /https:\/\/github\.com\/KinsonLai\/gdm-board/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:type" content="website"/);
  assert.match(html, /property="og:image" content="\.\.\/docs\/images\/hero\.jpg"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  // Still fully client-side: no tracking/telemetry endpoints snuck in.
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon|analytics/i);
});
