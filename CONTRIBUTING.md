# Contributing

Thanks for helping. Bug reports, ideas, docs fixes and pull requests are all welcome.

## Reporting a bug or asking for a feature

Open an [issue](https://github.com/KinsonLai/gdm-board/issues/new/choose) and pick a template. For bugs, the most useful things are:

- what you did, what you expected and what happened;
- the smallest `.gdm` text that shows it, if the bug is about the board or the language;
- your OS, and whether you used the desktop app, the browser board or the MCP server.

## Setting up

You need [Node.js](https://nodejs.org) 18.17 or newer.

```sh
git clone https://github.com/KinsonLai/gdm-board.git
cd gdm-board
npm install
npm test
```

The library, the board server and the MCP server have no runtime dependencies. `npm install` only fetches Electron and electron-builder for the desktop app. If npm skips Electron's install script, fetch the binary with `node node_modules/electron/install.js`.

## Where things are

| Path | What it is |
| --- | --- |
| `lib/gdm.js` | Parser, serializer, validation and edit operations for GDM. No dependencies, runs in Node and the browser. |
| `lib/server.mjs` | The live board server (`gdm-board`) |
| `lib/mcp.mjs` | The MCP server (`gdm-board-mcp`) |
| `lib/config.mjs`, `lib/adapters/` | Settings and asset adapters |
| `web/index.html` | The board page, used in every mode |
| `desktop/` | The Electron app: `main.mjs` (window, menus, file access), `preload.cjs` (the bridge), `shell/` (explorer, tabs, title bar) |
| `docs/GDM.md` | The language specification |
| `test/` | Tests, run with Node's built-in test runner |
| `examples/` | Example boards |

## Good first contributions

New here? These are self-contained and genuinely wanted — open an issue first so two people don't build the same thing:

- **An asset adapter for your engine** (Godot, Unity, Phaser, …): about 20 lines, see the adapter example in the README.
- **An example board** for a genre we don't cover yet (deckbuilder, farming sim, roguelite, …) under `examples/`.
- **Docs fixes**: anything in the README or guide that confused you on first read is a bug worth fixing.
- **A failing test** that pins down a parser or round-trip bug, even without the fix.

## Making a change

1. Fork and create a branch.
2. Make the change. Keep it focused: one fix or feature per pull request.
3. Run `npm test`. Add a test for any change to `lib/`.
4. For UI changes, try both the browser board (`node bin/gdm-board.mjs examples/lighthouse/game-design.gdm --open`) and the desktop app (`npm run desktop`), in light and dark themes.
5. Add a line to the top of [CHANGELOG.md](CHANGELOG.md) for anything users will notice.
6. Open a pull request and describe what changed and why. Screenshots help for UI changes.

### Changing the language

GDM has a versioning policy in [docs/GDM.md](docs/GDM.md). A change that makes existing files invalid, or changes what they mean, needs a new major version and a migration. Open an issue to discuss it before writing code. New optional syntax is a minor version.

### Style

- Plain JavaScript (ES modules in `lib/`, `bin/` and `desktop/main.mjs`; a UMD-style script in `lib/gdm.js`). No build step.
- Two-space indentation, single quotes, semicolons.
- No new runtime dependencies for the library, the servers or the board page without discussing it first.
- UI text is short and plain: say what a control does, in sentence case.

## Testing real boards

To check that your own boards survive a save unchanged, list them in `GDM_ROUNDTRIP_FILES` (separate several with `;`):

```sh
GDM_ROUNDTRIP_FILES=../my-game/game-design.gdm npm test
```

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
