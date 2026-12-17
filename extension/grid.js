// PI Boss Timer: the grid of channels x bosses, shared by the overlay on the game page (overlay.js, in a shadow root)
// and the toolbar popup (popup.js). Needs timers.js (PBT) first.
(function (root) {
  'use strict';
  const P = root.PBT;

  const CSS = `
  .pbt { font: 12px/1.2 system-ui, "Segoe UI", sans-serif; color: #e8e2d4; user-select: none; }
  .pbt table { border-collapse: separate; border-spacing: 2px; }
  .pbt th { font-weight: 600; color: #c9b88f; padding: 2px 4px; text-align: center; white-space: nowrap; }
  .pbt th.ch { text-align: left; color: #a59a82; min-width: 30px; }
  .pbt tr.cur th.ch { color: #ffd479; }
  .pbt tr.cur td { box-shadow: inset 0 0 0 1px #ffd47988; }
  .pbt td { min-width: 52px; padding: 3px 4px; text-align: center; border-radius: 4px; cursor: pointer;
    background: #2a2622; font-variant-numeric: tabular-nums; position: relative; }
  .pbt td:hover { filter: brightness(1.25); }
  .pbt td.unknown { color: #6f675a; }
  .pbt td.up { background: #1f5a2c; color: #b8f5c4; font-weight: 700; }
  .pbt td.due { background: #2c4a31; color: #b8f5c4; font-weight: 700; }
  .pbt td.count { background: #4a2a22; color: #ffcfb8; }
  .pbt td.count.soon { background: #5a4a1c; color: #ffe9a8; }
  .pbt td.bound { background: #3a2f3e; color: #e0c8f0; }
  .pbt td .src { position: absolute; top: 1px; right: 3px; font-size: 8px; opacity: .55; }
  .pbt .menu { position: absolute; z-index: 5; background: #1b1916; border: 1px solid #5a5040; border-radius: 6px;
    padding: 4px; display: flex; flex-direction: column; gap: 2px; box-shadow: 0 4px 14px #000a; }
  .pbt .menu .t { color: #a59a82; font-size: 11px; padding: 2px 4px; white-space: nowrap; }
  .pbt button { font: inherit; color: #e8e2d4; background: #3a342c; border: 1px solid #5a5040; border-radius: 4px;
    padding: 2px 8px; cursor: pointer; text-align: left; white-space: nowrap; }
  .pbt button:hover { background: #4a4238; }
  .pbt .tabs { display: flex; gap: 4px; margin: 0 2px 2px; }
  .pbt .tabs button { flex: 1; text-align: center; padding: 1px 8px; color: #a59a82; background: #221f1b; border-color: #3a342c; }
  .pbt .tabs button.on { color: #ffd479; background: #3a342c; border-color: #5a5040; }
  .pbt .tabs button .here { color: #7ee08f; margin-left: 4px; font-size: 9px; vertical-align: 1px; }
  .pbt .foot .btns { display: flex; gap: 4px; }
  .pbt .foot { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-top: 4px; color: #8a806e; font-size: 11px; }
  `;

  const SOON_S = 60;
  const ago = t => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'just now' : `${m} min ago`;
  };

  // container: an element to draw into; onAction(ch, vnum, act) for a button ('kill', 'ago:5', 'reset'), and
  // onAction(null, mapKey, 'resetAll') for "Reset all" (the map shown). onPick(mapKey) when a map tab is clicked.
  function createGrid(container, onAction, onPick = () => {}) {
    const wrap = document.createElement('div');
    wrap.className = 'pbt';
    wrap.style.position = 'relative';

    // one tab per map; a green dot on the map you're on
    const tabs = Object.assign(document.createElement('div'), { className: 'tabs' });
    const tabBts = new Map();
    for (const m of P.MAPS) {
      const bt = Object.assign(document.createElement('button'), { textContent: m.name });
      bt.addEventListener('click', e => { e.stopPropagation(); closeMenu(); setMap(m.key); onPick(m.key); });
      tabBts.set(m.key, bt);
      tabs.appendChild(bt);
    }
    wrap.appendChild(tabs);

    let map = P.MAPS[0], table = null;
    const cells = new Map(), rows = new Map();
    function build() {
      cells.clear(); rows.clear();
      const t = document.createElement('table');
      const head = t.insertRow();
      head.appendChild(Object.assign(document.createElement('th'), { className: 'ch' }));
      for (const b of map.bosses) head.appendChild(Object.assign(document.createElement('th'), { textContent: b.short, title: b.name }));
      for (const ch of P.CHANNELS) {
        const tr = t.insertRow();
        rows.set(ch, tr);
        tr.appendChild(Object.assign(document.createElement('th'), { className: 'ch', textContent: P.chLabel(ch) }));
        for (const b of map.bosses) {
          const td = tr.insertCell();
          td.addEventListener('click', e => { e.stopPropagation(); closeMenu(); onAction(ch, b.vnum, 'kill'); });
          td.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openMenu(td, ch, b); });
          cells.set(P.key(ch, b.vnum), td);
        }
      }
      if (table) table.replaceWith(t); else tabs.after(t);
      table = t;
      for (const [k, bt] of tabBts) bt.classList.toggle('on', k === map.key);
    }
    // show a map (its key); nothing happens if it's shown already
    function setMap(k) {
      const m = P.mapByKey(k);
      if (!m || (m === map && table)) return;
      map = m;
      build();
      if (lastState) update(lastState, Date.now(), lastCh, lastHere);
    }
    build();

    const foot = document.createElement('div');
    foot.className = 'foot';
    const hint = Object.assign(document.createElement('span'), { textContent: 'click = killed · right-click = more' });
    const exportBt = Object.assign(document.createElement('button'), { textContent: 'Export ▾', title: 'Save as .csv for Excel / Google Sheets' });
    exportBt.addEventListener('click', e => {
      e.stopPropagation();
      if (menu?.dataset.kind === 'export') { closeMenu(); return; }
      openExportMenu();
    });
    const resetAll = Object.assign(document.createElement('button'), { textContent: 'Reset all' });
    let armed = 0;
    resetAll.addEventListener('click', e => {
      e.stopPropagation();
      if (Date.now() - armed < 3000) { armed = 0; resetAll.textContent = 'Reset all'; onAction(null, map.key, 'resetAll'); return; }
      armed = Date.now();
      resetAll.textContent = 'Sure?';
      setTimeout(() => { if (armed && Date.now() - armed >= 3000) { armed = 0; resetAll.textContent = 'Reset all'; } }, 3100);
    });
    const btns = Object.assign(document.createElement('span'), { className: 'btns' });
    btns.append(exportBt, resetAll);
    foot.append(hint, btns);
    wrap.appendChild(foot);
    container.appendChild(wrap);

    let menu = null;
    function closeMenu() { menu?.remove(); menu = null; }
    function openMenu(td, ch, b) {
      closeMenu();
      menu = document.createElement('div');
      menu.className = 'menu';
      menu.appendChild(Object.assign(document.createElement('div'), { className: 't', textContent: `${b.short} · ${P.chLabel(ch)}` }));
      const item = (label, act) => {
        const bt = Object.assign(document.createElement('button'), { textContent: label });
        bt.addEventListener('click', e => { e.stopPropagation(); closeMenu(); onAction(ch, b.vnum, act); });
        menu.appendChild(bt);
      };
      item('Killed now', 'kill');
      for (const m of [1, 2, 3, 5, 8]) item(`Killed ${m} min ago`, `ago:${m}`);
      item('Reset (unknown)', 'reset');
      wrap.appendChild(menu);
      // under the cell, kept inside the panel
      const r = td.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      menu.style.left = Math.max(0, Math.min(r.left - w.left, w.width - menu.offsetWidth)) + 'px';
      menu.style.top = (r.bottom - w.top + 2) + 'px';
    }
    wrap.addEventListener('click', closeMenu);

    // Export ▾: the timers right now, or the whole kill log, as a .csv download
    function openExportMenu() {
      closeMenu();
      menu = document.createElement('div');
      menu.className = 'menu';
      menu.dataset.kind = 'export';
      menu.appendChild(Object.assign(document.createElement('div'), { className: 't', textContent: 'Save as .csv' }));
      const item = (label, what) => {
        const bt = Object.assign(document.createElement('button'), { textContent: label });
        bt.addEventListener('click', e => { e.stopPropagation(); closeMenu(); download(what); });
        menu.appendChild(bt);
      };
      item('Timers right now', 'timers');
      item(`Kill log (${(lastState?.log || []).length} kills)`, 'log');
      wrap.appendChild(menu);
      const r = exportBt.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      menu.style.left = Math.max(0, Math.min(r.left - w.left, w.width - menu.offsetWidth)) + 'px';
      menu.style.top = (r.top - w.top - menu.offsetHeight - 2) + 'px';
    }

    function download(what) {
      if (!lastState) return;
      const f = P.exportCsv(lastState, what, Date.now(), navigator.language);
      const url = URL.createObjectURL(new Blob([f.text], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: f.name, style: 'display:none' });
      wrap.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    let lastState = null, lastCh = null, lastHere = null;
    // draw the current state (called every second and after every change); here = the key of the map the player is on
    // (its channel curCh is highlighted when that map is shown)
    function update(state, now, curCh, here = null) {
      lastState = state; lastCh = curCh; lastHere = here;
      for (const [k, bt] of tabBts) {
        const on = k === here;
        if (on !== !!bt.querySelector('.here')) {
          bt.querySelector('.here')?.remove();
          if (on) bt.appendChild(Object.assign(document.createElement('span'), { className: 'here', textContent: '●', title: "You're here" }));
        }
      }
      for (const ch of P.CHANNELS) rows.get(ch).classList.toggle('cur', here === map.key && ch === curCh);
      for (const ch of P.CHANNELS) {
        for (const b of map.bosses) {
          const td = cells.get(P.key(ch, b.vnum)), v = P.cellView(state, ch, b.vnum, now);
          const cls = v.kind + (v.kind === 'count' && v.left <= SOON_S ? ' soon' : '');
          if (td.className !== cls) td.className = cls;
          const src = v.kind === 'count' ? (v.src === 'auto' ? 'A' : 'M') : '';
          const sig = v.text + '|' + src;
          if (td.dataset.sig !== sig) {
            td.dataset.sig = sig;
            td.textContent = v.text;
            if (src) td.appendChild(Object.assign(document.createElement('span'), { className: 'src', textContent: src }));
          }
          td.title = tip(b, ch, v);
        }
      }
    }

    function tip(b, ch, v) {
      const head = `${b.name} · ${P.chLabel(ch)}\n`;
      switch (v.kind) {
        case 'up': return head + `Seen alive ${ago(v.at)}.`;
        case 'due': return head + `Should be back (timer ran out). ${v.src === 'auto' ? 'Kill was seen.' : v.src === 'missed' ? 'Was missing at its spot.' : 'Kill entered by hand.'}`;
        case 'count': return head + `Back in ${v.text}. Kill ${v.src === 'auto' ? 'seen' : 'entered by hand'} ${ago(v.at)}.`;
        case 'bound': return head + `Wasn't at its spot ${ago(v.at)}: back in ${v.text.slice(1)} at the latest, maybe sooner.`;
        default: return head + 'Unknown. Click when it dies, or right-click for "killed N min ago".';
      }
    }

    return { update, closeMenu, setMap, get map() { return map.key; }, el: wrap };
  }

  root.PBT = Object.assign(root.PBT || {}, { GRID_CSS: CSS, createGrid });
})(globalThis);
