# Project Idle: client facts for the boss timer

Read from the game's own client code (projectidle.eu, 2026-12-06, logged out). The client is plain, commented ES modules under `https://projectidle.eu/js/` (comments partly German). Worth re-checking when something stops working: they deploy often.

## The map and the bosses
- Map key `plechito_desert_map_01` = **Sand des Leidens** (level 88-97 area, family "Wüstenvolk").
- Field bosses ("Feldbosse") on it, from `js/game/plechimobs.js` (vnum: code name, rank, level, de / en name):
  - **4136** `plechi_desert_boss1`, BOSS, Lv 92: Wüstenkreatur / Desert Creature
  - **4137** `plechi_desert_boss2`, BOSS, Lv 94: Brutale uralte Naga / Brutal Ancient Naga
  - **4138** `plechi_desert_boss3`, BOSS, Lv 97: Schatten des Anubis / Shade of Anubis
- Not these: 4135 "Kreatur des Anubis" (a normal S_KNIGHT mob), 4157 "Anubis" (dungeon boss in the Pyramide des Anubis).
- Respawn: the in-game wiki says "Wiederkehr: 10 Min." for field bosses (`js/game/wiki.js respawnText`, data from the server's 'wiki' message, `w.respawn[map][vnum]` in seconds).

## Channels (`js/game/channels.js`)
- A map can exist several times ("channels"); each copy has its own monsters. Chat, groups, guilds, auction are one world.
- `game.channel`: 1..8 (`CH_MAX = 8`), **25 = PvP** (`CH_PVP`), 99 = GLOBAL (`CH_SHARED`: dungeons, Kolosseum, the first map of each empire), 0 = none.
- Map key per channel: `name` for channel 1, `name#cN` for channel N (`name#c1` = exactly channel 1).
- Set in `js/main.js` on 'enter': `game.channel = m.ch || 0`.
- Channel window (`js/ui/channel.js`): asks the server with `{ t: 'chs' }`, gets `{ ch, list: [[channel, load], ...], group, wait, pvpWait }` (`wait` = seconds until the next hop). No boss info for any channel; changing = `{ t: 'channel', ch }`.
- Channel hop cooldown: the client default `hop: 60` s, but the user sees **20 s** live (server setting). You land on the same spot.

## What the page knows (`window.game`, `js/game/game.js`, `js/game/remote.js`)
- `window.game` is global (`main.js`: `window.game = game`), created after login (`loadWorld`).
- `game.mapName` (base map name), `game.channel`, `game.loading` (true while a map loads), `game.player` (`x`, `y` in metres).
- A monster's `hp` comes from its spawn data (`remote.js apply(t)`: `t = [vid, x*10, y*10, rot, st, hp, mhp, lv]`); whether the server always fills `hp` isn't confirmed live, so the timer never takes a missing `hp` as dead.
- `game.entities[]`: the player + everything in view. Each: `kind` ('pc', 'mob', 'item', ...), `vid`, `vnum` (monster id), `x`, `y`, `hp`, `maxHp`, `dead` (server state `st === 4`), `removed`.
- Snapshots (`'s'` message, `onSnapshot`): `a` = entities coming into view, `m` = moves/updates, `d` = vids leaving view. Only what's near the player: **other channels and far parts of the map are invisible to the client.**
- Transport: one WebSocket `wss://projectidle.eu/ws`, JSON, bundles `{ t: 'b', l: [...] }` (`js/net/net.js`). `game.net.ws` is the socket.
- `game.net`'s handlers: `'dmg'` (damage, `m.f` flags), `'dead'`/`'alive'` (the own character), `'wb'` (the world boss in the Kolosseum, not field bosses).

## Auction house (Auktionshaus): `js/game/auction.js`, `js/ui/auction.js`
- The Auktionator (NPC vnum 20420) stands in the first village of each empire; talking to him opens the window, which sends `{ t: 'auc', npc, op: 'open' }` (with `v`, `b` when it already has a list).
- The server answers with **the whole market**: `op: 'all'` (+ `'part'` for long lists) `{ list: [offer...], v, b, me }`; search, filters and sorting all run in the client over that list. While the window is open: live `'add'` / `'set'` / `'del'` per offer (with a running change number `v`), `'delta'` on reopen. Closing sends `op: 'close'` (no more live changes; the list stays in memory, getting stale).
- Offer: `id`, `p` (price **per piece**, Yang), `s` (seller's character id), `sn` (seller's name), `e` (end time, ms; the client keeps a clock skew), `it` (the item as the game stores it: `v` vnum, `c` count, `a` bonuses `[[type, value], ...]`, plus rarity / sockets / quality fields, see `ItemInstance.from` in `js/game/items.js`). Item names come from `DB.items[v]` (game data).
- The page keeps it at `window.game.ui.auction.offers` (a Map id -> offer), `.ver` = change number.
- `op: 'me'`: your own Abholfach (`g` Yang, `it` items) and the history of your own offers, sales and purchases. `op: 'box'` at every login: what waits in the Abholfach. **No market-wide sale history**: past sale prices of others aren't sent, only the offers up right now.
- Live changes: `add` `{ o: offer }`; `set` `{ id, c }` = the offer's count went down = **someone bought (old - new) pieces at `p`** (a sure sale); `del` `{ id }` = gone: bought out, taken back, ran out or removed by the team (not told which; before `e` it's a buy-out or a take-back).
- Own history `me.h`: rows `[t, kind, vnum, count, yang, who]`, kind = `sold` (to who) / `buy` (from who) / `list` / `cancel` / `back` (ran out) / `team`. Comes with `all` / `delta` / `me`.
- Actions (the boss timer never sends any): the window's `send(o)` = `game.net.send({ t: 'auc', npc: npc.vid, ...o })`. `buy {id, n, p, v}` (the server compares item and price), `list {loc, v, n, p, d}` (`loc` = bag index or `[category, index]` of the special inventory, `game.player.inv.at(loc)`; `d` = days, the number 1 / 3 / 7 (makeSelect's `value` is the option value itself, a number; a string failed live), default 3), `cancel {id}` (fee not refunded; the item to the bag, the Abholfach without room), `take {}` (Abholfach).
- Answers: `auc` `{op:'done', a:'list'|'buy'}`, `{op:'far'}` (too far: the window closes); refusals come as `{t:'err', text}` (main.js shows them in chat), no request id. `game.net.on(type, fn)` subscribes (returns the unsubscribe), `game.net.wait(...types)`.
- The window's own checks (js/ui/auction.js `buy`, `sellState`): `auctionCfg.on`, own offer (`o.s === game.player.save.id`), Yang debt (`hasDebt`, js/game/debt.js) locks buying, total ≤ `game.player.gold`; listing: `listError(it)`, `isPreDebtItem`, places `auctionCfg.slots` (+ VIP), total ≤ `AUCTION_MAX_PRICE` (5kkk), fee ≤ gold (in debt the fee goes on the debt). VIP: own fee / tax rates (`ui.auction.vip`, `feePct`, `taxPct`).

