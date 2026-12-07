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

  store.get(['pbt', 'pbtUpdate'], r => { state = P.normalize(r.pbt); loaded = true; draw(); showVersion(r.pbtUpdate); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.pbt) { state = P.normalize(ch.pbt.newValue); draw(); }
    if (ch.pbtUpdate) showVersion(ch.pbtUpdate.newValue);
  });

  // version + updates (bg.js asks GitHub; the files come with "Update PI Boss Timer" on the desktop)
  const verEl = document.getElementById('ver'), checkBt = document.getElementById('check');
  function showVersion(u) {
    const v = chrome.runtime.getManifest().version;
    const ready = !!(u && u.ready);
    verEl.classList.toggle('ready', ready);
    verEl.textContent = ready
      ? `v${v} · v${u.latest} is out: run "Update PI Boss Timer" on your desktop`
      : `v${v}` + (u && u.checkedAt ? ` · up to date (checked ${new Date(u.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : '');
  }
  checkBt.addEventListener('click', () => {
    checkBt.disabled = true;
    checkBt.textContent = 'Checking…';
    chrome.runtime.sendMessage('pbt:check', () => {
      void chrome.runtime.lastError;
      checkBt.disabled = false;
      checkBt.textContent = 'Check now';
    });
  });

  function onAction(ch, vnum, act) {
    if (!loaded) return;
    const changed = act === 'resetAll' ? P.resetAll(state) : P.action(state, ch, vnum, act, Date.now());
    if (changed) { store.set({ pbt: state }); draw(); }
  }

  function draw() { grid.update(state, Date.now(), null); }
  setInterval(draw, 1000);
})();
