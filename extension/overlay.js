// PI Boss Timer: the panel on the game page (content script, isolated world; timers.js and grid.js come first).
// Gets what watch.js reads from the game ('pbt:obs' events), keeps the timers in chrome.storage.local (key 'pbt',
// shared with the popup) and draws the movable panel. The panel position / folded state is under 'pbtUi'.
(() => {
  'use strict';
  const P = globalThis.PBT;
  if (!P || window.top !== window) return;

  // after an update bg.js puts a new copy of this script into the open tab: the old one shuts itself (quit below),
  // also a copy whose extension went away (reloaded, removed): chrome.runtime.id is gone then
  document.dispatchEvent(new CustomEvent('pbt:quit'));
  for (const old of document.querySelectorAll('#pbt-host')) old.remove();

  let state = P.emptyState();
  // here: the key of the boss map the player is on (null elsewhere); the panel shows it by itself when it changes
  let loaded = false, curCh = null, here = null, saving = false, again = false, gone = false, update = null;
  const tracker = P.createTracker();
  const alive = () => { try { return !gone && !!chrome.runtime?.id; } catch { return false; } };

  // ---------------------------------------------------------------- storage
  const store = chrome.storage.local;
  store.get(['pbt', 'pbtUi', 'pbtUpdate'], r => {
    state = P.normalize(r.pbt);
    update = r.pbtUpdate || null;
    loaded = true;
    placePanel(r.pbtUi || {});
    draw();
  });
  // a change from the popup (our own writes come back here too: skipped by their content)
  let lastJson = '';
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !alive()) return;
    if (ch.pbtUpdate) { update = ch.pbtUpdate.newValue || null; draw(); }
    if (!ch.pbt) return;
    if (JSON.stringify(ch.pbt.newValue) === lastJson) return;
    state = P.normalize(ch.pbt.newValue);
    draw();
  });
  function save() {
    if (!alive()) return;
    if (saving) { again = true; return; }
    saving = true;
    lastJson = JSON.stringify(state);
    store.set({ pbt: JSON.parse(lastJson) }, () => {
      saving = false;
      if (again) { again = false; save(); }
    });
  }

  // ---------------------------------------------------------------- the panel
  const host = document.createElement('div');
  host.id = 'pbt-host';
  Object.assign(host.style, { position: 'fixed', zIndex: '2147483000', top: '80px', right: '12px', left: 'auto' });
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>${P.GRID_CSS}
    .panel { background: #171512ee; border: 1px solid #4a4236; border-radius: 8px; padding: 4px 6px 6px; box-shadow: 0 6px 20px #0009; }
    .bar { display: flex; align-items: center; gap: 8px; cursor: move; padding: 2px 2px 4px; font: 600 12px system-ui, "Segoe UI", sans-serif; color: #c9b88f; }
    .bar .title { flex: 1; }
    .bar .hop { font-weight: 400; color: #8a806e; font-variant-numeric: tabular-nums; }
    .bar .hop.wait { color: #ffb070; }
    .bar .upd { display: none; font-weight: 600; color: #171512; background: #ffd479; border-radius: 4px; padding: 0 5px; font-size: 10px; cursor: help; }
    .bar .upd.on { display: inline; }
    .bar .fold { cursor: pointer; background: none; border: none; color: #c9b88f; font: inherit; padding: 0 4px; }
    .panel.folded .body, .panel.folded .logbox { display: none; }
    .logbox { display: none; margin-top: 6px; border-top: 1px solid #3a342c; padding-top: 4px; font: 11px/1.35 system-ui, "Segoe UI", sans-serif; color: #b8ae98; max-width: 300px; }
    .panel.showlog .logbox { display: block; }
    .logbox .ev { white-space: normal; }
    .logbox .ev b { color: #e8e2d4; font-weight: 600; }
    .logbox .none { color: #6f675a; }
    .logbox label { display: flex; align-items: center; gap: 4px; margin-bottom: 4px; color: #c9b88f; cursor: pointer; }
  </style>
  <div class="panel"><div class="bar"><span class="title">Boss timer</span><span class="upd">update</span><span class="hop"></span><button class="fold logbt" title="What happened and why">≡</button><button class="fold foldbt" title="Fold">–</button></div><div class="body"></div>
  <div class="logbox"><label><input type="checkbox" class="miss"> Mark a boss down when it's not at its spot</label><div class="evs"></div></div></div>`;
  const panel = shadow.querySelector('.panel'), bar = shadow.querySelector('.bar'), hopEl = shadow.querySelector('.hop');
  const foldBt = shadow.querySelector('.foldbt'), logBt = shadow.querySelector('.logbt');
  const missBox = shadow.querySelector('.miss'), evsEl = shadow.querySelector('.evs'), updEl = shadow.querySelector('.upd');
  const grid = P.createGrid(shadow.querySelector('.body'), onAction, () => saveUi());

  // clicks on the panel never reach the game (it would walk there)
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart'])
    host.addEventListener(t, e => e.stopPropagation());

  function mount() { if (!gone && !host.isConnected && document.body) document.body.appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // the game rebuilds parts of the page: put the panel back if it went
  const mountTimer = setInterval(mount, 2000);

  function placePanel(ui) {
    if (Number.isFinite(ui.x) && Number.isFinite(ui.y)) {
      host.style.left = clamp(ui.x, 0, innerWidth - 60) + 'px';
      host.style.top = clamp(ui.y, 0, innerHeight - 30) + 'px';
      host.style.right = 'auto';
    }
    if (ui.map) grid.setMap(ui.map);
    panel.classList.toggle('folded', !!ui.folded);
    panel.classList.toggle('showlog', !!ui.log);
    foldBt.textContent = ui.folded ? '+' : '–';
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function saveUi() {
    const r = host.getBoundingClientRect();
    store.set({ pbtUi: { x: Math.round(r.left), y: Math.round(r.top), folded: panel.classList.contains('folded'), log: panel.classList.contains('showlog'), map: grid.map } });
  }

  foldBt.addEventListener('click', e => {
    e.stopPropagation();
    const f = !panel.classList.contains('folded');
    panel.classList.toggle('folded', f);
    foldBt.textContent = f ? '+' : '–';
    saveUi();
  });

  // ≡: the log of what happened and why, with the switch for the "not at its spot" check
  logBt.addEventListener('click', e => {
    e.stopPropagation();
    panel.classList.toggle('showlog');
    saveUi();
    draw();
  });
  missBox.addEventListener('change', () => {
    if (!loaded) return;
    state.settings.missCheck = missBox.checked;
    tracker.note(Date.now(), null, null, missBox.checked ? 'on' : 'off', 'the "not at its spot" check');
    save();
    draw();
  });

  // drag by the title bar
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target === foldBt || e.target === logBt) return;
    const r = host.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    const move = ev => {
      host.style.left = clamp(ev.clientX - dx, 0, innerWidth - 60) + 'px';
      host.style.top = clamp(ev.clientY - dy, 0, innerHeight - 30) + 'px';
      host.style.right = 'auto';
    };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); saveUi(); };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
  });

  // ---------------------------------------------------------------- buttons
  function onAction(ch, vnum, act) {
    if (!loaded) return;
    const now = Date.now();
    const changed = act === 'resetAll' ? P.resetAll(state, vnum) : P.action(state, ch, vnum, act, now);
    if (!changed) return;
    const what = act === 'resetAll' ? ['reset', `all timers of ${P.mapByKey(vnum)?.name}, by hand`] : act === 'reset' ? ['reset', 'by hand']
      : act === 'kill' ? ['killed', 'entered by hand'] : ['killed', `entered by hand, ${act.slice(4)} min ago`];
    tracker.note(now, ch, act === 'resetAll' ? null : vnum, what[0], what[1]);
    save();
    draw();
  }

  const shortOf = vnum => P.BOSSES.find(b => b.vnum === vnum)?.short || '';
  function drawLog() {
    if (!panel.classList.contains('showlog')) return;
    missBox.checked = state.settings.missCheck !== false;
    const evs = tracker.events.slice(-8).reverse();
    const sig = JSON.stringify(evs);
    if (evsEl.dataset.sig === sig) return;
    evsEl.dataset.sig = sig;
    evsEl.replaceChildren();
    if (!evs.length) evsEl.appendChild(Object.assign(document.createElement('div'), { className: 'none', textContent: 'Nothing yet since this page opened.' }));
    for (const ev of evs) {
      const row = document.createElement('div');
      row.className = 'ev';
      const where = ev.ch != null ? `${P.chLabel(ev.ch)} ${shortOf(ev.vnum)}`.trim() + ': ' : '';
      row.append(P.fmtDate(ev.t).slice(11) + ' ', Object.assign(document.createElement('b'), { textContent: where + ev.what }), ` – ${ev.why}`);
      evsEl.appendChild(row);
    }
  }

  // ---------------------------------------------------------------- what the game shows
  document.addEventListener('pbt:obs', onObs);
  function onObs(e) {
    if (!loaded || !alive()) return;
    let obs;
    try { obs = JSON.parse(e.detail); } catch { return; }
    const m = obs && P.CHANNELS.includes(obs.ch) ? P.mapOf(obs.map) : null;
    curCh = m ? obs.ch : null;
    // arriving on a boss map shows its tab (a tab picked by hand stays until the next arrival)
    if ((m?.key ?? null) !== here) {
      here = m?.key ?? null;
      if (here && grid.map !== here) { grid.setMap(here); saveUi(); }
      draw();
    }
    if (tracker.observe(state, obs, Date.now())) { save(); draw(); }
  }

  // ---------------------------------------------------------------- shutting down (a newer copy took over, or the extension went)
  document.addEventListener('pbt:quit', quit);
  function quit() {
    if (gone) return;
    gone = true;
    clearInterval(mountTimer);
    clearInterval(drawTimer);
    document.removeEventListener('pbt:obs', onObs);
    document.removeEventListener('pbt:quit', quit);
    host.remove();
  }

  function draw() {
    if (!alive()) { quit(); return; }
    const now = Date.now();
    const ready = !!(update && update.ready);
    updEl.classList.toggle('on', ready);
    updEl.title = ready ? `Version ${update.latest} is out (you have ${chrome.runtime.getManifest().version}). Run "Update PI Boss Timer" on your desktop.` : '';
    grid.update(state, now, curCh, here);
    const left = tracker.hopLeft(state, now);
    hopEl.textContent = curCh == null ? 'not on a boss map' : left > 0 ? `hop in ${left}s` : `${P.chLabel(curCh)} · hop ok`;
    hopEl.classList.toggle('wait', left > 0);
    drawLog();
  }
  const drawTimer = setInterval(draw, 1000);
})();