## Private messages (Messenger): `js/ui/messenger.js`, `js/ui/friends.js`
- The friend window's Messenger is `game.ui.friends.ms`; it sends `game.net.send({ t: 'pm', ...o })`. Ops out: `convs` (the list), `open {id | name}` (history), `more {id, before}`, `read {id}`, `typing {id}`, `send {to: character id, text (max 500), items?, k}` (k = its counter `ms.k`), `clear {id}`. Whispers of the chat (/w Name) land there too.
- In (net `pm`): `convs {l: [{id, name, u, t, l}]}`, `hist {id, who, m: [...], more, seen, older}`, `msg {id (the other character), who, m: {f (from id), x (text), t, n, it}, k (yours, on your own), off (not online), via}`, `seen`, `typing`, `cleared`, `err {text, k}`. Web links only from the team / mentors (server refuses others).

## Login, reconnect, captcha (`js/main.js`, `net/net.js`, `ui/reconnect.js`, `ui/botcheck.js`, `ui/dgcaptcha.js`, `ui/fortune.js`; read 2026-12-10)
- Saved login: `localStorage['m2idle.token']` (`.2` for the desktop client's second slot); at load `{t:'resume', token}`, else the login form (inputs `autocomplete` username / current-password; Chromium hides an autofilled password from scripts until a real click, so a script can't use Opera's saved password).
- Lost connection / server update (`net 'close'`, `'restart'`): the world stays under a box "Verbindung unterbrochen" / "Server-Update", `game.offline = true`, the client reconnects by itself forever (backoff ≤ ~5 s; maintenance: every 30 s), resumes with the token and plays the same character again (`relink`); a new build reloads the page and goes straight back in. After 2 min the box also offers "Seite neu laden". An invalid token (expired, new password, banned) -> token wiped, page reloads to the login.
- Keep-alive: a ping every 10 s; nothing back within 20 s = closed (code 4000).
- Kicked (`net 'kicked' {text}`: the team, or a login elsewhere): a message box "Verbindung getrennt", OK reloads the page; **never back by itself**. In the two-account view the same account in both slots is logged out again in the second (`slotDup`).
- Straight back in after a reload: `sessionStorage['m2idle.rejoin'] = character id` (ui/lang.js REJOIN_KEY); the 'chars' handler plays it (`game.rejoined = true`: the login bonus window doesn't open by itself then). The game uses this for its own reloads (new version, language, lost WebGL).
- Character selection: `menu.select(chars)`, each menu screen replaces the one before (`menu.screen` clears #ui).
- Login bot check ("Sicherheitsprüfung", ui/botcheck.js): a proof of work the page computes by itself (`pow`), "Kein Bot"; nothing to click. The real **captcha** is hCaptcha before the n-th dungeon run in a row (`dg` op `cap` {p:'hcaptcha', k: sitekey} -> box `.dg-cap` "Sicherheitsprüfung: Mehrere Dungeons hintereinander", the widget outside #ui; `done` closes it). The page CSP allows hCaptcha only.
- Login bonus (ui/fortune.js): `game.ui.fortune.dailyReady`; `dailyWin.show()` / `claim()` -> `{t:'fortune', op:'claim'}`, answer `fortune` op `claim` {ok, rows | err}; new day at Berlin midnight. Its window opens at a real login (not after a rejoin). Also there: Rad des Schicksals (wheel, see "Heldenruf and Rad des Schicksals"), Vote4Buff (the "Täglich" tab, ui/dailyhub.js).
- Offline EXP is settled by the server at the next entry; nothing to claim.
- Auction window after a reconnect: still looks open (`ui.auction.open`), the server sends nothing until it is opened again; `auction.nearbyAuctioneer()` (NPC 20420 in reach) + `auction.show(npc)` = what talking to him does.

## Trade between players (Handel): `js/ui/trade.js`, `game/debt.js`; server texts from `data/lang/en/ui.json` (read 2026-12-10)
- The only way to hand Yang to another character: the trade window ("like the exchange of Metin2", server/trade.js, not public). No mail with Yang, no give command; the guild treasury and the auction house are detours.
- Network (`game.ui.trade.send(o)` = `game.net.send({ t: 'trade', ...o })`): `req {vid}` (the other one's entity vid: **they must be in view**, `game.byVid`; the menus offer "Handeln" only then), the other side gets net `treq {id, name, lv, secs}` (an ask box, 30 s) and answers `accept {id}` / `decline {id}`. Then both get net `trade {s}`: `s = { mine: {items: [{p, loc, item}], gold, ok}, theirs: {name, lv, items, gold, ok}, wait }`, `s = null` = the window closed (done or cancelled: same message, tell them apart by the Yang). In the window: `gold {v}` (the own Yang put in, a whole number; the input takes 10 digits), `add {loc, at?}` / `remove {i}` (items), `ok {on: true|false}` (accept / take back), `cancel {}`.
- Every change clears both acceptances; **an acceptance counts only 2 s after the last change** (`s.wait` seconds; the button counts down). Both `ok` -> the server swaps and closes the window; chat "Handel mit {0} abgeschlossen. Erhalten: {1}." (`Trade with {0} completed. Received: {1}.`).
- Refusals come as `{t:'err', text}` (chat, in the player's language), e.g. "{0} ist zu weit entfernt." / "Ihr seid zu weit voneinander entfernt.", "Der Handel wurde abgebrochen (zu weit entfernt)." (walked apart during the trade), "Du handelst bereits.", "Einer von euch handelt bereits.", "{0} handelt gerade mit jemand anderem.", "{0} möchte nicht handeln." (declined), "{0} kann derzeit nicht handeln.", "Im Moment kann nicht gehandelt werden.", "Nicht genug Yang.", "So viel Yang kannst du nicht tragen.", "Du hast offene Yang-Schulden und kannst derzeit nicht handeln.", "Der Handel wurde wegen einer Yang-Schuldenstrafe abgebrochen.", "Der Handel wurde abgebrochen ({0} ist nicht mehr da).".
- **Same channel only** (the in-game guide: "Handel, Duelle und gemeinsame EXP gibt es nur im selben Channel"); other channels are invisible anyway. The server's trade distance isn't in the client (Metin2's was 10 m; the game's group range is 50 m); not measured live yet.
- **Cap**: no per-trade cap in the client, but a character holds at most `MAX_GOLD` = 5,000,000,000 Yang (`game/debt.js`; `giveGold` clips at it); the server refuses a trade that would go over ("So viel Yang kannst du nicht tragen.").
- **Yang debt** (RMT penalty, account-wide, `hasDebt(player)` = `player.debt.left > 0`) locks trading for that account (the window shows "Handel ist während aktiver Yang-Schulden gesperrt."); Yang coming in pays the debt first.
- While a trade is open many things refuse ("Beende zuerst den Handel."): storage, commands, the bonus window.
- The team's panel has a review list "Werbe-Farmen, Bot-Programme und auffällige Handelsgruppen" (`Handelsgruppe um {0}`): trading groups get looked at. Two accounts in one window is an official feature (two-account view), so trading between them is normal play, but many automatic trades between the same two may land on that list.
- Position / place of the own character: `game.player.x`, `.y` (metres), `game.player.vid`, `game.mapName`, `game.channel`; another player in view: an entity with `kind 'pc'` and `name` in `game.byVid` (`ui/chatname.js inView`).
- **Items in the trade window** (`js/ui/trade.js`, read 2026-12-14): 12 places a side, 4 x 3 like the bag; weapons and armour take 2-3 places one under the other (`itemSize`), the server picks the place (`p` = the top one; a drop sends `at`). In: `add {loc}` (bag index or `[category, index]` of the special inventory; drag or right click), a whole bag stack; a special-inventory stack can be cut: a click on it in the window opens an amount box that sends `add {loc, n}` for the same loc again. Out: `remove {i}` (the entry's index). Locked pieces (`isPinned`, "Dieser Gegenstand ist gesperrt. Entsperre ihn zuerst.") and debt refuse in the client. State entries: `{ p, loc, item }` (item = the piece's JSON with its count in `c`).
- Server side not public: whether `add {loc, n}` works for a piece not yet in the window, how it checks room (with or without what leaves), its "no room" text. PI Market sends `add {loc, n}` and sets the amount again if the window shows the whole stack.

## Items, stacks, bag (`js/game/items.js`; read 2026-12-14)
- Bag: pages of 5 x 9 = 45 places, 2 pages + up to 2 bought (`save.bagx`, `BAG_EXTRA_MAX`); `inv.bag` = one entry per place, a 2- / 3-high piece sits at its top place (`size`, `ownerSlot`, `fits`). Special inventory (Sonderinventar): `inv.special[cat]`, cats `book upgrade stone fish camp ds supply`, 3 pages of 45 each; `specialCat(proto, vnum)` says which.
- Stacks: `STACK_MAX` = 9,999 a place (bag and special). What stacks: `ITEM_STACKABLE` or anything of the special inventory (`isStackable`; never Elixier der Sonne / des Mondes). Same kind (`sameKind`): vnum, no bonuses, socket 0, bound, debt lock, rarity, quality, brewed, permanent.
- What comes in (trade, buy, loot) goes through `Inventory.place`: a tool into its empty slot; special pieces onto a stack of their kind up to 9,999, then a free place of their page; a Drachenstein only there; stackables onto a bag stack of their kind, then the first place the piece fits. `addWhole` = all or nothing.
- Never traded: bound (`isBound` = `noTrade`: Idle-Coin buys, team gifts, `proto.bind`; never ordinary potions or Drachenstein items) and locked (`pin`) pieces; pre-debt pieces (`debtLock` / `dl`, `game/debt.js itemDebtLock`) can't go on the auction or stack with new ones (PI Market leaves them out of trades too).

## Translations (`data/lang/`; read 2026-12-11)
- German is the source: `data/items.json` (`{vnum: {name, ...}}`, 1.8 MB) and `data/locale.json` (TOOLTIP_* texts). There is no `data/lang/de/`.
- Other languages (en, pl, cs, hu, it, pt, ro, tr): `data/lang/<l>/ui.json` (German text -> translation, ~14.7k keys, a key may start with "Context::"; `{n}` placeholders) and `data/lang/<l>/game.json` (`items` by vnum, `locale` with TOOLTIP_* bonus texts using %d, plus mobs, itemdesc, skills). Static files, no-cache + etag; not fetchable from other origins (CORS).
- Bonus names: `js/game/applies.js` builds them from `TOOLTIP_APPLY_*` / other `TOOLTIP_*` keys.

## Item quality (`js/game/brewq.js`, `itemfx.js`, `actions.js`; read 2026-12-10/11)
- Stored on the piece. Items with quality: grilled fish 27863-27884, the Taus, and the four brewed potions 27003 / 27006 / 27102 / 27105 (usual Lebens- / Manatränke count as 40 % by the game's rule).
- Effect: Lebens- / Manatrank heal by quality (40 % = 40 %); buffs scale strength and duration, so the effect is quality² (75 % = 56 %).

## Heldenruf and Rad des Schicksals (`js/ui/heroes.js`, `game/heroes.js`, `ui/fortune.js`, `game/fortune.js`; read 2026-12-14)
- **Heldenruf** (key L, menu "Heldenruf", from level 5 `HERO_LEVEL`): a hero tavern, per character (`game.player.save.heroes` = `{ rank, fame, tickets, roster, runs, offers, rev }`). Window `game.ui.camp` (class CampWindow of ui/heroes.js; `now()` = server seconds via `save.campT`). Board: 3 offers (`HERO_OFFERS`), new ones at midnight; runs at the same time `heroRunSlots(rank)` = 2 / 3 (rank 6) / 4 (rank 12); durations 5 min-8 h; missions can't be cancelled; they run on offline.
- Commands (the window's own `sendHero(op, ...)` = `game.act('heroes', op, ...)` = `{t:'act', a:'heroes', args}`): `claim, 0` (all that are back; a run id for one), `sendAll, plan` (plan = `heroBoardTeams(h, picks).plan` = `[[offerId, heroIds], ...]`: as many as places are free, longest first, **none under 50 % success** `HERO_SAFE`), `send, offerId, ids`, `summon, 1|10`, `star, id`, `starAll`. Answer: net `reply` with `m.heroes` = `{ rev, no (refusal text), sent, claim: { runs[{ok, region, title, gold, xp}], items[[v,n,rar,b]], gold, coins, tickets, ups, ranks }, summon, stars }`, the new state follows (rev).
- **Costs: none.** Sending and claiming are free; loot goes to the bag (full bag: the mailbox). Summoning costs summon tickets (earned by missions, ranks, 250 kills / a dungeon, at most 5 a day per account), not Yang and not premium.
- A run that is back blocks its place and heroes until claimed (the window's "Erst abholen"). The menu button glows while loot waits or nobody is away.
- **Rad des Schicksals** (wheel, tab "Täglich" at the left, from level 15 `WHEEL_LV`): **per account** (a second character of the same account doesn't spin again); once every `cfg.wheel.mins` minutes (default 60; the team sets 2-16 fields and the wait on its admin page); three wheels by level (15-50, 51-75, 76+). **Free**: no Yang, no item, no premium; no paid extra spins in the client.
- State: `game.ui.fortune` (FortuneUI): `wheelReady` (on, level ok, `readyAt` passed + 250 ms), `wheelState()` = `{ on, ready, locked, left (ms), time }`, `readyAt` (performance.now based), `wheelWin.full()` = no room for some field's items (the server refuses; the button says "VOLL"), `wheelWin.anim` (a spin running). Server state on `{t:'fortune', op:'state'}`.
- Spin (the button in the middle: `wheelWin.spin()`): sends `{t:'fortune', op:'spin'}` -> `fortune` op `spin` `{ ok, i (field), k (wheel), id, big | err }`; when the wheel stands (animation, or at the latest 8 s later in a hidden tab) the window sends `op 'done'`, then the server gives the prize: `fortune` op `won` `{ id, big, rows [[icon, text]] }` and a chat line "Rad des Schicksals: ...". Works with the window closed. Big wins are announced to all players.
- Login bonus (same module): see "Login, reconnect, captcha".

## Things to keep in mind
- Page CSP: `script-src 'self'` (+ hCaptcha), `style-src 'unsafe-inline'` allowed. MV3 content scripts in `world: "MAIN"` still run.
- The page reports its JS errors to the server (`js/net/oops.js`), filtering extension / userscript errors as noise (`js/net/errnoise.js`). Our scripts never throw into the page anyway.
- `js/net/clientinfo.js` sends `navigator.webdriver` (automation check, `server/farms.js`). Nothing in the client looks for extensions.
- A hidden tab throttles timers to about once a minute (the game says so in `net.js`); WebSocket messages still arrive at once. That's why `watch.js` also runs on socket messages.
- The game's rules come from the server after login: not read yet. Check them (or ask on their Discord) before adding anything that acts in the game.
- The "two-account view" (`js/net/slot.js`, `js/ui/slothost.js`) puts game slots in frames; the extension only watches the top page.
