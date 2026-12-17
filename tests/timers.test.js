// node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../extension/timers.js');

const MAP = P.MAP;
const T0 = 1_000_000;
const obs = (o = {}) => ({ map: MAP, ch: 1, loading: false, me: { x: 100, y: 100 }, bosses: [], far: 30, ...o });
const boss = (vnum, o = {}) => ({ vnum, x: 110, y: 100, hp: 1000, mhp: 1000, dead: false, ...o });

test('channels: 1-8 and PvP = 25, labels', () => {
  assert.deepEqual(P.CHANNELS, [1, 2, 3, 4, 5, 6, 7, 8, 25]);
  assert.equal(P.chLabel(25), 'PvP');
  assert.equal(P.chLabel(3), 'CH3');
});

test('boss map: base name and channel keys, nothing else', () => {
  assert.ok(P.isBossMap(MAP));
  assert.ok(P.isBossMap(MAP + '#c4'));
  assert.ok(!P.isBossMap(MAP + '2'));
  assert.ok(!P.isBossMap('pidle_colosseum'));
  assert.ok(!P.isBossMap(undefined));
});

test('manual kill counts down 10 min, then shows UP (due)', () => {
  const s = P.emptyState();
  P.action(s, 2, 4137, 'kill', T0);
  let v = P.cellView(s, 2, 4137, T0 + 1000);
  assert.equal(v.kind, 'count');
  assert.equal(v.text, '9:59');
  assert.equal(v.src, 'manual');
  v = P.cellView(s, 2, 4137, T0 + 600_000);
  assert.equal(v.kind, 'due');
  assert.equal(v.text, 'UP');
});

test('killed N min ago and reset', () => {
  const s = P.emptyState();
  P.action(s, 25, 4138, 'ago:5', T0);
  assert.equal(P.cellView(s, 25, 4138, T0).text, '5:00');
  assert.ok(P.action(s, 25, 4138, 'reset', T0));
  assert.equal(P.cellView(s, 25, 4138, T0).kind, 'unknown');
  assert.ok(!P.action(s, 25, 4138, 'reset', T0));
  assert.ok(!P.action(s, 25, 4138, 'nonsense', T0));
});

test('respawn time comes from the settings', () => {
  const s = P.emptyState();
  s.settings.respawnS = 120;
  P.kill(s, 1, 4136, T0);
  assert.equal(P.cellView(s, 1, 4136, T0).text, '2:00');
});

test('seen alive -> UP, clears a running timer (a wrong manual start)', () => {
  const s = P.emptyState();
  P.kill(s, 1, 4136, T0);
  assert.ok(P.seenAlive(s, 1, 4136, T0 + 5000));
  assert.equal(P.cellView(s, 1, 4136, T0 + 5000).kind, 'up');
  assert.ok(!P.seenAlive(s, 1, 4136, T0 + 6000), 'already up: no change, no save');
});

// after arriving on a channel nothing is read for ARRIVE_IGNORE_MS: arrive there first, then observe from `t`
const IGN = P.ARRIVE_IGNORE_MS;
function arrive(tr, s, o, t) { tr.observe(s, obs(o), t - IGN); return t; }

test('tracker: boss alive then dies in view = auto kill on the current channel', () => {
  const s = P.emptyState(), tr = P.createTracker();
  arrive(tr, s, { ch: 3 }, T0);
  tr.observe(s, obs({ ch: 3, bosses: [boss(4136)] }), T0);
  assert.equal(P.cellView(s, 3, 4136, T0).kind, 'up');
  assert.ok(tr.observe(s, obs({ ch: 3, bosses: [boss(4136, { hp: 0, dead: true })] }), T0 + 500));
  const v = P.cellView(s, 3, 4136, T0 + 1500);
  assert.equal(v.kind, 'count');
  assert.equal(v.src, 'auto');
  assert.equal(v.text, '9:59');
  assert.equal(tr.events.at(-1).what, 'killed');
  // the corpse stays a few ticks: no new kill time
  assert.ok(!tr.observe(s, obs({ ch: 3, bosses: [boss(4136, { hp: 0, dead: true })] }), T0 + 1000));
  assert.equal(s.cells['3:4136'].at, T0 + 500);
  // other channels untouched
  assert.equal(P.cellView(s, 4, 4136, T0).kind, 'unknown');
});

