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

test('tracker: boss alive then dies in view = auto kill on the current channel', () => {
  const s = P.emptyState(), tr = P.createTracker();
  tr.observe(s, obs({ ch: 3, bosses: [boss(4136)] }), T0);
  assert.equal(P.cellView(s, 3, 4136, T0).kind, 'up');
  assert.ok(tr.observe(s, obs({ ch: 3, bosses: [boss(4136, { hp: 0, dead: true })] }), T0 + 500));
  const v = P.cellView(s, 3, 4136, T0 + 1500);
  assert.equal(v.kind, 'count');
  assert.equal(v.src, 'auto');
  assert.equal(v.text, '9:59');
  // the corpse stays a few ticks: no new kill time
  assert.ok(!tr.observe(s, obs({ ch: 3, bosses: [boss(4136, { hp: 0, dead: true })] }), T0 + 1000));
  tr.observe(s, obs({ ch: 3, bosses: [boss(4136, { hp: 0, dead: true })] }), T0 + 3000);
  assert.equal(s.cells['3:4136'].at, T0 + 500);
  // other channels untouched
  assert.equal(P.cellView(s, 4, 4136, T0).kind, 'unknown');
});

test('tracker: not on the boss map, loading or no player = nothing', () => {
  const s = P.emptyState(), tr = P.createTracker();
  assert.ok(!tr.observe(s, obs({ map: 'pidle_colosseum', bosses: [boss(4136)] }), T0));
  assert.ok(!tr.observe(s, obs({ loading: true, bosses: [boss(4136)] }), T0));
  assert.ok(!tr.observe(s, obs({ me: null, bosses: [boss(4136)] }), T0));
  assert.ok(!tr.observe(s, obs({ ch: 99, bosses: [boss(4136)] }), T0), 'GLOBAL has no channels');
  assert.ok(!tr.observe(s, null, T0));
  assert.deepEqual(s.cells, {});
});

test('tracker: learns the spot and the view range (not in the first moments on a channel)', () => {
  const s = P.emptyState(), tr = P.createTracker();
  tr.observe(s, obs({ bosses: [boss(4137, { x: 120.3, y: 80.2 })], far: 40 }), T0);
  assert.deepEqual(s.spots[4137], { x: 120.5, y: 80 });
  assert.equal(s.viewRange, 0, 'not settled yet');
  tr.observe(s, obs({ bosses: [boss(4137, { x: 120.3, y: 80.2 })], far: 40 }), T0 + P.ARRIVE_GRACE_MS);
  assert.equal(s.viewRange, 40);
  tr.observe(s, obs({ far: 25 }), T0 + P.ARRIVE_GRACE_MS + 500);
  assert.equal(s.viewRange, 40, 'keeps the largest');
});

test('tracker: a chasing boss (not full HP) does not move its spot', () => {
  const s = P.emptyState();
  s.spots[4136] = { x: 100, y: 100 };
  assert.ok(!P.learnSpot(s, boss(4136, { x: 130, y: 100, hp: 500 })));
  assert.ok(P.learnSpot(s, boss(4136, { x: 130, y: 100 })));
  assert.deepEqual(s.spots[4136], { x: 103, y: 100 });
});

function scanState() {
  const s = P.emptyState();
  s.spots[4136] = { x: 110, y: 100 };
  s.spots[4137] = { x: 400, y: 400 }; // far away, out of view
  s.viewRange = 40;
  return s;
}

test('hop scan: spot in view, boss missing after the grace = down, at most 10 min', () => {
  const s = scanState(), tr = P.createTracker();
  tr.observe(s, obs({ ch: 5 }), T0);
  assert.equal(P.cellView(s, 5, 4136, T0).kind, 'unknown', 'grace: entities may still be arriving');
  assert.ok(tr.observe(s, obs({ ch: 5 }), T0 + P.ARRIVE_GRACE_MS));
  const v = P.cellView(s, 5, 4136, T0 + P.ARRIVE_GRACE_MS);
  assert.equal(v.kind, 'bound');
  assert.equal(v.text, '≤10:00');
  assert.equal(P.cellView(s, 5, 4137, T0 + P.ARRIVE_GRACE_MS).kind, 'unknown', 'its spot is out of view');
});

test('hop scan: a known timer is never overwritten by a miss', () => {
  const s = scanState(), tr = P.createTracker();
  P.kill(s, 5, 4136, T0 - 120_000, 'auto');
  tr.observe(s, obs({ ch: 5 }), T0);
  tr.observe(s, obs({ ch: 5 }), T0 + P.ARRIVE_GRACE_MS);
  assert.equal(s.cells['5:4136'].st, 'down');
  assert.equal(s.cells['5:4136'].at, T0 - 120_000);
});

test('hop scan: seen UP earlier, now gone from its spot = missed', () => {
  const s = scanState(), tr = P.createTracker();
  P.seenAlive(s, 6, 4136, T0 - 60_000);
  tr.observe(s, obs({ ch: 6 }), T0);
  tr.observe(s, obs({ ch: 6 }), T0 + P.ARRIVE_GRACE_MS);
  assert.equal(s.cells['6:4136'].st, 'missed');
});

test('hop scan: timer just ran out and boss not back yet = no new miss; long after = new miss', () => {
  const s = scanState(), tr = P.createTracker();
  P.kill(s, 7, 4136, T0 - 600_000, 'auto');
  tr.observe(s, obs({ ch: 7 }), T0);
  assert.ok(!tr.observe(s, obs({ ch: 7 }), T0 + P.ARRIVE_GRACE_MS));
  assert.equal(s.cells['7:4136'].st, 'down');
  const late = T0 + P.DUE_GRACE_MS + 1000;
  assert.ok(tr.observe(s, obs({ ch: 7 }), late));
  assert.equal(s.cells['7:4136'].st, 'missed');
  assert.equal(s.cells['7:4136'].at, late);
});

test('hop scan: no miss before a view range is known', () => {
  const s = scanState(), tr = P.createTracker();
  s.viewRange = 0;
  tr.observe(s, obs({ ch: 2, far: 0 }), T0);
  tr.observe(s, obs({ ch: 2, far: 0 }), T0 + P.ARRIVE_GRACE_MS);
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

test('hop scan: entering a channel resets what was seen, a dead boss there is a fresh kill', () => {
  const s = P.emptyState(), tr = P.createTracker();
  tr.observe(s, obs({ ch: 1, bosses: [boss(4138, { hp: 0, dead: true })] }), T0);
  tr.observe(s, obs({ ch: 2, bosses: [boss(4138, { hp: 0, dead: true })] }), T0 + 1000);
  assert.equal(s.cells['1:4138'].at, T0);
  assert.equal(s.cells['2:4138'].at, T0 + 1000);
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
