# GDM Board design-lint GitHub Action

Runs [GDM Board](https://github.com/KinsonLai/gdm-board) design lint on your
`.gdm` board in CI: dead-end currencies, orphan cards, empty loops and other
graph sanity checks, on every pull request that touches the design.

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
          strict: "true"          # default: fail on warnings
```

Inputs: `file` (board path, default `game-design.gdm`), `strict`
(`"true"` fails the job on warnings, `"false"` only reports them).

Embed the board's loops in your game repo README (regenerate on release, or
in CI and commit the result):

```sh
npx gdm-board export game-design.gdm --format svg --out docs/design-loops.svg
```

```md
![Game design loops](docs/design-loops.svg)
```

Note: until the package is published on npm, run the export from a clone:
`node /path/to/gdm-board/bin/gdm-board.mjs export ...`. The Action itself
needs no npm install — it runs the CLI from its own checkout.