test('tracker: a boss without an HP value is not dead (the channel-switch bug)', () => {
  const s = P.emptyState(), tr = P.createTracker();
  arrive(tr, s, { ch: 2 }, T0);
  tr.observe(s, obs({ ch: 2, bosses: [boss(4137, { hp: undefined })] }), T0);
  tr.observe(s, obs({ ch: 2, bosses: [boss(4137, { hp: null })] }), T0 + 500);
  assert.equal(P.cellView(s, 2, 4137, T0 + 500).kind, 'up');
  assert.ok(!tr.events.some(e => e.what === 'killed'));
});

test('tracker: right after a channel switch nothing is read (old monsters still in the list)', () => {
  const s = P.emptyState(), tr = P.createTracker();
  arrive(tr, s, { ch: 1 }, T0);
  tr.observe(s, obs({ ch: 1, bosses: [boss(4138)] }), T0);
  // switched to CH2, the list still has CH1's boss dying / alive for a moment
  tr.observe(s, obs({ ch: 2, bosses: [boss(4138, { hp: 0, dead: true })] }), T0 + 100);
  tr.observe(s, obs({ ch: 2, bosses: [boss(4138)] }), T0 + 100 + IGN - 1);
  assert.equal(s.cells['2:4138'], undefined);
});

test('tracker: a boss that comes into view already dead = down, kill time unknown (not a seen kill)', () => {
  const s = P.emptyState(), tr = P.createTracker();
  arrive(tr, s, { ch: 5 }, T0);
  tr.observe(s, obs({ ch: 5, bosses: [boss(4138, { hp: 0, dead: true })] }), T0);
  assert.equal(s.cells['5:4138'].st, 'missed');
  assert.equal(s.log.length, 0, 'not in the kill log');
});

test('tracker: not on the boss map, loading or no player = nothing', () => {
  const s = P.emptyState(), tr = P.createTracker();
  for (const t of [T0, T0 + 5000]) {
    assert.ok(!tr.observe(s, obs({ map: 'pidle_colosseum', bosses: [boss(4136)] }), t));
    assert.ok(!tr.observe(s, obs({ loading: true, bosses: [boss(4136)] }), t));
    assert.ok(!tr.observe(s, obs({ me: null, bosses: [boss(4136)] }), t));
    assert.ok(!tr.observe(s, obs({ ch: 99, bosses: [boss(4136)] }), t), 'GLOBAL has no channels');
    assert.ok(!tr.observe(s, null, t));
  }
  assert.deepEqual(s.cells, {});
});

test('tracker: learns the spot and how far each boss is seen from', () => {
  const s = P.emptyState(), tr = P.createTracker();
  arrive(tr, s, { ch: 1 }, T0);
  tr.observe(s, obs({ bosses: [boss(4137, { x: 120.3, y: 80.2 })] }), T0);
  assert.deepEqual(s.spots[4137], { x: 120.5, y: 80 });
  assert.equal(s.seenDist[4137], 28.5);     // 28.4 m from (100, 100)
  tr.observe(s, obs({ bosses: [boss(4137, { x: 105, y: 100 })] }), T0 + 500);
  assert.equal(s.seenDist[4137], 28.5, 'keeps the largest');
});

test('tracker: a chasing boss (not full HP) does not move its spot', () => {
  const s = P.emptyState();
  s.spots[4136] = { x: 100, y: 100 };
  assert.ok(!P.learnSpot(s, boss(4136, { x: 130, y: 100, hp: 500 })));
  assert.ok(P.learnSpot(s, boss(4136, { x: 130, y: 100 })));
  assert.deepEqual(s.spots[4136], { x: 103, y: 100 });
});

