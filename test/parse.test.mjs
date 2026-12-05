// The language: shorthand headers, inheritance, defaults, loop paths, error paths and GDM 1 migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GDM, fixture, parseOk, errorsOf } from './helpers.mjs';

const card = (doc, id) => doc.cards.find(c => c.id === id);
const arrow = (doc, from, to) => doc.arrows.find(a => a.from === from && a.to === to);
const hasError = (text, re) => {
  const errs = errorsOf(text);
  assert.ok(errs.some(m => re.test(m)), `expected an error matching ${re}, got:\n  ${errs.join('\n  ') || '(none)'}`);
};

/* ---------- shorthand and inheritance ---------- */
test('shorthand header: title, status and milestone in any order', () => {
  const { doc } = parseOk('@milestone v1 "One" building; area#a { action#x @v1 shipped "Do it"; }');
  assert.deepEqual([card(doc, 'x').title, card(doc, 'x').status, card(doc, 'x').tag], ['Do it', 'shipped', 'v1']);
});

test('defaults: titles from ids, status planned, colors from the palette', () => {
  const { doc } = parseOk('area#harbor_town { action#buy_oil; }');
  assert.equal(card(doc, 'buy_oil').title, 'Buy oil');
  assert.equal(card(doc, 'buy_oil').status, 'planned');
  assert.equal(card(doc, 'buy_oil').tag, '');
  assert.equal(doc.areas[0].name, 'Harbor town');
  assert.equal(doc.areas[0].color, GDM.AREA_COLORS[0]);
  assert.equal(doc.title, 'Game design');
});

test('cards inherit status and milestone from their area unless they set their own', () => {
  const { doc } = parseOk(`@milestone v1 "One" shipped; @milestone v2 "Two" planned;
    area#a shipped @v1 { action#x; action#y idea; action#z @v2; }`);
  assert.deepEqual(['x', 'y', 'z'].map(id => [card(doc, id).status, card(doc, id).tag]), [['shipped', 'v1'], ['idea', 'v1'], ['shipped', 'v2']]);
});

test('assets inherit from their group too', () => {
  const { doc } = parseOk('area#a { action#x; } assets#art shipped { image#logo url("assets/logo.png") { for: x; } }');
  assert.equal(doc.assets[0].status, 'shipped');
  assert.deepEqual(doc.assets[0].for, ['x']);
  assert.equal(doc.assets[0].src, 'assets/logo.png');
});

test('block properties can replace the shorthand', () => {
  const { doc } = parseOk('area#a { action#x { title: "Long form"; status: building; } }');
  assert.deepEqual([card(doc, 'x').title, card(doc, 'x').status], ['Long form', 'building']);
});

test('status aliases are accepted', () => {
  const { doc } = parseOk('area#a { action#x wip; action#y done; }');
  assert.deepEqual([card(doc, 'x').status, card(doc, 'y').status], ['building', 'shipped']);
});

test('desc is a list of points and variables resolve', () => {
  const { doc } = parseOk(':root { --price: 50 coins; } area#a { action#x { desc: "Costs " var(--price), "Second"; } }');
  assert.deepEqual(GDM.descItems(card(doc, 'x').desc), ['Costs var(--price)', 'Second']);
  assert.equal(GDM.resolveText(doc, card(doc, 'x').desc.split('\n')[0]), 'Costs 50 coins');
});

