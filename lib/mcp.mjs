// MCP server (stdio) that lets an AI agent read and edit a game design board (a GDM text file).
// Every call re-reads the file, applies a validated change through gdm.js and writes it back atomically,
// so the browser board (gdm-board) and people editing the file by hand all stay in sync.
// Run it with `gdm-board-mcp [file.gdm]` (see bin/gdm-board-mcp.mjs and config.mjs for settings).
// No dependencies: speaks newline-delimited JSON-RPC 2.0 as the MCP stdio transport expects.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { writeAtomic } from './server.mjs';

const require = createRequire(import.meta.url);
const GDM = require('./gdm.js');
const VERSION = require('../package.json').version;
const stdoutWrite = msg => process.stdout.write(JSON.stringify(msg) + '\n');

/** Opt-in compact MCP surface (GDM_MCP_COMPACT=1 / --compact): 8 high-level tools. */
export const COMPACT_TOOLS = ['board_overview', 'list_cards', 'get_card', 'validate', 'apply_ops', 'get_markup', 'edit_markup', 'language_reference'];

/**
 * Builds the MCP request handler for one board file.
 * settings: { file, adapter } (adapter may be null: asset tools then say that no adapter is configured).
 * write(msg) sends a JSON-RPC message (default: one line on stdout).
 */
