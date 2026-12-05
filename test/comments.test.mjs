// Comments survive saving: attached to the rule or declaration after them (or that they trail) and written back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GDM, fixture, parseOk } from './helpers.mjs';

const save = text => GDM.serialize(parseOk(text).doc);
const comments = text => (text.match(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g) || []).filter(c => !/^\/\*\s*(Game Design Markup|─)/.test(c));

test('every comment in the fixture survives a save, in order', () => {
  const src = fixture('comments.gdm');
  const out = save(src);
  assert.deepEqual(comments(out), comments(src));
});

test('comments stay next to what they describe', () => {
  const out = save(fixture('comments.gdm'));
  assert.match(out, /\/\* The main verb\. \*\/\n  action#jump \{/);
  assert.match(out, /  \/\/ Keep it short\n    desc: "Press to jump",/);
  assert.match(out, /"Hold to jump higher"; \/\/ feel is everything/);
  assert.match(out, /    \/\* TODO: coyote time \*\/\n  \}/);
  assert.match(out, /currency#stars @alpha; \/\/ collected in levels/);
  assert.match(out, /--speed: 3s; \/\* placeholder \*\//);
  assert.match(out, /@milestone alpha "Alpha" building; \/\/ the next release/);
  assert.match(out, /  \/\/ Jumping earns stars\n  jump -> stars;/);
  assert.match(out, /\/\* End of file note \*\/\n$/);
});

test('saving many times does not duplicate generated or user comments', () => {
  let text = fixture('comments.gdm');
  const once = save(text);
  for (let i = 0; i < 3; i++) text = save(text);
  assert.equal(text, once);
  assert.equal(text.match(/Game Design Markup 2/g).length, 1);
  assert.equal(text.match(/─── Milestones ───/g).length, 1);
});

test('the older plain area labels inside @arrows are not kept as user comments', () => {
  const out = save('area#a "Alpha" { action#x; action#y; }\n@arrows {\n  /* Alpha */\n  x -> y;\n}');
  assert.doesNotMatch(out, /\/\* Alpha \*\//);
  assert.match(out, /\/\* ── Alpha ── \*\//);
});

test('structured edits keep comments on the objects they change', () => {
  const { doc } = parseOk(fixture('comments.gdm'));
  GDM.ops.updateCard(doc, 'jump', { title: 'Leap', newId: 'leap' });
  GDM.ops.addCard(doc, { area: 'core', title: 'Dash', type: 'action' });
  GDM.ops.connect(doc, { from: 'leap', to: 'dash' });
  const out = GDM.serialize(doc);
  assert.match(out, /\/\* The main verb\. \*\/\n  action#leap \{/);
  assert.match(out, /\/\/ feel is everything/);
  assert.match(out, /\/\/ Jumping earns stars\n  leap -> stars;/);
});

test('a line comment trailing a rule never swallows what follows', () => {
  const out = save('area#a { action#x { ref: A.b; } // one\n}');
  const again = parseOk(out);
  assert.equal(again.doc.cards[0].ref, 'A.b');
  assert.deepEqual(comments(out), ['// one']);
});

test('a comment inside an otherwise empty block keeps the block', () => {
  const out = save('area#a { action#x {\n  /* later */\n} }');
  assert.match(out, /action#x \{\n    \/\* later \*\/\n  \}/);
  assert.equal(save(out), out);
});
