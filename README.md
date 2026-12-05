# gdm-board

**Plan your game as a graph, in plain text.** `gdm-board` gives you a desktop app and a live browser board for `.gdm` files: areas, feature cards, the arrows between them, your core loops, milestones and the assets each feature needs. Edits in the browser are saved to the file, and edits to the file (by you, by git, or by an AI agent) appear in the browser right away.

The file format, **GDM** (Game Design Markup), looks like CSS: short, diff-friendly, and strict enough that a broken edit is caught before it is saved.

![The Lighthouse area of the starter board: cards, arrows, loops and the inspector](docs/screenshot.jpg)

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

That is a complete board: titles default from ids, cards inherit status and milestone from their area, and the loop creates its own arrows with inferred kinds (`fish -gain-> coins -spend-> buy_oil`).

## Quick start

There are two ways to use it: the **desktop app**, an editor with a project explorer and tabs, or the **browser board**, started from the command line in your project.

### Desktop app

Download the installer or the portable `.exe` from [Releases](https://github.com/KinsonLai/gdm-board/releases), or run it from a clone:

```sh
git clone https://github.com/KinsonLai/gdm-board.git
cd gdm-board
npm install
npm run desktop                 # or: npx gdm-board-desktop path/to/my-game
```

![The desktop app: explorer, tabs and the Lighthouse area of the starter board](docs/desktop.jpg)

It works like a code editor:

- **Explorer.** Open a project folder (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd>) to browse its files. Right-click to create a board, file or folder, rename (<kbd>F2</kbd>), delete (to the Recycle Bin or Trash) or reveal a file in your file manager. The **Boards** view lists every `.gdm` file in the folder.
- **Tabs.** Each `.gdm` file opens as a board. Other text files open in a plain text editor with line numbers, and images open as previews. <kbd>Ctrl</kbd>+<kbd>P</kbd> goes to any file by name.
- **Saving.** <kbd>Ctrl</kbd>+<kbd>S</kbd> saves, Save As writes a copy, and File > Auto Save saves a second after each change. A dot on the tab marks unsaved work, and the app asks before closing it.
- **Edits made elsewhere.** When a file changes on disk (from git, another editor or an AI agent), an open tab reloads it. If the tab has unsaved edits, you choose to reload or keep yours.
- **Assets.** Each board uses the asset adapter set in the nearest `gdm-board.config.json` (see [Configuration](#configuration)), so thumbnails and asset checks work as they do in the browser board.

The app reopens your last folder and tabs, follows the system light or dark theme (View > Theme), and keeps its settings in your user profile.

To build the installers yourself: `npm run desktop:dist` (Windows: an installer and a portable `.exe` in `dist/`).

### Browser board

You need [Node.js](https://nodejs.org) 18.17 or newer. There is nothing else to install.

```sh
cd my-game
npx gdm-board --open
```

This opens the board at http://localhost:18960/. If there is no `game-design.gdm` yet, a small starter board is created for you. Pass a path to use another file:

```sh
npx gdm-board design/plan.gdm
```

Until the package is on npm, run it from a clone: `npx /path/to/gdm-board` or `node /path/to/gdm-board/bin/gdm-board.mjs`.

## The board

| Tab | What it is for |
| --- | --- |
| **Overview** | One box per area, with lines counting the arrows between areas |
| **Mind map** | Board → areas → cards as a tree |
| **Everything** | Every card, grouped into area frames |
| **Area tabs** | One area at a time, laid out automatically. Cards from other areas show as small ↗ links. |
| **Loop** | One loop drawn as a cycle |
| **Assets** | Every asset with previews, plus problems such as missing, untracked or unbundled files |
| **Roadmap** | A kanban by status, for cards or for assets |
| **Markup** | The file as text, with errors listed by line and "Did you mean …?" hints |

To plan graphically, drag a card's ● handle onto another card to connect them, or onto empty space to create a new card. <kbd>N</kbd> adds a card, <kbd>Ctrl</kbd>+<kbd>K</kbd> finds anything, <kbd>[</kbd> and <kbd>]</kbd> switch tabs, and <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.

Saving is safe to share with other editors: writes are atomic, a save based on an older version of the file is refused (the board reloads the newer file instead of overwriting it), and markup with errors is never written. Your comments in the file are kept.

You can also open `web/index.html` straight from disk without the server and use **Open** / **Save** on `.gdm` files; asset checks then need the server.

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

It reads the same `gdm-board.config.json` as the board, or takes a file: `gdm-board-mcp design/plan.gdm`.

| Group | Tools |
| --- | --- |
| Read | `board_overview`, `list_cards`, `get_card`, `list_assets`, `get_asset`, `list_milestones`, `list_vars`, `get_markup`, `validate`, `language_reference` |
| Cards and arrows | `add_card`, `update_card`, `delete_card`, `connect`, `update_arrow`, `disconnect` |
| Structure | `add_area`, `update_area`, `delete_area`, `add_loop`, `update_loop`, `delete_loop` |
| Milestones | `add_milestone`, `update_milestone`, `delete_milestone` |
| Variables | `set_var`, `rename_var`, `delete_var` |
| Assets | `add_asset`, `update_asset`, `delete_asset`, `link_assets`, `add_asset_group`, `update_asset_group`, `delete_asset_group`, `audit_assets`, `track_untracked` |
| Batch and text | `apply_ops` (all or nothing), `edit_markup`, `replace_markup` |

## Configuration

Settings come from, in order of priority: command-line flags, environment variables, `gdm-board.config.json` in the folder you run from, then defaults.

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

An adapter tells the board which files exist in your project, so it can show thumbnails, play sounds, cut sprites out of atlases, and point out problems: assets on the board whose file is missing, files nobody tracks, files your build does not bundle, assets no card uses. Adapters are optional: without one, the board still works and simply skips these checks.

| Adapter | What it scans |
| --- | --- |
| `auto` (default) | `flutter` if there is a `pubspec.yaml`, otherwise `generic` |
| `generic` | `assets/` for files; the first of `src`, `lib`, `scripts`, `Scripts`, `Assets/Scripts`, `Source` that exist for source files (used by the `ref:` picker). Options: `assetDirs`, `codeDirs`, `codeExtensions`. |
| `flutter` | `assets/`, the asset and font paths listed in `pubspec.yaml` (to flag unbundled files), and `lib/**/*.dart`. Options: `assetDirs`, `codeDirs`, `pubspec`. |
| `none` | Nothing |
| `./my-adapter.mjs` | Your own module |

Both built-in adapters read sprite atlases from any JSON file in the asset folders shaped like `{ "sheets": { "<name>": { "path": "assets/cats.png", "frames": { "<frame>": { "x": 0, "y": 0, "w": 32, "h": 32 } } } } }`.

### Writing an adapter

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

## The language

The full specification, with a formal grammar and the versioning policy, is in [docs/GDM.md](docs/GDM.md). The short version:

- Rules: `@board`, `:root` (variables), `@milestone`, `@loop`, `area#id`, `assets#id`, `@arrows`.
- Cards: `screen`, `action`, `system`, `currency`, `reward`, `progress`, `social`, `money`, `note`.
- Statuses: `idea`, `planned`, `building`, `shipped`, `cut`.
- Arrows: `->`, `-gain->`, `-spend->`, `-unlock->`, `-boost->`, `-reset->`.
- `desc` is a list of short points, one feature each.
- Comments are kept when the file is saved.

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

## Development

```sh
npm test                # library, server, config and MCP tests (no dependencies)
npm run desktop         # the desktop app, from the source files
```

The desktop app is in `desktop/`: `main.mjs` (window, menus and file access), `preload.cjs` (the bridge to the page), and `shell/` (explorer, tabs, editors, status bar). The board page itself is `web/index.html` in every mode. The window can only read and write inside the open folder and files you picked in a dialog.

The tests use Node's built-in test runner and have no dependencies. To also check that a real board survives a save unchanged, list it in `GDM_ROUNDTRIP_FILES` (separate several with `;`):

```sh
GDM_ROUNDTRIP_FILES=../my-game/game-design.gdm npm test
```

## License

[MIT](LICENSE). The bundled graph layout library, [elkjs](https://github.com/kieler/elkjs), is under the Eclipse Public License 2.0; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
