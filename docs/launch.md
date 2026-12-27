# Launch plan (internal)

Internal working notes — not linked from the README, not for publication as-is.
Based on the double clean review (`DOUBLE-CLEAN-REVIEW.md` in the work folder)
and its revised ranked plan. Honest framing throughout: this buys a real test,
not a likely outcome. Base case for 10k stars in ~12 months is below 1%;
low single digits only conditional on a breakout demo, repeated waves,
creator adoption, or broadening beyond game design.

## Positioning (one promise, two framings)

Core promise everywhere: **machine-checkable game design in git** — design
lint (dead-end currency, orphan cards, empty loops), validated agent edits
over MCP, engine asset sync (Godot/Unity/Flutter adapters). The one-line
answer to "why not Markdown + Mermaid" leads the README; every launch post
should be able to say it in one sentence.

Channel split — same product, different lead:

| Track | Channels | Lead with | Avoid |
| --- | --- | --- | --- |
| Godot / indie gamedev | Godot forums/Discord, r/godot, r/gamedev, itch.io devlogs, Unity forums | Git-native design lint + adapter: "a currency nobody spends fails your PR check"; design diffs next to code; works offline, no account | AI-agent hype as the headline (triggers hostility in these communities); "AI designs your game" framing |
| HN / X / AI-coding | Show HN, X, r/ClaudeAI, r/cursor, AI-coding newsletters, MCP directories | Agent framing: "your coding agent edits the design graph through validated MCP tools, lint catches the broken economy"; the file format and demo GIF | Generic "design together with AI" copy with no artifact; hype without the lint/demo proof |

Both tracks: participate before posting, disclose authorship, ask mods where
required, lead with the concrete artifact (file, graph, lint, GIF), not the
AI wave. Star CTA at the aha moment (playground + README), not buried.

## Sequence: repeated waves, not one shot

"First exposure happens once" is a myth. Plan campaigns that can repeat
(v0.x, npm publish, hosted playground, technical deep dive, major demo),
each wave aimed at one track with its own framing:

1. **Readiness first (before any wave):** npm publish; `init` tested on fresh
   machines; MCP configs verified in real Claude Code (`.mcp.json`) and
   Cursor (`.cursor/mcp.json`); hosted playground opening on one polished
   board with a scripted agent-edit replay + lint catch; 15s demo GIF at the
   top of the README (`docs/images/demo.gif`).
2. **Private beta wave:** recruit 10–15 Godot/Unity/AI-coding devs (target
   devs, not acquaintances) to retain 3–5 over 2–4 weeks on a real game.
   Gates: install, first agent edit, first lint fix, first export. Fix top
   friction before public waves. — **Kinson-only** (recruiting, support,
   relationships).
3. **Build in public, 4–6 weeks:** author dogfooding a real playable game;
   short clips of agent edit → lint catch → playable change. Line up 1–2
   indie/AI-coding creators. — **Kinson-only** (face/name, devlogs, creator
   outreach and any sponsorship).
4. **Wave A — gamedev track:** Godot/indie communities, lint + adapter
   framing, devlog-style post with before/after lint export.
5. **Wave B — AI-coding track:** Show HN / X / r/ClaudeAI / r/cursor, agent
   framing, playground + GIF first. Directories and awesome lists as hygiene
   in the same window (expect a trickle, not a lever).
6. **Sharing infrastructure between waves:** view-only share links + OG
   cards, before/after export polish, promoting the GitHub Action lint
   (`action/`) + README SVG embed. Each is itself a small re-launch hook.
7. **Repeat:** every meaningful release gets a wave on the track it serves;
   a flat wave changes the hook, not the feature list. VS Code extension
   only on demonstrated user demand. Consider MCP tool collapse
   (~40 → fewer) before pushing AI-coding channels hard.

## Kinson-only steps

These cannot be delegated to an agent or a marketer — community trust and a
real game are the bottleneck:

- Private beta recruiting, onboarding help, and follow-up DMs.
- Build-in-public devlogs under his own name; dogfooding a playable game.
- Creator outreach (1–2 indie/AI-coding creators) and any paid placement.
- Posting in communities, answering criticism, mod conversations.
- npm publish, playground hosting, and any account/credential steps.
- Final call on pricing/star targets and on broadening positioning beyond
  game design if the niche ceiling bites.

Agents can prepare: copy drafts per track, demo scripts/GIF, docs, comparison
table, directory submissions, metrics snapshots.

## Metrics: proxies only, no telemetry

No phone-home telemetry in the CLI/MCP (backlash risk, and retention is not
measurable honestly without it). Measure what is collectable:

- **npm weekly downloads** (once published) — install intent proxy.
- **Star delta per launch window** (stars before/after each wave; GitHub
  Insights unique visitors while the 14-day window lasts) — noisy, treat as
  directional, never per-visitor attribution.
- **Playground interactions** once hosted: visits, template switches, share
  links created/opened, outbound GitHub clicks (aggregate only).
- **Activation events** from beta users by asking, not tracking: first edit,
  first lint fix, first export, first successful MCP connection.
- **Qualitative:** DM early users a week later — still opening the `.gdm`?
  What did it replace? Permission to quote; no scripted testimonials.
- **Checkpoint at 6–8 weeks:** if share/creator pickup and beta retention are
  weak, change the hook/framing before adding features. Remember the
  arithmetic: 10k stars at 2–5% visitor→star conversion needs roughly
  200k–500k qualified repo visits — one Show HN (typically 500–2,500 stars
  at #1) does not get there alone.
