# Changelog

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
