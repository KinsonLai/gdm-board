// Round-trip stability: parse → serialize → parse gives the same document, and serialize is a fixpoint.
// Extra boards (for example a real project's board) can be checked too:
//   GDM_ROUNDTRIP_FILES=path/to/a.gdm;path/to/b.gdm npm test        (separate paths with ; or :)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GDM, here, parseOk } from './helpers.mjs';

function roundTrip(text) {
  const first = parseOk(text);
  const text2 = GDM.serialize(first.doc);
  const second = parseOk(text2);
  // arrows that a loop path created are written into @arrows, so only their order may change
  const norm = d => ({ ...d, arrows: [...d.arrows].sort((x, y) => (x.from + '>' + x.to).localeCompare(y.from + '>' + y.to)) });
  assert.deepEqual(norm(second.doc), norm(first.doc), 'parse → serialize → parse changed the document');
  const text3 = GDM.serialize(second.doc);
  assert.equal(text3, text2, 'serialize is not stable');
  return { doc: first.doc, text: text2 };
}

const files = [
  ...fs.readdirSync(path.join(here, 'fixtures')).filter(f => f.endsWith('.gdm') && f !== 'v1.gdm').map(f => path.join(here, 'fixtures', f)),
  path.join(here, '..', 'examples', 'starter.gdm'),
  ...String(process.env.GDM_ROUNDTRIP_FILES || '').split(/;|:(?![\\/])/).map(s => s.trim()).filter(Boolean),
];

for (const f of files) {
  test(`round trip: ${path.basename(f)}`, () => {
    const { doc } = roundTrip(fs.readFileSync(f, 'utf8'));
    assert.ok(doc.cards.length > 0, 'board has cards');
  });
}

test('the starter board is already in canonical form', () => {
  const text = fs.readFileSync(path.join(here, '..', 'examples', 'starter.gdm'), 'utf8');
  assert.equal(GDM.serialize(parseOk(text).doc), text);
});

test('round trip keeps every kind of value', () => {
  roundTrip(`
@board "All values" { desc: "Uses " var(--price), "Second point"; }
:root { --price: 500 coins; --tint: #E0A326; --who: "Mochi"; --rate: 1.5x; --share: 15%; --plain: hello world; }
@milestone m1 "First" shipped { desc: "Done"; }
@milestone later idea;
@loop main "Main loop" #8a4fe0 { path: a -> b -> a, c -boost-> a; desc: "Loop desc"; }
area#one "Area one" #123456 shipped @m1 {
  desc: "An area";
  screen#a "Card A" { ref: src/a.ts, Game.start; notes: "Line one"
                                                       "Line two"; }
  money#b planned @later;
  note#c "Quote \\"inside\\" text" cut;
}
area#two { progress#d; social#e; reward#f; system#g building; }
@arrows {
  d -unlock-> e "needs level 5";
  e -reset-> d;
  f -spend-> g;
}
assets#art "Art" {
  sprite#hero "Hero" shipped url("assets/hero.png#hero_*") { for: a, b; desc: "Hero sheet"; }
  font#ui url("assets/fonts/ui.ttf");
  video#intro idea;
}`);
});
