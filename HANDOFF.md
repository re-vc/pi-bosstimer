# PI Boss Timer: handoff

## Next session: start here
- **Next task: Mew's first live test in Opera GX** (load unpacked from `extension/`, see README). Nothing has run in the real game yet.
- What to check live, and what may need fixing:
  1. The panel shows up on `projectidle.eu/play` after login; drag / fold remembered after a reload.
  2. Standing near a boss on Sand des Leidens: its cell turns UP on the right channel (row highlighted = `game.channel`).
  3. A boss dies in view: timer starts by itself (`A`), 10:00 down.
  4. Hop through channels at a spot where bosses are in view: each row fills (UP / `≤…`), "hop in 20s" counts.
  5. Buttons + right-click menu, popup shows the same and changes both ways.
  6. No errors from the extension in the console.
- If auto-detect doesn't fire: in the game tab's console check `game.channel`, `game.mapName`, and `game.entities.filter(e => [4136,4137,4138].includes(e.vnum))` (fields `hp`, `maxHp`, `dead`). Facts in `docs/game-facts.md`.
- Unknowns: how far you see vs. where the 3 bosses stand (are they all in view from one spot?), whether the corpse stays long enough for a 250 ms poll (the socket listener should cover it), respawn really 600 s from the kill.
- Ideas for later (only if Mew wants them): share timers with friends / guild, read the respawn time from the game's wiki data, sound alerts (Mew picked visual only).

## Where we are
- 2026-12-06, session 1: project set up from scratch.
  - Probed the game's client code (logged out, in Claude's browser pane): bosses 4136 / 4137 / 4138 on `plechito_desert_map_01`, channels 1-8 + PvP 25, `window.game.entities` with `vnum` / `hp` / `dead`. Only your own channel and view are visible to the page, so: auto-start where possible + buttons. Details in `docs/game-facts.md`.
  - Picked a browser extension over a local web app (a web app can't see the game page). Mew's picks: overlay + popup, visual alerts only, project name `pi-bosstimer` / `pbt`.
  - Built: `extension/` (MV3: `watch.js` in the page reads `window.game`; `overlay.js` panel; `popup`; `timers.js` logic; `grid.js` shared grid), icons, `tools/harness.html` (fake game + fake storage, runs the real scripts), 19 node tests passing.
  - Checked in the harness: auto kill, hop scan (missing = `≤`), hop counter, manual click, right-click "killed 3 min ago", leaving the map. Not checked: the popup page, drag / fold, the real game.
