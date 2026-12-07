# PI Boss Timer

Respawn timers for the three field bosses of **Sand des Leidens** in [Project Idle](https://projectidle.eu): Wüstenkreatur, Brutale uralte Naga, Schatten des Anubis, on CH1-8 and PvP. They come back 10 minutes after their kill.

- **Starts by itself** on the channel you're on, when a boss dies in view.
- **Hop scan**: stand where you see the bosses and switch channels (20 s cooldown, the panel counts it down). Each channel fills in as you arrive: UP if the boss is there, "≤9:57" (back in at most that long) if it's missing at its spot.
- **Buttons** for everything else: click a cell = killed now; right-click = killed 1/2/3/5/8 min ago, or reset.
- A small panel on the game page (drag it by its title, fold it with –) and the same grid in the toolbar popup.
- **Export ▾** saves a `.csv` for Excel or Google Sheets: the timers right now (one line per channel and boss), or the kill log (every kill, newest first; the last 2000). Dates are local time like `2026-12-06 23:41:05`, so both read them as dates. The separator is `;` when your browser language writes decimals with a comma (German Excel expects that), else `,`. A kill entered by hand and corrected or reset within a minute doesn't stay in the log; "Reset all" clears the timers but keeps the log.

It only reads what the game page already shows; it never sends anything to the game or presses anything.

## Install in Opera / Opera GX
1. Open `opera://extensions`.
2. Turn on **Developer mode** (top right).
3. **Load unpacked** → pick the `extension` folder of this project.
4. Reload the game tab (`https://projectidle.eu/play`).

After an update of the files: the reload arrow on the extension's card, then reload the game tab.

## Cells
| Looks like | Means |
|---|---|
| green **UP** | seen alive, or its timer ran out |
| red `7:42` | back in 7:42. Small **A** = kill seen by the extension, **M** = entered by hand. Turns yellow in the last minute |
| purple `≤7:42` | was missing at its spot: back in 7:42 at the latest, maybe sooner |
| grey – | unknown |

The row of the channel you're on is highlighted.

## Limits
- The game only tells the page about things near you on your channel. Other channels: hop there or use the buttons.
- "Missing at its spot" needs the extension to have seen that boss once (it learns where each boss stands and how far you can see).
- Best with the game tab visible: a background tab is slowed down by the browser.
- The two-account view (game in frames) isn't watched.

## Development
- Tests: `node --test tests`
- Try the real scripts against a fake game: `node tools/serve.js`, then open http://localhost:18765/tools/harness.html
- Icons: `node tools/make-icons.js`
- Game facts (boss ids, channels, what the page knows): `docs/game-facts.md`