// boss 4136's spot 10 m from the player, seen from up to 40 m before; 4137's spot far away
function scanState() {
  const s = P.emptyState();
  s.spots[4136] = { x: 110, y: 100 };
  s.seenDist[4136] = 40;
  s.spots[4137] = { x: 400, y: 400 };
  s.seenDist[4137] = 40;
  return s;
}
// arrive on ch at t0 and stay (empty view) until t
function stay(tr, s, ch, t0, t) {
  for (let t1 = t0 - IGN; t1 <= t; t1 += 500) tr.observe(s, obs({ ch }), t1);
}

test('hop scan: spot close, boss missing for 3 s after the grace = down, at most 10 min', () => {
  const s = scanState(), tr = P.createTracker();
  const ready = T0 + P.ARRIVE_GRACE_MS - IGN;   // the grace counts from arriving
  stay(tr, s, 5, T0, ready + P.MISS_HOLD_MS - 500);
  assert.equal(P.cellView(s, 5, 4136, ready).kind, 'unknown', 'not missing long enough yet');
  tr.observe(s, obs({ ch: 5 }), ready + P.MISS_HOLD_MS);
  const v = P.cellView(s, 5, 4136, ready + P.MISS_HOLD_MS);
  assert.equal(v.kind, 'bound');
  assert.equal(v.text, '≤10:00');
  assert.match(tr.events.at(-1).why, /not at its spot 10 m away/);
  assert.equal(P.cellView(s, 5, 4137, ready + P.MISS_HOLD_MS).kind, 'unknown', 'its spot is far');
});

test('hop scan: the boss showing up late (slow channel load) is no miss', () => {
  const s = scanState(), tr = P.createTracker();
  const ready = T0 + P.ARRIVE_GRACE_MS - IGN;
  stay(tr, s, 5, T0, ready + 1000);
  tr.observe(s, obs({ ch: 5, bosses: [boss(4136)] }), ready + 1500);
  stay(tr, s, 5, ready + 2000 + IGN, ready + 2500);      // (same channel: no new arrival)
  assert.equal(P.cellView(s, 5, 4136, ready + 2500).kind, 'up');
});

test('hop scan: spot farther than 70 % of where the boss was seen from = no miss', () => {
  const s = scanState(), tr = P.createTracker();
  s.spots[4136] = { x: 130, y: 100 };          // 30 m away, seen from up to 40 m: 30 > 28
  stay(tr, s, 3, T0, T0 + 20_000);
  assert.equal(s.cells['3:4136'], undefined);
});

test('hop scan: switched off in the settings = no miss', () => {
  const s = scanState(), tr = P.createTracker();
  s.settings.missCheck = false;
  stay(tr, s, 3, T0, T0 + 20_000);
  assert.equal(s.cells['3:4136'], undefined);
});

test('hop scan: a known timer is never overwritten by a miss', () => {
  const s = scanState(), tr = P.createTracker();
  P.kill(s, 5, 4136, T0 - 120_000, 'auto');
  stay(tr, s, 5, T0, T0 + 20_000);
  assert.equal(s.cells['5:4136'].st, 'down');
  assert.equal(s.cells['5:4136'].at, T0 - 120_000);
});

test('hop scan: seen UP earlier, now gone from its spot = missed', () => {
  const s = scanState(), tr = P.createTracker();
  P.seenAlive(s, 6, 4136, T0 - 60_000);
  stay(tr, s, 6, T0, T0 + 20_000);
  assert.equal(s.cells['6:4136'].st, 'missed');
});

test('hop scan: timer just ran out and boss not back yet = no new miss; long after = new miss', () => {
  const s = scanState(), tr = P.createTracker();
  P.kill(s, 7, 4136, T0 - 600_000, 'auto');
  stay(tr, s, 7, T0, T0 + 10_000);
  assert.equal(s.cells['7:4136'].st, 'down');
  stay(tr, s, 7, T0 + 10_000 + IGN, T0 + P.DUE_GRACE_MS + 1000);
  assert.equal(s.cells['7:4136'].st, 'missed');
});

test('hop scan: no miss before the boss was ever seen from far enough', () => {
  const s = scanState(), tr = P.createTracker();
  s.seenDist[4136] = P.MIN_SEEN - 1;
  stay(tr, s, 2, T0, T0 + 20_000);
  assert.equal(s.cells['2:4136'], undefined);
});

