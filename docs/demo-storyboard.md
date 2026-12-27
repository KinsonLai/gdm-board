# Demo GIF storyboard

Status: `docs/images/demo.gif` exists and is usable at the top of the README.
It is an **animated diagram, not a screen recording**: frames were drawn
locally (Python/PIL) from the same four steps the playground replay plays
(`REPLAY_STEPS` in `playground/playground-lib.js`), and every frame is
labelled "SIMULATION · scripted replay, not a live agent". The board text
shown is an excerpt; the lint messages are the real `dead-end-currency`
warning, shortened to fit. If a real screen recording is ever made, it
should replace this GIF rather than sit next to it.

Specs: 960×540, 16 frames, 14.8 s loop, ~280 KB. Still frames for review or
slides: `docs/images/demo-frames/step-1.png` … `step-4.png`.

Suggested README embed (alt text carries the story for non-visual readers):

```md
![Scripted simulation: an agent adds a Pearls currency with no sink, design
lint flags it as a dead-end currency, then the agent adds a Harbor shrine
sink and lint clears.](docs/images/demo.gif)
```

## Shot list (matches the playground replay captions)

| # | Hold | On screen | Caption |
|---|------|-----------|---------|
| 1 | 3.4 s | Clean Tiny Lighthouse loop: fish → coins → buy oil → lamp → boats → fish; lint box green | "Start — a clean loop: fish earn coins, coins buy oil, the lamp brings boats home. Design lint is clean." |
| 2 | 3.4 s | Diff adds `currency#pearls` and `boats -gain-> pearls; // no sink!`; Pearls node appears with "⚠ no sink" | "Agent edit (simulation): add Pearls, earned when boats dock — but nothing spends them yet." |
| 3 | 3.8 s | Same board, Pearls node pulses, lint box emphasised | "Design lint catches it: “Pearls” is a dead-end currency players will hoard." |
| 4 | 4.2 s | Diff adds `screen#shrine`, `pearls -spend-> shrine`, `shrine -boost-> fish`; lint box green again | "Agent fix: add the Harbor shrine as a sink — pearls get spent there, and lint clears. ✓" |

A progress bar runs along the bottom; step dots sit in the caption bar.

## Re-recording it for real (optional, replaces the diagram)

1. Open `playground/index.html` in a browser at ~1280×720, dark or light
   theme, zoom so the caption bar and Design lint section are both visible.
2. Click "▶ Replay an agent edit (simulation)" and record the full run
   (~15 s). Do not edit the textarea mid-run — that cancels the replay.
   With `prefers-reduced-motion` on, step manually with "Next step →" and
   hold each step for the durations in the table above.
3. Keep the simulation label in frame the whole time; never present the
   replay as a live agent. Trim to the first frame of step 1 through ~1 s
   after the "★ Star GDM Board on GitHub" link appears.
4. Export GIF ≤ 960 px wide, target < 1 MB (e.g. `ffmpeg` palettegen/
   paletteuse at 10–12 fps), check every caption is legible at README
   width, and update the alt text if the wording changed.
