# Changelog

## 0.4.0 — 2026-12-27

- Docs: README repositioned around machine-checkable game design in git (design lint + validated agent edits) instead of generic AI-agent framing, with a one-line answer to "why not Markdown + Mermaid", an honest comparison against Markdown + Mermaid, Notion/Miro and Machinations (including that GDM Board does not simulate economies), and a "When not to use it" section. Install instructions stay clone-first; `npx` forms are labelled as working only once the package is published, and the playground is described as not hosted yet.
- Playground: scripted "Replay an agent edit (simulation)" — an agent-style edit adds a currency with no sink, design lint flags the dead-end currency, a sink is added and lint clears — plus view-only share links (`#view=…`, fork to edit), Open Graph/Twitter meta tags, and a 15-second animated demo (`docs/images/demo.gif`, a labelled simulation, not a screen recording).
- CLI/init: `init` now also wires Cursor (`.cursor/mcp.json`) alongside Claude Code (`.mcp.json`), merging both safely; `export --before old.gdm --after new.gdm` produces a "lint caught this" before/after report (Markdown or HTML).
- MCP: opt-in compact mode (`--compact` / `GDM_MCP_COMPACT=1`) exposes 8 high-level tools instead of ~40, same handlers and validation; default unchanged.
- CI: composite GitHub Action in `action/` runs design lint on a board in pull requests (no npm install needed); README documents it plus the loop-SVG embed snippet.
- Docs: MCP setup documented for both Claude Code (`.mcp.json`) and Cursor (`.cursor/mcp.json`) with clone-path commands that work today, including compact mode. New "Sharing and CI" section covers share links, before/after lint exports, the Action, and SVG embeds.
- Docs: internal launch plan added at `docs/launch.md` (channel-split messaging, repeated launch waves, proxy metrics without telemetry); not linked from the README.

- Playground: `playground/index.html` runs the whole board editor client-side (zero-dependency `lib/gdm.js`, no server, nothing uploaded) with cozy-idle, roguelike-deckbuilder and metroidvania templates, live parse errors, loop/area/milestone rendering, design-lint warnings, share links that carry the board in the URL, and `.gdm` download. Ready to host on any static host (e.g. GitHub Pages).
- Adapters: first-class `godot` (whole `res://` project, `.godot/` cache and `*.import`/`*.uid` sidecars skipped, `.gd`/`.cs` refs) and `unity` (`Assets/`, `*.meta` skipped, `Resources`/`StreamingAssets` counted as bundled, `.cs` refs) presets, auto-detected by `adapter: "auto"`.
- CLI: `gdm-board init` sets up a project in one command (starter board, config with the detected engine, and `.mcp.json` wiring for AI agents; never overwrites, merges existing MCP config), `gdm-board export --format html|md|svg` makes shareable snapshots for PRs and devlogs, and `gdm-board lint` runs the new design lint (dead-end/unearned currencies, orphan cards, empty loops, shipped cards without a description), which also appears in the playground and the MCP `validate` tool.
- Packaging: npm metadata completed (homepage, bugs, publishConfig, keywords, adapter/export/init subpath exports) and the tarball slimmed (README screenshots excluded; 660 kB packed). Publishing itself is still pending, so clone instructions remain the supported path.

- Docs: README now leads with a 60-second clone-and-open try-out, an honest comparison table, and install/MCP instructions that match reality today (the package is not on npm yet, so the clone path is shown first instead of `npx` commands that would fail). CONTRIBUTING lists good first contributions.

- MCP: every tool now carries annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), so clients can auto-approve reads and ask before destructive edits. Tool arguments are validated against each tool's schema (missing, mistyped or unknown arguments fail with a clear message instead of being ignored), notifications are never answered, and an unsupported protocol version negotiates down instead of being echoed.
- MCP: `get_asset` works without an asset adapter (it reports the board metadata and says file existence was not checked), `list_assets` can filter by milestone, and `edit_markup` rejects an empty `old_text`.
- Safety: a board file that exists but cannot be read (permissions, a directory, …) now errors instead of looking empty and being overwritten by the next save. `PUT /api/board` rejects a missing/non-string `text`, decodes multi-byte characters split across network chunks correctly, and project files under `/files/` are served sandboxed so an SVG or HTML asset cannot script the board API. Atomic writes use unique temp names and clean up after failures.

## 0.3.0

- Desktop app: VS Code-style title bar in place of the native window frame, with the File, Edit, View and Help menus, a "Go to file" search showing the open folder, and the system's window buttons. <kbd>Alt</kbd> focuses the menus.
- Desktop app: the board's two toolbars are now one editor bar, with the views on the left and flat Card, Area, Loop, undo and redo buttons on the right.
- Desktop app: larger default size (115%). View > Zoom In / Zoom Out (<kbd>Ctrl</kbd>+<kbd>=</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd>) scales the whole window and is remembered.
- Desktop app: the explorer's "No folder is open" message sits at the top again.
- Board: fixed loop views, which failed to draw in 0.1.0 and 0.2.0.
- Docs: new README with screenshots, a step-by-step [guide](docs/guide.md), contributing notes, issue templates, and the Tiny Lighthouse example in `examples/lighthouse`.

## 0.2.0

- Desktop app (Electron) for Windows, macOS and Linux: `npm run desktop`, `gdm-board-desktop`, or the release builds.
  - Opens a project folder with a file explorer: new board, new file, new folder, rename, delete to the Recycle Bin or Trash, reveal in the file manager.
  - Editor tabs: a board for each `.gdm` file, a text editor with line numbers for other text files, previews for images.
  - File menu: New Board, New Text File, Open File, Open Folder, Open Recent, Go to File (Ctrl+P), Save, Save As, Save All, Auto Save, Close Editor, Close Folder.
  - Asks before closing unsaved work. Files changed on disk reload by themselves; if you have unsaved edits you choose to reload or keep yours.
  - Each board finds its asset adapter from the nearest `gdm-board.config.json`.
  - Reopens the last folder and tabs on start.
- Board: removed the violet card and arrow colours (reward, unlock, reset and the default area and loop colours), drop shadows, glow halos, pill shapes, uneven border widths and uppercase field labels.
- Board: fixed area boxes in the Overview losing their colour.

## 0.1.0

First standalone release. Implements GDM 2.0.

- Live browser board, board server and MCP server, packaged as `gdm-board` and `gdm-board-mcp`.
- Settings from flags, environment or `gdm-board.config.json`: board file, port, host, asset adapter.
- Pluggable asset adapters: `generic`, `flutter`, `none`, or your own module.
- Comments are kept when a file is saved.
- Strict GDM 2 checks: values over their limits, undeclared milestones and unknown variables are errors.
- Arrow chains in `@arrows` are written so that saving twice gives the same text.
- Formal grammar and versioning policy in `docs/GDM.md`.
- Tests with `node --test`.
- The board uses the system UI and monospace fonts (no web fonts are loaded) and a neutral grey palette with a blue accent, in light and dark themes.