test('the serializer writes the shared status once on the area', () => {
  const text = GDM.serialize(parseOk('area#a { action#x shipped; action#y shipped; action#z idea; }').doc);
  assert.match(text, /area#a #[0-9a-f]{6} shipped \{/);
  assert.match(text, /action#x;/);
  assert.match(text, /action#z idea;/);
});

/* ---------- loops and arrows ---------- */
test('a loop path creates its arrows with inferred kinds', () => {
  const { doc } = parseOk(fixture('minimal.gdm'));
  assert.equal(doc.arrows.length, 3);
  assert.equal(arrow(doc, 'fish', 'coins').kind, 'gain');      // into a currency
  assert.equal(arrow(doc, 'coins', 'buy_oil').kind, 'spend');  // out of a currency
  assert.equal(arrow(doc, 'buy_oil', 'fish').kind, 'flow');
  assert.ok(doc.arrows.every(a => a.loops.includes('core')));
});

test('loop paths: explicit kinds win, rewards are gains, existing arrows are reused', () => {
  const { doc } = parseOk(`area#a { action#play; reward#chest; system#shop; currency#gems; }
    @arrows { shop -unlock-> play "level 3"; }
    @loop l { path: play -> chest -> shop -> play, gems -boost-> play; }`);
  assert.equal(arrow(doc, 'play', 'chest').kind, 'gain');
  assert.equal(arrow(doc, 'chest', 'shop').kind, 'flow');
  assert.equal(arrow(doc, 'gems', 'play').kind, 'boost');
  const reused = arrow(doc, 'shop', 'play');
  assert.deepEqual([reused.kind, reused.label, reused.loops], ['unlock', 'level 3', ['l']]);
  assert.equal(doc.arrows.filter(a => a.from === 'shop' && a.to === 'play').length, 1);
});

test('arrow chains and labels', () => {
  const { doc } = parseOk('area#a { action#x; action#y; action#z; } @arrows { x -> y -spend-> z; z -reset-> x "new run"; }');
  assert.equal(arrow(doc, 'y', 'z').kind, 'spend');
  assert.equal(arrow(doc, 'z', 'x').label, 'new run');
});

test('ops.setLoopPath and ops.connect infer kinds the same way', () => {
  const { doc } = parseOk('area#a { action#x; currency#c; } @loop l;');
  GDM.ops.setLoopPath(doc, 'l', ['x', 'c']);
  assert.equal(arrow(doc, 'x', 'c').kind, 'gain');
  assert.equal(arrow(doc, 'c', 'x').kind, 'spend');
});

/* ---------- error paths ---------- */
test('error: unknown property, with a suggestion', () => {
  hasError('area#a { action#x { tittle: "X"; } }', /Unknown property "tittle" in card\. Did you mean "title"\?/);
  hasError('area#a { colour: #fff; }', /Unknown property "colour" in area\. Did you mean "color"\?/);
});

test('error: bad status', () => {
  hasError('area#a { action#x shiped; }', /Unexpected "shiped".*Did you mean "shipped"\?/);
  hasError('area#a { action#x { status: finished; } }', /status: unknown status "finished"/);
});

test('error: bad milestone', () => {
  hasError('area#a { action#x @V4; }', /milestone ids are lowercase/);
  hasError('area#a { action#x @v9; }', /uses milestone @v9, which is not declared/);
  hasError('area#a { action#x { milestone: "v1"; } }', /milestone: one lowercase milestone id/);
});

test('error: unknown variable', () => {
  hasError('area#a { action#x { desc: "Lasts " var(--nope); } }', /Unknown variable var\(--nope\)/);
  hasError(':root { coins: 5; }', /Variables are named like --coffee-price/);
});

test('error: too-long desc point', () => {
  hasError(`area#a { action#x { desc: "${'x'.repeat(121)}"; } }`, /Point 1 is 121 characters.*split it/);
  const thirteen = Array.from({ length: 13 }, (_, i) => `"p${i}"`).join(', ');
  hasError(`area#a { action#x { desc: ${thirteen}; } }`, /At most 12 points/);
});

test('error: a label on a chain', () => {
  hasError('area#a { action#x; action#y; action#z; } @arrows { x -> y -> z "label"; }', /Labels and \{ … \} belong to a single arrow/);
});

test('other errors: wrong types, misplaced rules, bad syntax', () => {
  hasError('area#a { action#x { title: Jump; } }', /"Jump" must be in double quotes/);
  hasError('area#a "A" #12; ', /Unexpected "#12"/);
  hasError('action#x;', /must sit inside an area/);
  hasError('area#a { image#logo; }', /is an asset kind/);
  hasError('area#a { action#x; action#x; }', /Duplicate card id "x"/);
  hasError('area#a { action#x { desc: "a" }', /Missing } to close area/);
  hasError('@arrows { x->y; }', /Put spaces around the arrow/);
  hasError('area#a { action#x "' + 'T'.repeat(49) + '"; }', /title: At most 48 characters/);
  hasError('assets#g { image#i url("../outside.png"); }', /not a project-relative file path/);
  hasError('area#a { action#x { desc: "a",; } }', /empty point|trailing comma/);
  hasError('/* never closed', /Unclosed \/\* comment/);
});

test('warnings do not block: a property set twice', () => {
  const r = GDM.parse('area#a { action#x { title: "A"; title: "B"; } }');
  assert.equal(r.errors.length, 0);
  assert.equal(card(r.doc, 'x').title, 'B');
  assert.match(r.warnings[0].message, /set twice/);
});

test('every error has a line number', () => {
  const r = GDM.parse('area#a {\n  action#x {\n    bogus: 1;\n  }\n}');
  assert.equal(r.errors[0].line, 3);
});

/* ---------- GDM 1 migration ---------- */
test('GDM 1 files load, warn, and save as GDM 2', () => {
  const r = GDM.parse(fixture('v1.gdm'));
  assert.equal(r.legacy, true);
  assert.equal(r.errors.length, 0);
  assert.match(r.warnings[0].message, /Old GDM 1 line syntax/);
  const { doc } = r;
  assert.equal(doc.title, 'Old board');
  assert.equal(doc.desc, 'Made before GDM 2');
  assert.deepEqual([card(doc, 'play').status, card(doc, 'play').tag, card(doc, 'play').desc], ['shipped', 'v1', 'Start a run']);
  assert.deepEqual([arrow(doc, 'play', 'gold').kind, arrow(doc, 'play', 'gold').label], ['gain', 'loot']);
  assert.deepEqual(arrow(doc, 'gold', 'play').loops, ['core']);
  assert.deepEqual(doc.assets[0].for, ['play']);

  const text = GDM.serialize(doc);
  assert.match(text, /^@board "Old board"/m);
  const again = parseOk(text);
  assert.equal(again.legacy, undefined);
  assert.deepEqual(again.doc.cards, doc.cards);
  assert.deepEqual(again.doc.assets, doc.assets);
});

test('GDM 1 is lenient where GDM 2 is strict', () => {
  const r = GDM.parse('board "Old"\narea a "A"\naction x "X" @nope\n');
  assert.equal(r.errors.length, 0);
  assert.ok(r.warnings.some(w => /not declared/.test(w.message)));
});
