<div align="center">

# GDM Board

**Machine-checkable game design, in git.**

Your game's design as a graph in one plain-text `.gdm` file — areas, feature cards, core loops, milestones and assets —<br>
with a **design lint** that catches dead-end currencies, orphan cards and empty loops, and **validated edits by you or an AI agent** (desktop app, live browser board, text editor, or MCP). No account, no cloud, no telemetry.

Markdown can describe your core loop; it cannot check it. GDM Board can: the design is a typed graph, so a currency nobody spends is a lint warning in your PR, not a surprise in playtesting.

[![Release](https://img.shields.io/github/v/release/KinsonLai/gdm-board?label=release)](https://github.com/KinsonLai/gdm-board/releases/latest)
[![Tests](https://github.com/KinsonLai/gdm-board/actions/workflows/test.yml/badge.svg)](https://github.com/KinsonLai/gdm-board/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18.17-339933)](https://nodejs.org)
[![MCP server](https://img.shields.io/badge/MCP-server-555)](#ai-agents-mcp)

[Download](https://github.com/KinsonLai/gdm-board/releases/latest) · [Guide](docs/guide.md) · [Language reference](docs/GDM.md) · [Example](examples/lighthouse) · [Changelog](CHANGELOG.md)

<img src="docs/images/demo.gif" alt="Scripted replay (simulation): an agent-style edit adds a currency with no sink, design lint flags the dead-end currency, then a sink is added and lint clears" width="100%">
<img src="docs/images/hero.jpg" alt="GDM Board desktop app: the explorer, editor tabs and the core loop of the Tiny Lighthouse example drawn as a cycle" width="100%">

</div>

## Why

Game design documents drift. A wiki page says one thing, the spreadsheet another, the code a third. GDM Board keeps the design as a graph in a text file that lives in your repository next to the code:

- **Lint the design, not just the code.** A currency that is earned but never spent (or spent but never earned), a card nothing connects to, an empty loop, a shipped card with no description — design lint flags them in the playground, in CI, and to your AI agent the moment it creates one.
- **See the game as a system.** Every feature is a card, and arrows show what it gains, spends, unlocks or resets. Loops, the cycles a player repeats, are drawn as cycles.
- **Review it like code.** The `.gdm` file is short and stable, so a pull request shows exactly which feature changed. Your comments survive every save.
- **Let an agent edit it — safely.** AI agents edit the same file over MCP through the same validation as the board: an edit that breaks the graph is rejected, not saved. The desktop app, browser board and your text editor all stay in sync, and every open view updates live.
- **Know what ships, and what exists.** Statuses, milestones and a kanban roadmap show what is built and what is still an idea. Godot, Unity and Flutter adapters check the board against your real project files and flag missing, untracked or unused assets.

## Try it in 60 seconds

No install and no account — clone and open the example board in your browser (Node.js 18.17+):

```sh
git clone https://github.com/KinsonLai/gdm-board.git
cd gdm-board
node bin/gdm-board.mjs examples/lighthouse/game-design.gdm --open
```

Drag a card's ● handle onto another card to connect them, press <kbd>N</kbd> to add a card, and watch `examples/lighthouse/game-design.gdm` change as plain text. The [guide](docs/guide.md) builds your own board in about ten minutes.

Prefer zero setup? Open [`playground/index.html`](playground/index.html) from the clone: edit `.gdm` text on the left, see loops, areas, milestones and design-lint warnings update live on the right, and start from a cozy-idle, roguelike-deckbuilder or metroidvania template. **Copy share link** puts the whole board in the URL — nothing is uploaded, and whoever opens it gets an editable copy. (The playground is not hosted yet; it runs from the clone today. **Copy view-only link** shares a read-only board with a fork-to-edit button, and the page carries Open Graph tags for link previews once hosted — see [Sharing and CI](#sharing-and-ci). Try **Replay an agent edit (simulation)** to watch design lint catch a dead-end currency.)

Starting your own game? One command sets up the board, config and AI-agent wiring, detecting Godot, Unity, Flutter or a generic project:

```sh
node /path/to/gdm-board/bin/gdm-board.mjs init   # in your game folder; becomes `npx gdm-board init` once published
```

## Why not Markdown + Mermaid?

**Because a Mermaid diagram is a picture of your design, while a `.gdm` file is the design itself** — typed cards, arrows and loops that a linter can check, an agent can edit through validation, and an adapter can cross-check against your Godot/Unity/Flutter project files. Markdown + Mermaid gives you none of those checks; it gives you prose and a drawing that can silently disagree with both each other and the game.

| | GDM Board | Markdown + Mermaid | Notion / Miro | Machinations |
| --- | --- | --- | --- | --- |
| Lives in your repo as plain text, diffs in PRs | ✅ one `.gdm` file | ✅ | ❌ cloud workspace | ❌ cloud workspace |
| Game semantics built in (loops, currencies, statuses, milestones, assets) | ✅ | ❌ generic diagrams | ❌ generic docs / whiteboard | ✅ economy model |
| Design lint (dead-end currency, orphan cards, empty loops) | ✅ | ❌ | ❌ | ⚠️ simulation diagnostics, not a check of a design file in git |
| Economy simulation | ❌ **not simulated** — structure is checked, numbers are not run | ❌ | ❌ | ✅ this is what it is for |
| AI agent edits it through validation (MCP) | ✅ invalid edits are rejected | ⚠️ raw text, nothing validates the graph | ⚠️ via APIs/connectors, no graph validation | ❌ |
| Visual graph you can drag and edit | ✅ desktop + browser board | ❌ text only | ⚠️ Miro yes, Notion mostly prose | ✅ |
| Cross-checks against engine project files | ✅ Godot / Unity / Flutter adapters | ❌ | ❌ | ❌ |
| Works offline, no account | ✅ | ✅ | ❌ | ❌ |

Use Machinations when you need to *simulate* an economy over time — GDM Board deliberately does not do that. Use Notion or Miro for freeform prose and brainstorming. GDM Board is the map of your game — what exists, how it connects, and what ships next — kept where your code already is, in a form machines can check.

### When not to use it

- **You need economy simulation or balancing numbers run over time.** That is Machinations' job; lint only checks that the graph holds together (a currency has both a source and a sink), not that the amounts feel right.
- **Your design is mostly long-form prose** — lore, narrative, detailed level walkthroughs. Keep that in Markdown or a wiki; `.gdm` cards hold short feature points, not essays. The two sit happily side by side in the same repo.
- **You want real-time multi-cursor collaboration.** Boards are shared through git like code, not edited simultaneously in a cloud canvas.
- **Your game has no meaningful system structure yet** — a single mechanic with nothing to connect. A text file is enough until loops, currencies or milestones appear; the board earns its keep when the graph does.

## Features

<table>
<tr>
<td width="50%"><img src="docs/images/area.jpg" alt="An area laid out automatically with the card inspector open"><br><b>Areas, laid out for you.</b> One tab per part of the game. Cards from other areas show as small ↗ links, so each view stays readable.</td>
<td width="50%"><img src="docs/images/overview.jpg" alt="Overview with one box per area and arrows counting the links between them"><br><b>Overview.</b> One box per area, with build progress and the number of links between areas.</td>
</tr>
<tr>
<td><img src="docs/images/mindmap.jpg" alt="Mind map of the board, its areas and cards"><br><b>Mind map.</b> Board, areas and cards as a tree.</td>
<td><img src="docs/images/everything.jpg" alt="Every card grouped into area frames"><br><b>Everything.</b> The whole game on one canvas, grouped by area.</td>
</tr>
<tr>
<td><img src="docs/images/assets.jpg" alt="Asset gallery with pixel-art sprites, sounds and the asset inspector"><br><b>Assets.</b> Thumbnails, sound previews and sprite atlases, linked to the cards that use them, with checks for missing and untracked files.</td>
<td><img src="docs/images/roadmap.jpg" alt="Kanban roadmap with idea, planned, in progress, shipped and cut columns"><br><b>Roadmap.</b> A kanban by status, for features or for assets.</td>
</tr>
<tr>
<td><img src="docs/images/markup.jpg" alt="The markup editor with the language reference beside it"><br><b>Markup.</b> The file as text, with errors listed by line and "Did you mean …?" hints. Broken text is never saved.</td>
<td><img src="docs/images/dark.jpg" alt="The Lighthouse area in the dark theme with a card selected"><br><b>Light and dark.</b> Follows your system theme, or pick one in View > Theme.</td>
</tr>
</table>

## The file

GDM (Game Design Markup) looks like CSS. This is a complete board:

```css
@board "Tiny Lighthouse";
@milestone v0.1 "First night" shipped;

area#harbor "Harbor" shipped @v0.1 {
  action#fish "Catch fish" { desc: "Tap the water to cast", "Bigger fish bite at night"; }
  currency#coins;
  action#buy_oil "Buy lamp oil";
}

area#tower "Lighthouse" {
  system#lamp "The lamp" shipped;
  system#storm "Storm nights" idea;   // cards write only what differs from their area
}

@loop core "Keep the light on" { path: fish -> coins -> buy_oil -> lamp -> fish; }

@arrows { storm -reset-> lamp "drains oil"; }
```

Titles default from ids, cards inherit status and milestone from their area, and the loop creates its own arrows with inferred kinds (`fish -gain-> coins -spend-> buy_oil`). The full example is in [`examples/lighthouse`](examples/lighthouse/game-design.gdm).

## Get started

### Desktop app

Download the installer or the portable `.exe` from the [latest release](https://github.com/KinsonLai/gdm-board/releases/latest). Then open your project folder (**File > Open Folder**) and create a board (**File > New Board**).

To run it from source on Windows, macOS or Linux:

```sh
git clone https://github.com/KinsonLai/gdm-board.git
cd gdm-board
npm install
npm run desktop
```

It works like a code editor:

- **Explorer.** Browse the folder, and right-click to create a board, file or folder, rename (<kbd>F2</kbd>), delete to the Recycle Bin or Trash, or reveal a file. The **Boards** view lists every `.gdm` file.
- **Tabs.** `.gdm` files open as boards, other text files in a plain editor, images as previews. <kbd>Ctrl</kbd>+<kbd>P</kbd> goes to any file by name.
- **Saving.** <kbd>Ctrl</kbd>+<kbd>S</kbd>, Save As, Save All, and optional Auto Save. A dot marks unsaved tabs, and the app asks before closing them.
- **Edits from elsewhere.** A file changed on disk (by git, another editor or an agent) reloads in its tab. If you have unsaved edits, you choose.
- **Zoom.** <kbd>Ctrl</kbd>+<kbd>=</kbd> and <kbd>Ctrl</kbd>+<kbd>-</kbd> scale the whole window, and the level is remembered.

The app reopens your last folder and tabs. The window can only read and write inside the open folder and files you picked in a dialog.

### Browser board

With [Node.js](https://nodejs.org) 18.17 or newer, from a clone of this repo, in your project folder:

```sh
node /path/to/gdm-board/bin/gdm-board.mjs --open
```

This opens the board at http://localhost:18960/ and creates a starter `game-design.gdm` if there is none. Pass a path to use another file: `node /path/to/gdm-board/bin/gdm-board.mjs design/plan.gdm`.

> The package is not on npm yet, so `npx gdm-board` does not work today. Publishing it is the next release step; until then the clone commands above are the supported path.

### Next steps

The **[guide](docs/guide.md)** builds a small game's board step by step: areas, cards, arrows, a core loop, milestones and assets, in about ten minutes.

## Using the board

| Tab | What it is for |
| --- | --- |
| **Overview** | One box per area, with lines counting the arrows between areas |
| **Mind map** | Board → areas → cards as a tree |
| **Everything** | Every card, grouped into area frames |
| **Area tabs** | One area at a time, laid out automatically |
| **Loop** | One loop drawn as a cycle |
| **Assets** | Every asset with previews, and problems such as missing, untracked or unbundled files |
| **Roadmap** | A kanban by status, for cards or for assets |
| **Markup** | The file as text, with errors listed by line |

Drag a card's ● handle onto another card to connect them, or onto empty space to create a connected card. <kbd>N</kbd> adds a card, <kbd>Ctrl</kbd>+<kbd>K</kbd> finds anything, <kbd>[</kbd> and <kbd>]</kbd> switch views, and <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.

Saving is safe with other editors: writes are atomic, a save based on an older version of the file is refused (the board reloads the newer file instead of overwriting it), and markup with errors is never written.

## AI agents (MCP)

`gdm-board-mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server over stdio with about 40 tools: read the board, add and update cards, connect them, define loops and milestones, manage variables and assets, audit assets against the project, batch edits all-or-nothing, and edit the raw markup. Every change goes through the same validation as the board, and a running board updates live. Tools carry MCP annotations (read-only, destructive, idempotent), so your agent client can auto-approve reads and ask before destructive edits.

Register it with your agent. The clone-path command below works today; replace `/path/to/gdm-board` with where you cloned this repo.

**Claude Code** — `.mcp.json` in your project root (`gdm-board init` writes this for you):

```json
{
  "mcpServers": {
    "game-design-board": { "command": "node", "args": ["/path/to/gdm-board/bin/gdm-board-mcp.mjs"] }
  }
}
```

**Cursor** — `.cursor/mcp.json` in your project root (same shape, different file):

```json
{
  "mcpServers": {
    "game-design-board": { "command": "node", "args": ["/path/to/gdm-board/bin/gdm-board-mcp.mjs"] }
  }
}
```

Once the package is published to npm, either file can use the portable form instead — `"command": "npx", "args": ["-y", "-p", "gdm-board", "gdm-board-mcp"]` — but that does not work yet, so use the clone path today.

**Compact mode.** If ~40 tool schemas are too much context for your agent, add `"--compact"` to the args (or set `GDM_MCP_COMPACT=1` in the server's `env`): the server then exposes 8 high-level tools instead of the full set, with the same validation underneath.

Then ask in plain words, for example: *"Add a Storm nights system to the Lighthouse area for v0.2 that resets the lamp, then list the cards that have no asset yet."*

It reads the same `gdm-board.config.json` as the board, or takes a file: `gdm-board-mcp design/plan.gdm`.

<details>
<summary>All tools</summary>

| Group | Tools |
| --- | --- |
| Read | `board_overview`, `list_cards`, `get_card`, `list_assets`, `get_asset`, `list_milestones`, `list_vars`, `get_markup`, `validate`, `language_reference` |
| Cards and arrows | `add_card`, `update_card`, `delete_card`, `connect`, `update_arrow`, `disconnect` |
| Structure | `add_area`, `update_area`, `delete_area`, `add_loop`, `update_loop`, `delete_loop` |
| Milestones | `add_milestone`, `update_milestone`, `delete_milestone` |
| Variables | `set_var`, `rename_var`, `delete_var` |
| Assets | `add_asset`, `update_asset`, `delete_asset`, `link_assets`, `add_asset_group`, `update_asset_group`, `delete_asset_group`, `audit_assets`, `track_untracked` |
| Batch and text | `apply_ops` (all or nothing), `edit_markup`, `replace_markup` |

</details>

## Command line: init, export, lint

From a clone, run these as `node /path/to/gdm-board/bin/gdm-board.mjs <command>`; the bare `gdm-board` form arrives once the package is published to npm.

```sh
gdm-board init                    # starter board + config + .mcp.json for your AI agent (engine auto-detected)
gdm-board export board.gdm --format html --out board.html   # shareable snapshot for a PR or devlog
gdm-board export board.gdm --format md                      # Markdown table + loop cycles, to stdout
gdm-board export board.gdm --format svg --out loops.svg     # every loop drawn as a cycle
gdm-board export --before old.gdm --after board.gdm         # "lint caught this" before/after report
gdm-board lint board.gdm          # design lint; add --strict to fail CI on warnings
```

**Design lint** catches bugs a diagram hides: a currency that is earned but never spent (or spent but never earned), orphan cards nothing connects to, empty loops, and shipped cards with no description. It also runs in the playground and in the MCP `validate` tool, so your AI agent hears about a dead-end currency the moment it creates one.

## Sharing and CI

**Share links (playground).** The playground's **Copy share link** encodes the whole board in the URL (`#code=…`, editable copy); **Copy view-only link** uses `#view=…` and opens read-only with a fork-to-edit button. Nothing is uploaded either way. The playground is not hosted yet, so today links work wherever you open `playground/index.html` from a clone or your own static host; the page includes Open Graph/Twitter meta tags, but preview cards only render once it is hosted at an absolute URL.

**Before/after "lint caught this" exports.** `export --before/--after` compares two revisions and reports the design-lint warnings each one has — the warning, and its fix — handy in a PR description or devlog:

```sh
git show HEAD~1:game-design.gdm > /tmp/before.gdm
node /path/to/gdm-board/bin/gdm-board.mjs export --before /tmp/before.gdm --after game-design.gdm --format md --out lint-fix.md
```

(`--format html` works too; without `--out` the report goes to stdout.)

**Lint in GitHub Actions.** A composite Action in [`action/`](action/action.yml) runs design lint in CI — no npm install needed, it runs the CLI from its own checkout. Add it to *your* game repo as `.github/workflows/gdm-lint.yml`:

```yaml
name: Design lint
on:
  pull_request:
    paths: ["**/*.gdm"]
  push:
    paths: ["**/*.gdm"]
jobs:
  gdm-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: KinsonLai/gdm-board/action@main
        with:
          file: game-design.gdm   # default
          strict: "true"          # default: fail the job on warnings
```

Set `strict: "false"` to report warnings without failing the build. (The Action lands on `main` with this release; until then, pin the branch or commit you tested instead of `@main`.)

**Embed your loops in your README.** Export the SVG, commit it, and embed it like any image — regenerate it when the design changes (or in the workflow above):

```sh
node /path/to/gdm-board/bin/gdm-board.mjs export game-design.gdm --format svg --out docs/loops.svg
```

```md
![Core loops](docs/loops.svg)
```

## Configuration

Settings come from, in order of priority: command-line flags, environment variables, `gdm-board.config.json` in the folder you run from, then defaults. The desktop app uses the nearest `gdm-board.config.json` above each board.

```json
{
  "file": "design/game-design.gdm",
  "port": 18960,
  "adapter": "auto",
  "adapterOptions": {}
}
```

| Setting | Flag | Environment | Default |
| --- | --- | --- | --- |
| `file` (relative to the config file) | first argument or `--file` | `GDM_FILE` | `game-design.gdm` |
| `port` | `--port` | `GDM_BOARD_PORT` | `18960` |
| `host` | `--host` | | `127.0.0.1` |
| `adapter` | `--adapter` | `GDM_ADAPTER` | `auto` |
| `adapterOptions` | | | `{}` |
| `root` (project folder for the adapter) | `--root` | | the config file's folder |

Other flags: `--config <path>`, `--open` (open the browser), `--no-create` (do not create a missing board file), `--help`.

The server listens on `127.0.0.1` only and refuses requests addressed to other host names, so web pages cannot reach it through DNS rebinding.

## Asset adapters

An adapter tells the board which files exist in your project, so it can show thumbnails, play sounds, cut sprites out of atlases and point out problems: assets whose file is missing, files nobody tracks, files your build does not bundle, assets no card uses. Without one, the board still works and skips these checks.

| Adapter | What it scans |
| --- | --- |
| `auto` (default) | `godot` if there is a `project.godot`, `unity` if there are `Assets/` + `ProjectSettings/`, `flutter` if there is a `pubspec.yaml`, otherwise `generic` |
| `generic` | `assets/` for files, and the first of `src`, `lib`, `scripts`, `Scripts`, `Assets/Scripts`, `Source` for source files (used by the `ref:` picker). Options: `assetDirs`, `codeDirs`, `codeExtensions`. |
| `godot` | The whole project (`res://`) for asset files, skipping the `.godot/` cache and `*.import`/`*.uid` sidecars; `.gd`/`.cs`/`.gdshader` for the `ref:` picker. Options: `assetDirs`, `codeDirs`. |
| `unity` | `Assets/` for files, skipping `*.meta` sidecars; `Assets/Resources` and `Assets/StreamingAssets` count as bundled; `.cs` for the `ref:` picker. Options: `assetDirs`, `codeDirs`. |
| `flutter` | `assets/`, the asset and font paths in `pubspec.yaml` (to flag unbundled files), and `lib/**/*.dart`. Options: `assetDirs`, `codeDirs`, `pubspec`. |
| `none` | Nothing |
| `./my-adapter.mjs` | Your own module |

All built-in adapters read sprite atlases from any JSON file in the asset folders shaped like `{ "sheets": { "<name>": { "path": "assets/cats.png", "frames": { "<frame>": { "x": 0, "y": 0, "w": 32, "h": 32 } } } } }`.

<details>
<summary>Writing an adapter</summary>

An adapter module exports a function that receives the project folder and your `adapterOptions`:

```js
// my-adapter.mjs: assets for a custom engine
import { scanDirs, scanCode, readAtlases, fileInside } from 'gdm-board/adapters/common';

export default function myEngine(root, options) {
  const assetDirs = options.assetDirs || ['art', 'audio'];
  return {
    name: 'godot',
    root,
    assetDirs,              // folders the board may read files from (read-only)
    bundleFile: null,       // a file that lists bundled assets, if your engine has one
    scan() {
      const files = scanDirs(root, assetDirs);
      return {
        files,                                  // [{ path, size, mtime }]
        atlases: readAtlases(root, files),      // { "<image path>": { name, manifest, frames } }
        bundled: null,                          // list of bundled paths or folder prefixes, or null to skip the check
        code: scanCode(root, ['scripts'], ['.gd']),
      };
    },
    fileFor: rel => fileInside(root, assetDirs, rel),  // absolute path for a served file, or null
  };
}
```

Then set `"adapter": "./my-adapter.mjs"` in `gdm-board.config.json`.

</details>

## The language

The full specification, with a formal grammar and the versioning policy, is in [docs/GDM.md](docs/GDM.md). In short:

- Rules: `@board`, `:root` (variables), `@milestone`, `@loop`, `area#id`, `assets#id`, `@arrows`.
- Cards: `screen`, `action`, `system`, `currency`, `reward`, `progress`, `social`, `money`, `note`.
- Statuses: `idea`, `planned`, `building`, `shipped`, `cut`.
- Arrows: `->`, `-gain->`, `-spend->`, `-unlock->`, `-boost->`, `-reset->`.
- `desc` is a list of short points, one feature each. Comments are kept when the file is saved.

This package implements **GDM 2.0**. GDM 1 files still open and are saved as GDM 2.

## Using the library

`lib/gdm.js` has no dependencies and works in Node and in the browser (it sets `window.GDM` when loaded with a script tag).

```js
const GDM = require('gdm-board');

const { doc, errors, warnings } = GDM.parse(text);   // errors: [{ line, message }]
GDM.ops.addCard(doc, { area: 'harbor', title: 'Sell fish', type: 'action' });
GDM.ops.connect(doc, { from: 'fish', to: 'sell_fish' });
const out = GDM.serialize(doc);                       // canonical text, comments kept
```

The server and the MCP server are importable too: `gdm-board/server` (`startServer`), `gdm-board/mcp` (`createMcp`, `runStdio`) and `gdm-board/config` (`loadSettings`).

## FAQ

<details>
<summary><b>Do I need the desktop app, the browser board, or both?</b></summary>

Either. The desktop app adds a file explorer, tabs and file commands, which suits working across several boards and files. The browser board is a single command in your project and pairs well with a code editor you already use. Both edit the same file.
</details>

<details>
<summary><b>Which engines does it work with?</b></summary>

Any. The board only reads files. Built-in adapters understand Godot (`project.godot`), Unity (`Assets/` + `ProjectSettings/`) and Flutter (`pubspec.yaml`), the `generic` adapter suits everything else, and a custom adapter is about 20 lines.
</details>

<details>
<summary><b>Will it rewrite my file?</b></summary>

It writes the file in a canonical layout, the same way a code formatter does, so saving twice gives the same text. Your own comments are kept. Text with errors is never saved.
</details>

<details>
<summary><b>Is my data sent anywhere?</b></summary>

No. Everything runs locally, and the server only listens on `127.0.0.1`. No web fonts, analytics or update checks are loaded.
</details>

<details>
<summary><b>Can several people edit the same board?</b></summary>

Through git, like any other text file: the format is designed to merge cleanly. At the same time on one machine, a save based on an older version is refused instead of overwriting newer changes.
</details>

<details>
<summary><b>Windows says the app is from an unknown publisher.</b></summary>

The release builds are not code-signed yet. Choose **More info > Run anyway**, or build the app yourself with `npm run desktop:dist`.
</details>

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to set up, test and send changes.

```sh
npm test                # library, server, config and MCP tests (no dependencies)
npm run desktop         # the desktop app, from the source files
npm run desktop:dist    # Windows installer and portable .exe in dist/
```

## License

[MIT](LICENSE). The bundled graph layout library, [elkjs](https://github.com/kieler/elkjs), is under the Eclipse Public License 2.0; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
