// PI Boss Timer: the timer logic. No DOM, no chrome.* here, so node can test it (tests/timers.test.js).
// Loaded as a plain script in the extension (content script + popup: sets globalThis.PBT) and with require() in node.
(function (root) {
  'use strict';

  // the maps with field bosses and their bosses (game/areamaps.js AREA_MAPS .bosses, names from game/plechimobs.js of the
  // game client, docs/game-facts.md). A vnum belongs to one map only, so cells / spots / the log stay keyed by vnum.
  // respawnS: the map's own respawn when known (else settings.respawnS); watch.js has the same keys and vnums (a test checks)
  const MAPS = [
    { key: 'plechito_desert_map_01', name: 'Sand des Leidens', bosses: [
      { vnum: 4136, short: 'Wüste', name: 'Wüstenkreatur' },
      { vnum: 4137, short: 'Naga', name: 'Brutale uralte Naga' },
      { vnum: 4138, short: 'Anubis', name: 'Schatten des Anubis' },
    ] },
    { key: 'plechi_summer2018', name: 'Sommerinsel', bosses: [
      { vnum: 4463, short: 'Insel', name: 'Herrscher der Insel' },
      { vnum: 987, short: 'Pirat', name: 'Piratenherrscher' },
      { vnum: 4476, short: 'Tiefe', name: 'Herrscher der Tiefe' },
    ] },
  ];
  for (const m of MAPS) for (const b of m.bosses) b.map = m.key;
  const BOSSES = MAPS.flatMap(m => m.bosses);
  const VNUMS = BOSSES.map(b => b.vnum);
  // the first map (the only one before Sommerinsel came)
  const MAP = MAPS[0].key;
  // game.channel: 1..8, the PvP channel is 25 (game/channels.js CH_PVP)
  const PVP = 25;
  const CHANNELS = [1, 2, 3, 4, 5, 6, 7, 8, PVP];
  const chLabel = ch => (ch === PVP ? 'PvP' : `CH${ch}`);

  // missCheck: a boss not at its spot counts as down (the hop scan); can be switched off in the panel
  const DEFAULTS = { respawnS: 600, hopS: 20, missCheck: true };
  // after arriving on a channel: nothing is read this long (the old channel's monsters may still be in the list)
  const ARRIVE_IGNORE_MS = 1500;
  // after arriving on a channel: wait this long before a boss that isn't at its spot can count as missing
  const ARRIVE_GRACE_MS = 5000;
  // ... and it must be missing this long in a row
  const MISS_HOLD_MS = 3000;
  // a timer that ran out this short ago isn't contradicted by a boss not being there yet
  const DUE_GRACE_MS = 15000;
  // missing only when its spot is this close: this share of the farthest distance that boss itself was ever seen from
  const SEEN_SHARE = 0.7;
  // no "missing" before a boss was seen from at least this far (game metres)
  const MIN_SEEN = 8;
  // the tracker's event list (shown in the panel) keeps this many
  const EVENTS_MAX = 30;

  const key = (ch, vnum) => `${ch}:${vnum}`;
  // the map entry of a game map name ('name' or 'name#cN'), else null
  const mapOf = name => (typeof name === 'string' && MAPS.find(m => name === m.key || name.startsWith(m.key + '#'))) || null;
  const mapByKey = k => MAPS.find(m => m.key === k) || null;
  const isBossMap = name => !!mapOf(name);
  const bossOf = vnum => BOSSES.find(b => b.vnum === vnum) || null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const half = v => Math.round(v * 2) / 2;

  // the kill log keeps this many kills (newest last)
  const LOG_MAX = 2000;
  // a manual kill or reset this soon after a manual kill of the same cell corrects it (no second log line)
  const FIX_MS = 60000;

  function emptyState() {
    // spots: where each boss stands; seenDist: the farthest each boss was seen from (both learned, the same on every channel)
    return { v: 1, cells: {}, spots: {}, seenDist: {}, log: [], settings: { ...DEFAULTS } };
  }

  // a state from storage, filled up to the current shape
  function normalize(s) {
    const e = emptyState();
    if (!s || typeof s !== 'object') return e;
    return {
      v: 1,
      cells: s.cells && typeof s.cells === 'object' ? s.cells : {},
      spots: s.spots && typeof s.spots === 'object' ? s.spots : {},
      seenDist: s.seenDist && typeof s.seenDist === 'object' ? s.seenDist : {},
      log: Array.isArray(s.log) ? s.log : [],
      settings: { ...DEFAULTS, ...(s.settings || {}) },
    };
  }

  const respawnMs = (state, vnum) => (mapByKey(bossOf(vnum)?.map)?.respawnS ?? state.settings?.respawnS ?? DEFAULTS.respawnS) * 1000;

  // ---------------------------------------------------------------- changes (they change state, return true if anything changed)

  // killed at t (auto: seen dying; manual: a button). now = when it was entered (a "killed 5 min ago" has t < now).
  // Every kill goes into the kill log; a manual kill right after a manual kill of the same cell replaces that line.
  function kill(state, ch, vnum, t, src = 'manual', now = t) {
    state.cells[key(ch, vnum)] = { st: 'down', at: t, src };
    const log = state.log || (state.log = []);
    const i = recentManual(log, ch, vnum, now);
    const line = { at: t, ch, vnum, src, set: now };
    if (src === 'manual' && i >= 0) log[i] = line; else log.push(line);
    if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
    return true;
  }

  // the index of the last log line of this cell if it was a manual kill entered less than FIX_MS ago, else -1
  function recentManual(log, ch, vnum, now) {
    for (let i = log.length - 1; i >= 0; i--) {
      const l = log[i];
      if (l.ch !== ch || l.vnum !== vnum) continue;
      return l.src === 'manual' && now - (l.set ?? l.at) < FIX_MS ? i : -1;
    }
    return -1;
  }

  // seen alive at t
  function seenAlive(state, ch, vnum, t) {
    const c = state.cells[key(ch, vnum)];
    if (c && c.st === 'up') return false;
    state.cells[key(ch, vnum)] = { st: 'up', at: t };
    return true;
  }

  // its spot was in view at t and it wasn't there: down, kill time unknown (at the latest now)
  function missed(state, ch, vnum, t) {
    const k = key(ch, vnum), c = state.cells[k];
    if (c && c.st !== 'up') {
      // a running timer (known kill or an earlier miss) stays
      const end = c.at + respawnMs(state, vnum);
      if (t < end + DUE_GRACE_MS) return false;
    }
    state.cells[k] = { st: 'missed', at: t };
    return true;
  }

  // back to unknown; a manual kill entered less than a minute ago leaves the log too (a misclick)
  function reset(state, ch, vnum, now = Date.now()) {
    const k = key(ch, vnum);
    if (!state.cells[k]) return false;
    delete state.cells[k];
    const i = recentManual(state.log || [], ch, vnum, now);
    if (i >= 0) state.log.splice(i, 1);
    return true;
  }

  // every timer, or only those of one map (its key)
  function resetAll(state, mapKey = null) {
    let had = false;
    for (const k of Object.keys(state.cells)) {
      if (mapKey && bossOf(Number(k.split(':')[1]))?.map !== mapKey) continue;
      delete state.cells[k];
      had = true;
    }
    return had;
  }

  // a button: 'kill' (now), 'ago:<min>', 'reset'
  function action(state, ch, vnum, act, t) {
    if (act === 'kill') return kill(state, ch, vnum, t, 'manual', t);
    if (act === 'reset') return reset(state, ch, vnum, t);
    const m = /^ago:(\d+(?:\.\d+)?)$/.exec(act || '');
    if (m) return kill(state, ch, vnum, t - Number(m[1]) * 60000, 'manual', t);
    return false;
  }

  // ---------------------------------------------------------------- what a cell shows

  // { kind: 'unknown' | 'up' | 'due' | 'count' | 'bound', left (s), text, src, at }
  function cellView(state, ch, vnum, now) {
    const c = state.cells[key(ch, vnum)];
    if (!c) return { kind: 'unknown', left: 0, text: '–' };
    if (c.st === 'up') return { kind: 'up', left: 0, text: 'UP', at: c.at };
    const left = Math.ceil((c.at + respawnMs(state, vnum) - now) / 1000);
    if (left <= 0) return { kind: 'due', left: 0, text: 'UP', src: c.src || 'missed', at: c.at };
    const text = fmt(left);
    if (c.st === 'missed') return { kind: 'bound', left, text: '≤' + text, src: 'missed', at: c.at };
    return { kind: 'count', left, text, src: c.src, at: c.at };
  }

  function fmt(s) {
    s = Math.max(0, Math.ceil(s));
    const m = Math.floor(s / 60), r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  // ---------------------------------------------------------------- CSV export (Excel, Google Sheets)

  // dates as "2026-12-06 23:41:05" in local time: Excel and Sheets read that as a date + time in every language
  const pad = n => String(n).padStart(2, '0');
  function fmtDate(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  // for file names: 2026-12-06_2341
  const fileStamp = ms => fmtDate(ms).slice(0, 16).replace(' ', '_').replace(':', '');

  // the column separator Excel expects: ';' where the decimal mark is a comma (German and most of Europe), else ','
  // (Google Sheets detects either)
  function csvSep(locale) {
    try { return (1.5).toLocaleString(locale).includes(',') ? ';' : ','; } catch { return ','; }
  }

  function csvCell(v, sep) {
    const s = v == null ? '' : String(v);
    return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  // UTF-8 with BOM (Excel shows ü only with it), CRLF line ends
  function toCsv(rows, sep) {
    return '﻿' + rows.map(r => r.map(c => csvCell(c, sep)).join(sep)).join('\r\n') + '\r\n';
  }

  const bossName = vnum => bossOf(vnum)?.name ?? String(vnum);
  const mapName = vnum => mapByKey(bossOf(vnum)?.map)?.name ?? '';
  const HOW = { auto: 'Seen dying', manual: 'Entered by hand', missed: 'Missing at its spot' };

  // the timers right now: one line per channel and boss
  function timersRows(state, now) {
    const rows = [['Map', 'Channel', 'Boss', 'Status', 'Back in (s)', 'Back at', 'Killed at', 'How we know', 'Seen alive at']];
    for (const m of MAPS) for (const ch of CHANNELS) {
      for (const b of m.bosses) {
        const rs = respawnMs(state, b.vnum);
        const c = state.cells[key(ch, b.vnum)], v = cellView(state, ch, b.vnum, now);
        const back = c && c.st !== 'up' ? c.at + rs : null;
        const status = {
          unknown: 'Unknown', up: 'Up', due: 'Up (timer ran out)', count: 'Down', bound: 'Down (back by "Back at" at the latest)',
        }[v.kind];
        rows.push([
          m.name, chLabel(ch), b.name, status,
          v.kind === 'count' || v.kind === 'bound' ? v.left : '',
          back != null ? fmtDate(back) : '',
          c && c.st === 'down' ? fmtDate(c.at) : '',
          c ? (c.st === 'up' ? 'Seen alive' : HOW[c.st === 'missed' ? 'missed' : c.src] || '') : '',
          c && c.st === 'up' ? fmtDate(c.at) : '',
        ]);
      }
    }
    return rows;
  }

  // every kill in the log, newest first
  function logRows(state) {
    const rows = [['Killed at', 'Map', 'Channel', 'Boss', 'How we know', 'Back at']];
    for (const l of [...(state.log || [])].sort((a, b) => b.at - a.at)) {
      rows.push([fmtDate(l.at), mapName(l.vnum), chLabel(l.ch), bossName(l.vnum), HOW[l.src] || l.src, fmtDate(l.at + respawnMs(state, l.vnum))]);
    }
    return rows;
  }

  // { name, text } of a CSV file: what = 'timers' | 'log'
  function exportCsv(state, what, now, locale) {
    const sep = csvSep(locale);
    const rows = what === 'log' ? logRows(state) : timersRows(state, now);
    return { name: `pi-boss-${what === 'log' ? 'kill-log' : 'timers'}_${fileStamp(now)}.csv`, text: toCsv(rows, sep) };
  }

  // ---------------------------------------------------------------- reading the game (one tracker per game tab)

  // obs (from watch.js): { map, ch, loading, me: {x, y} | null, bosses: [{ vnum, x, y, hp, mhp, dead }], far }
  // far = the farthest entity from the player right now (the view range is learned from it)
  function createTracker() {
    return {
      map: null, ch: null, arrivedAt: 0, lastCh: null, lastMap: null, hopAt: 0, prev: new Map(), missSince: new Map(),
      // what happened and why, newest last: { t, ch, vnum, what, why } (the panel's log)
      events: [],

      note(t, ch, vnum, what, why) {
        this.events.push({ t, ch, vnum, what, why });
        if (this.events.length > EVENTS_MAX) this.events.shift();
      },

      // returns true if state changed (save it)
      observe(state, obs, now) {
        const m = obs && mapOf(obs.map);
        if (!obs || obs.loading || !obs.me || !m || !CHANNELS.includes(obs.ch)) {
          this.ch = null;
          this.prev = new Map();
          this.missSince = new Map();
          return false;
        }
        let changed = false;
        if (obs.ch !== this.ch || obs.map !== this.map) {
          // a channel hop = same map, other channel (travelling to another map isn't one)
          if (this.lastCh != null && this.lastCh !== obs.ch && this.lastMap === m.key) this.hopAt = now;
          this.map = obs.map; this.ch = obs.ch; this.lastCh = obs.ch; this.lastMap = m.key;
          this.arrivedAt = now;
          this.prev = new Map();
          this.missSince = new Map();
        }
        const ch = obs.ch, here = now - this.arrivedAt;
        if (here < ARRIVE_IGNORE_MS) return false;
        const settled = here >= ARRIVE_GRACE_MS;
        const seenDist = state.seenDist || (state.seenDist = {});
        const vnums = m.bosses.map(b => b.vnum);

        const seen = new Set();
        for (const b of obs.bosses || []) {
          if (!vnums.includes(b.vnum)) continue;
          seen.add(b.vnum);
          this.missSince.delete(b.vnum);
          const prev = this.prev.get(b.vnum);
          // dead only by the game's own dead state or an HP that is really 0 (a missing HP is no death)
          const dead = b.dead === true || (Number.isFinite(b.hp) && b.hp <= 0);
          if (dead) {
            if (prev && !prev.dead) {
              changed = kill(state, ch, b.vnum, now, 'auto') || changed;
              this.note(now, ch, b.vnum, 'killed', 'seen dying');
            } else if (!prev) {
              // came into view already dead: died just now, not seen how - like missing
              if (missed(state, ch, b.vnum, now)) { changed = true; this.note(now, ch, b.vnum, 'down', 'already dead when it came into view'); }
            }
          } else {
            if (seenAlive(state, ch, b.vnum, now)) { changed = true; this.note(now, ch, b.vnum, 'up', 'seen alive'); }
            changed = learnSpot(state, b) || changed;
            const d = Math.hypot(b.x - obs.me.x, b.y - obs.me.y);
            if (Number.isFinite(d) && half(d) > (seenDist[b.vnum] || 0)) { seenDist[b.vnum] = half(d); changed = true; }
          }
          this.prev.set(b.vnum, { dead });
        }

        for (const vnum of vnums) {
          if (seen.has(vnum)) continue;
          this.prev.delete(vnum);
          const spot = state.spots[vnum], far = seenDist[vnum] || 0;
          const close = spot && far >= MIN_SEEN && dist(obs.me, spot) <= far * SEEN_SHARE;
          if (!settled || !close || state.settings?.missCheck === false) { this.missSince.delete(vnum); continue; }
          if (!this.missSince.has(vnum)) this.missSince.set(vnum, now);
          if (now - this.missSince.get(vnum) < MISS_HOLD_MS) continue;
          if (missed(state, ch, vnum, now)) {
            changed = true;
            this.note(now, ch, vnum, 'down', `not at its spot ${Math.round(dist(obs.me, spot))} m away (seen from up to ${Math.round(far)} m)`);
          }
        }
        return changed;
      },

      // seconds until the next channel change is allowed (0 = now)
      hopLeft(state, now) {
        if (!this.hopAt) return 0;
        const left = (state.settings?.hopS ?? DEFAULTS.hopS) - (now - this.hopAt) / 1000;
        return left > 0 ? Math.ceil(left) : 0;
      },
    };
  }

  // where a boss stands: the first sighting, then pulled a little toward every sighting at full HP (at its spawn, not chasing)
  function learnSpot(state, b) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return false;
    const s = state.spots[b.vnum];
    if (!s) { state.spots[b.vnum] = { x: half(b.x), y: half(b.y) }; return true; }
    if (!(b.mhp > 0 && b.hp >= b.mhp)) return false;
    const nx = half(s.x * 0.9 + b.x * 0.1), ny = half(s.y * 0.9 + b.y * 0.1);
    if (nx === s.x && ny === s.y) return false;
    state.spots[b.vnum] = { x: nx, y: ny };
    return true;
  }

  const api = {
    MAPS, MAP, BOSSES, VNUMS, mapOf, mapByKey, bossOf, PVP, CHANNELS, DEFAULTS, ARRIVE_IGNORE_MS, ARRIVE_GRACE_MS, MISS_HOLD_MS, DUE_GRACE_MS,
    SEEN_SHARE, MIN_SEEN, EVENTS_MAX,
    chLabel, key, isBossMap, emptyState, normalize, kill, seenAlive, missed, reset, resetAll, action,
    cellView, fmt, createTracker, learnSpot,
    LOG_MAX, FIX_MS, fmtDate, csvSep, csvCell, toCsv, timersRows, logRows, exportCsv,
  };
  root.PBT = Object.assign(root.PBT || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
