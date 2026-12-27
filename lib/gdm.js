/*
 * GDM 2 — Game Design Markup, a CSS-style language for game design boards.
 * Parser, serializer and editing operations shared by the board UI (browser),
 * the local board server and the MCP server (Node). No dependencies.
 *
 *   @board "Tiny Lighthouse";
 *   :root { --lamp-oil: 50 oil; }                        variables, used as var(--lamp-oil)
 *   @milestone v0.2 "Night shift" building;
 *   @loop core "Keep the light on" { path: fish -> coins -> oil -> fish; }
 *   area#harbor "Harbor" shipped @v0.2 {
 *     action#fish "Catch fish" { ref: Harbor.cast; desc: "Tap the water", "Bigger fish at night"; }
 *     currency#coins;
 *   }
 *   @arrows { coins -spend-> oil "refill"; }
 *   assets#audio { sound#splash url("assets/audio/splash.wav") { for: fish; } }
 *
 * Full reference: GDM_REFERENCE below or docs/GDM.md. GDM 1 (line syntax) files still load (parseV1).
 * Comments are kept: each one is attached to the rule or declaration that follows it (or that it trails
 * on the same line) and written back by serialize().
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GDM = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TYPES = {
    screen: 'Screen / hub', action: 'Player action', system: 'System / mechanic', currency: 'Currency',
    reward: 'Reward / unlock', progress: 'Progression', social: 'Couple / social', money: 'Monetization', note: 'Note / idea',
  };
  const STATUSES = { idea: 'Idea', planned: 'Planned', building: 'In progress', shipped: 'Shipped', cut: 'Cut' };
  const STATUS_ALIASES = { 'in-progress': 'building', wip: 'building', done: 'shipped', backlog: 'idea' };
  const KINDS = { flow: 'Leads to', gain: 'Earns / produces', spend: 'Costs / spends', unlock: 'Unlocks / gates', boost: 'Boosts / multiplies', reset: 'Resets' };
  const ID_RE = /^[A-Za-z_][\w-]*$/;
  const COLOR_RE = /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/;
  const LOOP_COLORS = ['#e0a326', '#2b8a9e', '#e5484d', '#dd4f88', '#3f9d5f', '#3b91dc', '#e2762f', '#1f9e8f', '#7a7268'];
  const AREA_COLORS = ['#d9683a', '#4b8a5b', '#3a78c4', '#cc4677', '#b5452f', '#be8b0f', '#178f80', '#857d73'];
  const ASSET_KINDS = { image: 'Image', sprite: 'Sprite', sound: 'Sound effect', music: 'Music', font: 'Font', data: 'Data file', video: 'Video', other: 'Other' };
  const EXT_KIND = { png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', svg: 'image', wav: 'sound', mp3: 'sound', ogg: 'sound', m4a: 'sound', ttf: 'font', otf: 'font', woff: 'font', woff2: 'font', json: 'data', txt: 'data', csv: 'data', mp4: 'video', webm: 'video' };

  /* ---------- Format rules (shared by the board, the markup parser and the MCP server) ---------- */
  const MILESTONE_RE = /^[a-z][a-z0-9.-]*$/;                       // v0.4, backlog, beta-2
  // A project-relative path (no leading "/", no ".." segment) or a dotted symbol: src/player.ts, lib/x.dart, Player.jump
  const REF_ITEM_RE = /^(?!(?:.*\/)?\.\.(?:\/|$))[A-Za-z_$][\w$./-]*$/;
  // A project-relative file with an extension, optionally #frames of a sprite atlas: assets/audio/coin.wav, art/cats.png#mochi_*
  const SRC_RE = /^(?!(?:.*\/)?\.\.(?:\/|$))\w[\w./-]*\.[A-Za-z0-9]+(#[\w*,-]+)?$/;
  const LIMITS = { title: 48, name: 40, label: 40, desc: 120, descItems: 12 };   // desc: per point
  const RULES = {
    title: `Required, one line, at most ${LIMITS.title} characters`,
    name: `Required, one line, at most ${LIMITS.name} characters`,
    label: `Optional, one line, at most ${LIMITS.label} characters (e.g. "costs 500 coins")`,
    desc: `Optional list of points, one feature per point: at most ${LIMITS.descItems} points, each one line of at most ${LIMITS.desc} characters`,
    tag: 'Optional milestone id that is declared with a "milestone" line: lowercase, e.g. v0.4 or backlog',
    ref: 'Optional code references separated by commas: project-relative source files or Class.member symbols, e.g. src/harbor/fishing.ts, Harbor.cast',
    notes: 'Optional developer notes',
    src: 'Optional project-relative file, e.g. assets/audio/coin.wav, or atlas frames: assets/pixel/cats.png#mochi_*',
  };
  /** A description as its list of points (accepts an array, or text with one point per line). */
  function descItems(v) {
    if (v === undefined || v === null || v === '') return [];
    return (Array.isArray(v) ? v : String(v).split('\n')).map(x => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
  }
  /** Tidy a value the way the board stores it: one-line fields lose extra spaces; text fields lose trailing blanks. */
  function normalizeField(field, v) {
    if (v === undefined || v === null) return v;
    if (field === 'desc') return descItems(v).join('\n');
    v = String(v);
    if (field === 'title' || field === 'name' || field === 'label') return v.replace(/\s+/g, ' ').trim();
    if (field === 'notes') return v.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');
    if (field === 'ref') return v.split(/\s*,\s*|\s+/).filter(Boolean).join(', ');
    if (field === 'tag' || field === 'src') return v.trim();
    return v;
  }
  /** Returns a short message when a (normalized) value breaks the format rules, else null. */
  function fieldError(field, v) {
    v = v === undefined || v === null ? '' : String(v);
    switch (field) {
      case 'title': case 'name':
        if (!v.trim()) return 'Required';
        if (/\n/.test(v)) return 'Must be one line';
        if (v.length > LIMITS[field]) return `At most ${LIMITS[field]} characters (now ${v.length})`;
        return null;
      case 'label':
        if (/\n/.test(v)) return 'Must be one line';
        return v.length > LIMITS.label ? `At most ${LIMITS.label} characters (now ${v.length})` : null;
      case 'desc': {
        const items = v.split('\n').filter(x => x.trim());
        if (items.length > LIMITS.descItems) return `At most ${LIMITS.descItems} points (now ${items.length})`;
        const i = items.findIndex(x => x.length > LIMITS.desc);
        return i >= 0 ? `Point ${i + 1} is ${items[i].length} characters; keep each point to one feature, at most ${LIMITS.desc} characters (split it)` : null;
      }
      case 'tag': return v && !MILESTONE_RE.test(v) ? 'Milestone ids are lowercase with no spaces, e.g. v0.4 or backlog' : null;
      case 'ref': { const bad = v ? v.split(/\s*,\s*/).find(x => !REF_ITEM_RE.test(x)) : null; return bad ? `"${bad}" is not a project-relative file path or a Class.member symbol` : null; }
      case 'src': return v && !SRC_RE.test(v) ? 'Must be a project-relative file path with an extension, e.g. assets/audio/coin.wav (optionally #frames for an atlas)' : null;
    }
    return null;
  }
  const TEXT_FIELDS = new Set(['title', 'name', 'label', 'desc', 'notes']);
  /** Normalize + validate the given fields of f in place; throws a readable Error on the first problem. */
  function prep(doc, f, fields) {
    for (const k of fields) {
      if (f[k] === undefined) continue;
      f[k] = normalizeField(k, f[k]);
      const e = fieldError(k, f[k]);
      const nm = k === 'tag' ? 'milestone' : k;
      if (e) throw new Error(`${nm}: ${e}. Rule: ${RULES[k]}`);
      if (TEXT_FIELDS.has(k)) { const unk = varRefs(f[k]).find(n => !(doc.vars || []).some(v => v.name === n)); if (unk) throw new Error(`${k}: unknown variable var(${unk}). Variables: ${(doc.vars || []).map(v => v.name).join(', ') || 'none yet'} (declare it in :root first)`); }
      if (k === 'tag' && f[k] && !(doc.milestones || []).some(m => m.id === f[k]))
        throw new Error(`milestone: unknown milestone "${f[k]}". Milestones: ${(doc.milestones || []).map(m => m.id).join(', ') || 'none yet'} (add one first)`);
    }
    return f;
  }

  function emptyDoc(title) { return { title: title || 'Game design', vars: [], milestones: [], areas: [], loops: [], cards: [], arrows: [], assetGroups: [], assets: [] }; }

  /* ---------- Tokenizer ---------- */
  function tokenize(s, ln, errors) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      let prefix = '';
      if ((c === '@' || c === '#') && s[i + 1] === '"') { prefix = c; i++; }
      if (s[i] === '"') {
        let v = '', j = i + 1, closed = false;
        while (j < s.length) {
          if (s[j] === '\\' && j + 1 < s.length) { const n = s[j + 1]; v += n === 'n' ? '\n' : n; j += 2; continue; }
          if (s[j] === '"') { closed = true; j++; break; }
          v += s[j++];
        }
        if (!closed) errors.push({ line: ln, message: 'Missing closing quote "' });
        out.push({ v, quoted: true, prefix });
        i = j;
        continue;
      }
      let j = i;
      while (j < s.length && s[j] !== ' ' && s[j] !== '\t') j++;
      out.push({ v: s.slice(i, j), quoted: false, prefix: '' });
      i = j;
    }
    return out;
  }
  const quote = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';

  /* ---------- GDM 1 parser (old line syntax; only used to read old files) ---------- */
  function parseV1(text) {
    const doc = emptyDoc('');
    const errors = [], warnings = [];
    let cur = null, curArea = null, curGroup = null;
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const arrowRe = /^([A-Za-z_][\w-]*)\s+-(?:([A-Za-z]+)-)?>\s+([A-Za-z_][\w-]*)(.*)$/;
    lines.forEach((raw, idx) => {
      const ln = idx + 1, t = raw.trim();
      if (!t || t.startsWith('//')) return;
      if (t.startsWith('>')) {
        if (!cur) return errors.push({ line: ln, message: 'A "> description" line must follow a board, area, loop or card line' });
        const v = t.slice(1).replace(/^ /, '');
        cur.desc = cur.desc ? cur.desc + '\n' + v : v;
        return;
      }
      const field = /^(notes|ref|src|for):\s?(.*)$/.exec(t);
      if (field) {
        const f = field[1];
        if (!cur || (cur.kind !== 'card' && cur.kind !== 'asset')) return errors.push({ line: ln, message: `"${f}:" must follow a card or asset line` });
        if (cur.kind === 'card' && (f === 'src' || f === 'for')) return errors.push({ line: ln, message: `"${f}:" belongs to assets, not cards (link an asset to a card with "for:" on the asset)` });
        if (cur.kind === 'asset' && f === 'ref') return errors.push({ line: ln, message: '"ref:" belongs to cards; assets use "src:"' });
        if (f === 'ref') cur.obj.ref = field[2].trim();
        else if (f === 'src') cur.obj.src = field[2].trim();
        else if (f === 'for') cur.obj.for.push(...field[2].split(/[\s,]+/).filter(Boolean));
        else cur.obj.notes = cur.obj.notes ? cur.obj.notes + '\n' + field[2] : field[2];
        return;
      }
      const am = arrowRe.exec(t);
      if (am) {
        const kind = (am[2] || 'flow').toLowerCase();
        if (!KINDS[kind]) errors.push({ line: ln, message: `Unknown arrow kind "${am[2]}". Use one of: ${Object.keys(KINDS).join(', ')}` });
        const a = { from: am[1], to: am[3], kind: KINDS[kind] ? kind : 'flow', label: '', loops: [], line: ln };
        for (const tok of tokenize(am[4], ln, errors)) {
          if (tok.quoted && !tok.prefix) a.label = tok.v;
          else if (!tok.quoted && tok.v.startsWith('#') && ID_RE.test(tok.v.slice(1))) a.loops.push(tok.v.slice(1));
          else errors.push({ line: ln, message: `Unexpected "${tok.v}" in arrow. Expected "label" or #loop` });
        }
        doc.arrows.push(a);
        cur = null;
        return;
      }
      const toks = tokenize(t, ln, errors);
      const head = toks[0].v;
      const rest = toks.slice(1);
      if (head === 'board') {
        const q = rest.find(x => x.quoted);
        doc.title = q ? q.v : rest.map(x => x.v).join(' ');
        cur = { kind: 'board', get desc() { return doc.desc; }, set desc(v) { doc.desc = v; } };
        return;
      }
      if (head === 'milestone') {
        const id = rest[0] && !rest[0].quoted ? rest[0].v : '';
        if (!MILESTONE_RE.test(id)) return errors.push({ line: ln, message: 'milestone needs a lowercase id like: milestone v0.4 "Store & sync" planned' });
        const obj = { id, name: id, status: 'planned', desc: '', line: ln };
        for (const tok of rest.slice(1)) {
          if (tok.quoted) obj.name = tok.v;
          else if (STATUSES[tok.v.toLowerCase()]) obj.status = tok.v.toLowerCase();
          else if (STATUS_ALIASES[tok.v.toLowerCase()]) obj.status = STATUS_ALIASES[tok.v.toLowerCase()];
          else errors.push({ line: ln, message: `Unexpected "${tok.v}" in milestone line` });
        }
        doc.milestones.push(obj);
        cur = { kind: 'milestone', obj, get desc() { return obj.desc; }, set desc(v) { obj.desc = v; } };
        return;
      }
      if (head === 'area' || head === 'loop' || head === 'assets') {
        const id = rest[0] && !rest[0].quoted ? rest[0].v : '';
        if (!ID_RE.test(id)) return errors.push({ line: ln, message: `${head} needs an id like: ${head} harbor "Harbor"` });
        const obj = { id, name: id, color: '', desc: '', line: ln };
        for (const tok of rest.slice(1)) {
          if (tok.quoted) obj.name = tok.v;
          else if (COLOR_RE.test(tok.v)) obj.color = tok.v;
          else errors.push({ line: ln, message: `Unexpected "${tok.v}" in ${head} line` });
        }
        (head === 'area' ? doc.areas : head === 'loop' ? doc.loops : doc.assetGroups).push(obj);
        if (head === 'area') { curArea = obj; curGroup = null; }
        if (head === 'assets') { curGroup = obj; curArea = null; }
        cur = { kind: head, obj, get desc() { return obj.desc; }, set desc(v) { obj.desc = v; } };
        return;
      }
      if (TYPES[head]) {
        const id = rest[0] && !rest[0].quoted ? rest[0].v : '';
        if (!ID_RE.test(id)) return errors.push({ line: ln, message: `Card needs an id: ${head} my_card "Title"` });
        if (!curArea) return errors.push({ line: ln, message: `Card "${id}" must be inside an area (add an "area" line above it)` + (curGroup ? '; cards cannot go in an "assets" group' : '') });
        const obj = { id, area: curArea.id, type: head, title: '', status: 'planned', tag: '', desc: '', notes: '', ref: '', line: ln };
        for (const tok of rest.slice(1)) {
          if (tok.quoted && tok.prefix === '@') obj.tag = tok.v;
          else if (tok.quoted) obj.title = tok.v;
          else if (tok.v.startsWith('@')) obj.tag = tok.v.slice(1);
          else if (STATUSES[tok.v.toLowerCase()]) obj.status = tok.v.toLowerCase();
          else if (STATUS_ALIASES[tok.v.toLowerCase()]) obj.status = STATUS_ALIASES[tok.v.toLowerCase()];
          else errors.push({ line: ln, message: `Unexpected "${tok.v}" in card "${id}". Expected "Title", a status (${Object.keys(STATUSES).join(', ')}) or @milestone` });
        }
        if (!obj.title) obj.title = id;
        doc.cards.push(obj);
        cur = { kind: 'card', obj, get desc() { return obj.desc; }, set desc(v) { obj.desc = v; } };
        return;
      }
      if (ASSET_KINDS[head]) {
        const id = rest[0] && !rest[0].quoted ? rest[0].v : '';
        if (!ID_RE.test(id)) return errors.push({ line: ln, message: `Asset needs an id: ${head} my_asset "Title"` });
        if (!curGroup) return errors.push({ line: ln, message: `Asset "${id}" must be inside an assets group (add an "assets" line above it)` });
        const obj = { id, group: curGroup.id, kind: head, title: '', status: 'planned', tag: '', src: '', desc: '', notes: '', for: [], line: ln };
        for (const tok of rest.slice(1)) {
          if (tok.quoted && tok.prefix === '@') obj.tag = tok.v;
          else if (tok.quoted) obj.title = tok.v;
          else if (tok.v.startsWith('@')) obj.tag = tok.v.slice(1);
          else if (STATUSES[tok.v.toLowerCase()]) obj.status = tok.v.toLowerCase();
          else if (STATUS_ALIASES[tok.v.toLowerCase()]) obj.status = STATUS_ALIASES[tok.v.toLowerCase()];
          else errors.push({ line: ln, message: `Unexpected "${tok.v}" in asset "${id}". Expected "Title", a status or @milestone` });
        }
        if (!obj.title) obj.title = id;
        doc.assets.push(obj);
        cur = { kind: 'asset', obj, get desc() { return obj.desc; }, set desc(v) { obj.desc = v; } };
        return;
      }
      errors.push({ line: ln, message: `Unknown statement "${head}". Lines start with board, milestone, area, loop, assets, a card type (${Object.keys(TYPES).join(', ')}), an asset kind (${Object.keys(ASSET_KINDS).join(', ')}), "> ", ref:, notes:, src:, for:, or are arrows like a -> b` });
    });
    finishDoc(doc, errors, warnings);
    return { doc: clean(doc), errors, warnings };
  }

  /** Cross-reference checks and format-rule warnings shared by both parsers; fills default colors. */
  /**
   * strict (GDM 2): a value that breaks a format rule, an undeclared milestone, an unknown variable or an
   * unknown loop is an error. GDM 1 files are read leniently (warnings) so that old files can still be migrated.
   */
  function finishDoc(doc, errors, warnings, strict) {
    const bad = strict ? errors : warnings;
    // validation
    const seen = (list, what) => { const s = new Set(); for (const x of list) { if (s.has(x.id)) errors.push({ line: x.line, message: `Duplicate ${what} id "${x.id}"` }); s.add(x.id); } return s; };
    const cardIds = seen(doc.cards, 'card'); seen(doc.areas, 'area'); const loopIds = seen(doc.loops, 'loop');
    seen(doc.assetGroups, 'assets group'); seen(doc.assets, 'asset'); seen(doc.milestones, 'milestone');
    const msIds = new Set(doc.milestones.map(m => m.id));
    const lint = (obj, fields, what) => {
      for (const k of fields) {
        const e = fieldError(k, normalizeField(k, obj[k]));
        if (e) bad.push({ line: obj.line, message: `${what} "${obj.id || obj.from + ' -> ' + obj.to}" ${k}: ${e}` });
        if (k === 'tag' && obj.tag && !e && !msIds.has(obj.tag)) bad.push({ line: obj.line, message: `${what} "${obj.id}" uses milestone @${obj.tag}, which is not declared (add: @milestone ${obj.tag} "Name";)` });
      }
    };
    doc.milestones.forEach(m => lint(m, ['name', 'desc'], 'Milestone'));
    doc.areas.forEach(a => lint(a, ['name', 'desc'], 'Area'));
    doc.loops.forEach(l => lint(l, ['name', 'desc'], 'Loop'));
    doc.assetGroups.forEach(g => lint(g, ['name', 'desc'], 'Assets group'));
    doc.cards.forEach(c => lint(c, ['title', 'desc', 'tag', 'ref'], 'Card'));
    doc.cards.forEach(c => { if (c.ref) c.ref = normalizeField('ref', c.ref); });
    doc.assets.forEach(a => lint(a, ['title', 'desc', 'tag', 'src'], 'Asset'));
    doc.arrows.forEach(a => lint(a, ['label'], 'Arrow'));
    for (const x of doc.assets) {
      for (const c of x.for) if (!cardIds.has(c)) warnings.push({ line: x.line, message: `Asset "${x.id}" is for unknown card "${c}"` });
      x.for = [...new Set(x.for)];
    }
    const pairs = new Set();
    for (const a of doc.arrows) {
      if (!cardIds.has(a.from)) warnings.push({ line: a.line, message: `Arrow starts at unknown card "${a.from}"` });
      if (!cardIds.has(a.to)) warnings.push({ line: a.line, message: `Arrow ends at unknown card "${a.to}"` });
      if (a.from === a.to) warnings.push({ line: a.line, message: `Arrow from "${a.from}" to itself is ignored` });
      const k = a.from + '>' + a.to;
      if (pairs.has(k)) warnings.push({ line: a.line, message: `Second arrow ${a.from} -> ${a.to}; only one arrow per direction is kept` });
      pairs.add(k);
      for (const l of a.loops) if (!loopIds.has(l)) bad.push({ line: a.line, message: `Unknown loop #${l}` });
    }
    const loopOrder = doc.loops.map(l => l.id);
    doc.arrows.forEach(a => a.loops.sort((x, y) => loopOrder.indexOf(x) - loopOrder.indexOf(y)));
    // fill defaults
    doc.areas.forEach((a, i) => { if (!a.color) a.color = AREA_COLORS[i % AREA_COLORS.length]; });
    doc.loops.forEach((l, i) => { if (!l.color) l.color = LOOP_COLORS[i % LOOP_COLORS.length]; });
    doc.assetGroups.forEach((g, i) => { if (!g.color) g.color = AREA_COLORS[(i + 2) % AREA_COLORS.length]; });
    const varNames = new Set((doc.vars || []).map(v => v.name));
    for (const [o, k] of textFields(doc)) for (const n of varRefs(o[k])) if (!varNames.has(n)) bad.push({ line: o.line || 1, message: `Unknown variable var(${n}) in ${k}${o.id ? ' of "' + o.id + '"' : ''}. Declare it in :root { ${n}: …; }` });
    if (!doc.title) doc.title = 'Game design';
  }

  function clean(doc) {
    const strip = o => { const c = { ...o }; delete c.line; return c; };
    const seenPair = new Set();
    return {
      title: doc.title, desc: doc.desc || '', vars: (doc.vars || []).map(strip), milestones: (doc.milestones || []).map(strip),
      areas: doc.areas.map(strip), loops: doc.loops.map(strip), cards: doc.cards.map(strip),
      arrows: doc.arrows.filter(a => { const k = a.from + '>' + a.to; if (seenPair.has(k) || a.from === a.to) return false; seenPair.add(k); return true; }).map(strip),
      assetGroups: (doc.assetGroups || []).map(strip), assets: (doc.assets || []).map(strip),
      ...(doc.cm ? { cm: doc.cm } : {}),
    };
  }

  /* ======================================================================
     GDM 2: CSS-style syntax.  Typed selectors (area#harbor, action#fish),
     "property: value;" declarations checked against a typed schema,
     :root { --var: value; } variables used as var(--var), url() for files,
     and @board / @milestone / @loop / @arrows at-rules.
     ====================================================================== */
  const VALUE_TYPES = {
    path: 'card -> card -> card, … — one or more chains; every arrow along them joins the loop (missing arrows are created)',
    'string#': '"point", "point", … — a list; each point is one feature, one line, at most 120 characters',
    string: '"quoted text" — several strings on separate lines become separate lines; var(--x) may sit between strings',
    status: Object.keys(STATUSES).join(' | '),
    'milestone-id': 'the id of an @milestone, e.g. v0.4',
    color: '#rgb | #rrggbb',
    url: 'url("path/to/file.ext") — a project-relative file; atlas frames: url("assets/pixel/cats.png#mochi_*")',
    'card-id#': 'one or more card ids separated by commas',
    'loop-id#': 'one or more @loop ids separated by commas',
    'code-ref#': 'project-relative source files (src/…/file.ts) or ClassName.member, separated by commas',
    'var-value': '<number> [unit] | <color> | <string>, e.g. 500 coins, 30s, 1.5x, 12%, #e0a326, "Mochi"',
  };
  // property -> [model field, value type, required?]
  const SCHEMA = {
    board: { title: ['title', 'string'], desc: ['desc', 'string#'] },
    milestone: { name: ['name', 'string'], status: ['status', 'status'], desc: ['desc', 'string#'] },
    loop: { name: ['name', 'string'], color: ['color', 'color'], path: ['_path', 'path'], desc: ['desc', 'string#'] },
    area: { name: ['name', 'string'], color: ['color', 'color'], status: ['_status', 'status'], milestone: ['_tag', 'milestone-id'], desc: ['desc', 'string#'] },
    assets: { name: ['name', 'string'], color: ['color', 'color'], status: ['_status', 'status'], milestone: ['_tag', 'milestone-id'], desc: ['desc', 'string#'] },
    card: { title: ['title', 'string'], status: ['status', 'status'], milestone: ['tag', 'milestone-id'], ref: ['ref', 'code-ref#'], desc: ['desc', 'string#'], notes: ['notes', 'string'] },
    asset: { title: ['title', 'string'], status: ['status', 'status'], milestone: ['tag', 'milestone-id'], src: ['src', 'url'], for: ['for', 'card-id#'], desc: ['desc', 'string#'], notes: ['notes', 'string'] },
    arrow: { label: ['label', 'string'], loop: ['loops', 'loop-id#'] },
  };
  const VAR_NAME_RE = /^--[a-z][a-z0-9-]*$/;
  const VAR_REF_RE = /var\(--([a-z][a-z0-9-]*)\)/g;
  const NUM_RE = /^-?\d+(?:\.\d+)?$/, NUM_UNIT_RE = /^(-?\d+(?:\.\d+)?)([a-z%]+)$/i, UNIT_RE = /^[a-z%]+$/i;

  /** Canonical text for a variable value, or throws. */
  function normalizeVarValue(raw) {
    const s = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!s) throw new Error('A variable needs a value');
    if (COLOR_RE.test(s)) return { value: s.toLowerCase(), type: 'color' };
    if (/^".*"$/.test(s)) return { value: s, type: 'string' };
    const parts = s.split(/\s+/);
    let m;
    if (parts.length === 1 && NUM_RE.test(parts[0])) return { value: parts[0], type: 'number' };
    if (parts.length === 1 && (m = NUM_UNIT_RE.exec(parts[0]))) return { value: m[1] + m[2], type: 'number' };
    if (parts.length === 2 && NUM_RE.test(parts[0]) && UNIT_RE.test(parts[1])) return { value: parts[0] + ' ' + parts[1], type: 'number' };
    if (!/[\n"]/.test(s)) return { value: JSON.stringify(s), type: 'string' };  // bare words become a string
    throw new Error(`"${s}" is not a valid value. Use ${VALUE_TYPES['var-value']}`);
  }
  function varDisplay(v) { return /^".*"$/.test(v.value) ? JSON.parse(v.value) : v.value; }
  /** Replace var(--x) in a text with the variable's value (unknown ones stay as written). */
  function resolveText(doc, s) {
    if (!s || s.indexOf('var(') < 0) return s || '';
    const vars = new Map((doc.vars || []).map(v => [v.name, v]));
    let depth = 0;
    const sub = t => t.replace(VAR_REF_RE, (all, n) => { const v = vars.get('--' + n); if (!v || depth > 8) return all; depth++; const r = sub(varDisplay(v)); depth--; return r; });
    return sub(String(s));
  }
  const varRefs = s => [...String(s || '').matchAll(VAR_REF_RE)].map(m => '--' + m[1]);
  /** Every text field in the doc, as [object, field] pairs (for var checks and renames). */
  function textFields(doc) {
    const out = [[doc, 'title'], [doc, 'desc']];
    for (const m of doc.milestones || []) out.push([m, 'name'], [m, 'desc']);
    for (const x of [...doc.areas, ...doc.loops, ...(doc.assetGroups || [])]) out.push([x, 'name'], [x, 'desc']);
    for (const c of doc.cards) out.push([c, 'title'], [c, 'desc'], [c, 'notes']);
    for (const a of doc.assets || []) out.push([a, 'title'], [a, 'desc'], [a, 'notes']);
    for (const a of doc.arrows) out.push([a, 'label']);
    return out;
  }
  function varUses(doc, name) { let n = 0; for (const [o, k] of textFields(doc)) n += varRefs(o[k]).filter(r => r === name).length; return n; }

  /** The closest word in list (edit distance <= 2), for "did you mean" hints. */
  function closest(w, list) {
    const d = (a, b) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length]; };
    let best = null, bd = 3;
    for (const x of list) { const k = d(String(w).toLowerCase(), x.toLowerCase()); if (k < bd) { bd = k; best = x; } }
    return best ? ` Did you mean "${best}"?` : '';
  }
  /* ---------- GDM 2 lexer ---------- */
  /**
   * Comments written by serialize() itself (the file header and the section headings) start with
   * "Game Design Markup" or a box-drawing dash "─"; the parser drops them so they are not duplicated.
   */
  const GENERATED_COMMENT_RE = /^\/\*\s*(?:Game Design Markup\b|─)/;
  /**
   * Tokens. Comments are not tokens: a comment on its own line is added to the next token's `lead`,
   * a comment after a token on the same line is added to that token's `trail`. The parser turns these
   * into comments on the rule or declaration they belong to. Comments before the end of the file go to T.eofLead.
   */
  function lex2(text, errors) {
    const T = [], n = text.length;
    let i = 0, line = 1, pending = [];
    const push = tok => { if (pending.length) { tok.lead = pending; pending = []; } T.push(tok); };
    const comment = (raw, startLine) => {
      if (GENERATED_COMMENT_RE.test(raw)) return;
      const prev = T[T.length - 1];
      if (prev && prev.line === startLine && !pending.length) (prev.trail ||= []).push(raw);
      else pending.push(raw);
    };
    while (i < n) {
      const c = text[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '﻿') { i++; continue; }
      if (c === '/' && text[i + 1] === '/') { const s = i; while (i < n && text[i] !== '\n') i++; comment(text.slice(s, i).replace(/\s+$/, ''), line); continue; }
      if (c === '/' && text[i + 1] === '*') {
        const j = text.indexOf('*/', i + 2), end = j < 0 ? n : j + 2, startLine = line;
        if (j < 0) errors.push({ line, message: 'Unclosed /* comment' });
        for (let k = i; k < end; k++) if (text[k] === '\n') line++;
        if (j >= 0) comment(text.slice(i, end), startLine);
        i = end; continue;
      }
      if (c === '"') {
        let v = '', j = i + 1, closed = false;
        while (j < n && text[j] !== '\n') {
          if (text[j] === '\\' && j + 1 < n) { const e = text[j + 1]; v += e === 'n' ? '\n' : e; j += 2; continue; }
          if (text[j] === '"') { closed = true; j++; break; }
          v += text[j++];
        }
        if (!closed) errors.push({ line, message: 'Missing closing quote " (a string must end on the same line)' });
        push({ t: 'str', v, line }); i = j; continue;
      }
      if (c === ':' && /^:root\b/.test(text.slice(i, i + 6))) { push({ t: 'word', v: ':root', line }); i += 5; continue; }
      if ('{};:,'.includes(c)) { push({ t: c, line }); i++; continue; }
      if (text.startsWith('url(', i) || text.startsWith('var(', i)) {
        const j = text.indexOf(')', i), nl = text.indexOf('\n', i);
        if (j < 0 || (nl >= 0 && nl < j)) { errors.push({ line, message: `Missing ) after ${text.slice(i, i + 4)}` }); i += 4; continue; }
        let v = text.slice(i + 4, j).trim();
        if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1);
        push({ t: text[i] === 'u' ? 'url' : 'var', v, line }); i = j + 1; continue;
      }
      let j = i;
      while (j < n && !/[\s{};:,"]/.test(text[j])) j++;
      if (j === i) { errors.push({ line, message: `Unexpected "${c}"` }); i++; continue; }
      push({ t: 'word', v: text.slice(i, j), line }); i = j;
    }
    T.eofLead = pending;
    return T;
  }

  function isV1(text) {
    const s = String(text || '');
    return /^\s*board\s+"/m.test(s) && !/^\s*@board\b/m.test(s);
  }

  /* ---------- GDM 2 parser ---------- */
  function parse(text) {
    text = String(text || '').replace(/\r\n?/g, '\n');
    if (isV1(text)) {
      const r = parseV1(text);
      r.legacy = true;
      r.warnings.unshift({ line: 1, message: 'Old GDM 1 line syntax: it still loads, and is saved as GDM 2 (CSS-style) on the next save.' });
      return r;
    }
    const errors = [], warnings = [];
    const doc = emptyDoc('');
    const T = lex2(text, errors);
    let p = 0;
    const peek = (o = 0) => T[p + o];
    const lastLine = () => (T[p] || T[T.length - 1] || { line: 1 }).line;
    const err = (line, message) => errors.push({ line, message });
    // Every rule and declaration is recorded as an item (its token range and target object) so that
    // comments can be attached to it after parsing (see attachComments).
    const items = [], H = { board: {}, root: {}, arrows: {} };
    const openItem = (target, line, prop) => { const it = { target, prop, start: p, end: T.length - 1, line }; items.push(it); return it; };
    const closeItem = it => { it.end = Math.max(it.start, p - 1); };
    // skip to the end of a broken statement: past the next ";" or a balanced {...}, but never past the "}" closing the current block
    function recover() {
      let d = 0;
      while (p < T.length) {
        const t = T[p].t;
        if (t === '{') d++;
        else if (t === '}') { if (d === 0) return; d--; if (d === 0) { p++; return; } }
        else if (t === ';' && d === 0) { p++; return; }
        p++;
      }
    }
    /** Reads the value tokens of a declaration up to ";" (or a closing "}"). */
    function readValue() {
      const v = [];
      while (p < T.length && T[p].t !== ';' && T[p].t !== '}' && T[p].t !== '{') v.push(T[p++]);
      if (peek() && peek().t === ';') p++;
      else if (peek() && peek().t === '{') { err(peek().line, 'Missing ; before {'); }
      return v;
    }
    /** Converts value tokens to a model value according to a schema type, or returns undefined after reporting. */
    function typed(type, toks, prop, line) {
      const bad = why => { err(line, `${prop}: ${why}${why.endsWith('?') ? '' : '.'} Expected ${type === 'string' ? '"quoted text" (and var(--name) between strings)' : '<' + type + '>: ' + VALUE_TYPES[type]}`); return undefined; };
      if (!toks.length) return bad('missing value');
      const words = toks.filter(t => t.t !== ',');
      const commaList = () => {
        const out = [];
        for (let i = 0; i < toks.length; i++) {
          const t = toks[i];
          if (t.t === ',') continue;
          if (t.t !== 'word') return null;
          if (i > 0 && toks[i - 1].t !== ',') return null;
          out.push(t.v);
        }
        return out;
      };
      switch (type) {
        case 'string': {
          let s = '', prev = null;
          for (const t of toks) {
            if (t.t === 'str') s += (prev && t.line > prev.line ? '\n' : '') + t.v;
            else if (t.t === 'var') { if (!VAR_NAME_RE.test(t.v)) return bad(`"var(${t.v})" is not a variable name like var(--coffee-price)`); s += (prev && t.line > prev.line ? '\n' : '') + `var(${t.v})`; }
            else return bad(t.t === 'word' ? `"${t.v}" must be in double quotes` : 'unexpected ' + t.t);
            prev = t;
          }
          return s;
        }
        case 'string#': {
          const items = []; let cur = null;
          for (const t of toks) {
            if (t.t === ',') { if (cur === null) return bad('empty point between commas'); items.push(cur); cur = null; continue; }
            if (t.t === 'str') cur = (cur || '') + t.v;
            else if (t.t === 'var') { if (!VAR_NAME_RE.test(t.v)) return bad(`"var(${t.v})" is not a variable name like var(--coffee-price)`); cur = (cur || '') + `var(${t.v})`; }
            else return bad(t.t === 'word' ? `"${t.v}" must be in double quotes` : 'unexpected ' + t.t);
          }
          if (cur === null) return bad(items.length ? 'trailing comma' : 'missing value');
          items.push(cur);
          if (items.some(x => /\n/.test(x))) return bad('a point must be one line; make each line its own "point"');
          return items.join('\n');
        }
        case 'path': {
          const chains = []; let cur = null, expectId = true;
          for (const t of toks) {
            if (t.t === ',') { if (!cur || expectId || cur.ids.length < 2) return bad('each path is a -> b -> c'); chains.push(cur); cur = null; expectId = true; continue; }
            if (t.t !== 'word') return bad('unexpected ' + (t.t === 'str' ? '"' + t.v + '"' : t.t));
            if (expectId) { if (!ID_RE.test(t.v)) return bad(`"${t.v}" is not a card id`); if (!cur) cur = { ids: [], kinds: [] }; cur.ids.push(t.v); expectId = false; }
            else { const m = /^-(?:([a-z]+)-)?>$/.exec(t.v); if (!m || !KINDS[m[1] || 'flow']) return bad(`expected an arrow between two cards, found "${t.v}"`); cur.kinds.push(m[1] || 'flow'); expectId = true; }
          }
          if (!cur || expectId || cur.ids.length < 2) return bad('a path needs at least a -> b');
          chains.push(cur);
          return chains;
        }
        case 'status': {
          if (words.length !== 1 || words[0].t !== 'word') return bad('one status keyword');
          const k = words[0].v.toLowerCase(), s = STATUS_ALIASES[k] || k;
          return STATUSES[s] ? s : bad(`unknown status "${words[0].v}"${closest(k, Object.keys(STATUSES))}`);
        }
        case 'milestone-id':
          if (words.length !== 1 || words[0].t !== 'word' || !MILESTONE_RE.test(words[0].v)) return bad('one lowercase milestone id');
          return words[0].v;
        case 'color':
          if (words.length !== 1 || words[0].t !== 'word' || !COLOR_RE.test(words[0].v)) return bad('a hex color');
          return words[0].v.toLowerCase();
        case 'url':
          if (words.length !== 1 || words[0].t !== 'url') return bad('one url(...)');
          if (!SRC_RE.test(words[0].v)) return bad(`"${words[0].v}" is not a project-relative file path`);
          return words[0].v;
        case 'card-id#': case 'loop-id#': case 'code-ref#': {
          const list = commaList();
          if (!list || !list.length) return bad('separate items with commas');
          for (const x of list) {
            if (type === 'code-ref#' ? !REF_ITEM_RE.test(x) : !ID_RE.test(x)) return bad(`"${x}" is not a valid ${type.slice(0, -1)}`);
          }
          return type === 'code-ref#' ? list.join(', ') : list;
        }
      }
      return bad('unknown type');
    }
    /** Parses "{ decls }" for an object of the given schema kind; onRule handles nested selectors. Returns the set of properties seen. */
    function block(kind, obj, onRule) {
      const open = peek();
      if (!open || open.t !== '{') { err(open ? open.line : lastLine(), `Expected { after ${kind}`); recover(); return; }
      p++;
      const seen = new Set();
      while (p < T.length && peek().t !== '}') {
        const t = peek();
        if (t.t === 'word' && peek(1) && peek(1).t === ':') {
          const it = openItem(obj, t.line, kind === 'arrow' ? null : t.v);
          p += 2;
          const toks = readValue();
          closeItem(it);
          const spec = SCHEMA[kind][t.v];
          if (!spec) { err(t.line, `Unknown property "${t.v}" in ${kind}.${closest(t.v, Object.keys(SCHEMA[kind])) || ' Properties: ' + Object.keys(SCHEMA[kind]).join(', ')}`); continue; }
          if (seen.has(t.v)) warnings.push({ line: t.line, message: `"${t.v}" is set twice in this ${kind}; the last one wins` });
          seen.add(t.v);
          const v = typed(spec[1], toks, t.v, t.line);
          if (v !== undefined) obj[spec[0]] = v;
          continue;
        }
        if (onRule && onRule(t)) continue;
        err(t.line, t.t === 'word' ? `Expected "property: value;" in ${kind}, found "${t.v}"` : `Unexpected "${t.t === 'str' ? '"' + t.v + '"' : t.t}" in ${kind}`);
        recover();
      }
      if (p >= T.length) err(lastLine(), `Missing } to close ${kind}${obj.id ? ' "' + obj.id + '"' : ''}`);
      else p++;
      for (const [prop, spec] of Object.entries(SCHEMA[kind])) if (spec[2] && !seen.has(prop)) err(obj.line || open.line, `${kind}${obj.id ? ' "' + obj.id + '"' : ''} needs ${prop}: …;`);
      return seen;
    }
    /** "type#id" selector -> {type, id}, or null. */
    const sel = t => { if (t.t !== 'word') return null; const m = /^([a-z]+)#([A-Za-z_][\w-]*)$/.exec(t.v); return m ? { type: m[1], id: m[2] } : null; };
    const ARROW_RE = /^-(?:([a-z]+)-)?>$/;
    const KIND_LIST = Object.keys(KINDS).map(k => k === 'flow' ? '->' : '-' + k + '->').join(' ');
    /**
     * Shorthand header after a selector, like a CSS shorthand: values are recognised by their type, in any order.
     *   "Title"  status  @milestone  #color  url("…")
     * allow: which fields this rule accepts. Stops before "{", ";" or "}".
     */
    function header(obj, allow, what) {
      const textKey = allow.includes('title') ? 'title' : allow.includes('name') ? 'name' : null;
      let text = null;
      while (p < T.length && !['{', ';', '}'].includes(peek().t)) {
        const t = peek(); p++;
        if ((t.t === 'str' || t.t === 'var') && textKey) {
          if (t.t === 'var' && !VAR_NAME_RE.test(t.v)) { err(t.line, `"var(${t.v})" is not a variable name like var(--coffee-price)`); continue; }
          text = (text || '') + (t.t === 'str' ? t.v : `var(${t.v})`);
          continue;
        }
        if (t.t === 'url' && allow.includes('src')) { if (SRC_RE.test(t.v)) obj.src = t.v; else err(t.line, `"${t.v}" is not a project-relative file path`); continue; }
        if (t.t === 'word') {
          const k = t.v.toLowerCase(), st = STATUS_ALIASES[k] || k;
          if (allow.includes('status') && STATUSES[st]) { obj[allow.includes('inherit') ? '_status' : 'status'] = st; continue; }
          if (allow.includes('tag') && t.v.startsWith('@')) {
            const id = t.v.slice(1);
            if (MILESTONE_RE.test(id)) obj[allow.includes('inherit') ? '_tag' : 'tag'] = id;
            else err(t.line, `"${t.v}": milestone ids are lowercase, e.g. @v0.4`);
            continue;
          }
          if (allow.includes('color') && COLOR_RE.test(t.v)) { obj.color = t.v.toLowerCase(); continue; }
        }
        const can = [textKey && '"' + (textKey === 'title' ? 'Title' : 'Name') + '"', allow.includes('status') && 'a status (' + Object.keys(STATUSES).join(', ') + ')', allow.includes('tag') && '@milestone', allow.includes('color') && '#color', allow.includes('src') && 'url("path/file.ext")'].filter(Boolean);
        const hint = t.t === 'word' && allow.includes('status') ? closest(t.v, Object.keys(STATUSES)) : '';
        err(t.line, `Unexpected ${t.t === 'str' ? '"' + t.v + '"' : '"' + (t.v || t.t) + '"'} after ${what}.${hint} It can be followed by ${can.join(', ')}, then { … } or ;`);
      }
      if (text !== null) obj[textKey] = text;
    }
    /** After a header: a "{ … }" block or ";". */
    function body(kind, obj, onRule) {
      if (peek() && peek().t === '{') return block(kind, obj, onRule);
      if (peek() && peek().t === ';') { p++; return; }
      err(peek() ? peek().line : lastLine(), `End ${kind}${obj.id ? ' "' + obj.id + '"' : ''} with ; or add a { … } block`);
      recover();
    }
    const loopPaths = [];

    while (p < T.length) {
      const t = peek();
      if (t.t !== 'word') { err(t.line, `Unexpected "${t.t === 'str' ? t.v : t.t}" at top level`); p++; recover(); continue; }
      const s = sel(t);
      if (t.v === '@board') {
        const o = H.board, bi = openItem(o, t.line); o.line = t.line; delete o.title; delete o.desc; p++;
        header(o, ['title'], '@board');
        body('board', o);
        closeItem(bi);
        doc.title = o.title || ''; doc.desc = o.desc || '';
      } else if (t.v === ':root') {
        const ri = openItem(H.root, t.line);
        p++;
        if (!peek() || peek().t !== '{') { err(t.line, 'Expected { after :root'); recover(); closeItem(ri); continue; }
        p++;
        while (p < T.length && peek().t !== '}') {
          const d = peek();
          if (d.t === 'word' && peek(1) && peek(1).t === ':') {
            const vi = openItem(null, d.line);
            p += 2;
            const toks = readValue();
            closeItem(vi);
            if (!VAR_NAME_RE.test(d.v)) { err(d.line, `Variables are named like --coffee-price (lowercase, starting with --), not "${d.v}"`); continue; }
            const raw = toks.map(x => x.t === 'str' ? JSON.stringify(x.v) : x.t === 'word' ? x.v : x.t === ',' ? ',' : x.t + '(' + x.v + ')').join(' ');
            try {
              const nv = normalizeVarValue(raw);
              if (doc.vars.some(v => v.name === d.v)) { warnings.push({ line: d.line, message: `${d.v} is declared twice; the last one wins` }); doc.vars = doc.vars.filter(v => v.name !== d.v); }
              doc.vars.push(vi.target = { name: d.v, value: nv.value, type: nv.type, line: d.line });
            } catch (e) { err(d.line, `${d.v}: ${e.message}`); }
            continue;
          }
          err(d.line, 'Expected "--name: value;" inside :root'); recover();
        }
        if (p >= T.length) err(lastLine(), 'Missing } to close :root'); else p++;
        closeItem(ri);
      } else if (t.v === '@milestone' || t.v === '@loop') {
        const mi = openItem(null, t.line);
        p++;
        const idt = peek(), kind = t.v.slice(1);
        const okId = idt && idt.t === 'word' && (kind === 'milestone' ? MILESTONE_RE : ID_RE).test(idt.v);
        if (!okId) { err(t.line, kind === 'milestone' ? '@milestone needs a lowercase id: @milestone v0.4 "Store & sync" planned;' : '@loop needs an id: @loop core "Core loop" { path: a -> b -> a; }'); recover(); continue; }
        p++;
        const o = kind === 'milestone' ? { id: idt.v, name: '', status: 'planned', desc: '', line: t.line } : { id: idt.v, name: '', color: '', desc: '', line: t.line };
        mi.target = o;
        header(o, kind === 'milestone' ? ['name', 'status'] : ['name', 'color'], `@${kind} ${idt.v}`);
        body(kind, o);
        closeItem(mi);
        if (!o.name) o.name = kind === 'milestone' ? o.id : titleFromId(o.id);
        if (o._path) { loopPaths.push([o.id, o._path, o.line]); delete o._path; }
        (kind === 'milestone' ? doc.milestones : doc.loops).push(o);
      } else if (t.v === '@arrows') {
        const ai = openItem(H.arrows, t.line);
        p++;
        if (!peek() || peek().t !== '{') { err(t.line, 'Expected { after @arrows'); recover(); closeItem(ai); continue; }
        p++;
        while (p < T.length && peek().t !== '}') {
          const a0 = peek(), si = openItem(null, a0.line);
          if (!(a0.t === 'word' && ID_RE.test(a0.v) && peek(1) && peek(1).t === 'word' && ARROW_RE.test(peek(1).v))) {
            err(a0.line, a0.t === 'word' && /->/.test(a0.v) ? 'Put spaces around the arrow: a -> b;' : `Expected an arrow like: serve -gain-> coins "tips"; or a chain a -> b -> c; (kinds: ${KIND_LIST})`);
            recover(); continue;
          }
          p++;
          const ids = [a0.v], kinds = [];
          while (peek() && peek().t === 'word' && ARROW_RE.test(peek().v)) {
            const op = peek(), m = ARROW_RE.exec(op.v); p++;
            const k = m[1] || 'flow';
            if (!KINDS[k]) err(op.line, `Unknown arrow kind "${m[1]}".${closest(m[1], Object.keys(KINDS))} Use: ${KIND_LIST}`);
            const b = peek();
            if (!b || b.t !== 'word' || !ID_RE.test(b.v)) { err(op.line, `A card id must follow ${op.v}`); break; }
            p++; kinds.push(KINDS[k] ? k : 'flow'); ids.push(b.v);
          }
          // optional trailing label: "text" var(--x) …
          let label = null;
          while (peek() && (peek().t === 'str' || peek().t === 'var')) { const x = peek(); p++; label = (label || '') + (x.t === 'str' ? x.v : `var(${x.v})`); }
          const made = [];
          for (let i = 0; i < kinds.length; i++) made.push({ from: ids[i], to: ids[i + 1], kind: kinds[i], label: '', loops: [], line: a0.line });
          if (made.length > 1 && (label !== null || (peek() && peek().t === '{'))) err(a0.line, 'Labels and { … } belong to a single arrow; split this chain to label one step');
          else if (made.length === 1) { if (label !== null) made[0].label = label; }
          si.target = made[0] || null;
          if (peek() && peek().t === '{') block('arrow', made[made.length - 1] || {});
          else if (peek() && peek().t === ';') p++;
          else err(a0.line, 'End the arrow with ;');
          closeItem(si);
          doc.arrows.push(...made);
        }
        if (p >= T.length) err(lastLine(), 'Missing } to close @arrows'); else p++;
        closeItem(ai);
      } else if (s && (s.type === 'area' || s.type === 'assets')) {
        const o = { id: s.id, name: '', color: '', desc: '', line: t.line };
        const oi = openItem(o, t.line);
        p++;
        const isArea = s.type === 'area';
        (isArea ? doc.areas : doc.assetGroups).push(o);
        header(o, ['name', 'color', 'status', 'tag', 'inherit'], t.v);
        const kids = [];
        body(s.type, o, inner => {
          const c = sel(inner);
          if (!c) return false;
          if (isArea && !TYPES[c.type]) { err(inner.line, ASSET_KINDS[c.type] ? `"${c.type}" is an asset kind; assets go inside assets#group { }` : `Unknown card type "${c.type}".${closest(c.type, Object.keys(TYPES))} Types: ${Object.keys(TYPES).join(', ')}`); p++; recover(); return true; }
          if (!isArea && !ASSET_KINDS[c.type]) { err(inner.line, TYPES[c.type] ? `"${c.type}" is a card type; cards go inside area#… { }` : `Unknown asset kind "${c.type}".${closest(c.type, Object.keys(ASSET_KINDS))} Kinds: ${Object.keys(ASSET_KINDS).join(', ')}`); p++; recover(); return true; }
          const x = isArea
            ? { id: c.id, area: o.id, type: c.type, title: undefined, status: undefined, tag: undefined, desc: '', notes: '', ref: '', line: inner.line }
            : { id: c.id, group: o.id, kind: c.type, title: undefined, status: undefined, tag: undefined, src: '', desc: '', notes: '', for: [], line: inner.line };
          const xi = openItem(x, inner.line);
          p++;
          header(x, isArea ? ['title', 'status', 'tag'] : ['title', 'status', 'tag', 'src'], inner.v);
          body(isArea ? 'card' : 'asset', x);
          closeItem(xi);
          kids.push(x);
          (isArea ? doc.cards : doc.assets).push(x);
          return true;
        });
        closeItem(oi);
        if (!o.name) o.name = titleFromId(o.id);
        // inheritance: cards/assets take the area's status and milestone unless they set their own (like CSS inherited properties)
        for (const x of kids) {
          if (x.title === undefined || x.title === '') x.title = titleFromId(x.id);
          if (x.status === undefined) x.status = o._status || 'planned';
          if (x.tag === undefined) x.tag = o._tag || '';
        }
        delete o._status; delete o._tag;
      } else if (s && TYPES[s.type]) {
        err(t.line, `Card ${t.v} must sit inside an area: area#my_area "Name" { ${t.v} "Title"; }`); p++; recover();
      } else if (s && ASSET_KINDS[s.type]) {
        err(t.line, `Asset ${t.v} must sit inside an assets group: assets#my_group "Name" { ${t.v} "Title" url("assets/file.png"); }`); p++; recover();
      } else {
        err(t.line, `Unknown rule "${t.v}". Top-level rules: @board, :root, @milestone, @loop, area#id, assets#id, @arrows`); p++; recover();
      }
    }
    // loop paths: tag the arrows along each path (creating missing ones), so arrows never need loop tags one by one
    for (const [lid, chains, line] of loopPaths) {
      for (const ch of chains) for (let i = 0; i + 1 < ch.ids.length; i++) {
        const from = ch.ids[i], to = ch.ids[i + 1];
        let a = doc.arrows.find(x => x.from === from && x.to === to);
        if (!a) { a = { from, to, kind: ch.kinds[i] === 'flow' ? inferKind(doc, from, to) : ch.kinds[i], label: '', loops: [], line }; doc.arrows.push(a); }
        if (!a.loops.includes(lid)) a.loops.push(lid);
      }
    }
    attachComments(T, items, doc, H);
    finishDoc(doc, errors, warnings, true);
    return { doc: clean(doc), errors, warnings };
  }

  /**
   * Comments → model. Each object that has comments gets a `cm` property:
   *   { lead: [...], trail: [...], end: [...], props: { desc: { lead, trail } } }
   * lead  = comments on their own lines before the rule or declaration,
   * trail = comments after it on its first or last line,
   * end   = comments before the "}" that closes its block.
   * Board-level holders end up in doc.cm = { board, root, arrows, end } (end = comments at the end of the file).
   * Comments are raw text, delimiters included ("// note", "/* note *\/").
   */
  function attachComments(T, items, doc, H) {
    items.forEach(it => { it.endLine = (T[it.end] || {}).line; });
    const bag = it => { const o = it.target; if (!o) return null; const cm = o.cm ||= {}; return it.prop ? ((cm.props ||= {})[it.prop] ||= {}) : cm; };
    const add = (b, key, list) => { if (b) (b[key] ||= []).push(...list); };
    const innermost = pred => { let best = null; for (const it of items) if (pred(it) && (!best || it.start >= best.start)) best = it; return best; };
    const end = [];
    for (let i = 0; i < T.length; i++) {
      const tk = T[i];
      if (!tk.trail) continue;
      const it = innermost(x => x.target && x.start <= i && i <= x.end && (x.line === tk.line || x.endLine === tk.line));
      if (it) add(bag(it), 'trail', tk.trail);
      else if (T[i + 1]) T[i + 1].lead = [...tk.trail, ...(T[i + 1].lead || [])];
      else end.push(...tk.trail);
    }
    for (let i = 0; i < T.length; i++) {
      const tk = T[i];
      if (!tk.lead) continue;
      const st = items.find(x => x.start === i && x.target);
      if (st) { add(bag(st), 'lead', tk.lead); continue; }
      const it = innermost(x => x.target && x.start < i && i <= x.end);
      if (it && tk.t === '}' && it.end === i) add(it.target.cm ||= {}, 'end', tk.lead);
      else if (it) add(bag(it), 'lead', tk.lead);
      else end.push(...tk.lead);
    }
    end.push(...(T.eofLead || []));
    const cm = {};
    for (const k of ['board', 'root', 'arrows']) if (H[k].cm) cm[k] = H[k].cm;
    if (end.length) cm.end = end;
    // the area labels inside @arrows that older versions wrote as plain /* Area name */ comments
    const labels = new Set([...doc.areas.map(a => '/* ' + a.name + ' */'), '/* Other */']);
    for (const a of doc.arrows) if (a.cm && a.cm.lead) { a.cm.lead = a.cm.lead.filter(c => !labels.has(c)); if (!a.cm.lead.length) delete a.cm.lead; if (!Object.keys(a.cm).length) delete a.cm; }
    if (cm.arrows && cm.arrows.end) { cm.arrows.end = cm.arrows.end.filter(c => !labels.has(c)); if (!cm.arrows.end.length) delete cm.arrows.end; if (!Object.keys(cm.arrows).length) delete cm.arrows; }
    if (Object.keys(cm).length) doc.cm = cm;
  }

  /** Default title from an id: fever_rush -> "Fever rush". */
  function titleFromId(id) { const s = String(id || '').replace(/[_-]+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  /** Arrow kind guessed from the cards it joins: into a currency = gain, out of a currency = spend, otherwise flow. */
  function inferKind(doc, from, to) {
    const f = doc.cards.find(c => c.id === from), t = doc.cards.find(c => c.id === to);
    if (t && t.type === 'currency' && !(f && f.type === 'currency')) return 'gain';
    if (f && f.type === 'currency' && !(t && t.type === 'currency')) return 'spend';
    if (t && t.type === 'reward' && f && f.type !== 'reward') return 'gain';
    return 'flow';
  }
  /** Splits a set of arrows into as few chains as possible (a -> b -> c), keeping their order where it can. */
  function trails(list) {
    const left = list.slice(), out = [];
    while (left.length) {
      const start = left.find(a => !left.some(b => b !== a && b.to === a.from)) || left[0];
      left.splice(left.indexOf(start), 1);
      const chain = [start];
      for (;;) { const cur = chain[chain.length - 1]; const nx = left.find(b => b.from === cur.to); if (!nx) break; left.splice(left.indexOf(nx), 1); chain.push(nx); }
      out.push(chain);
    }
    return out;
  }
  /** Joins arrows into chains only where they follow each other in order (a -> b, then b -> c), so that
   *  reading a saved file gives back the same order and saving again writes the same text. */
  function runs(list) {
    const out = [];
    for (const a of list) { const last = out[out.length - 1]; if (last && last[last.length - 1].to === a.from) last.push(a); else out.push([a]); }
    return out;
  }
  const arrowOp = k => k === 'flow' ? '->' : `-${k}->`;
  const chainText = (chain, typed) => chain[0].from + chain.map(a => ` ${typed ? arrowOp(a.kind) : '->'} ${a.to}`).join('');

  /* ---------- GDM 2 serializer ---------- */
  const q2 = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  /** One text value as GDM 2 tokens: each line becomes a quoted string; var(--x) references stay outside the quotes. */
  function textValue(s, indent) {
    const lines = String(s).split('\n').map(l => {
      const parts = []; let last = 0;
      for (const m of l.matchAll(VAR_REF_RE)) { if (m.index > last) parts.push(q2(l.slice(last, m.index))); parts.push(m[0]); last = m.index + m[0].length; }
      if (last < l.length || !parts.length) parts.push(q2(l.slice(last)));
      return parts.join(' ');
    });
    return lines.join('\n' + indent);
  }
  /* Comments kept from the source (see attachComments): lead lines go above, trail at the end of the line. */
  const leadOf = c => (c && c.lead) || [];
  const trailOf = c => (c && c.trail) || [];
  /** A line comment must come last on a line, or it would swallow what follows. */
  const trailText = list => list.length ? ' ' + [...list.filter(x => !x.startsWith('//')), ...list.filter(x => x.startsWith('//'))].join(' ') : '';
  const pushComments = (out, ind, list) => { for (const c of list || []) out.push(ind + c); };
  const hasComments = c => !!(c && ((c.lead && c.lead.length) || (c.trail && c.trail.length) || (c.end && c.end.length)));
  const propCm = (o, prop) => o && o.cm && o.cm.props && o.cm.props[prop];
  /** Appends trailing comments to the last line written. */
  const addTrail = (out, list) => { if (list && list.length) out[out.length - 1] += trailText(list); };

  function decl(out, ind, prop, val, type, cm) {
    if (val === undefined || val === null || val === '' || (Array.isArray(val) && !val.length)) return;
    let v;
    if (type === 'string') v = textValue(val, ind + ' '.repeat(prop.length + 2));
    else if (type === 'list') v = descItems(val).map(x => textValue(x, '')).join(',\n' + ind + ' '.repeat(prop.length + 2));
    else if (type === 'url') v = `url(${q2(val)})`;
    else if (Array.isArray(val)) v = val.join(', ');
    else v = String(val);
    pushComments(out, ind, leadOf(cm));
    out.push(`${ind}${prop}: ${v};`);
    addTrail(out, trailOf(cm));
  }
  /** The status / milestone most children share, written once on their area (inherited), like CSS inheritance. */
  function inherited(kids) {
    const r = { status: 'planned', tag: '' };
    if (kids.length >= 2) {
      const n = {}; kids.forEach(k => n[k.status] = (n[k.status] || 0) + 1);
      const [best, cnt] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
      if (cnt >= 2) r.status = best;
      if (kids[0].tag && kids.every(k => k.tag === kids[0].tag)) r.tag = kids[0].tag;
    }
    return r;
  }
  /** "Title" status @milestone — only what differs from the defaults. */
  function headerText(x, inh, textKey) {
    const parts = [];
    if (x[textKey] && x[textKey] !== titleFromId(x.id)) parts.push(textValue(String(x[textKey]).replace(/\n/g, ' '), ''));
    if (x.status && x.status !== inh.status) parts.push(x.status);
    if (x.tag && x.tag !== inh.tag) parts.push('@' + x.tag);
    return parts.join(' ');
  }
  /** A rule with its header and declarations; cm holds the rule's comments (and its declarations' in cm.props). */
  function rule(out, ind, head, props, cm) {
    const body = [];
    let declComments = false;
    for (const [prop, val, type] of props) { const pc = propCm({ cm }, prop); if (hasComments(pc)) declComments = true; decl(body, ind + '  ', prop, val, type, pc); }
    pushComments(body, ind + '  ', cm && cm.end);
    pushComments(out, ind, leadOf(cm));
    if (!body.length) out.push(`${ind}${head};`);
    else if (!declComments && !(cm && cm.end) && body.length === 1 && body[0].length - ind.length + head.length < 96 && !body[0].includes('\n')) out.push(`${ind}${head} { ${body[0].trim()} }`);
    else { out.push(`${ind}${head} {`); out[out.length - 1] += trailText(trailOf(cm)); out.push(...body, `${ind}}`); return; }
    addTrail(out, trailOf(cm));
  }
  /** Opening line of a block that always has braces (areas, :root, @arrows…), with the block's lead and trail comments. */
  function openBlock(out, ind, head, cm) { pushComments(out, ind, leadOf(cm)); out.push(`${ind}${head} {` + trailText(trailOf(cm))); }
  function closeBlock(out, ind, cm) { pushComments(out, ind + '  ', cm && cm.end); out.push(`${ind}}`); }

  function serialize(doc) {
    const out = [];
    const dcm = doc.cm || {};
    out.push('/* Game Design Markup 2 (CSS-style). Edit here, in the board UI, or through the gdm-board MCP server.');
    out.push('   Spec: docs/GDM.md in the gdm-board package. Your own comments are kept; this header and the ─── headings are rewritten. */');
    out.push('');
    rule(out, '', `@board ${textValue(doc.title || 'Game design', '')}`, [['desc', doc.desc, 'list']], dcm.board);
    if ((doc.vars || []).length) {
      out.push('', '/* ─── Variables (optional): tuning numbers, used in any text as var(--name) ─── */');
      openBlock(out, '', ':root', dcm.root);
      const w = Math.max(...doc.vars.map(v => v.name.length));
      for (const v of doc.vars) { pushComments(out, '  ', leadOf(v.cm)); out.push(`  ${(v.name + ':').padEnd(w + 1)} ${v.value};` + trailText(trailOf(v.cm))); }
      closeBlock(out, '', dcm.root);
    }
    if ((doc.milestones || []).length) {
      out.push('', '/* ─── Milestones ─── */');
      for (const m of doc.milestones) rule(out, '', `@milestone ${m.id} ${textValue(m.name, '')} ${m.status}`, [['desc', m.desc, 'list']], m.cm);
    }
    const loopArrows = id => doc.arrows.filter(a => a.loops.includes(id));
    if (doc.loops.length) {
      out.push('', '/* ─── Loops: each path tags the arrows along it ─── */');
      for (const l of doc.loops) {
        const paths = trails(loopArrows(l.id)).map(ch => chainText(ch, false));
        const head = `@loop ${l.id}${l.name !== titleFromId(l.id) ? ' ' + textValue(l.name, '') : ''}${l.color ? ' ' + l.color : ''}`;
        out.push('');
        const pc = propCm(l, 'path');
        rule(out, '', head, [], l.cm && !paths.length && !l.desc ? l.cm : null);
        if (paths.length || l.desc || hasComments(l.cm)) {
          out.pop();
          const body = [];
          if (paths.length) { pushComments(body, '  ', leadOf(pc)); body.push(`  path: ${paths.join(',\n        ')};`); addTrail(body, trailOf(pc)); }
          decl(body, '  ', 'desc', l.desc, 'list', propCm(l, 'desc'));
          openBlock(out, '', head, l.cm);
          out.push(...body);
          closeBlock(out, '', l.cm);
        }
      }
    }
    out.push('', `/* ─── Areas & cards ─── card types: ${Object.keys(TYPES).join(' ')}`,
      '   A card is  type#id "Title" status @milestone;  — only what differs from its area is written. */');
    const areaIds = new Set(doc.areas.map(a => a.id));
    const orphanCards = doc.cards.filter(c => !areaIds.has(c.area));
    const areas = orphanCards.length ? [...doc.areas, { id: 'unsorted', name: 'Unsorted', color: '#857d73', desc: '' }] : doc.areas;
    for (const a of areas) {
      const cards = a.id === 'unsorted' && !areaIds.has('unsorted') ? orphanCards : doc.cards.filter(c => c.area === a.id);
      const inh = inherited(cards);
      const head = [`area#${a.id}`, a.name !== titleFromId(a.id) ? textValue(a.name, '') : '', a.color || '', inh.status !== 'planned' ? inh.status : '', inh.tag ? '@' + inh.tag : ''].filter(Boolean).join(' ');
      out.push('');
      openBlock(out, '', head, a.cm);
      decl(out, '  ', 'desc', a.desc, 'list', propCm(a, 'desc'));
      if (a.desc && cards.length) out.push('');
      for (const c of cards) {
        const h = [`${c.type}#${c.id}`, headerText(c, inh, 'title')].filter(Boolean).join(' ');
        rule(out, '  ', h, [['ref', c.ref], ['desc', c.desc, 'list'], ['notes', c.notes, 'string']], c.cm);
      }
      closeBlock(out, '', a.cm);
    }
    if (doc.arrows.length || hasComments(dcm.arrows)) {
      out.push('', `/* ─── Arrows ─── kinds: ${KIND_LIST_S}   chains: a -> b -> c;   label: a -> b "label"; */`);
      openBlock(out, '', '@arrows', dcm.arrows);
      const areaOf = Object.fromEntries(doc.cards.map(c => [c.id, c.area]));
      const groups = new Map();
      for (const a of doc.arrows) { const k = areaOf[a.from] || '?'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
      const ordered = [...areas.map(a => a.id).filter(id => groups.has(id)), ...[...groups.keys()].filter(k => !areas.some(a => a.id === k))];
      let first = true;
      const arrowCm = list => ({ lead: list.flatMap(a => [...leadOf(a.cm), ...((a.cm && a.cm.end) || [])]), trail: list.flatMap(a => trailOf(a.cm)) });
      for (const gid of ordered) {
        const list = groups.get(gid);
        out.push((first ? '' : '\n') + `  /* ── ${(areas.find(a => a.id === gid) || {}).name || 'Other'} ── */`); first = false;
        const plain = list.filter(a => !a.label);
        const chains = runs(plain);
        const lines = [];
        for (const a of list) {
          if (a.label) lines.push([list.indexOf(a), `  ${a.from} ${arrowOp(a.kind)} ${a.to} ${textValue(a.label.replace(/\n/g, ' '), '')};`, arrowCm([a])]);
        }
        for (const ch of chains) lines.push([list.indexOf(ch[0]), `  ${chainText(ch, true)};`, arrowCm(ch)]);
        lines.sort((x, y) => x[0] - y[0]).forEach(l => { pushComments(out, '  ', l[2].lead); out.push(l[1] + trailText(l[2].trail)); });
      }
      closeBlock(out, '', dcm.arrows);
    }
    const groups = doc.assetGroups || [], assets = doc.assets || [];
    if (groups.length || assets.length) {
      out.push('', `/* ─── Assets ─── kinds: ${Object.keys(ASSET_KINDS).join(' ')}`,
        '   An asset is  kind#id "Title" status @milestone url("path/file.ext") { for: cards that use it; } */');
      const gIds = new Set(groups.map(g => g.id));
      const orphan = assets.filter(a => !gIds.has(a.group));
      const gl = orphan.length ? [...groups, { id: 'unsorted_assets', name: 'Unsorted assets', color: '', desc: '' }] : groups;
      for (const g of gl) {
        const list = g.id === 'unsorted_assets' && !gIds.has(g.id) ? orphan : assets.filter(a => a.group === g.id);
        const inh = inherited(list);
        const head = [`assets#${g.id}`, g.name !== titleFromId(g.id) ? textValue(g.name, '') : '', g.color || '', inh.status !== 'planned' ? inh.status : '', inh.tag ? '@' + inh.tag : ''].filter(Boolean).join(' ');
        out.push('');
        openBlock(out, '', head, g.cm);
        decl(out, '  ', 'desc', g.desc, 'list', propCm(g, 'desc'));
        if (g.desc && list.length) out.push('');
        for (const a of list) {
          const h = [`${a.kind}#${a.id}`, headerText(a, inh, 'title'), a.src ? `url(${q2(a.src)})` : ''].filter(Boolean).join(' ');
          rule(out, '  ', h, [['for', a.for], ['desc', a.desc, 'list'], ['notes', a.notes, 'string']], a.cm);
        }
        closeBlock(out, '', g.cm);
      }
    }
    if (dcm.end && dcm.end.length) { out.push(''); pushComments(out, '', dcm.end); }
    return out.join('\n') + '\n';
  }
  const KIND_LIST_S = Object.keys(KINDS).map(arrowOp).join(' ');

  /* ---------- Queries ---------- */
  const findCard = (doc, id) => doc.cards.find(c => c.id === id);
  function requireCard(doc, id) { const c = findCard(doc, id); if (!c) throw new Error(`No card "${id}". ${suggest(id, doc.cards.map(c => c.id))}`); return c; }
  function requireArea(doc, id) { const a = doc.areas.find(a => a.id === id); if (!a) throw new Error(`No area "${id}". Areas: ${doc.areas.map(a => a.id).join(', ')}`); return a; }
  function requireLoop(doc, id) { const l = doc.loops.find(l => l.id === id); if (!l) throw new Error(`No loop "${id}". Loops: ${doc.loops.map(l => l.id).join(', ') || 'none'}`); return l; }
  function suggest(id, ids) {
    const lc = String(id).toLowerCase();
    const near = ids.filter(x => x.toLowerCase().includes(lc) || lc.includes(x.toLowerCase())).slice(0, 5);
    return near.length ? `Did you mean: ${near.join(', ')}?` : '';
  }
  function slug(s) { return String(s || 'item').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '_').replace(/^(\d)/, '_$1').slice(0, 32) || 'item'; }
  function uniqueId(base, taken) { let id = slug(base), n = 2; while (taken.has(id)) id = slug(base) + '_' + n++; return id; }
  function requireGroup(doc, id) { const g = (doc.assetGroups || []).find(g => g.id === id); if (!g) throw new Error(`No assets group "${id}". Groups: ${(doc.assetGroups || []).map(g => g.id).join(', ') || 'none'}`); return g; }
  function requireAsset(doc, id) { const a = (doc.assets || []).find(a => a.id === id); if (!a) throw new Error(`No asset "${id}". ${suggest(id, (doc.assets || []).map(a => a.id))}`); return a; }
  const assetsOf = (doc, cardId) => (doc.assets || []).filter(a => a.for.includes(cardId));
  /** "assets/pixel/cats.png#mochi_*" -> { path, frames: "mochi_*" } */
  function splitSrc(src) { const s = String(src || ''); const i = s.indexOf('#'); return i < 0 ? { path: s, frames: '' } : { path: s.slice(0, i), frames: s.slice(i + 1) }; }
  /** Frame names (from an atlas) selected by a pattern: comma list, * wildcards; empty = all. */
  function matchFrames(pattern, names) {
    if (!pattern) return names.slice();
    const parts = pattern.split(',').map(x => x.trim()).filter(Boolean);
    const res = parts.map(p => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'));
    return names.filter(n => res.some(r => r.test(n)));
  }
  const kindForPath = p => EXT_KIND[(String(p).split('.').pop() || '').toLowerCase()] || 'other';

  /**
   * Compare the design's assets with what exists in the project.
   * inv = { files: [{path, size}], atlases: { "assets/pixel/cats.png": { manifest, frames: {name: {x,y,w,h}} } }, bundled: [path prefixes or files] }
   * Returns lists of problems an author would want to fix.
   */
  function auditAssets(doc, inv) {
    const files = new Map((inv.files || []).map(f => [f.path, f]));
    const atlases = inv.atlases || {};
    const usedFiles = new Set(), usedFrames = new Map();
    const missing = [], emptySprites = [];
    for (const a of doc.assets || []) {
      if (!a.src) continue;
      const { path, frames } = splitSrc(a.src);
      if (!files.has(path)) { if (a.status !== 'idea' && a.status !== 'planned' && a.status !== 'cut') missing.push({ asset: a.id, path }); continue; }
      usedFiles.add(path);
      const at = atlases[path];
      if (at) {
        if (at.manifest) usedFiles.add(at.manifest);
        if (frames) {
          const hit = matchFrames(frames, Object.keys(at.frames));
          if (!hit.length) emptySprites.push({ asset: a.id, src: a.src });
          const set = usedFrames.get(path) || new Set(); hit.forEach(h => set.add(h)); usedFrames.set(path, set);
        } else usedFrames.set(path, new Set(Object.keys(at.frames)));
      }
    }
    // a manifest counts as used when any of its sheets is used
    for (const [p, at] of Object.entries(atlases)) if (at.manifest && usedFiles.has(p)) usedFiles.add(at.manifest);
    const untrackedFiles = (inv.files || []).filter(f => !usedFiles.has(f.path)).map(f => f.path);
    const untrackedFrames = [];
    for (const [p, at] of Object.entries(atlases)) {
      const used = usedFrames.get(p) || new Set();
      const free = Object.keys(at.frames).filter(n => !used.has(n));
      if (free.length && files.has(p)) untrackedFrames.push({ sheet: p, frames: free });
    }
    const bundled = inv.bundled || null;
    const isBundled = path => !bundled || bundled.some(b => b.endsWith('/') ? path.startsWith(b) && !path.slice(b.length).includes('/') : path === b);
    const notBundled = bundled ? [...usedFiles].filter(p => files.has(p) && !isBundled(p)) : [];
    const unlinked = (doc.assets || []).filter(a => !a.for.length && a.status !== 'cut').map(a => a.id);
    const toMake = (doc.assets || []).filter(a => a.status === 'idea' || a.status === 'planned' || a.status === 'building').map(a => a.id);
    return { missing, emptySprites, untrackedFiles, untrackedFrames, notBundled, unlinked, toMake };
  }

  /** Proposed asset entries for untracked files/frames. Animation frames of one character are grouped (cats: mochi_idle1, mochi_walk1… -> one sprite). */
  function suggestAssets(doc, inv) {
    const au = auditAssets(doc, inv);
    const taken = new Set((doc.assets || []).map(a => a.id));
    const out = [];
    const nice = s => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const folderOf = p => { const parts = p.split('/'); return parts.length > 2 ? parts[parts.length - 2] : 'assets'; };
    for (const path of au.untrackedFiles) {
      if (inv.atlases && Object.values(inv.atlases).some(at => at.manifest === path)) continue;
      if (inv.atlases && inv.atlases[path]) continue; // sheets are tracked through their sprites
      const base = path.split('/').pop().replace(/\.[^.]+$/, '');
      const id = uniqueId(base, taken); taken.add(id);
      out.push({ id, kind: kindForPath(path), title: nice(base), src: path, folder: folderOf(path), status: 'shipped' });
    }
    for (const { sheet, frames } of au.untrackedFrames) {
      const sheetName = sheet.split('/').pop().replace(/\.[^.]+$/, '');
      // group frames whose suffix sets repeat across several prefixes (animation states)
      const split = n => { const i = n.lastIndexOf('_'); return i > 0 ? [n.slice(0, i), n.slice(i + 1)] : [n, '']; };
      const byPrefix = new Map();
      frames.forEach(n => { const [p, sfx] = split(n); if (!byPrefix.has(p)) byPrefix.set(p, []); byPrefix.get(p).push(sfx); });
      const sigCount = new Map();
      for (const sfx of byPrefix.values()) { const k = sfx.slice().sort().join(','); sigCount.set(k, (sigCount.get(k) || 0) + 1); }
      const grouped = new Set();
      for (const [p, sfx] of byPrefix) {
        if (sfx.length >= 2 && sigCount.get(sfx.slice().sort().join(',')) >= 3) {
          const id = uniqueId(sheetName.replace(/s$/, '') + '_' + p, taken); taken.add(id);
          out.push({ id, kind: 'sprite', title: nice(p), src: `${sheet}#${p}_*`, folder: sheetName, status: 'shipped', frames: sfx.length });
          sfx.forEach(x => grouped.add(p + '_' + x));
        }
      }
      for (const n of frames) if (!grouped.has(n)) {
        const id = uniqueId(n, taken); taken.add(id);
        out.push({ id, kind: 'sprite', title: nice(n), src: `${sheet}#${n}`, folder: sheetName, status: 'shipped', frames: 1 });
      }
    }
    return out;
  }
  function loopsOf(doc, cardId) { const s = new Set(); doc.arrows.forEach(a => { if (a.from === cardId || a.to === cardId) a.loops.forEach(l => s.add(l)); }); return [...s]; }
  function summary(doc) {
    const by = (list, key) => list.reduce((m, x) => (m[x[key]] = (m[x[key]] || 0) + 1, m), {});
    return {
      title: doc.title,
      counts: { cards: doc.cards.length, arrows: doc.arrows.length, areas: doc.areas.length, loops: doc.loops.length },
      status: by(doc.cards, 'status'),
      areas: doc.areas.map(a => ({ id: a.id, name: a.name, cards: doc.cards.filter(c => c.area === a.id).length })),
      loops: doc.loops.map(l => ({ id: l.id, name: l.name, arrows: doc.arrows.filter(a => a.loops.includes(l.id)).length, desc: l.desc })),
      vars: (doc.vars || []).map(v => ({ name: v.name, value: v.value, type: v.type, uses: varUses(doc, v.name) })),
      milestones: (doc.milestones || []).map(m => ({ id: m.id, name: m.name, status: m.status, cards: doc.cards.filter(c => c.tag === m.id).length, assets: (doc.assets || []).filter(a => a.tag === m.id).length })),
      assets: { total: (doc.assets || []).length, kinds: by(doc.assets || [], 'kind'), status: by(doc.assets || [], 'status'),
        groups: (doc.assetGroups || []).map(g => ({ id: g.id, name: g.name, assets: doc.assets.filter(a => a.group === g.id).length })) },
    };
  }

  /* ---------- Operations (mutate doc in place, throw Error on misuse) ---------- */
  function pick(o, keys) { const r = {}; for (const k of keys) if (o[k] !== undefined && o[k] !== null) r[k] = o[k]; return r; }
  function checkCardFields(f) {
    if (f.type !== undefined && !TYPES[f.type]) throw new Error(`Unknown type "${f.type}". Types: ${Object.keys(TYPES).join(', ')}`);
    if (f.status !== undefined) { const s = STATUS_ALIASES[f.status] || f.status; if (!STATUSES[s]) throw new Error(`Unknown status "${f.status}". Statuses: ${Object.keys(STATUSES).join(', ')}`); f.status = s; }
  }
  const ops = {
    addCard(doc, f) {
      f = prep(doc, { ...f }, ['title', 'desc', 'notes', 'tag', 'ref']);
      checkCardFields(f);
      requireArea(doc, f.area);
      if (!f.title) throw new Error('A card needs a title');
      const taken = new Set(doc.cards.map(c => c.id));
      const id = f.id ? f.id : uniqueId(f.title, taken);
      if (!ID_RE.test(id)) throw new Error(`Invalid id "${id}" (letters, digits, _ or -, not starting with a digit)`);
      if (taken.has(id)) throw new Error(`Card id "${id}" already exists`);
      const card = { id, area: f.area, type: f.type || 'system', title: f.title, status: f.status || 'planned', tag: f.tag || '', desc: f.desc || '', notes: f.notes || '', ref: f.ref || '' };
      doc.cards.push(card);
      return card;
    },
    updateCard(doc, id, f) {
      const c = requireCard(doc, id);
      f = prep(doc, { ...f }, ['title', 'desc', 'notes', 'tag', 'ref']);
      checkCardFields(f);
      if (f.area !== undefined) requireArea(doc, f.area);
      if (f.newId !== undefined && f.newId !== id) {
        if (!ID_RE.test(f.newId)) throw new Error(`Invalid id "${f.newId}"`);
        if (findCard(doc, f.newId)) throw new Error(`Card id "${f.newId}" already exists`);
        doc.arrows.forEach(a => { if (a.from === id) a.from = f.newId; if (a.to === id) a.to = f.newId; });
        (doc.assets || []).forEach(x => { x.for = x.for.map(v => v === id ? f.newId : v); });
        c.id = f.newId;
      }
      Object.assign(c, pick(f, ['area', 'type', 'title', 'status', 'tag', 'desc', 'notes', 'ref']));
      return c;
    },
    deleteCard(doc, id) {
      requireCard(doc, id);
      const removed = doc.arrows.filter(a => a.from === id || a.to === id).length;
      doc.cards = doc.cards.filter(c => c.id !== id);
      doc.arrows = doc.arrows.filter(a => a.from !== id && a.to !== id);
      (doc.assets || []).forEach(x => { x.for = x.for.filter(v => v !== id); });
      return { removedArrows: removed };
    },
    connect(doc, f) {
      f = prep(doc, { ...f }, ['label']);
      requireCard(doc, f.from); requireCard(doc, f.to);
      if (f.from === f.to) throw new Error('An arrow needs two different cards');
      const kind = f.kind || inferKind(doc, f.from, f.to);   // into a currency = gain, out of one = spend
      if (!KINDS[kind]) throw new Error(`Unknown kind "${kind}". Kinds: ${Object.keys(KINDS).join(', ')}`);
      (f.loops || []).forEach(l => requireLoop(doc, l));
      let a = doc.arrows.find(x => x.from === f.from && x.to === f.to);
      if (a) { Object.assign(a, pick({ kind: f.kind, label: f.label, loops: f.loops }, ['kind', 'label', 'loops'])); return { arrow: a, existed: true }; }
      a = { from: f.from, to: f.to, kind, label: f.label || '', loops: f.loops || [] };
      doc.arrows.push(a);
      return { arrow: a, existed: false };
    },
    updateArrow(doc, from, to, f) {
      const a = doc.arrows.find(x => x.from === from && x.to === to);
      if (!a) throw new Error(`No arrow ${from} -> ${to}`);
      f = prep(doc, { ...f }, ['label']);
      if (f.kind !== undefined && !KINDS[f.kind]) throw new Error(`Unknown kind "${f.kind}"`);
      if (f.loops) f.loops.forEach(l => requireLoop(doc, l));
      Object.assign(a, pick(f, ['kind', 'label', 'loops']));
      if (f.reverse) { [a.from, a.to] = [a.to, a.from]; }
      return a;
    },
    disconnect(doc, from, to) {
      const n = doc.arrows.length;
      doc.arrows = doc.arrows.filter(x => !(x.from === from && x.to === to));
      if (doc.arrows.length === n) throw new Error(`No arrow ${from} -> ${to}`);
      return true;
    },
    addArea(doc, f) {
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (!f.name) throw new Error('An area needs a name');
      const taken = new Set(doc.areas.map(a => a.id));
      const id = f.id || uniqueId(f.name, taken);
      if (!ID_RE.test(id) || taken.has(id)) throw new Error(`Area id "${id}" is invalid or taken`);
      const a = { id, name: f.name, color: f.color || AREA_COLORS[doc.areas.length % AREA_COLORS.length], desc: f.desc || '' };
      if (f.color && !COLOR_RE.test(f.color)) throw new Error('Color must look like #3a78c4');
      doc.areas.push(a);
      return a;
    },
    updateArea(doc, id, f) {
      const a = requireArea(doc, id);
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (f.color && !COLOR_RE.test(f.color)) throw new Error('Color must look like #3a78c4');
      if (f.newId && f.newId !== id) {
        if (!ID_RE.test(f.newId) || doc.areas.some(x => x.id === f.newId)) throw new Error(`Area id "${f.newId}" is invalid or taken`);
        doc.cards.forEach(c => { if (c.area === id) c.area = f.newId; });
        a.id = f.newId;
      }
      Object.assign(a, pick(f, ['name', 'color', 'desc']));
      if (f.position !== undefined) { const i = doc.areas.indexOf(a); doc.areas.splice(i, 1); doc.areas.splice(Math.max(0, Math.min(doc.areas.length, f.position)), 0, a); }
      return a;
    },
    deleteArea(doc, id, moveTo) {
      requireArea(doc, id);
      const inside = doc.cards.filter(c => c.area === id);
      if (inside.length) {
        if (!moveTo) throw new Error(`Area "${id}" has ${inside.length} cards. Pass moveTo with another area id, or delete the cards first.`);
        requireArea(doc, moveTo);
        inside.forEach(c => c.area = moveTo);
      }
      doc.areas = doc.areas.filter(a => a.id !== id);
      return { movedCards: inside.length };
    },
    addLoop(doc, f) {
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (!f.name) throw new Error('A loop needs a name');
      const taken = new Set(doc.loops.map(l => l.id));
      const id = f.id || uniqueId(f.name, taken);
      if (!ID_RE.test(id) || taken.has(id)) throw new Error(`Loop id "${id}" is invalid or taken`);
      const l = { id, name: f.name, color: f.color || LOOP_COLORS[doc.loops.length % LOOP_COLORS.length], desc: f.desc || '' };
      doc.loops.push(l);
      if (f.path) ops.setLoopPath(doc, id, f.path, f.closed !== false);
      return l;
    },
    updateLoop(doc, id, f) {
      const l = requireLoop(doc, id);
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (f.color && !COLOR_RE.test(f.color)) throw new Error('Color must look like #3a78c4');
      Object.assign(l, pick(f, ['name', 'color', 'desc']));
      if (f.path) ops.setLoopPath(doc, id, f.path, f.closed !== false);
      return l;
    },
    deleteLoop(doc, id) {
      requireLoop(doc, id);
      doc.loops = doc.loops.filter(l => l.id !== id);
      doc.arrows.forEach(a => a.loops = a.loops.filter(x => x !== id));
      return true;
    },
    addAssetGroup(doc, f) {
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (!f.name) throw new Error('An assets group needs a name');
      doc.assetGroups ||= []; doc.assets ||= [];
      const taken = new Set(doc.assetGroups.map(g => g.id));
      const id = f.id || uniqueId(f.name, taken);
      if (!ID_RE.test(id) || taken.has(id)) throw new Error(`Assets group id "${id}" is invalid or taken`);
      if (f.color && !COLOR_RE.test(f.color)) throw new Error('Color must look like #3a78c4');
      const g = { id, name: f.name, color: f.color || AREA_COLORS[(doc.assetGroups.length + 2) % AREA_COLORS.length], desc: f.desc || '' };
      doc.assetGroups.push(g);
      return g;
    },
    updateAssetGroup(doc, id, f) {
      const g = requireGroup(doc, id);
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (f.color && !COLOR_RE.test(f.color)) throw new Error('Color must look like #3a78c4');
      if (f.newId && f.newId !== id) {
        if (!ID_RE.test(f.newId) || doc.assetGroups.some(x => x.id === f.newId)) throw new Error(`Assets group id "${f.newId}" is invalid or taken`);
        doc.assets.forEach(a => { if (a.group === id) a.group = f.newId; });
        g.id = f.newId;
      }
      Object.assign(g, pick(f, ['name', 'color', 'desc']));
      if (f.position !== undefined) { const i = doc.assetGroups.indexOf(g); doc.assetGroups.splice(i, 1); doc.assetGroups.splice(Math.max(0, Math.min(doc.assetGroups.length, f.position)), 0, g); }
      return g;
    },
    deleteAssetGroup(doc, id, moveTo) {
      requireGroup(doc, id);
      const inside = doc.assets.filter(a => a.group === id);
      if (inside.length) {
        if (!moveTo) throw new Error(`Assets group "${id}" has ${inside.length} assets. Pass moveTo with another group id, or delete the assets first.`);
        requireGroup(doc, moveTo);
        inside.forEach(a => a.group = moveTo);
      }
      doc.assetGroups = doc.assetGroups.filter(g => g.id !== id);
      return { movedAssets: inside.length };
    },
    addAsset(doc, f) {
      f = prep(doc, { ...f }, ['title', 'desc', 'notes', 'tag', 'src']);
      doc.assets ||= [];
      requireGroup(doc, f.group);
      const kind = f.kind || (f.src ? kindForPath(splitSrc(f.src).path) : 'image');
      if (!ASSET_KINDS[kind]) throw new Error(`Unknown asset kind "${kind}". Kinds: ${Object.keys(ASSET_KINDS).join(', ')}`);
      checkCardFields({ status: f.status });
      if (f.status) f.status = STATUS_ALIASES[f.status] || f.status;
      if (!f.title) throw new Error('An asset needs a title');
      const forList = [].concat(f.for || []);
      forList.forEach(c => requireCard(doc, c));
      const taken = new Set(doc.assets.map(a => a.id));
      const id = f.id || uniqueId(f.title, taken);
      if (!ID_RE.test(id)) throw new Error(`Invalid id "${id}"`);
      if (taken.has(id)) throw new Error(`Asset id "${id}" already exists`);
      const a = { id, group: f.group, kind, title: f.title, status: f.status || (f.src ? 'shipped' : 'planned'), tag: f.tag || '', src: f.src || '', desc: f.desc || '', notes: f.notes || '', for: [...new Set(forList)] };
      doc.assets.push(a);
      return a;
    },
    updateAsset(doc, id, f) {
      const a = requireAsset(doc, id);
      f = prep(doc, { ...f }, ['title', 'desc', 'notes', 'tag', 'src']);
      if (f.kind !== undefined && !ASSET_KINDS[f.kind]) throw new Error(`Unknown asset kind "${f.kind}". Kinds: ${Object.keys(ASSET_KINDS).join(', ')}`);
      if (f.status !== undefined) { const st = { status: f.status }; checkCardFields(st); f.status = st.status; }
      if (f.group !== undefined) requireGroup(doc, f.group);
      if (f.for !== undefined) { f.for = [...new Set([].concat(f.for))]; f.for.forEach(c => requireCard(doc, c)); }
      if (f.newId !== undefined && f.newId !== id) {
        if (!ID_RE.test(f.newId)) throw new Error(`Invalid id "${f.newId}"`);
        if (doc.assets.some(x => x.id === f.newId)) throw new Error(`Asset id "${f.newId}" already exists`);
        a.id = f.newId;
      }
      Object.assign(a, pick(f, ['group', 'kind', 'title', 'status', 'tag', 'src', 'desc', 'notes', 'for']));
      return a;
    },
    deleteAsset(doc, id) { requireAsset(doc, id); doc.assets = doc.assets.filter(a => a.id !== id); return true; },
    /** Link (or with remove=true unlink) assets to a card. */
    linkAssets(doc, cardId, assetIds, remove = false) {
      requireCard(doc, cardId);
      return [].concat(assetIds).map(aid => {
        const a = requireAsset(doc, aid);
        a.for = remove ? a.for.filter(c => c !== cardId) : [...new Set([...a.for, cardId])];
        return a;
      });
    },
    /** Create or change a :root variable. value: 500 coins | 30s | 1.5x | #e0a326 | "text". */
    setVar(doc, name, value) {
      name = String(name || '').trim(); if (!name.startsWith('--')) name = '--' + name;
      if (!VAR_NAME_RE.test(name)) throw new Error('Variable names are lowercase with dashes, e.g. --coffee-price');
      const nv = normalizeVarValue(value);
      doc.vars ||= [];
      const v = doc.vars.find(x => x.name === name);
      if (v) Object.assign(v, nv); else doc.vars.push({ name, ...nv });
      return { name, ...nv, uses: varUses(doc, name) };
    },
    /** Rename a variable and every var(--old) reference to it. */
    renameVar(doc, name, newName) {
      if (!newName.startsWith('--')) newName = '--' + newName;
      const v = (doc.vars || []).find(x => x.name === name);
      if (!v) throw new Error(`No variable ${name}`);
      if (!VAR_NAME_RE.test(newName)) throw new Error('Variable names are lowercase with dashes, e.g. --coffee-price');
      if (doc.vars.some(x => x.name === newName)) throw new Error(`${newName} already exists`);
      const re = new RegExp(`var\\(${name.replace(/[-]/g, '\\-')}\\)`, 'g');
      let n = 0;
      for (const [o, k] of textFields(doc)) if (o[k] && re.test(o[k])) { o[k] = o[k].replace(re, () => (n++, `var(${newName})`)); re.lastIndex = 0; }
      v.name = newName;
      return { name: newName, updated: n };
    },
    /** Delete a variable; texts that used it get its value written in place. */
    deleteVar(doc, name) {
      const v = (doc.vars || []).find(x => x.name === name);
      if (!v) throw new Error(`No variable ${name}`);
      const re = new RegExp(`var\\(${name.replace(/[-]/g, '\\-')}\\)`, 'g');
      let n = 0;
      for (const [o, k] of textFields(doc)) if (o[k] && o[k].includes(`var(${name})`)) o[k] = o[k].replace(re, () => (n++, varDisplay(v)));
      doc.vars = doc.vars.filter(x => x !== v);
      return { inlined: n };
    },
    addMilestone(doc, f) {
      f = prep(doc, { ...f }, ['name', 'desc']);
      doc.milestones ||= [];
      if (!MILESTONE_RE.test(f.id || '')) throw new Error('A milestone needs a lowercase id with no spaces, e.g. v0.4 or backlog');
      if (doc.milestones.some(m => m.id === f.id)) throw new Error(`Milestone "${f.id}" already exists`);
      checkCardFields({ status: f.status });
      const m = { id: f.id, name: f.name || f.id, status: STATUS_ALIASES[f.status] || f.status || 'planned', desc: f.desc || '' };
      if (f.position !== undefined) doc.milestones.splice(Math.max(0, Math.min(doc.milestones.length, f.position)), 0, m); else doc.milestones.push(m);
      return m;
    },
    updateMilestone(doc, id, f) {
      const m = (doc.milestones || []).find(x => x.id === id);
      if (!m) throw new Error(`No milestone "${id}". Milestones: ${(doc.milestones || []).map(x => x.id).join(', ') || 'none'}`);
      f = prep(doc, { ...f }, ['name', 'desc']);
      if (f.status !== undefined) { const st = { status: f.status }; checkCardFields(st); f.status = st.status; }
      if (f.newId !== undefined && f.newId !== id) {
        if (!MILESTONE_RE.test(f.newId)) throw new Error('Milestone ids are lowercase with no spaces, e.g. v0.4');
        if (doc.milestones.some(x => x.id === f.newId)) throw new Error(`Milestone "${f.newId}" already exists`);
        [...doc.cards, ...(doc.assets || [])].forEach(x => { if (x.tag === id) x.tag = f.newId; });
        m.id = f.newId;
      }
      Object.assign(m, pick(f, ['name', 'status', 'desc']));
      if (f.position !== undefined) { const i = doc.milestones.indexOf(m); doc.milestones.splice(i, 1); doc.milestones.splice(Math.max(0, Math.min(doc.milestones.length, f.position)), 0, m); }
      return m;
    },
    /** Delete a milestone; items tagged with it move to moveTo, or lose the tag. */
    deleteMilestone(doc, id, moveTo) {
      if (!(doc.milestones || []).some(x => x.id === id)) throw new Error(`No milestone "${id}"`);
      if (moveTo && !doc.milestones.some(x => x.id === moveTo)) throw new Error(`No milestone "${moveTo}"`);
      let n = 0;
      [...doc.cards, ...(doc.assets || [])].forEach(x => { if (x.tag === id) { x.tag = moveTo || ''; n++; } });
      doc.milestones = doc.milestones.filter(x => x.id !== id);
      return { retagged: n };
    },
    /** Mark the arrows along a card path as belonging to a loop. Missing arrows are created (kind flow). */
    setLoopPath(doc, loopId, path, closed = true) {
      requireLoop(doc, loopId);
      if (!Array.isArray(path) || path.length < 2) throw new Error('A loop path needs at least two card ids');
      path.forEach(id => requireCard(doc, id));
      doc.arrows.forEach(a => a.loops = a.loops.filter(x => x !== loopId));
      const created = [];
      const steps = path.map((id, i) => [id, path[i + 1]]).slice(0, -1);
      if (closed && path[0] !== path[path.length - 1]) steps.push([path[path.length - 1], path[0]]);
      for (const [from, to] of steps) {
        let a = doc.arrows.find(x => x.from === from && x.to === to);
        if (!a) { a = { from, to, kind: inferKind(doc, from, to), label: '', loops: [] }; doc.arrows.push(a); created.push(`${from} -> ${to}`); }
        a.loops.push(loopId);
      }
      return { arrows: steps.length, created };
    },
  };

  /** Order a loop's cards by walking its arrows, so it can be drawn as a cycle. */
  function loopCycle(doc, loopId) {
    const es = doc.arrows.filter(a => a.loops.includes(loopId));
    const ids = [...new Set(es.flatMap(a => [a.from, a.to]))];
    if (!ids.length) return [];
    const next = {};
    es.forEach(a => (next[a.from] ||= []).push(a.to));
    const indeg = {}; es.forEach(a => indeg[a.to] = (indeg[a.to] || 0) + 1);
    const start = ids.find(id => !indeg[id]) || es[0].from;
    const order = [], seen = new Set();
    const walk = id => { if (seen.has(id)) return; seen.add(id); order.push(id); (next[id] || []).forEach(walk); };
    walk(start);
    ids.forEach(walk);
    return order;
  }


  /* ---------- Design lint: static sanity checks on the graph (not syntax) ---------- */
  // Catches design bugs a diagram would hide: currencies that only flow one way,
  // cards nothing connects to, loops with no economy, shipped cards with no description.
  // Returns [{ code, message, card? , loop? }] — warnings, never errors; a board may mean it.
  function lint(doc) {
    const out = [];
    const byId = new Map(doc.cards.map(c => [c.id, c]));
    const incoming = new Map(), outgoing = new Map();
    for (const a of doc.arrows) {
      if (byId.get(a.from)?.status === 'cut' || byId.get(a.to)?.status === 'cut') continue;
      (incoming.get(a.to) || incoming.set(a.to, []).get(a.to)).push(a);
      (outgoing.get(a.from) || outgoing.set(a.from, []).get(a.from)).push(a);
    }
    for (const card of doc.cards) {
      if (card.status === 'cut') continue;
      const inc = incoming.get(card.id) || [], outg = outgoing.get(card.id) || [];
      if (card.type === 'currency') {
        const gained = inc.some(a => a.kind === 'gain'), spent = outg.some(a => a.kind === 'spend');
        if (gained && !spent) out.push({ code: 'dead-end-currency', card: card.id, message: `"${card.title}" is earned (-gain->) but never spent (-spend->): a dead-end currency players will hoard.` });
        if (spent && !gained) out.push({ code: 'unearned-currency', card: card.id, message: `"${card.title}" is spent (-spend->) but never earned (-gain->): check for a missing source.` });
        if (!gained && !spent && inc.length + outg.length) out.push({ code: 'currency-no-economy', card: card.id, message: `"${card.title}" is a currency with no -gain-> or -spend-> arrows, so its economy is invisible.` });
      }
      if (!inc.length && !outg.length && card.type !== 'note')
        out.push({ code: 'orphan-card', card: card.id, message: `"${card.title}" has no arrows: nothing leads to it and it leads nowhere.` });
      if (card.status === 'shipped' && !(card.desc || '').trim())
        out.push({ code: 'shipped-no-desc', card: card.id, message: `"${card.title}" is shipped but has no desc: future readers cannot tell what it does.` });
    }
    for (const loop of doc.loops) {
      const es = doc.arrows.filter(a => a.loops.includes(loop.id));
      if (!es.length) { out.push({ code: 'empty-loop', loop: loop.id, message: `Loop "${loop.name}" has no arrows on its path.` }); continue; }
      const ids = new Set(es.flatMap(a => [a.from, a.to]));
      const touchesCurrency = [...ids].some(id => byId.get(id)?.type === 'currency');
      if (touchesCurrency && !es.some(a => a.kind === 'gain') && !es.some(a => a.kind === 'spend'))
        out.push({ code: 'loop-no-economy', loop: loop.id, message: `Loop "${loop.name}" passes through a currency but has no -gain-> or -spend-> arrow, so the economy direction is unclear.` });
    }
    return out;
  }

  const GDM_REFERENCE = `GDM 2 — Game Design Markup: plan a game as a graph, CSS-style. Write only what matters; everything else has a default.
Whitespace and line breaks are free; comments are /* … */ or // and are kept on save (attached to the rule or declaration that follows).

The smallest useful board:
  area#harbor { action#fish; currency#coins; action#buy_oil; }
  @loop core { path: fish -> coins -> buy_oil -> fish; }
That is enough: titles come from ids ("Buy oil"), the loop creates its arrows, and arrow kinds are inferred
(into a currency = gain, out of a currency = spend, otherwise flow).

Shorthand headers (like CSS shorthands, values are recognised by type, in any order):
  type#id "Title" status @milestone;                   a card. Add { … } only for desc, ref or notes.
  area#id "Name" #color status @milestone { … }        status/@milestone here are INHERITED by its cards
  kind#id "Title" status @milestone url("path/file.ext");  an asset (inside assets#group { … })
  @milestone v0.4 "Name" status;
  @loop id "Name" #color { path: a -> b -> c -> a; desc: …; }
  @board "Title" { desc: …; }

Card types: ${Object.keys(TYPES).join(', ')}
Asset kinds: ${Object.keys(ASSET_KINDS).join(', ')}
Statuses: ${Object.keys(STATUSES).join(', ')} (default planned, or the area's)

Arrows (all optional detail):
  @arrows {
    dock -> fish -> sell;                  a chain: several arrows at once
    fish -gain-> coins "market price";     a trailing string is the label
    lamp_upgrade -boost-> fish;            kinds: ${Object.keys(KINDS).map(k => k === 'flow' ? '->' : '-' + k + '->').join(' ')}
  }
Loops: declare the path once on the @loop (several chains separated by commas); never tag arrows one by one.

desc is a LIST of points, one feature per point:
  system#storm "Storm night" {
    desc: "Waves hide the fish",
          "Lasts " var(--storm-length) " of game time";
    ref: src/weather/storm.ts, Weather.startStorm;
    notes: "Free text for dev notes";
  }

Variables (optional, for tuning numbers used in several places):
  :root { --storm-length: 30s; --oil-price: 50 coins; }  used in any text as var(--storm-length)

Typed properties (unknown properties and badly typed values are errors):
${Object.entries(SCHEMA).map(([k, props]) => '  ' + k.padEnd(10) + Object.entries(props).map(([p, sp]) => p + ': <' + sp[1] + '>').join('; ')).join('\n')}
Value types:
${Object.entries(VALUE_TYPES).map(([k, v]) => '  <' + k + '>'.padEnd(Math.max(1, 14 - k.length)) + ' ' + v).join('\n')}

Limits: titles ${LIMITS.title} characters, names ${LIMITS.name}, arrow labels ${LIMITS.label}; desc at most ${LIMITS.descItems} points of ${LIMITS.desc} characters.
Ids: letters, digits, _ or -, not starting with a digit. Card ids are unique on the board; one arrow per direction.
If a property is set twice in one block, the last one wins (with a warning).`;

  return { TYPES, STATUSES, KINDS, ASSET_KINDS, LOOP_COLORS, AREA_COLORS, ID_RE, COLOR_RE, parse, serialize, emptyDoc, ops, summary, loopsOf, loopCycle, findCard, slug, uniqueId,
    assetsOf, splitSrc, lint, matchFrames, kindForPath, auditAssets, suggestAssets, GDM_REFERENCE,
    MILESTONE_RE, LIMITS, RULES, fieldError, normalizeField,
    SCHEMA, VALUE_TYPES, descItems, titleFromId, inferKind, VAR_NAME_RE, REF_ITEM_RE, SRC_RE, parseV1, isV1, resolveText, varUses, normalizeVarValue };
});
