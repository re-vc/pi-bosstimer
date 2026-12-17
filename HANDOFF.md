# PI Boss Timer: handoff

## Next session: start here
- **First: switch Opera to the installed copy** (remove the old unpacked one, Load unpacked `%LOCALAPPDATA%PI_BossTimerextension`). Then the next real update tests the updater: the "update" badge shows, the desktop shortcut installs it, Opera reloads within a minute and the panel comes back without a tab reload.
- **Next task: the user re-tests channel hops** after the 12-07 fix (reload the extension in opera://extensions, then the game tab; press "Reset all" once to clear the wrong timers). Live so far: the user saw a countdown start on every channel switch without a kill (12-07). Not known yet which rule did it (red "A" = "dead" read, purple "≤" = "missing"). If a wrong timer still starts: open ≡ in the panel and note the log line (it names the rule and the distances).
- What to check live, and what may need fixing:
  1. The panel shows up on `projectidle.eu/play` after login; drag / fold remembered after a reload.
  2. Standing near a boss on Sand des Leidens: its cell turns UP on the right channel (row highlighted = `game.channel`).
  3. A boss dies in view: timer starts by itself (`A`), 10:00 down.
  4. Hop through channels at a spot where bosses are in view: each row fills (UP / `≤…`), "hop in 20s" counts.
  5. Buttons + right-click menu, popup shows the same and changes both ways.
  6. No errors from the extension in the console.
  7. Export ▾ → both .csv files download (from the panel and from the popup) and open cleanly in Excel (columns split, ü shown right, dates as dates) and Google Sheets. If Excel puts everything in one column: the separator guess (browser language) doesn't match Windows' list separator; add a separator choice then.
- If auto-detect doesn't fire: in the game tab's console check `game.channel`, `game.mapName`, and `game.entities.filter(e => [4136,4137,4138].includes(e.vnum))` (fields `hp`, `maxHp`, `dead`). Facts in `docs/game-facts.md`.
- Unknowns: how far you see vs. where the 3 bosses stand (are they all in view from one spot?), whether the corpse stays long enough for a 250 ms poll (the socket listener should cover it), respawn really 600 s from the kill.
- Ideas for later (only if the user wants them): share timers with friends / guild, read the respawn time from the game's wiki data, sound alerts (the user picked visual only).

## Where we are
- 2026-12-17: **Sommerinsel** added (v0.3.0, released): map `plechi_summer2018`, bosses 4463 Herrscher der Insel, 987 Piratenherrscher, 4476 Herrscher der Tiefe (from the client's `areamaps.js`). `MAPS` in `timers.js` (+ the same list in `watch.js`, a test checks), a map tab in panel + popup (the panel follows the map you're on), Reset all per map, CSV Map column. Old state needs no migration (cells keyed by vnum). Respawn on the island assumed 10 min: Mew to check the wiki. Checked in the harness; checks `pbt-isle`, `pbt-maptabs`. 38 tests. Next map would be Tal des Todes (`plechito_halloween2020_map`, 4326 / 4430 / 4431) if Mew wants it.
- 2026-12-07, session 1 continued:
  - Moved out of Sightline into `D:aNewModdingHubProjectIdleToolsPI_BossTimer` (Project Idle Tools; old folder recycled).
  - The user's live report: switching channels starts a countdown without a kill. Two suspects, both fixed: a boss whose HP value is missing counted as dead (`!(hp > 0)`), and "missing" used a global view range (the farthest of any entity, too big for a square view area). Now: dead = the game's `dead` flag or HP really 0; a boss that arrives already dead = `≤`, not a seen kill; nothing read for 1.5 s after arriving (old channel's monsters); "missing" only 5 s after arriving, 3 s in a row, and closer than 70 % of the farthest that boss was ever seen from (`seenDist`); switch to turn it off; ≡ event log in the panel.
  - Asked: can boss status come from packets? No: the socket carries the same snapshots `game.entities` is built from (own channel, own view). The channel list (`chs`) only has `[channel, load]` + the hop wait; the wiki only respawn times. 32 tests.
- 2026-12-06, session 1: project set up from scratch.
  - Probed the game's client code (logged out, in Claude's browser pane): bosses 4136 / 4137 / 4138 on `plechito_desert_map_01`, channels 1-8 + PvP 25, `window.game.entities` with `vnum` / `hp` / `dead`. Only your own channel and view are visible to the page, so: auto-start where possible + buttons. Details in `docs/game-facts.md`.
  - Picked a browser extension over a local web app (a web app can't see the game page). The user's picks: overlay + popup, visual alerts only, project name `pi-bosstimer` / `pbt`.
  - Built: `extension/` (MV3: `watch.js` in the page reads `window.game`; `overlay.js` panel; `popup`; `timers.js` logic; `grid.js` shared grid), icons, `tools/harness.html` (fake game + fake storage, runs the real scripts), 19 node tests passing.
  - Then (the user's ask): CSV export (Export ▾ in the panel + popup: timers right now, kill log), kill log in the state (`log`, last 2000, quick manual fixes replace / remove their line). 26 tests.
  - Checked in the harness: both CSV downloads, auto kill, hop scan (missing = `≤`), hop counter, manual click, right-click "killed 3 min ago", leaving the map. Not checked: the popup page, drag / fold, the real game.
