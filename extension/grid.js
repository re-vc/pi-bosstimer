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
    padding: 2px 8px; cursor: pointer; text-align: left; }
  .pbt button:hover { background: #4a4238; }
  .pbt .foot { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-top: 4px; color: #8a806e; font-size: 11px; }
  `;

  const SOON_S = 60;
  const ago = t => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'just now' : `${m} min ago`;
  };

  // container: an element to draw into; onAction(ch, vnum, act) for a button ('kill', 'ago:5', 'reset', 'resetAll')
  function createGrid(container, onAction) {
    const wrap = document.createElement('div');
    wrap.className = 'pbt';
    wrap.style.position = 'relative';
    const table = document.createElement('table');
    const head = table.insertRow();
    head.appendChild(Object.assign(document.createElement('th'), { className: 'ch' }));
    for (const b of P.BOSSES) head.appendChild(Object.assign(document.createElement('th'), { textContent: b.short, title: b.name }));
    const cells = new Map(), rows = new Map();
    for (const ch of P.CHANNELS) {
      const tr = table.insertRow();
      rows.set(ch, tr);
      tr.appendChild(Object.assign(document.createElement('th'), { className: 'ch', textContent: P.chLabel(ch) }));
      for (const b of P.BOSSES) {
        const td = tr.insertCell();
        td.addEventListener('click', e => { e.stopPropagation(); closeMenu(); onAction(ch, b.vnum, 'kill'); });
        td.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openMenu(td, ch, b); });
        cells.set(P.key(ch, b.vnum), td);
      }
    }
    wrap.appendChild(table);

    const foot = document.createElement('div');
    foot.className = 'foot';
    const hint = Object.assign(document.createElement('span'), { textContent: 'click = killed now · right-click = more' });
    const resetAll = Object.assign(document.createElement('button'), { textContent: 'Reset all' });
    let armed = 0;
    resetAll.addEventListener('click', e => {
      e.stopPropagation();
      if (Date.now() - armed < 3000) { armed = 0; resetAll.textContent = 'Reset all'; onAction(null, null, 'resetAll'); return; }
      armed = Date.now();
      resetAll.textContent = 'Sure?';
      setTimeout(() => { if (armed && Date.now() - armed >= 3000) { armed = 0; resetAll.textContent = 'Reset all'; } }, 3100);
    });
    foot.append(hint, resetAll);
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

    // draw the current state (called every second and after every change)
    function update(state, now, curCh) {
      for (const ch of P.CHANNELS) rows.get(ch).classList.toggle('cur', ch === curCh);
      for (const ch of P.CHANNELS) {
        for (const b of P.BOSSES) {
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

    return { update, closeMenu, el: wrap };
  }

  root.PBT = Object.assign(root.PBT || {}, { GRID_CSS: CSS, createGrid });
})(globalThis);
