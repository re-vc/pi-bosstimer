// PI Boss Timer: the same grid in the toolbar popup. Same storage as the overlay (key 'pbt'); no game reading here.
(() => {
  'use strict';
  const P = globalThis.PBT;
  const style = document.createElement('style');
  style.textContent = P.GRID_CSS;
  document.head.appendChild(style);

  let state = P.emptyState(), loaded = false;
  const grid = P.createGrid(document.getElementById('grid'), onAction);
  const store = chrome.storage.local;

  store.get('pbt', r => { state = P.normalize(r.pbt); loaded = true; draw(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.pbt) { state = P.normalize(ch.pbt.newValue); draw(); }
  });

  function onAction(ch, vnum, act) {
    if (!loaded) return;
    const changed = act === 'resetAll' ? P.resetAll(state) : P.action(state, ch, vnum, act, Date.now());
    if (changed) { store.set({ pbt: state }); draw(); }
  }

  function draw() { grid.update(state, Date.now(), null); }
  setInterval(draw, 1000);
})();
