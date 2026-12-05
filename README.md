<div align="center">

# GDM Board

**Plan your game as a graph, in plain text.**

Areas, feature cards, core loops, milestones and assets, kept in one diff-friendly `.gdm` file<br>
and edited in a desktop app, a live browser board or by an AI agent.

[![Release](https://img.shields.io/github/v/release/KinsonLai/gdm-board?label=release)](https://github.com/KinsonLai/gdm-board/releases/latest)
[![Tests](https://github.com/KinsonLai/gdm-board/actions/workflows/test.yml/badge.svg)](https://github.com/KinsonLai/gdm-board/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18.17-339933)](https://nodejs.org)
[![MCP server](https://img.shields.io/badge/MCP-server-555)](#ai-agents-mcp)

[Download](https://github.com/KinsonLai/gdm-board/releases/latest) · [Guide](docs/guide.md) · [Language reference](docs/GDM.md) · [Example](examples/lighthouse) · [Changelog](CHANGELOG.md)

<img src="docs/images/hero.jpg" alt="GDM Board desktop app: the explorer, editor tabs and the core loop of the Tiny Lighthouse example drawn as a cycle" width="100%">

</div>

## Why

Game design documents drift. A wiki page says one thing, the spreadsheet another, the code a third. GDM Board keeps the design as a graph in a text file that lives in your repository next to the code:

- **See the game as a system.** Every feature is a card, and arrows show what it gains, spends, unlocks or resets. Loops, the cycles a player repeats, are drawn as cycles.
- **Review it like code.** The `.gdm` file is short and stable, so a pull request shows exactly which feature changed. Your comments survive every save.
- **Edit it from anywhere.** The desktop app, the browser board, your text editor and AI agents all edit the same file through the same checks, and every open view updates live.
- **Know what ships.** Statuses, milestones and a kanban roadmap show what is built, what is in progress and what is still an idea. The asset view flags missing and unused files.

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
npm run desktop                 # or: npx gdm-board-desktop path/to/my-game
```

It works like a code editor:

- **Explorer.** Browse the folder, and right-click to create a board, file or folder, rename (<kbd>F2</kbd>), delete to the Recycle Bin or Trash, or reveal a file. The **Boards** view lists every `.gdm` file.
- **Tabs.** `.gdm` files open as boards, other text files in a plain editor, images as previews. <kbd>Ctrl</kbd>+<kbd>P</kbd> goes to any file by name.
- **Saving.** <kbd>Ctrl</kbd>+<kbd>S</kbd>, Save As, Save All, and optional Auto Save. A dot marks unsaved tabs, and the app asks before closing them.
- **Edits from elsewhere.** A file changed on disk (by git, another editor or an agent) reloads in its tab. If you have unsaved edits, you choose.
- **Zoom.** <kbd>Ctrl</kbd>+<kbd>=</kbd> and <kbd>Ctrl</kbd>+<kbd>-</kbd> scale the whole window, and the level is remembered.

The app reopens your last folder and tabs. The window can only read and write inside the open folder and files you picked in a dialog.

### Browser board

With [Node.js](https://nodejs.org) 18.17 or newer, in your project folder:

```sh
npx gdm-board --open
```

This opens the board at http://localhost:18960/ and creates a starter `game-design.gdm` if there is none. Pass a path to use another file: `npx gdm-board design/plan.gdm`.

Until the package is on npm, run it from a clone: `npx /path/to/gdm-board` or `node /path/to/gdm-board/bin/gdm-board.mjs`.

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

`gdm-board-mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server over stdio with about 40 tools: read the board, add and update cards, connect them, define loops and milestones, manage variables and assets, audit assets against the project, batch edits all-or-nothing, and edit the raw markup. Every change goes through the same validation as the board, and a running board updates live.

Register it with your agent, for example in `.mcp.json`:

```json
{
  "mcpServers": {
    "game-design-board": { "command": "npx", "args": ["-y", "-p", "gdm-board", "gdm-board-mcp"] }
  }
}
```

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

## Configuration

Settings come from, in order of priority: command-line flags, environment variables, `gdm-board.config.json` in the folder you run from, then defaults. The desktop app uses the nearest `gdm-board.config.json` above each board.

```json
{
  "file": "design/game-design.gdm",
  "port": 18960,
  "adapter": "flutter",
  "adapterOptions": { "assetDirs": ["assets"] }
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
| `auto` (default) | `flutter` if there is a `pubspec.yaml`, otherwise `generic` |
| `generic` | `assets/` for files, and the first of `src`, `lib`, `scripts`, `Scripts`, `Assets/Scripts`, `Source` for source files (used by the `ref:` picker). Options: `assetDirs`, `codeDirs`, `codeExtensions`. |
| `flutter` | `assets/`, the asset and font paths in `pubspec.yaml` (to flag unbundled files), and `lib/**/*.dart`. Options: `assetDirs`, `codeDirs`, `pubspec`. |
| `none` | Nothing |
| `./my-adapter.mjs` | Your own module |

Both built-in adapters read sprite atlases from any JSON file in the asset folders shaped like `{ "sheets": { "<name>": { "path": "assets/cats.png", "frames": { "<frame>": { "x": 0, "y": 0, "w": 32, "h": 32 } } } } }`.

<details>
<summary>Writing an adapter</summary>

An adapter module exports a function that receives the project folder and your `adapterOptions`:

```js
// my-adapter.mjs: assets for a Godot project
import { scanDirs, scanCode, readAtlases, fileInside } from 'gdm-board/adapters/common';

export default function godot(root, options) {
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

Any. The board only reads files. The `generic` adapter suits most engines (Godot, Unity, Unreal, web), `flutter` understands `pubspec.yaml`, and a custom adapter is about 20 lines.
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