export function createMcp({ file: FILE, adapter = null, write = stdoutWrite, compact = false }) {
const scanAssets = () => {
  if (!adapter) throw new Error('No asset adapter is configured, so the board cannot see project files. Set "adapter" in gdm-board.config.json (generic, flutter or a module path).');
  return adapter.scan();
};
const assetPlaces = () => adapter ? adapter.assetDirs.map(d => d + '/').join(', ') : 'the project';
const bundleFile = () => adapter && adapter.bundleFile;

/* ---------- file helpers ---------- */
// Only a missing file reads as an empty board; other errors (permissions, a directory, …) must
// surface instead of silently looking empty and being overwritten by the next edit.
const readText = () => { try { return fs.readFileSync(FILE, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
function load() {
  const text = readText();
  const p = GDM.parse(text);
  if (p.errors.length) throw new Error(`The board file has ${p.errors.length} syntax error(s), so structured edits are blocked until it is fixed:\n` + p.errors.slice(0, 10).map(e => `  line ${e.line}: ${e.message}`).join('\n') + '\nUse get_markup + edit_markup / replace_markup to repair it.');
  return p.doc;
}
function save(doc) {
  const text = GDM.serialize(doc);
  writeAtomic(FILE, text);
  return text;
}
/** load → mutate → save, all or nothing */
function change(fn) { const doc = load(); const r = fn(doc); save(doc); return r; }

/* ---------- formatting ---------- */
const cardLine = (doc, c) => `${c.id} · ${c.title} [${c.type}, ${c.status}${c.tag ? ', ' + c.tag : ''}] in ${c.area}`;
function cardDetail(doc, c) {
  const out = doc.arrows.filter(a => a.from === c.id), inc = doc.arrows.filter(a => a.to === c.id);
  const arrow = (a, other, dir) => `  ${dir} ${other} (${a.kind}${a.label ? `, "${a.label}"` : ''}${a.loops.length ? ', loops: ' + a.loops.join(' ') : ''})`;
  return [
    cardLine(doc, c),
    c.desc && `desc:\n${bullets(c.desc)}`,
    c.notes && `notes: ${c.notes}`,
    c.ref && `ref: ${c.ref}`,
    `loops: ${GDM.loopsOf(doc, c.id).join(', ') || 'none'}`,
    `leads to (${out.length}):`, ...out.map(a => arrow(a, a.to, '→')),
    `comes from (${inc.length}):`, ...inc.map(a => arrow(a, a.from, '←')),
    `assets (${GDM.assetsOf(doc, c.id).length}):`, ...GDM.assetsOf(doc, c.id).map(a => '  ' + assetLine(a)),
  ].filter(Boolean).join('\n');
}
const assetLine = a => `${a.id} · ${a.title} [${a.kind}, ${a.status}${a.tag ? ', ' + a.tag : ''}] ${a.src || '(no file yet)'}${a.for.length ? ' → ' + a.for.join(' ') : ''}`;
function auditText(doc) {
  const inv = scanAssets(), au = GDM.auditAssets(doc, inv), sug = GDM.suggestAssets(doc, inv);
  const L = [];
  L.push(`${doc.assets.length} assets on the board; ${inv.files.length} files under ${assetPlaces()}.`);
  if (au.missing.length) L.push('', `Missing files (${au.missing.length}) — the board points at files that don't exist:`, ...au.missing.map(m => `  ${m.asset}: ${m.path}`));
  if (au.emptySprites.length) L.push('', `Sprite patterns that match no atlas frame (${au.emptySprites.length}):`, ...au.emptySprites.map(m => `  ${m.asset}: ${m.src}`));
  if (au.notBundled.length) L.push('', `Not bundled — not listed in ${bundleFile()} (${au.notBundled.length}):`, ...au.notBundled.map(p => '  ' + p));
  if (sug.length) L.push('', `Untracked — in the project but not on the board (${sug.length}); track_untracked adds them:`, ...sug.slice(0, 80).map(x => `  ${x.src} (${x.kind}, would be id ${x.id})`), ...(sug.length > 80 ? [`  …and ${sug.length - 80} more`] : []));
  if (au.unlinked.length) L.push('', `Not used by any card (${au.unlinked.length}):`, '  ' + au.unlinked.join(', '));
  if (au.toMake.length) L.push('', `Still to make (idea / planned / building: ${au.toMake.length}):`, '  ' + au.toMake.join(', '));
  if (L.length === 1) L.push('No problems: every file is tracked, exists, is bundled and is used by a card.');
  return L.join('\n');
}
function overview(doc) {
  const s = GDM.summary(doc);
  return [
    `Board: ${s.title}${doc.desc ? ' — ' + GDM.descItems(doc.desc).join('; ') : ''}`,
    `${s.counts.cards} cards, ${s.counts.arrows} arrows, ${s.counts.areas} areas, ${s.counts.loops} loops. File: ${FILE}`,
    `Status: ${Object.entries(s.status).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    '', 'Areas (id · name · cards):', ...s.areas.map(a => `  ${a.id} · ${a.name} · ${a.cards}`),
    '', 'Milestones (id · name · status · cards/assets):', ...(s.milestones.length ? s.milestones.map(m => `  ${m.id} · ${m.name} · ${m.status} · ${m.cards}/${m.assets}`) : ['  none']),
    '', 'Variables (use in texts as var(--name)):', ...(s.vars.length ? s.vars.map(v => `  ${v.name}: ${v.value} (used ${v.uses}×)`) : ['  none']),
    '', 'Loops (id · name · arrows):', ...s.loops.map(l => `  ${l.id} · ${l.name} · ${l.arrows}${l.desc ? ' — ' + GDM.descItems(l.desc).join('; ') : ''}`),
    '', `Assets: ${s.assets.total} (${Object.entries(s.assets.kinds).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})`,
    'Asset groups (id · name · assets):', ...s.assets.groups.map(g => `  ${g.id} · ${g.name} · ${g.assets}`),
    '', `Card types: ${Object.keys(GDM.TYPES).join(', ')}`,
    `Asset kinds: ${Object.keys(GDM.ASSET_KINDS).join(', ')}`,
    `Statuses: ${Object.keys(GDM.STATUSES).join(', ')}`,
    `Arrow kinds: ${Object.keys(GDM.KINDS).join(', ')}`,
  ].join('\n');
}

/* ---------- tools ---------- */
// Tools speak GDM 2 names ("milestone"); the document model calls the field "tag".
const edge = a => { if (a && typeof a === 'object' && 'milestone' in a) { const { milestone, ...r } = a; return { ...r, tag: milestone }; } return a; };
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = d => ({ type: 'string', description: d });
const enumOf = (o, d) => ({ type: 'string', enum: Object.keys(o), description: d });
// desc is a LIST of points: one feature per point (one line, max 120 chars, at most 12 points)
const descList = { type: 'array', items: { type: 'string' }, description: 'Feature points: one feature per item, one short line each (max 120 chars, max 12 items). Replaces the whole list. Tuning numbers can be var(--name).' };
const bullets = (s, ind = '  ') => GDM.descItems(s).map(x => `${ind}• ${x}`).join('\n');
const cardProps = {
  title: str('Short card title shown on the board (max 48 chars)'),
  type: enumOf(GDM.TYPES, 'What kind of thing the card is'),
  status: enumOf(GDM.STATUSES, 'Development status'),
  milestone: str('Milestone id declared with @milestone, e.g. "v0.4" (see list_milestones; empty string clears it)'),
  desc: descList,
  notes: str('Dev notes, TODOs, balancing ideas'),
  ref: str('Code references separated by commas: project-relative source files or Class.member symbols, e.g. "src/harbor/fishing.ts, Harbor.cast"'),
};
const arrowProps = { kind: enumOf(GDM.KINDS, 'Meaning of the arrow (default flow)'), label: str('Short label (max 40 chars), e.g. "costs var(--upgrade-price)"'), loops: { type: 'array', items: { type: 'string' }, description: 'Loop ids this arrow belongs to (replaces the list)' } };

const tools = [
  { name: 'board_overview', description: 'Start here. Summary of the game design board: areas, loops, counts, status mix and the allowed vocabularies.', inputSchema: S({}), run: () => overview(load()) },
  { name: 'list_cards', description: 'List cards, optionally filtered by area, status, type, milestone tag or a text query.', inputSchema: S({ area: str('Area id'), status: enumOf(GDM.STATUSES, 'Status'), type: enumOf(GDM.TYPES, 'Type'), milestone: str('Only cards tagged with this milestone id'), query: str('Case-insensitive text to find in id/title/desc/notes') }),
    run: a => { const doc = load(); const q = (a.query || '').toLowerCase();
      const cs = doc.cards.filter(c => (!a.area || c.area === a.area) && (!a.status || c.status === a.status) && (!a.type || c.type === a.type) && (!a.tag || c.tag === a.tag) && (!q || [c.id, c.title, c.desc, c.notes].some(v => (v || '').toLowerCase().includes(q))));
      return cs.length ? `${cs.length} card(s):\n` + cs.map(c => '  ' + cardLine(doc, c)).join('\n') : 'No cards match.'; } },
  { name: 'get_card', description: 'Everything about one card: fields, loops, and every arrow in and out.', inputSchema: S({ id: str('Card id') }, ['id']),
    run: a => { const doc = load(); const c = GDM.findCard(doc, a.id); if (!c) throw new Error(`No card "${a.id}"`); return cardDetail(doc, c); } },
  { name: 'add_card', description: 'Add a card to an area. The id is generated from the title unless given.', inputSchema: S({ area: str('Area id'), ...cardProps, id: str('Optional id (letters, digits, _ or -)') }, ['area', 'title']),
    run: a => change(doc => { const c = GDM.ops.addCard(doc, a); return `Added ${cardLine(doc, c)}`; }) },
  { name: 'update_card', description: 'Change a card\'s fields. Use area to move it, newId to rename its id (arrows follow).', inputSchema: S({ id: str('Card id'), ...cardProps, area: str('Move to this area id'), newId: str('Rename the id') }, ['id']),
    run: a => change(doc => { const { id, ...f } = a; const c = GDM.ops.updateCard(doc, id, f); return `Updated ${cardLine(doc, c)}`; }) },
  { name: 'delete_card', description: 'Delete a card and every arrow touching it.', inputSchema: S({ id: str('Card id') }, ['id']),
    run: a => change(doc => { const r = GDM.ops.deleteCard(doc, a.id); return `Deleted ${a.id} and ${r.removedArrows} arrow(s).`; }) },
  { name: 'connect', description: 'Draw an arrow from one card to another (updates it if it already exists).', inputSchema: S({ from: str('Source card id'), to: str('Target card id'), ...arrowProps }, ['from', 'to']),
    run: a => change(doc => { const r = GDM.ops.connect(doc, a); const x = r.arrow; return `${r.existed ? 'Updated' : 'Added'} ${x.from} -${x.kind}-> ${x.to}${x.label ? ` "${x.label}"` : ''}${x.loops.length ? ' ' + x.loops.map(l => '#' + l).join(' ') : ''}`; }) },
  { name: 'update_arrow', description: 'Change an arrow\'s kind, label or loops, or reverse its direction.', inputSchema: S({ from: str('Source card id'), to: str('Target card id'), ...arrowProps, reverse: { type: 'boolean', description: 'Flip the direction' } }, ['from', 'to']),
    run: a => change(doc => { const { from, to, ...f } = a; const x = GDM.ops.updateArrow(doc, from, to, f); return `Arrow is now ${x.from} -${x.kind}-> ${x.to}${x.label ? ` "${x.label}"` : ''}${x.loops.length ? ' ' + x.loops.map(l => '#' + l).join(' ') : ''}`; }) },
  { name: 'disconnect', description: 'Remove the arrow from one card to another.', inputSchema: S({ from: str('Source card id'), to: str('Target card id') }, ['from', 'to']),
    run: a => change(doc => { GDM.ops.disconnect(doc, a.from, a.to); return `Removed ${a.from} -> ${a.to}`; }) },
  { name: 'add_area', description: 'Add an area (a section/tab of the game, e.g. "Gacha" or "Events").', inputSchema: S({ name: str('Display name'), id: str('Optional id'), color: str('Optional #rrggbb'), desc: descList }, ['name']),
    run: a => change(doc => { const x = GDM.ops.addArea(doc, a); return `Added area ${x.id} · ${x.name}`; }) },
  { name: 'update_area', description: 'Rename, recolour, describe, re-id or reorder (position, 0-based) an area.', inputSchema: S({ id: str('Area id'), name: str('Display name'), color: str('#rrggbb'), desc: descList, newId: str('New id'), position: { type: 'integer', description: 'New 0-based position in the tab order' } }, ['id']),
    run: a => change(doc => { const { id, ...f } = a; const x = GDM.ops.updateArea(doc, id, f); return `Area ${x.id} · ${x.name} updated`; }) },
  { name: 'delete_area', description: 'Delete an area. If it still has cards, pass moveTo to move them to another area first.', inputSchema: S({ id: str('Area id'), moveTo: str('Area id that receives the cards') }, ['id']),
    run: a => change(doc => { const r = GDM.ops.deleteArea(doc, a.id, a.moveTo); return `Deleted area ${a.id}${r.movedCards ? `, moved ${r.movedCards} card(s) to ${a.moveTo}` : ''}`; }) },
  { name: 'add_loop', description: 'Create a gameplay loop (e.g. prestige, daily). Give path (card ids in order) to tag the arrows along it; missing arrows are created as flow. The path closes back to the start unless closed=false.', inputSchema: S({ name: str('Loop name'), id: str('Optional id'), color: str('#rrggbb'), desc: descList, path: { type: 'array', items: { type: 'string' }, description: 'Card ids in loop order' }, closed: { type: 'boolean', description: 'Connect the last card back to the first (default true)' } }, ['name']),
    run: a => change(doc => { const l = GDM.ops.addLoop(doc, a); const n = doc.arrows.filter(x => x.loops.includes(l.id)).length; return `Added loop ${l.id} · ${l.name} with ${n} arrow(s)`; }) },
  { name: 'update_loop', description: 'Rename/recolour/describe a loop, or give a new path to replace which arrows belong to it.', inputSchema: S({ id: str('Loop id'), name: str('Name'), color: str('#rrggbb'), desc: descList, path: { type: 'array', items: { type: 'string' }, description: 'Card ids in loop order (replaces membership)' }, closed: { type: 'boolean', description: 'Close the path (default true)' } }, ['id']),
    run: a => change(doc => { const { id, ...f } = a; const l = GDM.ops.updateLoop(doc, id, f); const n = doc.arrows.filter(x => x.loops.includes(l.id)).length; return `Loop ${l.id} · ${l.name} now has ${n} arrow(s): ${GDM.loopCycle(doc, l.id).join(' → ')}`; }) },
  { name: 'delete_loop', description: 'Delete a loop (arrows stay, they just leave the loop).', inputSchema: S({ id: str('Loop id') }, ['id']),
    run: a => change(doc => { GDM.ops.deleteLoop(doc, a.id); return `Deleted loop ${a.id}`; }) },
  { name: 'apply_ops', description: 'Apply several edits in one go, all-or-nothing. Each op is {op, args} where op is one of: add_card, update_card, delete_card, connect, update_arrow, disconnect, add_area, update_area, delete_area, add_loop, update_loop, delete_loop, add_asset, update_asset, delete_asset, link_assets, add_asset_group, update_asset_group, delete_asset_group, add_milestone, update_milestone, delete_milestone, set_var, rename_var, delete_var — args as for that tool.', inputSchema: S({ ops: { type: 'array', items: { type: 'object', properties: { op: { type: 'string' }, args: { type: 'object' } }, required: ['op'] } } }, ['ops']),
    run: a => change(doc => a.ops.map((o, i) => {
      const t = BATCHABLE[o.op]; if (!t) throw new Error(`ops[${i}]: unknown op "${o.op}"`);
      try { return `${i + 1}. ${t(doc, edge(o.args || {}))}`; } catch (e) { throw new Error(`ops[${i}] (${o.op}) failed, nothing was saved: ${e.message}`); }
    }).join('\n')) },
  { name: 'list_assets', description: 'List game assets (sprites, images, sounds, music, fonts, data), filtered by group, kind, status, the card that uses them, or a text query.', inputSchema: S({ group: str('Asset group id'), kind: enumOf(GDM.ASSET_KINDS, 'Kind'), status: enumOf(GDM.STATUSES, 'Status'), card: str('Only assets used by this card id'), milestone: str('Only assets tagged with this milestone id'), query: str('Text in id/title/src/notes') }),
    run: a => { const doc = load(); const q = (a.query || '').toLowerCase();
      const list = doc.assets.filter(x => (!a.group || x.group === a.group) && (!a.kind || x.kind === a.kind) && (!a.status || x.status === a.status) && (!a.card || x.for.includes(a.card)) && (!a.tag || x.tag === a.tag) && (!q || [x.id, x.title, x.src, x.desc, x.notes].some(v => (v || '').toLowerCase().includes(q))));
      return list.length ? `${list.length} asset(s):\n` + list.map(x => '  ' + assetLine(x)).join('\n') : 'No assets match.'; } },
  { name: 'get_asset', description: 'Everything about one asset, including whether its file exists and which cards use it.', inputSchema: S({ id: str('Asset id') }, ['id']),
    run: a => { const doc = load(); const x = doc.assets.find(v => v.id === a.id); if (!x) throw new Error(`No asset "${a.id}"`);
      const inv = adapter ? scanAssets() : null, au = inv ? GDM.auditAssets(doc, inv) : { notBundled: [] }, { path: p, frames } = GDM.splitSrc(x.src), file = inv && inv.files.find(f => f.path === p), at = inv && inv.atlases[p];
      return [assetLine(x), `group: ${x.group}`, x.desc && `desc:\n${bullets(x.desc)}`, x.notes && `notes: ${x.notes}`,
        x.src ? (inv ? (file ? `file: ${p} (${file.size} bytes)${at ? `, atlas frames: ${GDM.matchFrames(frames, Object.keys(at.frames)).join(' ')}` : ''}` : `file: ${p} — NOT FOUND`) : `file: ${p} (existence not checked: no asset adapter configured)`) : 'file: none yet (still to be made)',
        au.notBundled.includes(p) ? `warning: not listed in ${bundleFile()}, so the game will not bundle it` : '',
        `used by: ${x.for.map(id => `${id} (${GDM.findCard(doc, id)?.title || '?'})`).join(', ') || 'no card yet'}`].filter(Boolean).join('\n'); } },
  { name: 'add_asset', description: 'Add an asset to a group. Give src for an existing project file (e.g. assets/…) or atlas frames (assets/pixel/cats.png#mochi_*); omit src to plan an asset that still needs making (status planned). for = card ids that use it.', inputSchema: S({ group: str('Asset group id'), title: str('Title'), kind: enumOf(GDM.ASSET_KINDS, 'Kind (guessed from the file extension when omitted)'), src: str('Project-relative path, or sheet.png#frames'), status: enumOf(GDM.STATUSES, 'Status (default shipped with src, planned without)'), milestone: str('Milestone id declared with @milestone, e.g. "v0.4" (see list_milestones; empty string clears it)'), desc: descList, notes: str('Art notes, sizes, TODOs'), for: { type: 'array', items: { type: 'string' }, description: 'Card ids that use it' }, id: str('Optional id') }, ['group', 'title']),
    run: a => change(doc => `Added ${assetLine(GDM.ops.addAsset(doc, a))}`) },
  { name: 'update_asset', description: 'Change an asset. "for" replaces the list of cards using it (use link_assets to add/remove one). newId renames it.', inputSchema: S({ id: str('Asset id'), title: str('Title'), kind: enumOf(GDM.ASSET_KINDS, 'Kind'), src: str('File / frames ("" clears it)'), status: enumOf(GDM.STATUSES, 'Status'), milestone: str('Milestone id declared with @milestone, e.g. "v0.4" (see list_milestones; empty string clears it)'), desc: descList, notes: str('Notes'), group: str('Move to group id'), for: { type: 'array', items: { type: 'string' }, description: 'Card ids (replaces)' }, newId: str('New id') }, ['id']),
    run: a => change(doc => { const { id, ...f } = a; return `Updated ${assetLine(GDM.ops.updateAsset(doc, id, f))}`; }) },
  { name: 'delete_asset', description: 'Remove an asset from the board. The file on disk is NOT deleted.', inputSchema: S({ id: str('Asset id') }, ['id']),
    run: a => change(doc => { GDM.ops.deleteAsset(doc, a.id); return `Removed asset ${a.id} from the board (file left in place).`; }) },
  { name: 'link_assets', description: 'Mark assets as used by a card (or remove=true to unlink).', inputSchema: S({ card: str('Card id'), assets: { type: 'array', items: { type: 'string' }, description: 'Asset ids' }, remove: { type: 'boolean', description: 'Unlink instead' } }, ['card', 'assets']),
    run: a => change(doc => { GDM.ops.linkAssets(doc, a.card, a.assets, !!a.remove); return `${a.remove ? 'Unlinked' : 'Linked'} ${a.assets.join(', ')} ${a.remove ? 'from' : 'to'} ${a.card}. Card now has ${GDM.assetsOf(doc, a.card).length} asset(s).`; }) },
  { name: 'add_asset_group', description: 'Add an asset group (e.g. "Event sprites", "Voice lines").', inputSchema: S({ name: str('Name'), id: str('Optional id'), color: str('#rrggbb'), desc: descList }, ['name']),
    run: a => change(doc => { const g = GDM.ops.addAssetGroup(doc, a); return `Added asset group ${g.id} · ${g.name}`; }) },
  { name: 'update_asset_group', description: 'Rename, recolour, describe, re-id or reorder an asset group.', inputSchema: S({ id: str('Group id'), name: str('Name'), color: str('#rrggbb'), desc: descList, newId: str('New id'), position: { type: 'integer', description: '0-based position' } }, ['id']),
    run: a => change(doc => { const { id, ...f } = a; const g = GDM.ops.updateAssetGroup(doc, id, f); return `Asset group ${g.id} · ${g.name} updated`; }) },
  { name: 'delete_asset_group', description: 'Delete an asset group; pass moveTo if it still has assets.', inputSchema: S({ id: str('Group id'), moveTo: str('Group that receives its assets') }, ['id']),
    run: a => change(doc => { const r = GDM.ops.deleteAssetGroup(doc, a.id, a.moveTo); return `Deleted asset group ${a.id}${r.movedAssets ? `, moved ${r.movedAssets} asset(s) to ${a.moveTo}` : ''}`; }) },
  { name: 'audit_assets', description: 'Compare the board with the real project: missing files, untracked files/sprites, assets the build does not bundle (when the adapter knows, e.g. pubspec.yaml for Flutter), assets no card uses, and assets still to make.', inputSchema: S({}), run: () => auditText(load()) },
  { name: 'track_untracked', description: 'Add every untracked project file / atlas sprite (or only those whose path contains "match") to the board, placed in the group that already holds their siblings (or a new group named after the folder).', inputSchema: S({ match: str('Only paths containing this text'), group: str('Put them all in this group id instead') }),
    run: a => change(doc => {
      const sug = GDM.suggestAssets(doc, scanAssets()).filter(x => !a.match || x.src.includes(a.match));
      if (!sug.length) return 'Nothing untracked.';
      const dir = p => { const s = GDM.splitSrc(p).path, i = s.lastIndexOf('/'); return i < 0 ? '' : s.slice(0, i); };
      for (const x of sug) {
        let g = a.group;
        if (!g) g = (x.src.includes('#') && doc.assets.find(v => GDM.splitSrc(v.src).path === GDM.splitSrc(x.src).path)?.group) || doc.assets.find(v => v.src && !v.src.includes('#') && dir(v.src) === dir(x.src))?.group;
        if (!g) { const name = x.folder.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); g = (doc.assetGroups.find(v => v.name === name) || GDM.ops.addAssetGroup(doc, { name })).id; }
        GDM.ops.addAsset(doc, { group: g, id: x.id, kind: x.kind, title: x.title, src: x.src, status: 'shipped' });
      }
      return `Tracked ${sug.length} asset(s):\n` + sug.map(x => `  ${x.id} ← ${x.src}`).join('\n') + '\nLink them to cards with link_assets.';
    }) },
  { name: 'list_milestones', description: 'Milestones (releases) with how many cards and assets each holds. Cards/assets may only use declared milestone ids.', inputSchema: S({}),
    run: () => { const s = GDM.summary(load()); return s.milestones.length ? s.milestones.map(m => `${m.id} · ${m.name} [${m.status}] — ${m.cards} cards, ${m.assets} assets`).join('\n') : 'No milestones yet. add_milestone creates one.'; } },
  { name: 'add_milestone', description: 'Declare a milestone (release). Ids are lowercase without spaces: v0.5, beta-2, backlog.', inputSchema: S({ id: str('Lowercase id, e.g. v0.5'), name: str('Name (max 40 chars)'), status: enumOf(GDM.STATUSES, 'Status of the milestone'), desc: descList, position: { type: 'integer', description: 'Optional 0-based position' } }, ['id', 'name']),
    run: a => change(doc => BATCHABLE.add_milestone(doc, a)) },
  { name: 'update_milestone', description: 'Rename, re-status, describe or reorder a milestone. newId renames its id on every card and asset.', inputSchema: S({ id: str('Milestone id'), name: str('Name'), status: enumOf(GDM.STATUSES, 'Status'), desc: descList, newId: str('New id'), position: { type: 'integer', description: '0-based position' } }, ['id']),
    run: a => change(doc => BATCHABLE.update_milestone(doc, a)) },
  { name: 'delete_milestone', description: 'Delete a milestone. Its cards/assets move to moveTo, or lose the milestone.', inputSchema: S({ id: str('Milestone id'), moveTo: str('Milestone that receives them') }, ['id']),
    run: a => change(doc => BATCHABLE.delete_milestone(doc, a)) },
  { name: 'list_vars', description: 'Variables (CSS-style custom properties in :root): tuning numbers and names used inside texts as var(--name), with how often each is used.', inputSchema: S({}),
    run: () => { const doc = load(); return (doc.vars || []).length ? doc.vars.map(v => `${v.name}: ${v.value}  (${v.type}, used ${GDM.varUses(doc, v.name)}×)`).join('\n') : 'No variables yet. set_var creates one.'; } },
  { name: 'set_var', description: 'Create or change a variable. Value: a number with optional unit (500 coins, 30s, 1.5x, 15%), a #color, or text. Every text using var(--name) shows the new value.', inputSchema: S({ name: str('Name like --coffee-price'), value: str('Value, e.g. "500 coins"') }, ['name', 'value']),
    run: a => change(doc => BATCHABLE.set_var(doc, a)) },
  { name: 'rename_var', description: 'Rename a variable and every var(--old) reference to it.', inputSchema: S({ name: str('Current name'), newName: str('New name') }, ['name', 'newName']),
    run: a => change(doc => BATCHABLE.rename_var(doc, a)) },
  { name: 'delete_var', description: 'Delete a variable; texts that used it get its value written in place.', inputSchema: S({ name: str('Name') }, ['name']),
    run: a => change(doc => BATCHABLE.delete_var(doc, a)) },
  { name: 'get_markup', description: 'The whole board as GDM text (the file contents). Good for reviewing everything at once.', inputSchema: S({}), run: () => readText() || '(empty file)' },
  { name: 'edit_markup', description: 'Replace one exact snippet of the GDM text with another (must occur exactly once). The result must parse without errors or nothing is saved. Comments are kept: each stays attached to the rule or declaration after it.', inputSchema: S({ old_text: str('Exact text to find'), new_text: str('Replacement') }, ['old_text', 'new_text']),
    run: a => { if (!a.old_text) throw new Error('old_text must not be empty'); const t = readText(); const n = t.split(a.old_text).length - 1;
      if (n !== 1) throw new Error(n ? `old_text occurs ${n} times; include more context` : 'old_text not found (call get_markup to see the current text)');
      return writeMarkup(t.replace(a.old_text, () => a.new_text)); } },
  { name: 'replace_markup', description: 'Replace the whole board with new GDM text. Must parse without errors or nothing is saved.', inputSchema: S({ text: str('Complete GDM document') }, ['text']), run: a => writeMarkup(a.text) },
  { name: 'validate', description: 'Check GDM text (or the current file when text is omitted): syntax errors and warnings with line numbers, plus design-lint warnings (dead-end currencies, orphan cards, empty loops).', inputSchema: S({ text: str('GDM text to check (optional)') }),
    run: a => { const p = GDM.parse(a.text ?? readText()); const lines = [...p.errors.map(e => `error line ${e.line}: ${e.message}`), ...p.warnings.map(e => `warning line ${e.line}: ${e.message}`),
        ...(p.errors.length ? [] : GDM.lint(p.doc).map(w => `lint: ${w.message}`))];
      const head = p.errors.length ? [] : [`Valid: ${p.doc.cards.length} cards, ${p.doc.arrows.length} arrows, ${p.doc.areas.length} areas, ${p.doc.loops.length} loops.`];
      return [...head, ...lines].join('\n') || 'Valid.'; } },
  { name: 'language_reference', description: 'The GDM (Game Design Markup) syntax reference.', inputSchema: S({}), run: () => GDM.GDM_REFERENCE },
];
function writeMarkup(text) {
  const p = GDM.parse(text);
  if (p.errors.length) throw new Error('Not saved. Fix these first:\n' + p.errors.slice(0, 15).map(e => `  line ${e.line}: ${e.message}`).join('\n'));
  save(p.doc);
  return `Saved: ${p.doc.cards.length} cards, ${p.doc.arrows.length} arrows, ${p.doc.areas.length} areas, ${p.doc.loops.length} loops.${p.warnings.length ? '\nWarnings:\n' + p.warnings.map(w => `  line ${w.line}: ${w.message}`).join('\n') : ''}`;
}
// in-memory versions of the editing tools, used by apply_ops so a batch is saved once
const BATCHABLE = {
  add_card: (d, a) => `Added ${cardLine(d, GDM.ops.addCard(d, a))}`,
  update_card: (d, { id, ...f }) => `Updated ${cardLine(d, GDM.ops.updateCard(d, id, f))}`,
  delete_card: (d, a) => (GDM.ops.deleteCard(d, a.id), `Deleted ${a.id}`),
  connect: (d, a) => { const r = GDM.ops.connect(d, a); return `${r.existed ? 'Updated' : 'Added'} ${a.from} -> ${a.to}`; },
  update_arrow: (d, { from, to, ...f }) => { const x = GDM.ops.updateArrow(d, from, to, f); return `Updated ${x.from} -> ${x.to}`; },
  disconnect: (d, a) => (GDM.ops.disconnect(d, a.from, a.to), `Removed ${a.from} -> ${a.to}`),
  add_area: (d, a) => `Added area ${GDM.ops.addArea(d, a).id}`,
  update_area: (d, { id, ...f }) => `Updated area ${GDM.ops.updateArea(d, id, f).id}`,
  delete_area: (d, a) => (GDM.ops.deleteArea(d, a.id, a.moveTo), `Deleted area ${a.id}`),
  add_loop: (d, a) => `Added loop ${GDM.ops.addLoop(d, a).id}`,
  update_loop: (d, { id, ...f }) => `Updated loop ${GDM.ops.updateLoop(d, id, f).id}`,
  delete_loop: (d, a) => (GDM.ops.deleteLoop(d, a.id), `Deleted loop ${a.id}`),
  add_asset: (d, a) => `Added asset ${GDM.ops.addAsset(d, a).id}`,
  update_asset: (d, { id, ...f }) => `Updated asset ${GDM.ops.updateAsset(d, id, f).id}`,
  delete_asset: (d, a) => (GDM.ops.deleteAsset(d, a.id), `Removed asset ${a.id}`),
  link_assets: (d, a) => (GDM.ops.linkAssets(d, a.card, a.assets, !!a.remove), `${a.remove ? 'Unlinked' : 'Linked'} ${a.assets.join(', ')} ${a.remove ? 'from' : 'to'} ${a.card}`),
  add_asset_group: (d, a) => `Added asset group ${GDM.ops.addAssetGroup(d, a).id}`,
  update_asset_group: (d, { id, ...f }) => `Updated asset group ${GDM.ops.updateAssetGroup(d, id, f).id}`,
  delete_asset_group: (d, a) => (GDM.ops.deleteAssetGroup(d, a.id, a.moveTo), `Deleted asset group ${a.id}`),
  add_milestone: (d, a) => { const m = GDM.ops.addMilestone(d, a); return `Added milestone ${m.id} · ${m.name} [${m.status}]`; },
  update_milestone: (d, { id, ...f }) => { const m = GDM.ops.updateMilestone(d, id, f); return `Updated milestone ${m.id} · ${m.name} [${m.status}]`; },
  delete_milestone: (d, a) => `Deleted milestone ${a.id} (${GDM.ops.deleteMilestone(d, a.id, a.moveTo).retagged} item(s) ${a.moveTo ? 'moved to ' + a.moveTo : 'untagged'})`,
  set_var: (d, a) => { const v = GDM.ops.setVar(d, a.name, a.value); return `${v.name}: ${v.value} (${v.type}, used ${v.uses}×)`; },
  rename_var: (d, a) => { const r = GDM.ops.renameVar(d, a.name, a.newName); return `Renamed to ${r.name}; ${r.updated} reference(s) updated`; },
  delete_var: (d, a) => `Deleted ${a.name}; its value was written into ${GDM.ops.deleteVar(d, a.name).inlined} text(s)`,
};

/* MCP tool annotations: let clients auto-approve reads and gate destructive edits.
   Everything here is local (the board file and the project folder), so openWorldHint is false. */
const READ_ONLY = new Set(['board_overview', 'list_cards', 'get_card', 'list_assets', 'get_asset', 'audit_assets', 'list_milestones', 'list_vars', 'get_markup', 'validate', 'language_reference']);
const DESTRUCTIVE = new Set(['delete_card', 'disconnect', 'delete_area', 'delete_loop', 'apply_ops', 'delete_asset', 'delete_asset_group', 'delete_milestone', 'delete_var', 'edit_markup', 'replace_markup']);
const IDEMPOTENT = new Set(['update_card', 'connect', 'update_arrow', 'update_area', 'update_loop', 'update_asset', 'link_assets', 'update_asset_group', 'track_untracked', 'update_milestone', 'set_var', 'replace_markup']);
for (const t of tools) t.annotations = { readOnlyHint: READ_ONLY.has(t.name), destructiveHint: DESTRUCTIVE.has(t.name), idempotentHint: READ_ONLY.has(t.name) || IDEMPOTENT.has(t.name), openWorldHint: false };

/* Opt-in compact surface (GDM_MCP_COMPACT=1 / --compact): fewer schemas in the agent's
   context, same handlers. Default stays the full tool set. */
const activeTools = compact ? tools.filter(t => COMPACT_TOOLS.includes(t.name)) : tools;

const INSTRUCTIONS = `This server edits the game design board for the project (a GDM text file: ${path.relative(process.cwd(), FILE) || FILE}).
The board is a graph: areas (sections/tabs) hold cards (screens, actions, systems, currencies, rewards, progress, social, money, notes); arrows connect cards (kinds: flow, gain, spend, unlock, boost, reset); loops are named cycles made of tagged arrows (e.g. the prestige loop).
Workflow: call board_overview first, then list_cards / get_card to look around. Use the structured tools (add_card, connect, update_loop …) for edits; use apply_ops for several edits at once; use get_markup/edit_markup for bulk text changes. Every change is validated and saved immediately, and a browser board opened with gdm-board updates live.
Assets (sprites, images, sounds, music, fonts, data under ${assetPlaces()}) live in asset groups; each asset has a src (file, or atlas sheet#frames) and a "for" list of the cards that use it. Use audit_assets to compare the board with the real files${bundleFile() ? ' and ' + bundleFile() : ''}, track_untracked to add new files, and add_asset without src to plan art or audio that still needs making.
Plan new features and assets with status "idea" or "planned" and a declared milestone (list_milestones; add_milestone first if needed); move them to "building" and "shipped" as work progresses. Removing an asset from the board never deletes its file.
The file format is GDM 2, a CSS-style language: typed selectors (area#harbor { action#fish { title: "…"; status: shipped; } }), "property: value;" declarations checked against a typed schema, @milestone / @loop / @arrows at-rules, url("path/file.ext") for files, and :root { --name: value; } variables. Values are strict: unknown properties, wrong value types, undeclared milestones or variables are rejected. Keep it light: only id and area are needed for a card (the title defaults from the id); labels are optional; arrow kinds are inferred when omitted (into a currency = gain, out of one = spend); loops are declared once as paths. Write desc as a list of short points, one feature per point. Variables are optional: use set_var only for tuning numbers that appear in several places. Call language_reference for the full schema.`;

/* ---------- JSON-RPC ---------- */
const reply = (id, result) => write({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => write({ jsonrpc: '2.0', id, error: { code, message } });

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
/** Minimal runtime check against a tool's inputSchema, so typos and missing fields fail loudly. */
function validateArgs(tool, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error(`Arguments for ${tool.name} must be an object`);
  const props = tool.inputSchema.properties || {};
  for (const k of tool.inputSchema.required || []) if (args[k] === undefined) throw new Error(`Missing required argument "${k}" for ${tool.name}`);
  for (const [k, v] of Object.entries(args)) {
    const sch = props[k];
    if (!sch) throw new Error(`Unknown argument "${k}" for ${tool.name} (allowed: ${Object.keys(props).join(', ') || 'none'})`);
    const ok = sch.type === 'string' ? typeof v === 'string'
      : sch.type === 'integer' ? Number.isInteger(v)
      : sch.type === 'boolean' ? typeof v === 'boolean'
      : sch.type === 'array' ? Array.isArray(v)
      : sch.type === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
      : true;
    if (!ok) throw new Error(`Argument "${k}" for ${tool.name} must be ${sch.type}`);
    if (sch.enum && !sch.enum.includes(v)) throw new Error(`Argument "${k}" for ${tool.name} must be one of: ${sch.enum.join(', ')}`);
  }
}

function handle(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params) ? msg.params : {};
  const isRequest = id !== undefined && id !== null;
  if (!isRequest) return; // notifications are never answered
  switch (method) {
    case 'initialize':
      return reply(id, { protocolVersion: SUPPORTED_PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED_PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'gdm-board', version: VERSION }, instructions: INSTRUCTIONS });
    case 'ping': return reply(id, {});
    case 'tools/list': return reply(id, { tools: activeTools.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
    case 'tools/call': {
      const t = activeTools.find(x => x.name === params.name);
      if (!t) return fail(id, -32602, `Unknown tool: ${params.name}`);
      try { validateArgs(t, params.arguments ?? {}); return reply(id, { content: [{ type: 'text', text: String(t.run(edge(params.arguments || {}))) }] }); }
      catch (e) { return reply(id, { content: [{ type: 'text', text: e.message }], isError: true }); }
    }
    case 'resources/list': return reply(id, { resources: [] });
    case 'prompts/list': return reply(id, { prompts: [] });
    default: fail(id, -32601, `Method not found: ${method}`);
  }
}

return { handle, tools: activeTools, instructions: INSTRUCTIONS };
}

/** Serves MCP over stdin/stdout until stdin closes. */
export function runStdio(settings) {
const { handle } = createMcp(settings);
const fail = (id, code, message) => stdoutWrite({ jsonrpc: '2.0', id, error: { code, message } });
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { fail(null, -32700, 'Parse error'); continue; }
    try { Array.isArray(msg) ? msg.forEach(handle) : handle(msg); } catch (e) { if (msg && msg.id != null) fail(msg.id, -32603, e.message); }
  }
});
process.stdout.on('error', e => { if (e.code === 'EPIPE') process.exit(0); });
process.stdin.on('end', () => {
  const line = buf.trim(); // a final message without a trailing newline still counts
  if (line) { try { const msg = JSON.parse(line); Array.isArray(msg) ? msg.forEach(handle) : handle(msg); } catch { fail(null, -32700, 'Parse error'); } }
  process.exit(0);
});
}
