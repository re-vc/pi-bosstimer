// PI Boss Timer: runs inside the game page (content script, world MAIN), because only there window.game is visible.
// Read-only: it never calls a game function, never sends anything to the game server and never changes the page.
// It reads what the client already knows (the map, the channel, the entities in view) and hands it to overlay.js
// (isolated world) as a DOM event 'pbt:obs' with a JSON string.
// When: every 250 ms, and on the game's own WebSocket messages (a listener next to the game's, at most every 200 ms) -
// a hidden tab throttles timers to once a minute, its socket messages still arrive at once.
(() => {
  'use strict';
  // after an update bg.js puts a new copy into the open tab: the newest one runs, older ones stop
  const gen = (window.__pbtWatchGen = (window.__pbtWatchGen || 0) + 1);
  const MAP = 'plechito_desert_map_01';
  const VNUMS = new Set([4136, 4137, 4138]);
  const MIN_GAP_MS = 200;
  let last = 0, ws = null;

  const onMap = m => typeof m === 'string' && (m === MAP || m.startsWith(MAP + '#'));

  function read() {
    const g = window.game;
    const p = g && g.player;
    if (!g || !p) return { none: true };
    const out = { map: g.mapName, ch: g.channel, loading: !!g.loading, me: null, bosses: [] };
    if (!onMap(g.mapName) || g.loading) return out;
    out.me = { x: p.x, y: p.y };
    for (const e of g.entities || []) {
      if (!e || e === p || e.removed || !VNUMS.has(e.vnum)) continue;
      // (hp as the game has it: a missing value stays missing, it is no death)
      out.bosses.push({ vnum: e.vnum, x: e.x, y: e.y, hp: e.hp, mhp: e.maxHp, dead: e.dead === true });
    }
    return out;
  }

  function tick() {
    try {
      if (window.__pbtWatchGen !== gen) { stop(); return; }
      const now = performance.now();
      if (now - last < MIN_GAP_MS) return;
      last = now;
      follow();
      document.dispatchEvent(new CustomEvent('pbt:obs', { detail: JSON.stringify(read()) }));
    } catch {
      // never into the page: the game reports page errors to its server
    }
  }

  // a listener on the game's current socket (it makes a new one after a reconnect)
  function follow() {
    const s = window.game?.net?.ws;
    if (s === ws) return;
    try { ws?.removeEventListener('message', tick); } catch {}
    ws = s || null;
    try { ws?.addEventListener('message', tick); } catch {}
  }

  const timer = setInterval(tick, 250);
  function stop() {
    clearInterval(timer);
    try { ws?.removeEventListener('message', tick); } catch {}
    ws = null;
  }
})();