test('hop counter: starts on a channel change, counts the 20 s down', () => {
  const s = P.emptyState(), tr = P.createTracker();
  tr.observe(s, obs({ ch: 1 }), T0);
  assert.equal(tr.hopLeft(s, T0), 0, 'first arrival is no hop');
  tr.observe(s, obs({ ch: 2 }), T0 + 1000);
  assert.equal(tr.hopLeft(s, T0 + 1000), 20);
  assert.equal(tr.hopLeft(s, T0 + 6000), 15);
  assert.equal(tr.hopLeft(s, T0 + 21000), 0);
  // loading screen between (no observation) then the next channel
  tr.observe(s, obs({ ch: 3, loading: true }), T0 + 30000);
  tr.observe(s, obs({ ch: 3 }), T0 + 31000);
  assert.equal(tr.hopLeft(s, T0 + 31000), 20);
});

test('tracker: the event list is capped', () => {
  const tr = P.createTracker();
  for (let i = 0; i < P.EVENTS_MAX + 5; i++) tr.note(T0 + i, 1, 4136, 'up', 'x');
  assert.equal(tr.events.length, P.EVENTS_MAX);
  assert.equal(tr.events[0].t, T0 + 5);
});

test('normalize: junk from storage becomes a usable state', () => {
  assert.deepEqual(P.normalize(null), P.emptyState());
  const s = P.normalize({ cells: { '1:4136': { st: 'up', at: 1 } }, settings: { hopS: 30 } });
  assert.equal(s.settings.hopS, 30);
  assert.equal(s.settings.respawnS, 600);
  assert.equal(s.cells['1:4136'].st, 'up');
});

test('fmt', () => {
  assert.equal(P.fmt(600), '10:00');
  assert.equal(P.fmt(59.2), '1:00');
  assert.equal(P.fmt(-3), '0:00');
});

// ---------------------------------------------------------------- kill log + CSV

test('kill log: every kill, a quick manual correction replaces the line, a quick reset removes it', () => {
  const s = P.emptyState();
  P.kill(s, 1, 4136, T0, 'auto');
  P.action(s, 2, 4137, 'kill', T0);
  P.action(s, 2, 4137, 'ago:3', T0 + 5000);           // "oh, it was 3 min ago": same line
  assert.equal(s.log.length, 2);
  assert.equal(s.log[1].at, T0 + 5000 - 180_000);
  P.action(s, 3, 4138, 'kill', T0);
  P.action(s, 3, 4138, 'reset', T0 + 2000);            // misclick
  assert.equal(s.log.length, 2);
  P.action(s, 2, 4137, 'kill', T0 + 700_000);          // much later: a new kill, a new line
  assert.equal(s.log.length, 3);
  P.action(s, 2, 4137, 'reset', T0 + 900_000);         // late reset: history stays
  assert.equal(s.log.length, 3);
  P.resetAll(s);
  assert.equal(s.log.length, 3, 'reset all clears the timers, not the history');
});

test('kill log: an auto kill is never replaced by a manual click', () => {
  const s = P.emptyState();
  P.kill(s, 1, 4136, T0, 'auto');
  P.action(s, 1, 4136, 'kill', T0 + 1000);
  assert.equal(s.log.length, 2);
});

test('kill log: capped', () => {
  const s = P.emptyState();
  for (let i = 0; i < P.LOG_MAX + 10; i++) P.kill(s, 1, 4136, T0 + i * 1000, 'auto');
  assert.equal(s.log.length, P.LOG_MAX);
  assert.equal(s.log[0].at, T0 + 10_000);
});

test('csv: separator follows the decimal mark, cells quoted only when needed, BOM + CRLF', () => {
  assert.equal(P.csvSep('de-DE'), ';');
  assert.equal(P.csvSep('en-US'), ',');
  assert.equal(P.csvCell('a;b', ';'), '"a;b"');
  assert.equal(P.csvCell('say "hi"', ','), '"say ""hi"""');
  assert.equal(P.csvCell('Wüste', ','), 'Wüste');
  const t = P.toCsv([['a', 'b'], [1, null]], ';');
  assert.equal(t, '﻿a;b\r\n1;\r\n');
});

