# Changelog

## Unreleased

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
