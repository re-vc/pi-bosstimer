// PI Boss Timer: the panel on the game page (content script, isolated world; timers.js and grid.js come first).
// Gets what watch.js reads from the game ('pbt:obs' events), keeps the timers in chrome.storage.local (key 'pbt',
// shared with the popup) and draws the movable panel. The panel position / folded state is under 'pbtUi'.
(() => {
  'use strict';
  const P = globalThis.PBT;
  if (!P || window.top !== window) return;

  let state = P.emptyState();
  let loaded = false, curCh = null, saving = false, again = false;
  const tracker = P.createTracker();

  // ---------------------------------------------------------------- storage
  const store = chrome.storage.local;
  store.get(['pbt', 'pbtUi'], r => {
    state = P.normalize(r.pbt);
    loaded = true;
    placePanel(r.pbtUi || {});
    draw();
  });
  // a change from the popup (our own writes come back here too: skipped by their content)
  let lastJson = '';
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch.pbt) return;
    if (JSON.stringify(ch.pbt.newValue) === lastJson) return;
    state = P.normalize(ch.pbt.newValue);
    draw();
  });
  function save() {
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
    .bar .fold { cursor: pointer; background: none; border: none; color: #c9b88f; font: inherit; padding: 0 4px; }
    .panel.folded .body { display: none; }
  </style>
  <div class="panel"><div class="bar"><span class="title">Boss timer</span><span class="hop"></span><button class="fold" title="Fold">–</button></div><div class="body"></div></div>`;
  const panel = shadow.querySelector('.panel'), bar = shadow.querySelector('.bar'), hopEl = shadow.querySelector('.hop');
  const foldBt = shadow.querySelector('.fold');
  const grid = P.createGrid(shadow.querySelector('.body'), onAction);

  // clicks on the panel never reach the game (it would walk there)
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart'])
    host.addEventListener(t, e => e.stopPropagation());

  function mount() { if (!host.isConnected && document.body) document.body.appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // the game rebuilds parts of the page: put the panel back if it went
  setInterval(mount, 2000);

  function placePanel(ui) {
    if (Number.isFinite(ui.x) && Number.isFinite(ui.y)) {
      host.style.left = clamp(ui.x, 0, innerWidth - 60) + 'px';
      host.style.top = clamp(ui.y, 0, innerHeight - 30) + 'px';
      host.style.right = 'auto';
    }
    panel.classList.toggle('folded', !!ui.folded);
    foldBt.textContent = ui.folded ? '+' : '–';
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function saveUi() {
    const r = host.getBoundingClientRect();
    store.set({ pbtUi: { x: Math.round(r.left), y: Math.round(r.top), folded: panel.classList.contains('folded') } });
  }

  foldBt.addEventListener('click', e => {
    e.stopPropagation();
    const f = !panel.classList.contains('folded');
    panel.classList.toggle('folded', f);
    foldBt.textContent = f ? '+' : '–';
    saveUi();
  });

  // drag by the title bar
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target === foldBt) return;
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
    const changed = act === 'resetAll' ? P.resetAll(state) : P.action(state, ch, vnum, act, Date.now());
    if (changed) { save(); draw(); }
  }

  // ---------------------------------------------------------------- what the game shows
  document.addEventListener('pbt:obs', e => {
    if (!loaded) return;
    let obs;
    try { obs = JSON.parse(e.detail); } catch { return; }
    curCh = obs && P.isBossMap(obs.map) && P.CHANNELS.includes(obs.ch) ? obs.ch : null;
    if (tracker.observe(state, obs, Date.now())) { save(); draw(); }
  });

  function draw() {
    const now = Date.now();
    grid.update(state, now, curCh);
    const left = tracker.hopLeft(state, now);
    hopEl.textContent = curCh == null ? 'not on Sand des Leidens' : left > 0 ? `hop in ${left}s` : `${P.chLabel(curCh)} · hop ok`;
    hopEl.classList.toggle('wait', left > 0);
  }
  setInterval(draw, 1000);
})();