test('csv: dates in local time as YYYY-MM-DD HH:MM:SS', () => {
  const d = new Date(2026, 11, 6, 9, 5, 3).getTime();
  assert.equal(P.fmtDate(d), '2026-12-06 09:05:03');
  assert.equal(P.fmtDate(undefined), '');
});

test('csv: timers table has a line for each map, channel and boss', () => {
  const s = P.emptyState();
  P.kill(s, 2, 4137, T0, 'auto');
  P.seenAlive(s, 1, 4136, T0);
  P.missed(s, 25, 4138, T0);
  P.kill(s, 3, 987, T0, 'manual');
  const all = P.timersRows(s, T0 + 60_000);
  assert.equal(all.length, 1 + 2 * 27);
  assert.deepEqual(all[0], ['Map', 'Channel', 'Boss', 'Status', 'Back in (s)', 'Back at', 'Killed at', 'How we know', 'Seen alive at']);
  const pirat = all.find(r => r[0] === 'Sommerinsel' && r[1] === 'CH3' && r[2] === 'Piratenherrscher');
  assert.equal(pirat[3], 'Down');
  assert.equal(pirat[7], 'Entered by hand');
  // the desert's lines, without the map column
  const rows = all.filter(r => r[0] === 'Sand des Leidens').map(r => r.slice(1));
  assert.equal(rows.length, 27);
  const naga2 = rows.find(r => r[0] === 'CH2' && r[1] === 'Brutale uralte Naga');
  assert.equal(naga2[2], 'Down');
  assert.equal(naga2[3], 540);
  assert.equal(naga2[4], P.fmtDate(T0 + 600_000));
  assert.equal(naga2[5], P.fmtDate(T0));
  assert.equal(naga2[6], 'Seen dying');
  const w1 = rows.find(r => r[0] === 'CH1' && r[1] === 'Wüstenkreatur');
  assert.deepEqual(w1.slice(2), ['Up', '', '', '', 'Seen alive', P.fmtDate(T0)]);
  const a25 = rows.find(r => r[0] === 'PvP' && r[1] === 'Schatten des Anubis');
  assert.match(a25[2], /at the latest/);
  assert.equal(a25[5], '', 'kill time unknown');
  assert.equal(a25[6], 'Missing at its spot');
  assert.equal(rows.find(r => r[0] === 'CH8')[2], 'Unknown');
});

test('csv: kill log newest first with the map, file names with the time', () => {
  const s = P.emptyState();
  P.kill(s, 1, 4136, T0, 'auto');
  P.kill(s, 25, 4138, T0 + 1000, 'manual');
  P.kill(s, 4, 4476, T0 + 2000, 'auto');
  const rows = P.logRows(s);
  assert.deepEqual(rows[0], ['Killed at', 'Map', 'Channel', 'Boss', 'How we know', 'Back at']);
  assert.deepEqual(rows[1].slice(1, 4), ['Sommerinsel', 'CH4', 'Herrscher der Tiefe']);
  assert.equal(rows[2][2], 'PvP');
  assert.equal(rows[2][4], 'Entered by hand');
  assert.deepEqual(rows[3].slice(1, 4), ['Sand des Leidens', 'CH1', 'Wüstenkreatur']);
  const now = new Date(2026, 11, 6, 23, 41).getTime();
  const f = P.exportCsv(s, 'log', now, 'de-DE');
  assert.equal(f.name, 'pi-boss-kill-log_2026-12-06_2341.csv');
  assert.ok(f.text.startsWith('\uFEFFKilled at;Map;Channel;Boss;How we know;Back at\r\n'));
  assert.equal(P.exportCsv(s, 'timers', now, 'en-US').name, 'pi-boss-timers_2026-12-06_2341.csv');
});

// ---------------------------------------------------------------- Sommerinsel (second map)

const ISLE = 'plechi_summer2018';

