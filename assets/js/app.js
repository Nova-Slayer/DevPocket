/* ═══════════════════════════════════════════════════════════════════════════
   NullKit — Workstation UI Controller
   Live hero mini-workbench, telemetry matrix, dual-pane modal rail,
   view switcher, command palette, collections, copy history & PWA worker.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeRead = window.__dpSafeRead || ((k, d) => { try { const r = localStorage.getItem(k); return r === null ? d : JSON.parse(r); } catch (_) { return d; } });
  const safeWrite = window.__dpSafeWrite || ((k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } });
  const toast = window.__dpToast || ((m) => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1800); });
  const catalog = () => window.__dpToolsCatalog || [];

  const copyText = async (text) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        toast('Copied to clipboard');
        return;
      }
    } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Copied to clipboard'); } catch (_) { toast('Copy unavailable'); }
    ta.remove();
  };

  // ── Live UTC Clock (pauses cleanly when tab hidden) ─────────────────────
  const clockEl = $('#liveClockText');
  let clockTimer = 0;
  const tickClock = () => {
    if (!clockEl) return;
    const d = new Date();
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const ss = String(d.getUTCSeconds()).padStart(2, '0');
    clockEl.textContent = `${hh}:${mm}:${ss} UTC`;
  };
  const startClock = () => {
    if (clockTimer) clearInterval(clockTimer);
    tickClock();
    clockTimer = setInterval(tickClock, 1000);
  };
  document.addEventListener('visibilitychange', () => {
    document.body.classList.toggle('tab-hidden', document.hidden);
    if (document.hidden) { clearInterval(clockTimer); clockTimer = 0; }
    else startClock();
  });
  startClock();

  // ── Saved badge count in floating navbar ────────────────────────────────
  const updateFavBadge = () => {
    const el = $('#navFavCount');
    if (el && window.__dpGetFavCount) el.textContent = String(window.__dpGetFavCount());
  };
  window.__dpUpdateFavBadge = updateFavBadge;
  updateFavBadge();

  // ── Hero Live Interactive Mini-Workbench ────────────────────────────────
  const wbInput = $('#wbInput'), wbOut = $('#wbOut'), wbStatus = $('#wbStatus');
  const wbExpand = $('#wbExpand'), wbRun = $('#wbRun'), wbCopy = $('#wbCopy');
  let wbMode = 'json';
  const wbPresets = {
    json: {
      tool: 'json',
      label: 'JSON Payload',
      action: 'Format',
      sample: '{"studio":"NullKit","tools":150,"local":true,"stack":["HTML","CSS","JS"]}'
    },
    b64: {
      tool: 'base64',
      label: 'UTF-8 Text',
      action: 'Encode',
      sample: 'NullKit — 150 precision local utilities.'
    },
    uuid: {
      tool: 'uuid',
      label: 'Count (1–10)',
      action: 'Generate',
      sample: '4'
    },
    stats: {
      tool: 'text',
      label: 'Text Sample',
      action: 'Analyze',
      sample: 'Crafted for focus.\nZero tracking. Zero latency.\n150 instruments ready.'
    },
    unix: {
      tool: 'timestamp',
      label: 'Unix ms / sec',
      action: 'Convert',
      sample: String(Date.now())
    }
  };

  const makeUuid = () => {
    if (crypto?.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  const runWorkbench = () => {
    if (!wbInput || !wbOut) return;
    const v = wbInput.value;
    try {
      if (wbMode === 'json') {
        const parsed = JSON.parse(v);
        wbOut.textContent = JSON.stringify(parsed, null, 2);
        if (wbStatus) wbStatus.textContent = 'VALID JSON';
      } else if (wbMode === 'b64') {
        const bytes = new TextEncoder().encode(v);
        let bin = '';
        bytes.forEach((b) => { bin += String.fromCharCode(b); });
        wbOut.textContent = btoa(bin);
        if (wbStatus) wbStatus.textContent = `${wbOut.textContent.length} CHARS`;
      } else if (wbMode === 'uuid') {
        const n = Math.max(1, Math.min(10, parseInt(v, 10) || 4));
        wbOut.textContent = Array.from({ length: n }, makeUuid).join('\n');
        if (wbStatus) wbStatus.textContent = `RFC 4122 × ${n}`;
      } else if (wbMode === 'stats') {
        const words = v.trim() ? v.trim().split(/\s+/).length : 0;
        const lines = v ? v.split(/\r?\n/).length : 0;
        const bytes = new TextEncoder().encode(v).length;
        wbOut.textContent = `Words      : ${words}\nCharacters : ${v.length}\nLines      : ${lines}\nUTF-8 Bytes: ${bytes}`;
        if (wbStatus) wbStatus.textContent = `${words} WORDS`;
      } else if (wbMode === 'unix') {
        const raw = v.trim() || String(Date.now());
        const num = Number(raw);
        if (!Number.isFinite(num)) throw new Error('Invalid numeric timestamp');
        const ms = raw.replace(/\D/g, '').length <= 10 ? num * 1000 : num;
        const d = new Date(ms);
        if (Number.isNaN(d.getTime())) throw new Error('Date out of range');
        wbOut.textContent = `ISO   : ${d.toISOString()}\nUTC   : ${d.toUTCString()}\nLocal : ${d.toLocaleString()}\nUnix s: ${Math.floor(ms / 1000)}`;
        if (wbStatus) wbStatus.textContent = 'SYNCED';
      }
    } catch (e) {
      wbOut.textContent = `Error: ${e.message}`;
      if (wbStatus) wbStatus.textContent = 'CHECK INPUT';
    }
  };

  const triggerSwap = (el, cls = 'nk-swap') => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  };
  window.__nkTriggerSwap = triggerSwap;

  // ── Sliding Fluid Glider Factory (GPU transform + width only) ───────────
  const mountGlider = (container, btnSel, gliderCls) => {
    if (!container) return () => {};
    let glider = container.querySelector('.' + gliderCls);
    if (!glider) {
      glider = document.createElement('span');
      glider.className = gliderCls;
      glider.setAttribute('aria-hidden', 'true');
      container.prepend(glider);
    }
    container.classList.add('has-glider');
    const move = (instant = false) => {
      const active = container.querySelector(btnSel + '.active');
      if (!active) return;
      if (instant) glider.style.transition = 'none';
      glider.style.width = active.offsetWidth + 'px';
      glider.style.transform = `translate3d(${active.offsetLeft}px,0,0)`;
      if (instant) { void glider.offsetWidth; glider.style.transition = ''; }
    };
    requestAnimationFrame(() => move(true));
    window.addEventListener('resize', () => move(true), { passive: true });
    return () => requestAnimationFrame(() => move(false));
  };

  const syncWbGlider = mountGlider(document.querySelector('.wb-tabs'), '.wb-tab', 'wb-glider');
  const syncCatGlider = mountGlider(document.querySelector('#categories'), '.category-tile', 'cat-glider');
  window.__nkSyncCatGlider = syncCatGlider;

  const selectWbMode = (mode) => {
    const p = wbPresets[mode]; if (!p) return;
    wbMode = mode;
    document.querySelectorAll('.wb-tab').forEach((b) => {
      const a = b.dataset.wb === mode;
      b.classList.toggle('active', a);
      b.setAttribute('aria-selected', String(a));
    });
    syncWbGlider();
    if ($('#wbInputLabel')) $('#wbInputLabel').textContent = p.label;
    if (wbRun) wbRun.textContent = p.action;
    if (wbInput) wbInput.value = mode === 'unix' ? String(Date.now()) : p.sample;
    if (wbExpand) wbExpand.dataset.dpTool = p.tool;
    runWorkbench();
    triggerSwap(document.querySelector('.wb-body'), 'nk-fade');
  };

  document.querySelectorAll('.wb-tab').forEach((b) => b.addEventListener('click', () => selectWbMode(b.dataset.wb)));
  wbInput?.addEventListener('input', runWorkbench);
  wbRun?.addEventListener('click', runWorkbench);
  wbCopy?.addEventListener('click', () => { if (wbOut?.textContent) copyText(wbOut.textContent); });
  selectWbMode('json');

  // ── Grid / List View Switcher (with fluid sliding glider + grid swap) ───
  const gridEl = $('#grid'), vGrid = $('#viewGrid'), vList = $('#viewList');
  const viewSwitchEl = document.querySelector('.view-switch');
  let viewGlider = null;
  if (viewSwitchEl) {
    viewGlider = document.createElement('span');
    viewGlider.className = 'view-glider';
    viewGlider.setAttribute('aria-hidden', 'true');
    viewSwitchEl.prepend(viewGlider);
    viewSwitchEl.classList.add('has-glider');
  }
  const setView = (mode, animate = true) => {
    const isList = mode === 'list';
    gridEl?.classList.toggle('list-view', isList);
    vGrid?.classList.toggle('active', !isList);
    vGrid?.setAttribute('aria-pressed', String(!isList));
    vList?.classList.toggle('active', isList);
    vList?.setAttribute('aria-pressed', String(isList));
    if (viewGlider) {
      viewGlider.style.transform = `translate3d(${isList ? 30 : 0}px,0,0)`;
    }
    if (animate) triggerSwap(gridEl, 'nk-swap');
    safeWrite('devpocket-view', mode);
  };
  setView(safeRead('devpocket-view', 'grid') === 'list' ? 'list' : 'grid', false);
  vGrid?.addEventListener('click', () => setView('grid', true));
  vList?.addEventListener('click', () => setView('list', true));

  // ── Clickable Category Telemetry Bar Matrix ─────────────────────────────
  const buildCatMatrix = () => {
    const box = $('#catBars'); if (!box) return;
    const all = catalog(); if (!all.length) return;
    const counts = {};
    all.forEach((t) => { counts[t.cat] = (counts[t.cat] || 0) + 1; });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const max = sorted[0]?.[1] || 1;
    box.innerHTML = sorted.map(([cat, n], i) => {
      const pct = Math.max(10, Math.round((n / max) * 100));
      const alpha = Math.max(0.32, 0.96 - i * 0.08).toFixed(2);
      return `<button class="cbar-btn" type="button" data-matrix-cat="${esc(cat)}" title="Filter ${esc(cat)} (${n})">
        <span class="cbar-meta"><span>${esc(cat)}</span><span>${n}</span></span>
        <span class="cbar-track"><i class="cbar-fill" style="width:${pct}%;opacity:${alpha}"></i></span>
      </button>`;
    }).join('');
  };
  const syncMatrix = (activeCat) => {
    document.querySelectorAll('[data-matrix-cat]').forEach((b) => {
      b.classList.toggle('active', b.dataset.matrixCat === activeCat);
    });
    syncCatGlider();
  };
  window.__dpSyncMatrix = syncMatrix;
  buildCatMatrix();

  // ── Spotlight Last Active / Featured Instrument Card ────────────────────
  const renderHeroSpotlight = () => {
    const box = $('#heroSpotlight'); if (!box) return;
    const all = catalog(); if (!all.length) return;
    const recentIds = safeRead('devpocket-recent', []);
    const lastId = Array.isArray(recentIds) && recentIds.length ? recentIds[0] : 'jwt';
    const tool = all.find((t) => t.id === lastId) || all[0];
    const hasRecent = Array.isArray(recentIds) && recentIds.length > 0;
    const code = `${tool.cat.slice(0, 3).toUpperCase()}-${String(all.indexOf(tool) + 1).padStart(3, '0')}`;
    box.innerHTML = `
      <div class="m-head">
        <span class="m-label">${hasRecent ? 'Last Active' : 'Spotlight'}</span>
        <span class="m-label">${esc(code)}</span>
      </div>
      <div class="spot-body">
        <span class="spot-icon" aria-hidden="true">${esc(tool.icon)}</span>
        <div class="spot-copy">
          <strong>${esc(tool.name)}</strong>
          <span>${esc(tool.cat)} · ${esc(tool.tag)}</span>
        </div>
      </div>
      <button class="spot-launch" type="button" data-dp-tool="${esc(tool.id)}">
        <span>Launch instrument</span><span aria-hidden="true">↗</span>
      </button>
    `;
  };
  window.__dpRenderHeroSpotlight = renderHeroSpotlight;
  renderHeroSpotlight();

  // ── Dual-Pane Modal Sibling Rail & Header Actions ───────────────────────
  const renderModalSiblings = (currentTool) => {
    const listEl = $('#modalSibList'), lblEl = $('#modalRailLabel');
    if (!listEl || !currentTool) return;
    const sibs = catalog().filter((t) => t.cat === currentTool.cat);
    if (lblEl) lblEl.textContent = `${currentTool.cat} (${sibs.length})`;
    listEl.innerHTML = sibs.map((t) =>
      `<button class="sib-btn ${t.id === currentTool.id ? 'active' : ''}" type="button" data-dp-sib="${esc(t.id)}">` +
      `<span aria-hidden="true">${esc(t.icon)}</span><span>${esc(t.name)}</span></button>`
    ).join('');
  };
  window.__dpRenderModalSiblings = renderModalSiblings;

  $('#modalExpandBtn')?.addEventListener('click', () => {
    const d = $('.dialog');
    if (!d) return;
    const ex = d.classList.toggle('is-expanded');
    $('#modalExpandBtn').textContent = ex ? '⤡ Fit' : '⤢ Wide';
  });
  $('#modalFavBtn')?.addEventListener('click', () => {
    const btn = $('#modalFavBtn');
    const id = btn?.dataset.modalFav;
    if (!id || !window.__dpToggleFav) return;
    const on = window.__dpToggleFav(id);
    btn.textContent = on ? '★ Saved' : '☆ Save';
    btn.classList.toggle('is-saved', on);
  });

  // ── Quick Desk (Recent + Custom Collections) ────────────────────────────
  let collections = safeRead('dp-custom-collections', {});
  if (!collections || typeof collections !== 'object' || Array.isArray(collections)) collections = {};
  let copyHistory = safeRead('dp-copy-history', []);
  if (!Array.isArray(copyHistory)) copyHistory = [];

  const renderDesk = () => {
    const desk = $('#dpDesk'); if (!desk) return;
    const all = catalog();
    const recentIds = safeRead('devpocket-recent', []);
    const recentTools = (Array.isArray(recentIds) ? recentIds : []).slice(0, 6).map((id) => all.find((t) => t.id === id)).filter(Boolean);
    const colEntries = Object.entries(collections);
    if (!recentTools.length && !colEntries.length) { desk.innerHTML = ''; return; }
    const parts = [];
    if (recentTools.length) {
      parts.push(`<div class="dp-widget"><div class="dp-widget-head"><strong>Recent activity</strong><button class="dp-link-btn" type="button" data-dp-open="recent">View all</button></div><div class="dp-chip-row">${recentTools.map((t) => `<button class="dp-chip" type="button" data-dp-tool="${esc(t.id)}">${esc(t.name)}</button>`).join('')}</div></div>`);
    }
    if (colEntries.length) {
      parts.push(`<div class="dp-widget"><div class="dp-widget-head"><strong>Saved collections</strong><button class="dp-link-btn" type="button" data-dp-open="collections">Manage</button></div><div class="dp-chip-row">${colEntries.slice(0, 6).map(([name, ids]) => `<button class="dp-chip" type="button" data-dp-collection="${encodeURIComponent(name)}">${esc(name)} <small>${Array.isArray(ids) ? ids.length : 0}</small></button>`).join('')}</div></div>`);
    }
    desk.innerHTML = `<div class="dp-desk-grid">${parts.join('')}</div>`;
  };
  window.__dpRenderDesk = renderDesk;
  renderDesk();

  // ── Secondary Glass Overlays ────────────────────────────────────────────
  const closeOverlay = (o) => { if (o) o.classList.remove('open'); };
  const makeOverlay = (id, title) => {
    let o = document.getElementById(id);
    if (o) {
      const h = o.querySelector('h3'); if (h) h.textContent = title;
      o.classList.add('open');
      return o;
    }
    o = document.createElement('div');
    o.id = id; o.className = 'dp-overlay open';
    o.innerHTML = `<div class="dp-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dp-dialog-head"><h3>${esc(title)}</h3><button class="close" type="button" data-dp-close aria-label="Close">×</button></div><div class="dp-dialog-content"></div></div>`;
    o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-dp-close]')) closeOverlay(o); });
    document.body.appendChild(o);
    return o;
  };

  const openPalette = () => {
    const o = makeOverlay('dpPalette', 'Command Palette');
    const c = o.querySelector('.dp-dialog-content');
    const all = catalog();
    const acts = [
      { label: 'Toggle theme (Dark / Light)', meta: 'Action', fn: () => $('#themeToggle')?.click() },
      { label: 'Switch to Grid view', meta: 'View', fn: () => setView('grid') },
      { label: 'Switch to Ledger list view', meta: 'View', fn: () => setView('list') },
      { label: 'Show saved instruments', meta: 'Filter', fn: () => { window.__dpSetFilter?.({ cat: 'All', onlyFav: true }); $('#toolSection')?.scrollIntoView({ behavior: 'smooth' }); } },
      { label: 'Manage collections', meta: 'Open', fn: () => openCollections() },
      { label: 'Copy history log', meta: 'Open', fn: () => openCopyHistory() },
      { label: 'Keyboard shortcuts', meta: 'Open', fn: () => openShortcuts() }
    ];
    c.innerHTML = `<input class="dp-input" id="dpPaletteSearch" placeholder="Jump to any of 150 instruments or command…" autocomplete="off"><div class="dp-list" id="dpPaletteList"></div>`;
    const inp = c.querySelector('#dpPaletteSearch'), list = c.querySelector('#dpPaletteList');
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      const mAct = acts.filter((a) => !q || a.label.toLowerCase().includes(q));
      const mTool = all.filter((t) => !q || `${t.name} ${t.desc} ${t.cat} ${t.tag}`.toLowerCase().includes(q)).slice(0, q ? 28 : 10);
      const html = [
        ...mAct.map((a, i) => `<button class="dp-item" type="button" data-dp-act="${i}"><span>${esc(a.label)}</span><small>${esc(a.meta)}</small></button>`),
        ...mTool.map((t) => `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`)
      ].join('');
      list.innerHTML = html || '<span class="dp-empty-inline">No matches found.</span>';
      list.querySelectorAll('[data-dp-act]').forEach((btn) => { btn.onclick = () => { closeOverlay(o); mAct[+btn.dataset.dpAct]?.fn(); }; });
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') list.querySelector('button')?.click(); });
    draw();
    setTimeout(() => inp.focus(), 20);
  };

  const openCollections = (preselect = '') => {
    const o = makeOverlay('dpCollections', 'Custom Collections');
    const c = o.querySelector('.dp-dialog-content');
    const all = catalog();
    c.innerHTML = `
      <div class="dp-list" id="dpExistingCols"></div>
      <div class="field" style="margin-top:6px"><label for="dpColName">Create or update set</label><input class="dp-input" id="dpColName" placeholder="e.g. API Stack, Core Formatters"></div>
      <div class="dp-checklist" id="dpColChecklist">${all.map((t) => `<label class="dp-check"><input type="checkbox" value="${esc(t.id)}" ${t.id === preselect ? 'checked' : ''}><span>${esc(t.name)}</span></label>`).join('')}</div>
      <div class="dp-error" id="dpColErr" role="alert"></div>
      <div class="actions"><button class="btn primary" type="button" id="dpSaveCol">Save collection</button></div>
    `;
    const drawCols = () => {
      const box = c.querySelector('#dpExistingCols');
      const entries = Object.entries(collections);
      box.innerHTML = entries.length ? entries.map(([name, ids]) => `<div class="dp-item-row"><span>${esc(name)} <small style="color:var(--dim)">(${Array.isArray(ids) ? ids.length : 0})</small></span><button class="dp-mini-btn" type="button" data-dp-collection="${encodeURIComponent(name)}">Open</button><button class="dp-mini-btn" type="button" data-dp-del-col="${encodeURIComponent(name)}">Delete</button></div>`).join('') : '<span class="dp-empty-inline">No collections yet. Select instruments below.</span>';
    };
    drawCols();
    c.querySelector('#dpSaveCol').onclick = () => {
      const name = c.querySelector('#dpColName').value.trim();
      const err = c.querySelector('#dpColErr');
      const ids = [...c.querySelectorAll('#dpColChecklist input:checked')].map((el) => el.value);
      if (!name) { err.textContent = 'Enter a collection name.'; c.querySelector('#dpColName').focus(); return; }
      if (!ids.length) { err.textContent = 'Select at least one instrument.'; return; }
      err.textContent = '';
      collections[name] = [...new Set(ids)];
      safeWrite('dp-custom-collections', collections);
      c.querySelector('#dpColName').value = '';
      drawCols(); renderDesk();
      toast(`Saved "${name}"`);
    };
  };

  const openCollection = (name) => {
    const ids = Array.isArray(collections[name]) ? collections[name] : [];
    const all = catalog();
    const o = makeOverlay('dpColView', name);
    const c = o.querySelector('.dp-dialog-content');
    const items = ids.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    c.innerHTML = items.length ? `<div class="dp-list">${items.map((t) => `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`).join('')}</div>` : '<span class="dp-empty-inline">Collection is empty.</span>';
  };

  const openRecent = () => {
    const o = makeOverlay('dpRecent', 'Recent Activity');
    const c = o.querySelector('.dp-dialog-content');
    const all = catalog();
    const ids = safeRead('devpocket-recent', []);
    const items = (Array.isArray(ids) ? ids : []).map((id) => all.find((t) => t.id === id)).filter(Boolean);
    c.innerHTML = items.length ? `<div class="dp-list">${items.map((t) => `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`).join('')}</div>` : '<span class="dp-empty-inline">No recent instruments yet.</span>';
  };

  const openCopyHistory = () => {
    const o = makeOverlay('dpCopyHistory', 'Copy History (Local)');
    const c = o.querySelector('.dp-dialog-content');
    c.innerHTML = copyHistory.length ? `<div class="actions" style="justify-content:flex-end"><button class="dp-mini-btn" type="button" id="dpClearHist">Clear log</button></div><div class="dp-list">${copyHistory.map((x, i) => `<div class="dp-item-row"><code title="${esc(x.text)}">${esc(x.text)}</code><button class="dp-mini-btn" type="button" data-dp-copy-i="${i}">Copy</button></div>`).join('')}</div>` : '<span class="dp-empty-inline">Copied outputs appear here locally.</span>';
    c.querySelector('#dpClearHist')?.addEventListener('click', () => {
      copyHistory = []; safeWrite('dp-copy-history', copyHistory); openCopyHistory(); toast('History cleared');
    });
  };

  const openShortcuts = () => {
    const o = makeOverlay('dpShortcuts', 'Keyboard Shortcuts');
    const c = o.querySelector('.dp-dialog-content');
    c.innerHTML = [
      ['Command palette', 'Ctrl / ⌘ + K'],
      ['Focus search well', '/'],
      ['Close active sheet', 'Esc'],
      ['Cycle modal controls', 'Tab / Shift + Tab']
    ].map(([l, k]) => `<div class="dp-kbd-row"><span>${esc(l)}</span><kbd>${esc(k)}</kbd></div>`).join('');
  };

  // Capture local clipboard history cleanly
  if (navigator.clipboard?.writeText) {
    const origWrite = navigator.clipboard.writeText.bind(navigator.clipboard);
    try {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: async (text) => {
          const res = await origWrite(text);
          if (typeof text === 'string' && text.trim() && text.length <= 2000) {
            copyHistory = [{ text, ts: Date.now() }, ...copyHistory.filter((x) => x.text !== text)].slice(0, 25);
            safeWrite('dp-copy-history', copyHistory);
          }
          return res;
        }
      });
    } catch (_) {}
  }

  // Mobile dock buttons
  $('#dockSearch')?.addEventListener('click', () => {
    const s = $('#search'); if (s) { s.focus(); s.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });
  $('#dockIndex')?.addEventListener('click', () => {
    $('#toolSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#dockSaved')?.addEventListener('click', () => {
    const f = $('#favFilter');
    if (f) {
      f.click();
      $('#dockSaved').classList.toggle('active', f.classList.contains('active'));
      $('#toolSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // Delegated click handlers
  document.addEventListener('click', (e) => {
    const mCat = e.target.closest('[data-matrix-cat]');
    if (mCat) {
      const cat = mCat.dataset.matrixCat;
      window.__dpSetFilter?.({ cat, onlyFav: false });
      syncMatrix(cat);
      $('#toolSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const sib = e.target.closest('[data-dp-sib]');
    if (sib) { window.__dpOpenTool?.(sib.dataset.dpSib); return; }
    const open = e.target.closest('[data-dp-open]');
    if (open) {
      const k = open.dataset.dpOpen;
      if (k === 'palette') openPalette();
      if (k === 'recent') openRecent();
      if (k === 'collections') openCollections();
      if (k === 'copy') openCopyHistory();
      if (k === 'shortcuts') openShortcuts();
      return;
    }
    const navSaved = e.target.closest('[data-dp-saved]');
    if (navSaved) {
      window.__dpSetFilter?.({ cat: 'All', onlyFav: true });
      $('#toolSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const tb = e.target.closest('[data-dp-tool]');
    if (tb) { closeOverlay(tb.closest('.dp-overlay')); window.__dpOpenTool?.(tb.dataset.dpTool); return; }
    const ab = e.target.closest('[data-dp-add]');
    if (ab) { e.stopPropagation(); openCollections(ab.dataset.dpAdd); return; }
    const cb = e.target.closest('[data-dp-collection]');
    if (cb) { openCollection(decodeURIComponent(cb.dataset.dpCollection)); return; }
    const db = e.target.closest('[data-dp-del-col]');
    if (db) {
      const name = decodeURIComponent(db.dataset.dpDelCol);
      delete collections[name]; safeWrite('dp-custom-collections', collections);
      db.closest('.dp-item-row')?.remove(); renderDesk(); toast(`Deleted "${name}"`); return;
    }
    const ci = e.target.closest('[data-dp-copy-i]');
    if (ci) {
      const item = copyHistory[+ci.dataset.dpCopyI];
      if (item) copyText(item.text);
    }
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (e.key === 'Escape') { const ov = document.querySelector('.dp-overlay.open'); if (ov) closeOverlay(ov); }
  });

  // UPI copy button
  const copyUpi = $('#copyUpi');
  copyUpi?.addEventListener('click', async () => {
    await copyText('pixelhere@axl');
    copyUpi.textContent = '✓ Copied';
    setTimeout(() => { copyUpi.textContent = '⧉ Copy UPI'; }, 1600);
  });

  window.addEventListener('storage', () => { renderDesk(); renderHeroSpotlight(); updateFavBadge(); });

  
  // ── 60fps Scroll Guard: pause ambient animations during active scroll ───
  let scrollTimer = 0;
  window.addEventListener('scroll', () => {
    if (!scrollTimer) document.body.classList.add('is-scrolling');
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      document.body.classList.remove('is-scrolling');
    }, 120);
  }, { passive: true });

  // Also pause hero reticle & marquee when scrolled off-screen
  if ('IntersectionObserver' in window) {
    const heroDeck = document.querySelector('.hero-deck');
    if (heroDeck) {
      new IntersectionObserver(([entry]) => {
        document.body.classList.toggle('hero-off', !entry.isIntersecting);
      }, { threshold: 0 }).observe(heroDeck);
    }
    const ticker = document.querySelector('.ticker-wrap');
    if (ticker) {
      new IntersectionObserver(([entry]) => {
        ticker.classList.toggle('is-off', !entry.isIntersecting);
      }, { threshold: 0 }).observe(ticker);
    }
  }

  // Register offline-first Service Worker on HTTPS / localhost
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();
