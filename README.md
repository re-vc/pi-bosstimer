# PI Boss Timer

Respawn timers for the three field bosses of **Sand des Leidens** in [Project Idle](https://projectidle.eu): Wüstenkreatur, Brutale uralte Naga, Schatten des Anubis, on CH1-8 and PvP. They come back 10 minutes after their kill.

- **Starts by itself** on the channel you're on, when a boss dies in view.
- **Hop scan**: stand where you see the bosses and switch channels (20 s cooldown, the panel counts it down). Each channel fills in as you arrive: UP if the boss is there, "≤9:57" (back in at most that long) if it's missing at its spot.
- **Buttons** for everything else: click a cell = killed now; right-click = killed 1/2/3/5/8 min ago, or reset.
- A small panel on the game page (drag it by its title, fold it with –) and the same grid in the toolbar popup.
- **Export ▾** saves a `.csv` for Excel or Google Sheets: the timers right now (one line per channel and boss), or the kill log (every kill, newest first; the last 2000). Dates are local time like `2026-12-06 23:41:05`, so both read them as dates. The separator is `;` when your browser language writes decimals with a comma (German Excel expects that), else `,`. A kill entered by hand and corrected or reset within a minute doesn't stay in the log; "Reset all" clears the timers but keeps the log.

It only reads what the game page already shows; it never sends anything to the game or presses anything.

## Install in Opera / Opera GX
1. In PowerShell, run:
   ```powershell
   & ([scriptblock]::Create((Invoke-RestMethod https://raw.githubusercontent.com/re-vc/pi-bosstimer/main/update.ps1)))
   ```
   It downloads the newest release to `%LOCALAPPDATA%\PI_BossTimer\extension`, copies that path to your clipboard and puts an **Update PI Boss Timer** shortcut on your desktop.
2. Open `opera://extensions`, turn on **Developer mode** (top right), **Load unpacked** → paste the path → pick the folder.
3. Reload the game tab (`https://projectidle.eu/play`).

## Updates
- The toolbar popup shows your version and checks GitHub; when a newer one is out, the panel shows a yellow **update** badge.
- Double-click **Update PI Boss Timer** on the desktop. Within a minute Opera reloads the extension by itself and the panel comes back in the open game tab. Your timers and kill log stay.
- Releases: https://github.com/re-vc/pi-bosstimer/releases

## Cells
| Looks like | Means |
|---|---|
| green **UP** | seen alive, or its timer ran out |
| red `7:42` | back in 7:42. Small **A** = kill seen by the extension, **M** = entered by hand. Turns yellow in the last minute |
| purple `≤7:42` | was missing at its spot: back in 7:42 at the latest, maybe sooner |
| grey – | unknown |

The row of the channel you're on is highlighted.

**≡** in the panel's title bar opens a short log of what happened and why ("CH4 Naga: down – not at its spot 18 m away (seen from up to 32 m)"), with a switch for the "not at its spot" check. If a timer starts that shouldn't have, the log line says which rule did it.

When a boss counts as down by itself:
- **seen dying**: it was alive in view, then the game marks it dead (red, **A**);
- **already dead when it came into view**, or **not at its spot**: purple `≤`. "Not at its spot" only counts after you've been on the channel 5 s, it's missing 3 s in a row, and you stand closer to its spot than 70 % of the farthest distance that boss was ever seen from. So it starts working after you've once walked up to the bosses from a distance.

## Limits
- The game only tells the page about things near you on your channel. Other channels: hop there or use the buttons.
- "Not at its spot" needs the extension to have seen that boss once from a distance (it learns where each boss stands and how far away it shows up).
- The game doesn't tell the page anything about bosses on other channels (its channel list only has how full each channel is), so there's no way to read them without being there.
- Best with the game tab visible: a background tab is slowed down by the browser.
- The two-account view (game in frames) isn't watched.

## Development
- Load `extension/` of this repo unpacked for trying changes (a separate extension from the installed one, with its own timers).
- Release: `node tools/release.js --notes "what's new"` (next patch version; tests, commit + tag, push, zip, GitHub release). `--dry` only builds the zip.
- Tests: `node --test tests`
- Try the real scripts against a fake game: `node tools/serve.js`, then open http://localhost:18765/tools/harness.html
- Icons: `node tools/make-icons.js`
- Game facts (boss ids, channels, what the page knows): `docs/game-facts.md`
