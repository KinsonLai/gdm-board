# Guide: your first board

This walks through planning a small game, **Tiny Lighthouse**, from an empty folder to a board with areas, cards, a core loop, milestones and assets. It takes about ten minutes. The finished board is in [`examples/lighthouse`](../examples/lighthouse) if you want to compare.

The steps use the desktop app. The browser board has the same board, minus the explorer and tabs: from a clone, `node bin/gdm-board.mjs --open` (this becomes `npx gdm-board --open` once the package is published to npm). Or skip installing entirely and edit in the [playground](../playground/index.html), which runs wholly in your browser.

## 1. Open a project folder

Start the app and choose **File > Open Folder** (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd>). Pick your game's folder, or make an empty one.

Then **File > New Board** (<kbd>Ctrl</kbd>+<kbd>N</kbd>). The board opens in a tab as `Untitled-1`. Save it with <kbd>Ctrl</kbd>+<kbd>S</kbd> as `game-design.gdm` in the project root. That name is the default the command line and the MCP server look for.

> A board is one plain-text `.gdm` file. Everything below is written into that file, so you can commit it, diff it and review it like code.

## 2. Name the board

With nothing selected, the right-hand panel shows the board itself. Set **Board title** to `Tiny Lighthouse` and add a point under **About this board**, for example `A cozy idle game: keep the light burning and guide the boats home`.

## 3. Add areas

An area is a part of the game: a screen, a mode, a system. Click **+ Area** in the editor bar and call it `Harbor`. Add a second one called `Lighthouse`.

Each area gets its own tab in the editor bar (`Harbor`, `Lighthouse`), and the **Overview** tab shows one box per area.

## 4. Add cards

Open the **Harbor** tab and press <kbd>N</kbd> (or click **+ Card**). A card is one feature. Fill it in on the right:

| Field | Value |
| --- | --- |
| Title | Catch fish |
| Type | Player action |
| Status | Shipped |
| What it does | `Tap the water to cast`, then <kbd>Enter</kbd>, then `Bigger fish bite at night` |

Keep each point in **What it does** to one short feature. Add two more cards in Harbor: `Coins` (type *Currency*) and `Buy lamp oil` (*Player action*). In the Lighthouse tab, add `The lamp` and `Boats come home` (both *System / mechanic*).

Card types are `screen`, `action`, `system`, `currency`, `reward`, `progress`, `social`, `money` and `note`. Statuses are `idea`, `planned`, `building`, `shipped` and `cut`.

## 5. Connect cards with arrows

Each card has a ● handle on its right edge. Drag it onto another card to draw an arrow: from **Catch fish** to **Coins**, from **Coins** to **Buy lamp oil**.

- Drop the handle on empty canvas to create a new card that is already connected.
- Click an arrow to change its kind: plain `->`, `-gain->`, `-spend->`, `-unlock->`, `-boost->` or `-reset->`, and to give it a label.
- A card linked to another area shows that card as a small ↗ link, so each area tab stays readable.

## 6. Draw the core loop

Most games have a loop the player repeats. Click **+ Loop** and name it `Keep the light on`. Then click each arrow that belongs to the loop and tick the loop in its panel: Catch fish → Coins → Buy lamp oil → The lamp → Boats come home → Catch fish. Add any missing arrows first by dragging handles.

The loop gets its own view that draws it as a cycle, and its arrows take the loop's colour.

In the markup, the same loop is one line. Arrows that do not exist yet are created for you, with kinds guessed from the card types (an action into a currency becomes `-gain->`):

```css
@loop core "Keep the light on" { path: fish -> coins -> buy_oil -> lamp -> boats -> fish; }
```

## 7. Plan milestones

In the board panel (click empty canvas to get back to it), click **+ Milestone** and add:

- `v0.1` "First night", shipped
- `v0.2` "Storms", in progress

Set each card's **Milestone** in its panel. Cards inherit status and milestone from their area, so you only set them where a card differs.

## 8. Track assets

Open the **Assets** tab, click **+ Group** and call it `Sprites`. Then **+ Asset** for each file the game needs, such as `Lamp`, kind *Sprite*, file `assets/lamp.png`.

Link assets to the cards that use them from either side: **Used by** on the asset, or **Assets > Link an existing asset** on the card.

If the folder has an `assets/` directory, the board shows thumbnails and points out problems: files the board does not mention, assets whose file is missing, and assets no card uses. See [Asset adapters](../README.md#asset-adapters) for Flutter projects and your own engine.

## 9. Read the roadmap

The **Roadmap** tab is a kanban by status. Switch between features and assets at the top. Use it in planning meetings: what is shipped, what is being built, what is still an idea.

## 10. Edit the text directly

Open the **Markup** tab to see the file. Edit it there, or in any editor, and the board follows. Your own comments are kept. If the text has an error, it is listed with its line and a hint (`Did you mean "shipped"?`), and nothing is saved until it is fixed.

The board you just built looks roughly like this:

```css
@board "Tiny Lighthouse" { desc: "A cozy idle game: keep the light burning and guide the boats home"; }

@milestone v0.1 "First night" shipped;
@milestone v0.2 "Storms" building;

@loop core "Keep the light on" #e0a326 { path: fish -> coins -> buy_oil -> lamp -> boats -> fish; }

area#harbor #d9683a shipped @v0.1 {
  action#fish "Catch fish" { desc: "Tap the water to cast", "Bigger fish bite at night"; }
  currency#coins;
  action#buy_oil "Buy lamp oil";
}

area#tower "Lighthouse" #4b8a5b shipped @v0.1 {
  system#lamp "The lamp";
  system#boats "Boats come home";
}

assets#sprites #be8b0f {
  sprite#lamp_sprite "Lamp" url("assets/lamp.png") { for: lamp; }
}
```

## 11. Let an AI agent help (optional)

Register the MCP server with your agent — `.mcp.json` for Claude Code, `.cursor/mcp.json` for Cursor, both pointing at `bin/gdm-board-mcp.mjs` in your clone (see [AI agents](../README.md#ai-agents-mcp) for the exact JSON; the `npx` form only works once the package is published to npm) — and ask in plain words:

> Add a "Storm nights" system to the Lighthouse area, planned for v0.2, that resets the lamp. Then list every card that has no asset yet.

The agent edits the same file through the same checks, and an open board updates while it works.

## Keyboard

| Keys | Action |
| --- | --- |
| <kbd>N</kbd> | Add a card |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Find a card |
| <kbd>[</kbd> <kbd>]</kbd> | Previous / next board view |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / redo on the board |
| <kbd>Ctrl</kbd>+<kbd>P</kbd> | Go to a file |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> | Save |
| <kbd>Ctrl</kbd>+<kbd>W</kbd> | Close the tab |
| <kbd>Ctrl</kbd>+<kbd>Tab</kbd> | Next tab |
| <kbd>Ctrl</kbd>+<kbd>B</kbd> | Show or hide the sidebar |
| <kbd>F2</kbd> | Rename in the explorer |
| <kbd>Alt</kbd> | Focus the menu bar |

On macOS, use <kbd>Cmd</kbd> in place of <kbd>Ctrl</kbd>.