test('maps: Sand des Leidens and Sommerinsel, each with its three bosses', () => {
  assert.deepEqual(P.MAPS.map(m => m.key), [MAP, ISLE]);
  assert.deepEqual(P.mapByKey(ISLE).bosses.map(b => b.vnum), [4463, 987, 4476]);
  assert.equal(P.mapOf(ISLE + '#c3').name, 'Sommerinsel');
  assert.equal(P.mapOf(MAP).name, 'Sand des Leidens');
  assert.equal(P.mapOf('plechi_summer2019_dungeon'), null);
  assert.ok(P.isBossMap(ISLE));
  assert.equal(new Set(P.VNUMS).size, 6, 'no vnum on two maps');
});

test('watch.js reads the same maps and vnums as timers.js', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../extension/watch.js'), 'utf8');
  const block = /const MAPS = \{([\s\S]*?)\};/.exec(src)[1];
  const got = {};
  for (const [, k, v] of block.matchAll(/(\w+): \[([\d, ]+)\]/g)) got[k] = v.split(',').map(Number);
  const want = Object.fromEntries(P.MAPS.map(m => [m.key, m.bosses.map(b => b.vnum)]));
  assert.deepEqual(got, want);
});

test('island: a boss seen dying starts its timer, the desert bosses are never missed there', () => {
  const s = P.emptyState();
  // the desert bosses have spots + seen distances that would match where the player stands on the island
  s.spots[4136] = { x: 100, y: 100 }; s.seenDist[4136] = 40;
  const tr = P.createTracker();
  const o = b => obs({ map: ISLE + '#c2', ch: 2, bosses: b });
  tr.observe(s, o([boss(987)]), T0);
  tr.observe(s, o([boss(987)]), T0 + 2000);
  assert.equal(P.cellView(s, 2, 987, T0 + 2000).kind, 'up');
  tr.observe(s, o([boss(987, { hp: 0, dead: true })]), T0 + 3000);
  const v = P.cellView(s, 2, 987, T0 + 4000);
  assert.equal(v.kind, 'count');
  assert.equal(v.src, 'auto');
  for (let t = T0 + 5000; t < T0 + 20000; t += 1000) tr.observe(s, o([]), t);
  assert.equal(P.cellView(s, 2, 4136, T0 + 20000).kind, 'unknown', 'a desert boss is not looked for on the island');
  // a desert boss in the island's entity list (can't happen, but) is ignored
  tr.observe(s, o([boss(4137, { hp: 0, dead: true })]), T0 + 21000);
  assert.equal(P.cellView(s, 2, 4137, T0 + 22000).kind, 'unknown');
});

test('travelling to the other map is no channel hop; a hop on the island is', () => {
  const s = P.emptyState(), tr = P.createTracker();
  tr.observe(s, obs({ ch: 1 }), T0);
  tr.observe(s, obs({ map: ISLE, ch: 3 }), T0 + 60_000);
  assert.equal(tr.hopLeft(s, T0 + 61_000), 0);
  tr.observe(s, obs({ map: ISLE + '#c4', ch: 4 }), T0 + 70_000);
  assert.equal(tr.hopLeft(s, T0 + 70_000), 20);
});

test('reset all of one map leaves the other map\'s timers', () => {
  const s = P.emptyState();
  P.kill(s, 1, 4136, T0, 'auto');
  P.kill(s, 1, 4463, T0, 'auto');
  assert.ok(P.resetAll(s, ISLE));
  assert.equal(P.cellView(s, 1, 4463, T0).kind, 'unknown');
  assert.equal(P.cellView(s, 1, 4136, T0).kind, 'count');
  assert.ok(!P.resetAll(s, ISLE), 'nothing left there');
  assert.ok(P.resetAll(s));
  assert.equal(P.cellView(s, 1, 4136, T0).kind, 'unknown');
});

test('a state saved before Sommerinsel keeps its desert timers', () => {
  const old = { v: 1, cells: { '2:4137': { st: 'down', at: T0, src: 'auto' } }, spots: { 4137: { x: 1, y: 2 } }, seenDist: {}, log: [], settings: { respawnS: 600, hopS: 20, missCheck: true } };
  const s = P.normalize(JSON.parse(JSON.stringify(old)));
  assert.equal(P.cellView(s, 2, 4137, T0 + 60_000).text, '9:00');
  assert.equal(P.cellView(s, 2, 987, T0).kind, 'unknown');
});
