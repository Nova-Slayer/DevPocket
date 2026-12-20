/* ═══════════════════════════════════════════════════════════════════════════
   NullKit OS — Application Controller
   Multi-view SPA router, preferences engine (mode/tone/density/radius),
   inline scratchpad, 3 catalog layouts, Collections Studio, Activity Log,
   arrow-key Spotlight palette & offline-first Service Worker.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeDecode = (s) => { try { return decodeURIComponent(s); } catch (_) { return String(s ?? ''); } };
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

  // ── Shared Data Stores (backward-compatible with existing devpocket-* keys) ──
  const getFavIds = () => {
    const arr = safeRead('devpocket-favs', []);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  };
  const getRecentIds = () => {
    const arr = safeRead('devpocket-recent', []);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  };
  let collections = safeRead('dp-custom-collections', {});
  if (!collections || typeof collections !== 'object' || Array.isArray(collections)) collections = {};
  let copyHistory = safeRead('dp-copy-history', []);
  if (!Array.isArray(copyHistory)) copyHistory = [];

  // ── Web Animations API helper (ZERO forced reflows, runs on compositor!) ──
  const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const triggerAnim = (el, cls = 'nk-view-in') => {
    if (!el || reducedMotion) return;
    if (typeof el.animate === 'function') {
      const fromX = cls === 'nk-dir-right' ? 16 : cls === 'nk-dir-left' ? -16 : 0;
      const fromY = cls === 'nk-fade-in' ? 6 : 0;
      el.animate(
        [
          { opacity: 0.25, transform: `translate3d(${fromX}px,${fromY}px,0)` },
          { opacity: 1, transform: 'translate3d(0,0,0)' }
        ],
        { duration: cls === 'nk-fade-in' ? 170 : 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' }
      );
    }
  };
  window.__nkTriggerSwap = (el) => triggerAnim(el, 'nk-fade-in');

  // ── GPU-Only Sliding Glider Factory (translate3d + scaleX, ZERO width anim!) ──
  const mountHorizontalGlider = (container, btnSel, gliderCls) => {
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
      glider.style.transform = `translate3d(${active.offsetLeft}px,0,0) scaleX(${Math.max(1, active.offsetWidth)})`;
      if (instant) requestAnimationFrame(() => { glider.style.transition = ''; });
    };
    requestAnimationFrame(() => move(true));
    window.addEventListener('resize', () => move(true), { passive: true });
    return (instant = false) => requestAnimationFrame(() => move(instant));
  };

  const syncCatGlider = mountHorizontalGlider($('#categories'), '.category-tile', 'cat-glider');
  window.__nkSyncCatGlider = syncCatGlider;

  const railGlider = $('#railGlider');
  const railOrder = ['home', 'tools', 'saved', 'sets', 'log', 'prefs'];
  const syncRailGlider = (instant = false) => {
    if (!railGlider) return;
    const active = document.querySelector('#railNav .rail-btn.active');
    if (!active) { railGlider.style.opacity = '0'; return; }
    railGlider.style.opacity = '1';
    if (instant) railGlider.style.transition = 'none';
    const y = active.offsetTop + Math.round((active.offsetHeight - 28) / 2);
    railGlider.style.transform = `translate3d(-8px,${y}px,0)`;
    if (instant) requestAnimationFrame(() => { railGlider.style.transition = ''; });
  };

  // ── Preferences Engine (Mode / Tone / Density / Radius) ─────────────────
  const sunSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const moonSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  const getPref = (k, f) => { try { return localStorage.getItem('nk_' + k) || f; } catch (_) { return f; } };
  const setPref = (k, v) => { try { localStorage.setItem('nk_' + k, v); } catch (_) {} };
  const sysDark = () => matchMedia('(prefers-color-scheme:dark)').matches;

  const applyPrefs = () => {
    const modePref = getPref('mode', localStorage.getItem('devpocket-light') === 'true' ? 'light' : 'dark');
    const resolved = modePref === 'system' ? (sysDark() ? 'dark' : 'light') : modePref;
    const tone = getPref('tone', 'obsidian');
    const density = getPref('density', 'comfortable');
    const radius = getPref('radius', 'crisp');
    const root = document.documentElement;
    root.setAttribute('data-mode', resolved);
    root.setAttribute('data-tone', tone);
    root.setAttribute('data-density', density);
    root.setAttribute('data-radius', radius);
    document.body.classList.toggle('light', resolved === 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f2f2f0' : (tone === 'oled' ? '#000000' : '#09090b'));
    const tt = $('#themeToggle');
    if (tt) {
      tt.innerHTML = resolved === 'light' ? moonSvg : sunSvg;
      tt.setAttribute('aria-label', resolved === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    }
    $$('[data-pref-mode]').forEach((b) => b.classList.toggle('active', b.dataset.prefMode === modePref));
    $$('[data-pref-tone]').forEach((b) => b.classList.toggle('active', b.dataset.prefTone === tone));
    $$('[data-pref-density]').forEach((b) => b.classList.toggle('active', b.dataset.prefDensity === density));
    $$('[data-pref-radius]').forEach((b) => b.classList.toggle('active', b.dataset.prefRadius === radius));
  };
  applyPrefs();
  matchMedia('(prefers-color-scheme:dark)').addEventListener?.('change', () => {
    if (getPref('mode', 'dark') === 'system') applyPrefs();
  });

  // Override topbar theme toggle cleanly via unified prefs
  window.__nkToggleTheme = () => {
    const cur = document.documentElement.getAttribute('data-mode') || 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    setPref('mode', next);
    safeWrite('devpocket-light', next === 'light');
    applyPrefs();
  };

  $$('[data-pref-mode]').forEach((b) => b.addEventListener('click', () => {
    const m = b.dataset.prefMode;
    setPref('mode', m);
    if (m !== 'system') safeWrite('devpocket-light', m === 'light');
    applyPrefs();
    toast(`Theme: ${m}`);
  }));
  $$('[data-pref-tone]').forEach((b) => b.addEventListener('click', () => {
    setPref('tone', b.dataset.prefTone); applyPrefs();
    toast(`Tone: ${b.dataset.prefTone}`);
  }));
  $$('[data-pref-density]').forEach((b) => b.addEventListener('click', () => {
    setPref('density', b.dataset.prefDensity); applyPrefs();
    toast(`Density: ${b.dataset.prefDensity}`);
  }));
  $$('[data-pref-radius]').forEach((b) => b.addEventListener('click', () => {
    setPref('radius', b.dataset.prefRadius); applyPrefs();
    toast(`Corners: ${b.dataset.prefRadius}`);
  }));

  const mbarGlider = $('#mbarGlider');
  const mbarTabs = ['home', 'tools', 'saved', 'sets', 'prefs'];
  let prevMbarIdx = 0;
  let mbarAnim = null;
  const syncMobileGlider = (instant = false) => {
    if (!mbarGlider) return;
    const idx = mbarTabs.indexOf(currentView);
    if (idx < 0) { mbarGlider.style.opacity = '0'; return; }
    mbarGlider.style.opacity = '1';
    const targetX = idx * 100;
    const fromX = prevMbarIdx * 100;
    if (!instant && idx !== prevMbarIdx && !reducedMotion && typeof mbarGlider.animate === 'function') {
      if (mbarAnim) { try { mbarAnim.cancel(); } catch (_) {} }
      const midX = (fromX + targetX) / 2;
      mbarGlider.style.transition = 'none';
      mbarGlider.style.transform = `translate3d(${targetX}%,0,0)`;
      mbarAnim = mbarGlider.animate(
        [
          { transform: `translate3d(${fromX}%,0,0) scaleX(1)` },
          { transform: `translate3d(${midX}%,0,0) scaleX(1.16)`, offset: 0.45 },
          { transform: `translate3d(${targetX}%,0,0) scaleX(1)` }
        ],
        { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' }
      );
      mbarAnim.onfinish = () => { mbarAnim = null; mbarGlider.style.transition = ''; };
    } else {
      if (instant) mbarGlider.style.transition = 'none';
      mbarGlider.style.transform = `translate3d(${targetX}%,0,0)`;
      if (instant) requestAnimationFrame(() => { mbarGlider.style.transition = ''; });
    }
    prevMbarIdx = idx;
  };

  // Dirty-flag view caches so tab switches never rebuild unchanged DOM!
  let homeCatsBuilt = false;
  let dirtyHome = true, dirtySaved = true, dirtySets = true, dirtyLog = true;
  const markDirty = () => { dirtyHome = true; dirtySaved = true; dirtySets = true; dirtyLog = true; };

  // ── Multi-View SPA Router (instant <1ms switches + GPU directional slide) ─
  const viewNames = {
    home: 'Home',
    tools: 'Tools',
    saved: 'Saved',
    sets: 'Collections',
    log: 'Activity Log',
    prefs: 'Settings'
  };
  const viewOrder = ['home', 'tools', 'saved', 'sets', 'log', 'prefs'];
  let currentView = 'home';

  const switchView = (name, skipScroll = false) => {
    if (!viewNames[name]) name = 'home';
    const prevIdx = viewOrder.indexOf(currentView);
    const nextIdx = viewOrder.indexOf(name);
    if (prevIdx === nextIdx && !skipScroll) return;
    const dirCls = nextIdx >= prevIdx ? 'nk-dir-right' : 'nk-dir-left';
    currentView = name;

    // Reset scroll instantaneously BEFORE swapping views so zero vertical bounce fights the slide!
    if (!skipScroll && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    // Update dirty views lazily before showing
    if (name === 'home' && dirtyHome) { renderHome(); dirtyHome = false; }
    if (name === 'saved' && dirtySaved) { renderSavedView(); dirtySaved = false; }
    if (name === 'sets' && dirtySets) { renderSetsView(); dirtySets = false; }
    if (name === 'log' && dirtyLog) { renderLogView(); dirtyLog = false; }

    $$('.app-view').forEach((v) => v.classList.remove('active', 'nk-view-in'));
    const target = $('#view-' + name);
    if (target) {
      target.classList.add('active');
      if (prevIdx !== nextIdx) triggerAnim(target, dirCls);
    }
    $$('[data-nk-view]').forEach((b) => {
      const a = b.dataset.nkView === name;
      b.classList.toggle('active', a);
      if (a) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const crumb = $('#topCrumb');
    if (crumb) crumb.textContent = viewNames[name];
    syncRailGlider();
    syncMobileGlider();
    if (name === 'tools') requestAnimationFrame(() => syncCatGlider(true));
  };
  window.__nkSwitchView = switchView;

  // ── Greeting & Live Stats ───────────────────────────────────────────────
  const updateStats = () => {
    const favCount = getFavIds().length;
    const setCount = Object.keys(collections).length;
    const logCount = copyHistory.length;
    if ($('#statSaved')) $('#statSaved').textContent = String(favCount);
    if ($('#statSets')) $('#statSets').textContent = String(setCount);
    if ($('#statLogs')) $('#statLogs').textContent = String(logCount);
    const badge = $('#railSavedBadge');
    if (badge) badge.textContent = favCount > 0 ? String(favCount) : '';
  };
  window.__dpUpdateFavBadge = updateStats;

  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  if ($('#homeGreeting')) $('#homeGreeting').textContent = `${greet} · NullKit Workspace`;

  // ── Smart Auto-Detecting Command Stage (Home signature feature!) ────────
  const ssInput = $('#ssInput'), ssBadge = $('#ssBadge'), ssResults = $('#ssResults');
  const ssSamples = {
    json: '{"studio":"NullKit","tools":150,"engine":"local-first","tags":["fast","clean"]}',
    jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJudnNsIiwiYXBwIjoiTnVsbEtpdCIsInJvbGUiOiJjcmVhdG9yIn0.signature',
    url: 'https://nullkit.web.app/tools?cat=Format&sort=az&theme=obsidian#index',
    unix: String(Math.floor(Date.now() / 1000)),
    hex: '#1c1f26',
    b64: 'TnVsbEtpdCDigJQgMTUwIHByZWNpc2lvbiBkZXYgaW5zdHJ1bWVudHM='
  };

  const b64Encode = (s) => {
    const bytes = new TextEncoder().encode(s);
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  };
  const b64Decode = (s) => {
    const norm = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  };

  const detectAndRun = (raw) => {
    const s = raw.trim();
    const cards = [];
    let label = 'Smart Detect';

    if (!s) {
      label = 'Ready';
      cards.push(
        { title: 'UUID v4', meta: 'CSPRNG', tool: 'uuid', out: (crypto?.randomUUID ? [crypto.randomUUID(), crypto.randomUUID()] : ['Click Full Tool to generate']).join('\n') },
        { title: 'Current Timestamp', meta: 'UTC / UNIX', tool: 'timestamp', out: `Unix : ${Math.floor(Date.now() / 1000)}\nISO  : ${new Date().toISOString()}` },
        { title: 'Quick Password', meta: '20 CHARS', tool: 'password', out: (() => { const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*'; const arr = new Uint32Array(20); crypto.getRandomValues(arr); return [...arr].map((n) => abc[n % abc.length]).join(''); })() }
      );
    } else if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(s)) {
      label = 'JWT Token';
      try {
        const [h, p] = s.split('.');
        cards.push(
          { title: 'JWT Header', meta: 'DECODED', tool: 'jwt', out: JSON.stringify(JSON.parse(b64Decode(h)), null, 2) },
          { title: 'JWT Payload', meta: 'CLAIMS', tool: 'jwt', out: JSON.stringify(JSON.parse(b64Decode(p)), null, 2) }
        );
      } catch (_) {
        cards.push({ title: 'JWT Token', meta: 'INVALID', tool: 'jwt', out: 'Could not decode Base64URL segments.' });
      }
    } else if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
      label = 'HEX Color';
      let h = s.slice(1);
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
      const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, l = (max + min) / 2;
      const d = max - min;
      const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      let hue = 0;
      if (d !== 0) {
        const rn = r / 255, gn = g / 255, bn = b / 255;
        hue = max === rn ? ((gn - bn) / d + 6) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
        hue *= 60;
      }
      cards.push(
        { title: 'RGB', meta: 'COLOR', tool: 'color', out: `rgb(${r}, ${g}, ${b})` },
        { title: 'HSL', meta: 'COLOR', tool: 'color', out: `hsl(${Math.round(hue)}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%)` },
        { title: 'CSS Variable', meta: 'TOKEN', tool: 'color', out: `--color: #${h.toLowerCase()};` }
      );
    } else if ((s.startsWith('{') || s.startsWith('['))) {
      try {
        const parsed = JSON.parse(s);
        label = Array.isArray(parsed) ? `JSON Array (${parsed.length})` : `JSON Object (${Object.keys(parsed).length} keys)`;
        cards.push(
          { title: 'Prettified', meta: '2-SPACE', tool: 'json', out: JSON.stringify(parsed, null, 2) },
          { title: 'Minified', meta: 'COMPACT', tool: 'json', out: JSON.stringify(parsed) },
          { title: 'Keys / Info', meta: 'SCHEMA', tool: 'json-ts', out: Array.isArray(parsed) ? `Array length: ${parsed.length}` : Object.entries(parsed).map(([k, v]) => `${k}: ${typeof v}`).join('\n') }
        );
      } catch (e) {
        label = 'Invalid JSON';
        cards.push({ title: 'Syntax Error', meta: 'JSON', tool: 'jsonrepair', out: e.message });
      }
    } else if (/^https?:\/\//i.test(s)) {
      label = 'URL';
      try {
        const u = new URL(s);
        const params = [...u.searchParams.entries()].map(([k, v]) => `${k} = ${v}`).join('\n') || '(none)';
        cards.push(
          { title: 'Query Params', meta: `${u.searchParams.size} ITEMS`, tool: 'query', out: params },
          { title: 'URL Components', meta: 'PARSED', tool: 'url', out: `origin : ${u.origin}\npath   : ${u.pathname}\nhash   : ${u.hash || '(none)'}` },
          { title: 'Encoded', meta: 'URI', tool: 'url', out: encodeURIComponent(s) }
        );
      } catch (_) {}
    } else if (/^\d{10,13}$/.test(s)) {
      label = 'Unix Timestamp';
      const ms = s.length <= 10 ? Number(s) * 1000 : Number(s);
      const d = new Date(ms);
      cards.push(
        { title: 'ISO 8601', meta: 'UTC', tool: 'timestamp', out: d.toISOString() },
        { title: 'Readable Date', meta: 'LOCAL', tool: 'timestamp', out: d.toLocaleString() },
        { title: 'Relative', meta: 'SECONDS', tool: 'timestamp', out: `${Math.floor(ms / 1000)} sec\n${ms} ms` }
      );
    } else if (/^[A-Za-z0-9+/]+={0,2}$/.test(s) && s.length >= 8 && s.length % 4 === 0) {
      try {
        const dec = b64Decode(s);
        if (/^[\x09\x0A\x0D\x20-\x7E\u00A0-\uFFFF]+$/.test(dec)) {
          label = 'Base64';
          cards.push(
            { title: 'Decoded UTF-8', meta: 'BASE64', tool: 'base64', out: dec },
            { title: 'Text Stats', meta: 'INFO', tool: 'text', out: `Length: ${dec.length} chars\nBytes : ${new TextEncoder().encode(dec).length}` }
          );
        }
      } catch (_) {}
    }

    if (!cards.length) {
      label = 'Text';
      const words = s.split(/\s+/).length;
      const slug = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      cards.push(
        { title: 'Base64 Encode', meta: 'ENCODE', tool: 'base64', out: b64Encode(s) },
        { title: 'URL Encode', meta: 'ENCODE', tool: 'url', out: encodeURIComponent(s) },
        { title: 'Slug & Stats', meta: `${words} WORDS`, tool: 'slug', out: `${slug}\n${s.length} chars · ${s.split(/\r?\n/).length} lines` }
      );
    }

    if (ssBadge) {
      ssBadge.textContent = `● ${label}`;
      ssBadge.classList.remove('nk-pop'); void ssBadge.offsetWidth; ssBadge.classList.add('nk-pop');
    }
    if (ssResults) {
      ssResults.innerHTML = cards.map((c) => {
        const preview = c.out.length > 2000 ? c.out.slice(0, 2000) + '\n…(truncated preview)' : c.out;
        return `
        <div class="ss-res-card nk-fade-in">
          <div class="ss-res-head"><strong>${esc(c.title)}</strong><span>${esc(c.meta)}</span></div>
          <pre class="ss-res-pre">${esc(preview)}</pre>
          <div class="ss-res-acts">
            <button class="ss-mini primary" type="button" data-copy-raw="${esc(encodeURIComponent(c.out))}">Copy</button>
            <button class="ss-mini" type="button" data-dp-tool="${esc(c.tool)}">Full Tool ↗</button>
          </div>
        </div>`;
      }).join('');
    }
  };

  let ssRaf = 0;
  ssInput?.addEventListener('input', () => {
    if (!ssRaf) ssRaf = requestAnimationFrame(() => { ssRaf = 0; detectAndRun(ssInput.value); });
  });
  $$('[data-ss-sample]').forEach((btn) => btn.addEventListener('click', () => {
    const val = ssSamples[btn.dataset.ssSample] || '';
    if (ssInput) { ssInput.value = val; detectAndRun(val); }
  }));
  detectAndRun('');

  // Quick button: jump straight to Periodic Matrix view
  $('#openMatrixBtn')?.addEventListener('click', () => {
    setLayout('matrix', false);
    switchView('tools');
  });

  // ── Fast Ease-Out Counter Animation on Home Load ────────────────────────
  const animCounter = (el, target) => {
    if (!el || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const dur = 480, start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  animCounter($('#statTotal'), 150);

  // Desktop-only pointer spotlight on Bento Category cards (1 rAF-throttled)
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    let spotRaf = 0;
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest?.('.bcat-card');
      if (!card || spotRaf) return;
      spotRaf = requestAnimationFrame(() => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
        spotRaf = 0;
      });
    }, { passive: true });
  }

  // ── Category metadata for Home Bento ────────────────────────────────────
  const catMeta = [
    { id: 'Web', icon: '⌘', desc: 'HTML, CSS, headers, SEO, snippets, fetch & DevOps starters.' },
    { id: 'Format', icon: '{}', desc: 'Prettify, validate and minify JSON, SQL, XML, YAML & more.' },
    { id: 'Convert', icon: '⇄', desc: 'CSV, JSON, YAML, number bases, units, dates & SemVer.' },
    { id: 'Text', icon: 'Aa', desc: 'Case, slug, diff, dedupe, stats, markdown & cleanup.' },
    { id: 'Encode', icon: '◧', desc: 'Base64, Base32, URL, HTML entities, hex & binary.' },
    { id: 'Generate', icon: '✧', desc: 'UUID v4, passwords, lorem, commits, SVG & random data.' },
    { id: 'Design', icon: '◉', desc: 'Colors, contrast, gradients, clamps, shadows & aspect ratios.' },
    { id: 'Security', icon: '⌑', desc: 'JWT decode, SHA hashes, bcrypt cost, IP & CIDR helpers.' },
    { id: 'Utility', icon: '◷', desc: 'Everyday timers and quick calculators.' }
  ];

  // ── Render HOME View ────────────────────────────────────────────────────
  const renderHome = () => {
    const all = catalog();
    updateStats();

    // Shelf (saved or starter picks)
    const favIds = getFavIds();
    const starter = ['json', 'jwt', 'uuid', 'base64', 'regex', 'password'];
    const shelfIds = favIds.length ? favIds.slice(0, 6) : starter;
    const shelfTools = shelfIds.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    const st = $('#shelfTitle');
    if (st) st.innerHTML = favIds.length ? `Pinned Shelf <span>${favIds.length} saved</span>` : `Quick Launch <span>starter picks</span>`;
    const shelfEl = $('#homeShelf');
    if (shelfEl) {
      shelfEl.innerHTML = shelfTools.map((t) =>
        `<button class="shelf-card" type="button" data-dp-tool="${esc(t.id)}">` +
        `<span class="shelf-icon" aria-hidden="true">${esc(t.icon)}</span>` +
        `<span class="shelf-copy"><strong>${esc(t.name)}</strong><span>${t.cat.toLowerCase() === t.tag.toLowerCase() ? esc(t.cat) : `${esc(t.cat)} · ${esc(t.tag)}`}</span></span>` +
        `</button>`
      ).join('');
    }

    // Category Bento Deck (built ONCE on boot — categories never change!)
    const catsEl = $('#homeCats');
    if (catsEl && !homeCatsBuilt) {
      homeCatsBuilt = true;
      catsEl.innerHTML = catMeta.map((c) => {
        const items = all.filter((t) => t.cat === c.id);
        const sampleTags = [...new Set(items.map((t) => t.tag))].slice(0, 4);
        return `<button class="bcat-card ${c.span ? 'span-2' : ''}" type="button" data-home-cat="${esc(c.id)}">
          <div class="bcat-top"><span class="bcat-ico" aria-hidden="true">${esc(c.icon)}</span><span class="bcat-count">${items.length}</span></div>
          <strong>${esc(c.id)}</strong>
          <p>${esc(c.desc)}</p>
          <div class="bcat-tags">${sampleTags.map((tg) => `<span>${esc(tg)}</span>`).join('')}</div>
        </button>`;
      }).join('');
    }

    // Recent Activity
    const recEl = $('#homeRecent');
    if (recEl) {
      const recTools = getRecentIds().slice(0, 5).map((id) => all.find((t) => t.id === id)).filter(Boolean);
      recEl.innerHTML = recTools.length ? recTools.map((t) =>
        `<button class="mini-row" type="button" data-dp-tool="${esc(t.id)}">` +
        `<span class="mr-ico" aria-hidden="true">${esc(t.icon)}</span>` +
        `<span class="mr-name">${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`
      ).join('') : '<span class="dp-empty">Open any tool to track recent activity here.</span>';
    }

    // Collections summary
    const setsEl = $('#homeSets');
    if (setsEl) {
      const entries = Object.entries(collections).slice(0, 5);
      setsEl.innerHTML = entries.length ? entries.map(([name, ids]) =>
        `<button class="mini-row" type="button" data-open-set="${encodeURIComponent(name)}">` +
        `<span class="mr-ico" aria-hidden="true">▤</span>` +
        `<span class="mr-name">${esc(name)}</span><small>${Array.isArray(ids) ? ids.length : 0} tools</small></button>`
      ).join('') : '<span class="dp-empty">No collections yet. Create focused stacks in Sets.</span>';
    }
  };
  window.__dpRenderDesk = () => { markDirty(); if (currentView === 'home') { renderHome(); dirtyHome = false; } updateStats(); };
  window.__dpRenderHeroSpotlight = () => { markDirty(); if (currentView === 'home') { renderHome(); dirtyHome = false; } };

  // ── Shared Tool Card Renderer (for Saved View) ──────────────────────────
  const cardMarkup = (t, isFav, idx) =>
    `<article class="toolcard" data-cat="${esc(t.cat)}">` +
    `<button class="tool-open" type="button" data-dp-tool="${esc(t.id)}">` +
    `<div class="card-top"><div class="icon-socket"><span class="toolicon" aria-hidden="true">${esc(t.icon)}</span></div>` +
    `<span class="card-code">${esc(t.cat.slice(0, 3).toUpperCase())}-${String(idx + 1).padStart(3, '0')}</span></div>` +
    `<div class="card-body"><h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p></div>` +
    `<div class="card-rail"><span class="rail-cat">${esc(t.cat)}</span>${t.cat.toLowerCase() === t.tag.toLowerCase() ? '' : `<span class="rail-dot"></span><span>${esc(t.tag)}</span>`}<span class="rail-open">RUN <em>↗</em></span></div>` +
    `</button>` +
    `<div class="card-actions">` +
    `<button class="card-act" type="button" data-dp-add="${esc(t.id)}" title="Add to collection">+</button>` +
    `<button class="fav ${isFav ? 'on' : ''}" type="button" data-nk-fav="${esc(t.id)}" title="${isFav ? 'Unpin' : 'Pin'}">${isFav ? '★' : '☆'}</button>` +
    `</div></article>`;

  const renderSavedView = () => {
    const box = $('#savedGrid'); if (!box) return;
    const all = catalog();
    const favIds = getFavIds();
    const items = favIds.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    box.innerHTML = items.length ? items.map((t) => cardMarkup(t, true, all.indexOf(t))).join('') :
      `<div class="empty"><strong>No saved instruments yet</strong><p>Click the ☆ star on any tool to keep it pinned here.</p><button class="btn primary" type="button" data-nk-view="tools">Browse 150 Tools</button></div>`;
  };

  // ── Collections Studio View ─────────────────────────────────────────────
  const renderSetsView = () => {
    const box = $('#setsGrid'); if (!box) return;
    const all = catalog();
    const entries = Object.entries(collections);
    box.innerHTML = entries.length ? entries.map(([name, ids]) => {
      const items = (Array.isArray(ids) ? ids : []).map((id) => all.find((t) => t.id === id)).filter(Boolean);
      return `<div class="studio-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <h3>${esc(name)}</h3>
          <span class="bcat-count">${items.length}</span>
        </div>
        <div class="col-item-chips">${items.map((t) => `<button class="col-chip" type="button" data-dp-tool="${esc(t.id)}">${esc(t.name)}</button>`).join('') || '<span class="dp-empty">Empty set</span>'}</div>
        <div class="actions" style="margin-top:auto">
          <button class="btn sm" type="button" data-edit-set="${encodeURIComponent(name)}">Edit</button>
          <button class="btn sm" type="button" data-del-set="${encodeURIComponent(name)}">Delete</button>
        </div>
      </div>`;
    }).join('') : `<div class="empty" style="grid-column:1/-1"><strong>No collections created</strong><p>Group tools for API testing, formatting, or frontend audits into one-click sets.</p><button class="btn primary" type="button" id="emptyNewSetBtn">+ Create First Collection</button></div>`;
    $('#emptyNewSetBtn')?.addEventListener('click', () => openSetModal());
  };

  // ── Activity & Copy Log View ────────────────────────────────────────────
  const renderLogView = () => {
    const all = catalog();
    const recBox = $('#logRecentList');
    if (recBox) {
      const rec = getRecentIds().map((id) => all.find((t) => t.id === id)).filter(Boolean);
      recBox.innerHTML = rec.length ? rec.map((t) =>
        `<button class="mini-row" type="button" data-dp-tool="${esc(t.id)}">` +
        `<span class="mr-ico" aria-hidden="true">${esc(t.icon)}</span>` +
        `<span class="mr-name">${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`
      ).join('') : '<span class="dp-empty">No recently opened tools yet.</span>';
    }
    const copyBox = $('#logCopyList');
    if (copyBox) {
      const q = ($('#logFilterInput')?.value || '').trim().toLowerCase();
      const filtered = copyHistory.filter((x) => !q || x.text.toLowerCase().includes(q));
      copyBox.innerHTML = filtered.length ? filtered.map((x) =>
        `<div class="dp-item-row"><code title="${esc(x.text)}">${esc(x.text)}</code><button class="btn sm" type="button" data-copy-raw="${esc(encodeURIComponent(x.text))}">Copy</button></div>`
      ).join('') : '<span class="dp-empty">Copied tool outputs will appear here locally.</span>';
    }
  };
  $('#logFilterInput')?.addEventListener('input', renderLogView);
  $('#clearCopyLogBtn')?.addEventListener('click', () => {
    copyHistory = []; safeWrite('dp-copy-history', copyHistory);
    renderLogView(); updateStats(); toast('Copy log cleared');
  });

  // ── 4-Way Catalog Layout Switcher (Matrix / Cards / Compact / Table) ────
  const gridEl = $('#grid'), viewGlider = $('#viewGlider'), inspector = $('#matrixInspector');
  const layoutOrder = ['matrix', 'cards', 'compact', 'list'];
  const updateInspector = (tool) => {
    if (!inspector || !tool) return;
    const all = catalog();
    const code = `${tool.cat.slice(0, 3).toUpperCase()}-${String(all.indexOf(tool) + 1).padStart(3, '0')}`;
    inspector.innerHTML = `
      <span class="mi-ico" aria-hidden="true">${esc(tool.icon)}</span>
      <div class="mi-copy">
        <strong>${esc(tool.name)} <small>${esc(code)}</small> <small>${esc(tool.cat)}</small></strong>
        <p>${esc(tool.desc)}</p>
      </div>
      <div class="actions">
        <button class="btn sm" type="button" data-nk-fav="${esc(tool.id)}">${getFavIds().includes(tool.id) ? '★ Saved' : '☆ Save'}</button>
        <button class="btn sm primary" type="button" data-dp-tool="${esc(tool.id)}">Launch ↗</button>
      </div>
    `;
    inspector.classList.add('show');
  };
  const setLayout = (mode, animate = true) => {
    if (!layoutOrder.includes(mode)) mode = 'matrix';
    gridEl?.classList.toggle('matrix-view', mode === 'matrix');
    gridEl?.classList.toggle('compact-view', mode === 'compact');
    gridEl?.classList.toggle('list-view', mode === 'list');
    $$('[data-layout]').forEach((b) => b.classList.toggle('active', b.dataset.layout === mode));
    const idx = layoutOrder.indexOf(mode);
    if (viewGlider) viewGlider.style.transform = `translate3d(${idx * 30}px,0,0)`;
    if (mode !== 'matrix') inspector?.classList.remove('show');
    else if (window.innerWidth > 820) {
      const first = catalog()[0];
      if (first) updateInspector(first);
    } else {
      inspector?.classList.remove('show');
    }
    if (animate) triggerAnim(gridEl, 'nk-fade-in');
    safeWrite('devpocket-view', mode);
  };
  const savedLayout = safeRead('devpocket-view', 'matrix');
  setLayout(layoutOrder.includes(savedLayout) ? savedLayout : 'matrix', false);
  $$('[data-layout]').forEach((b) => b.addEventListener('click', () => setLayout(b.dataset.layout, true)));

  // Hovering any tile in Periodic Matrix mode smoothly updates the Inspector Dock
  gridEl?.addEventListener('pointerover', (e) => {
    if (!gridEl.classList.contains('matrix-view')) return;
    const btn = e.target.closest('[data-tool]');
    if (!btn) return;
    const tool = catalog().find((t) => t.id === btn.dataset.tool);
    if (!tool) return;
    gridEl.querySelector('.is-inspected')?.classList.remove('is-inspected');
    btn.closest('.toolcard')?.classList.add('is-inspected');
    updateInspector(tool);
  });

  // ── Dual-Pane Modal Siblings (skip on mobile where rail is hidden!) ─────
  const renderModalSiblings = (currentTool) => {
    if (window.innerWidth <= 960) return;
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
    const d = $('.dialog'); if (!d) return;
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
    if (currentView === 'saved') renderSavedView();
    updateStats();
  });
  $('#modalSetBtn')?.addEventListener('click', () => {
    const id = $('#modalFavBtn')?.dataset.modalFav;
    openSetModal('', id ? [id] : []);
  });
  $('#modalShareBtn')?.addEventListener('click', () => {
    const id = $('#modalFavBtn')?.dataset.modalFav || activeMiniTool?.id;
    if (!id) return;
    const url = `${location.origin}${location.pathname}?tool=${encodeURIComponent(id)}`;
    copyText(url);
    toast('Direct tool link copied');
  });
  $('#modalDownloadBtn')?.addEventListener('click', () => {
    const res = $('#result');
    const txt = res?.dataset.copyText || res?.textContent || '';
    if (!txt.trim()) { toast('Run the tool to generate output first'); return; }
    const id = $('#modalFavBtn')?.dataset.modalFav || 'output';
    const isJson = (txt.trim().startsWith('{') || txt.trim().startsWith('['));
    const blob = new Blob([txt], { type: isJson ? 'application/json' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `nullkit-${id}.${isJson ? 'json' : 'txt'}`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Downloaded nullkit-${id}.${isJson ? 'json' : 'txt'}`);
  });

  // ── Curated 1-Tap Workflows + Random Tool + Scroll-to-Top Pill ──────────
  const workflowDefs = {
    api: { name: 'API Debug Kit', ids: ['json', 'jwt', 'query', 'httpheaders', 'fetchsnippet', 'curlbuilder'] },
    sec: { name: 'Security Audit', ids: ['hash', 'password', 'jwt', 'ipcalc', 'uuid', 'bcryptcost'] },
    css: { name: 'CSS Studio', ids: ['color', 'contrast', 'cssclamp', 'cssshadow', 'cssmin', 'aspect'] },
    text: { name: 'Text Cleanup', ids: ['diff', 'dedupe', 'slug', 'case', 'text', 'markdown'] }
  };
  const openWorkflowKit = (key) => {
    const wf = workflowDefs[key]; if (!wf) return;
    const all = catalog();
    const items = wf.ids.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    const o = makeOverlay('dpWorkflowKit', wf.name);
    const c = o.querySelector('.dp-dialog-content');
    c.innerHTML = `<div class="dp-list">${items.map((t) =>
      `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`
    ).join('')}</div><div class="actions" style="justify-content:flex-end;padding-top:6px"><button class="btn sm primary" type="button" id="wfSaveSetBtn">Save as Collection</button></div>`;
    c.querySelector('#wfSaveSetBtn')?.addEventListener('click', () => {
      collections[wf.name] = items.map((t) => t.id);
      safeWrite('dp-custom-collections', collections);
      markDirty(); updateStats();
      closeOverlay(o);
      toast(`Saved "${wf.name}" to Sets`);
    });
  };
  $$('[data-wf]').forEach((b) => b.addEventListener('click', () => openWorkflowKit(b.dataset.wf)));

  $('#surpriseToolBtn')?.addEventListener('click', () => {
    const all = catalog(); if (!all.length) return;
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const pick = all[arr[0] % all.length];
    if (pick) window.__dpOpenTool?.(pick.id);
  });

  // Boolean-guarded passive Scroll-to-Top pill (zero per-frame DOM writes!)
  const scrollBtn = $('#scrollTopBtn');
  let scrollShown = false;
  window.addEventListener('scroll', () => {
    const shouldShow = window.scrollY > 480;
    if (shouldShow !== scrollShown) {
      scrollShown = shouldShow;
      scrollBtn?.classList.toggle('show', shouldShow);
    }
  }, { passive: true });
  scrollBtn?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  });

  // ── Secondary Overlays: Spotlight ⌘K & Set Editor ───────────────────────
  const closeOverlay = (o) => { if (o) o.classList.remove('open'); };
  const makeOverlay = (id, title) => {
    let o = document.getElementById(id);
    if (o) {
      const h3 = o.querySelector('h3'); if (h3) h3.textContent = title;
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
    const o = makeOverlay('dpPalette', 'Spotlight Command');
    const c = o.querySelector('.dp-dialog-content');
    const all = catalog();
    const acts = [
      { label: 'Go to Home overview', meta: 'View', fn: () => switchView('home') },
      { label: 'Go to All 150 Tools', meta: 'View', fn: () => switchView('tools') },
      { label: 'Go to Saved Shelf', meta: 'View', fn: () => switchView('saved') },
      { label: 'Go to Collections Studio', meta: 'View', fn: () => switchView('sets') },
      { label: 'Go to Activity & Copy Log', meta: 'View', fn: () => switchView('log') },
      { label: 'Go to Workspace Settings', meta: 'Prefs', fn: () => switchView('prefs') },
      { label: 'Toggle Dark / Light mode', meta: 'Theme', fn: () => window.__nkToggleTheme() },
      { label: 'Create new Collection', meta: 'Action', fn: () => openSetModal() }
    ];
    c.innerHTML = `<input class="nk-input" id="dpPaletteSearch" placeholder="Jump to any view, command, or 150 instruments…" autocomplete="off"><div class="dp-list" id="dpPaletteList"></div><div class="dp-kbd-foot"><span>↑↓ Navigate · ↵ Open · Esc Close</span><span id="dpPaletteCount"></span></div>`;
    const inp = c.querySelector('#dpPaletteSearch'), list = c.querySelector('#dpPaletteList'), cntEl = c.querySelector('#dpPaletteCount');
    let focusIdx = 0;
    const syncFocus = () => {
      const items = [...list.querySelectorAll('.dp-item')];
      items.forEach((el, i) => el.classList.toggle('kb-focus', i === focusIdx));
      items[focusIdx]?.scrollIntoView({ block: 'nearest' });
    };
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      const recTools = !q ? getRecentIds().slice(0, 4).map((id) => all.find((t) => t.id === id)).filter(Boolean) : [];
      const mAct = acts.filter((a) => !q || a.label.toLowerCase().includes(q));
      const mTool = all.filter((t) => !q || `${t.name} ${t.desc} ${t.cat} ${t.tag}`.toLowerCase().includes(q)).slice(0, q ? 28 : 8);
      const total = recTools.length + mAct.length + mTool.length;
      if (cntEl) cntEl.textContent = `${total} match${total === 1 ? '' : 'es'}`;
      list.innerHTML = [
        recTools.length ? `<div class="dp-section-lbl">Recent</div>` : '',
        ...recTools.map((t) => `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>Recent</small></button>`),
        mAct.length ? `<div class="dp-section-lbl">Commands</div>` : '',
        ...mAct.map((a, i) => `<button class="dp-item" type="button" data-dp-act="${i}"><span>${esc(a.label)}</span><small>${esc(a.meta)}</small></button>`),
        mTool.length ? `<div class="dp-section-lbl">Instruments</div>` : '',
        ...mTool.map((t) => `<button class="dp-item" type="button" data-dp-tool="${esc(t.id)}"><span>${esc(t.name)}</span><small>${esc(t.cat)}</small></button>`)
      ].join('') || '<span class="dp-empty">No matches found.</span>';
      focusIdx = 0; syncFocus();
      list.querySelectorAll('[data-dp-act]').forEach((btn) => { btn.onclick = () => { closeOverlay(o); mAct[+btn.dataset.dpAct]?.fn(); }; });
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', (e) => {
      const items = [...list.querySelectorAll('.dp-item')];
      if (!items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); focusIdx = (focusIdx + 1) % items.length; syncFocus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusIdx = (focusIdx - 1 + items.length) % items.length; syncFocus(); }
      else if (e.key === 'Enter') { e.preventDefault(); items[focusIdx]?.click(); }
    });
    draw();
    setTimeout(() => inp.focus(), 16);
  };

  const openSetModal = (editName = '', preselectIds = []) => {
    const existing = editName && Array.isArray(collections[editName]) ? collections[editName] : [];
    const selected = new Set([...existing, ...preselectIds]);
    const o = makeOverlay('dpSetEditor', editName ? `Edit "${editName}"` : 'New Collection');
    const c = o.querySelector('.dp-dialog-content');
    const all = catalog();
    c.innerHTML = `
      <div class="field"><label for="setNameIn">Collection Name</label><input class="nk-input" id="setNameIn" value="${esc(editName)}" placeholder="e.g. API Stack, Daily Formatters"></div>
      <div class="dp-checklist" id="setChecklist">${all.map((t) => `<label class="dp-check"><input type="checkbox" value="${esc(t.id)}" ${selected.has(t.id) ? 'checked' : ''}><span>${esc(t.name)}</span></label>`).join('')}</div>
      <div class="dp-error" id="setErr" role="alert"></div>
      <div class="actions"><button class="btn primary" type="button" id="setSaveBtn">Save Collection</button></div>
    `;
    c.querySelector('#setSaveBtn').onclick = () => {
      const name = c.querySelector('#setNameIn').value.trim();
      const ids = [...c.querySelectorAll('#setChecklist input:checked')].map((el) => el.value);
      const err = c.querySelector('#setErr');
      if (!name) { err.textContent = 'Enter a collection name.'; return; }
      if (!ids.length) { err.textContent = 'Select at least one instrument.'; return; }
      if (editName && editName !== name) delete collections[editName];
      collections[name] = [...new Set(ids)];
      safeWrite('dp-custom-collections', collections);
      markDirty();
      closeOverlay(o);
      updateStats();
      if (currentView === 'sets') renderSetsView();
      if (currentView === 'home') renderHome();
      toast(`Saved "${name}"`);
    };
  };

  $('#newSetBtn')?.addEventListener('click', () => openSetModal());
  $('#savedToSetBtn')?.addEventListener('click', () => {
    const ids = getFavIds();
    if (!ids.length) { toast('Save at least one tool first'); return; }
    openSetModal('', ids);
  });

  // ── Backup Export / Import / Inline Reset ───────────────────────────────
  $('#exportDataBtn')?.addEventListener('click', () => {
    const payload = {
      app: 'NullKit',
      exportedAt: new Date().toISOString(),
      favorites: getFavIds(),
      recent: getRecentIds(),
      collections,
      prefs: {
        mode: getPref('mode', 'dark'),
        tone: getPref('tone', 'obsidian'),
        density: getPref('density', 'comfortable'),
        radius: getPref('radius', 'crisp')
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'nullkit-backup.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup exported');
  });

  $('#importDataInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.favorites)) safeWrite('devpocket-favs', data.favorites);
      if (Array.isArray(data.recent)) safeWrite('devpocket-recent', data.recent);
      if (data.collections && typeof data.collections === 'object' && !Array.isArray(data.collections)) {
        collections = data.collections;
        safeWrite('dp-custom-collections', collections);
      }
      if (data.prefs) {
        if (data.prefs.mode) setPref('mode', data.prefs.mode);
        if (data.prefs.tone) setPref('tone', data.prefs.tone);
        if (data.prefs.density) setPref('density', data.prefs.density);
        if (data.prefs.radius) setPref('radius', data.prefs.radius);
        applyPrefs();
      }
      updateStats();
      toast('Backup imported — refreshing');
      setTimeout(() => location.reload(), 500);
    } catch (_) {
      toast('Invalid backup JSON');
    }
    e.target.value = '';
  });

  let resetArmed = false;
  $('#resetDataBtn')?.addEventListener('click', () => {
    const box = $('#resetConfirm');
    if (!resetArmed) {
      resetArmed = true;
      if (box) box.textContent = 'Click "Reset Workspace" again to clear all local saved data & preferences.';
      setTimeout(() => { resetArmed = false; if (box) box.textContent = ''; }, 5000);
      return;
    }
    ['devpocket-favs', 'devpocket-recent', 'devpocket-light', 'devpocket-view', 'dp-custom-collections', 'dp-copy-history', 'nk_mode', 'nk_tone', 'nk_density', 'nk_radius'].forEach((k) => {
      try { localStorage.removeItem(k); } catch (_) {}
    });
    toast('Workspace reset');
    setTimeout(() => location.reload(), 350);
  });

  // ── Clipboard history hook ──────────────────────────────────────────────
  if (navigator.clipboard?.writeText) {
    const origWrite = navigator.clipboard.writeText.bind(navigator.clipboard);
    try {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: async (text) => {
          const res = await origWrite(text);
          if (typeof text === 'string' && text.trim() && text.length <= 2000) {
            copyHistory = [{ text, ts: Date.now() }, ...copyHistory.filter((x) => x.text !== text)].slice(0, 30);
            safeWrite('dp-copy-history', copyHistory);
            dirtyLog = true; dirtyHome = true;
            updateStats();
          }
          return res;
        }
      });
    } catch (_) {}
  }

  // ── Delegated Global Click Handler ──────────────────────────────────────
  document.addEventListener('click', (e) => {
    const vBtn = e.target.closest('[data-nk-view]');
    if (vBtn) { switchView(vBtn.dataset.nkView); return; }

    const hCat = e.target.closest('[data-home-cat]');
    if (hCat) {
      window.__dpSetFilter?.({ cat: hCat.dataset.homeCat, onlyFav: false });
      switchView('tools');
      return;
    }

    const favBtn = e.target.closest('[data-nk-fav]');
    if (favBtn) {
      e.stopPropagation();
      const on = window.__dpToggleFav?.(favBtn.dataset.nkFav);
      markDirty();
      if (favBtn.closest('#matrixInspector')) favBtn.textContent = on ? '★ Saved' : '☆ Save';
      if (currentView === 'saved') { renderSavedView(); dirtySaved = false; }
      updateStats();
      return;
    }

    const open = e.target.closest('[data-dp-open]');
    if (open && open.dataset.dpOpen === 'palette') { openPalette(); return; }

    const tb = e.target.closest('[data-dp-tool]');
    if (tb) {
      const fromOverlay = !!tb.closest('.dp-overlay');
      closeOverlay(tb.closest('.dp-overlay'));
      if (fromOverlay) clearOriginRect();
      window.__dpOpenTool?.(tb.dataset.dpTool);
      return;
    }

    const sib = e.target.closest('[data-dp-sib]');
    if (sib) { window.__dpOpenTool?.(sib.dataset.dpSib); return; }

    const addBtn = e.target.closest('[data-dp-add]');
    if (addBtn) { e.stopPropagation(); openSetModal('', [addBtn.dataset.dpAdd]); return; }

    const openSet = e.target.closest('[data-open-set]');
    if (openSet) { switchView('sets'); return; }

    const editSet = e.target.closest('[data-edit-set]');
    if (editSet) { openSetModal(safeDecode(editSet.dataset.editSet)); return; }

    const delSet = e.target.closest('[data-del-set]');
    if (delSet) {
      const name = safeDecode(delSet.dataset.delSet);
      delete collections[name];
      safeWrite('dp-custom-collections', collections);
      renderSetsView(); updateStats();
      toast(`Deleted "${name}"`);
      return;
    }

    const cRaw = e.target.closest('[data-copy-raw]');
    if (cRaw) { copyText(safeDecode(cRaw.dataset.copyRaw)); return; }
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (e.key === 'Escape') { const ov = document.querySelector('.dp-overlay.open'); if (ov) closeOverlay(ov); }
  });

  // UPI copy button
  $('#copyUpi')?.addEventListener('click', async () => {
    await copyText('pixelhere@axl');
    const b = $('#copyUpi');
    if (b) { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1600); }
  });

  // ── FLIP Shared-Element Morph + Mini-Tool Bar + Swipe-Down Dismiss ──────
  const modalEl = $('#modal'), dialogEl = $('#dialogSheet');
  const miniBar = $('#miniToolBar'), mtbIcon = $('#mtbIcon'), mtbName = $('#mtbName'), mtbMeta = $('#mtbMeta');
  let activeMiniTool = null;
  let lastOriginRect = null;
  let lastOriginTs = 0;
  let morphTimer = 0;

  const clearOriginRect = () => { lastOriginRect = null; lastOriginTs = 0; };
  const cancelMorphTimer = () => { if (morphTimer) { clearTimeout(morphTimer); morphTimer = 0; } };
  const freshOriginRect = () => (lastOriginRect && performance.now() - lastOriginTs < 1200) ? lastOriginRect : null;

  // Capture exact screen rect of ANY clicked tool trigger before openTool runs
  document.addEventListener('pointerdown', (e) => {
    const trig = e.target.closest('[data-tool], [data-dp-tool], .shelf-card, .mini-row, .mtb-launch, .mtb-open-btn, .spot-launch');
    if (!trig || trig.closest('#modal') || trig.closest('.dp-overlay')) return;
    const card = trig.closest('.toolcard, .mini-tool-bar, .shelf-card, .ss-res-card') || trig;
    const r = card.getBoundingClientRect();
    if (r.width > 12 && r.height > 12) {
      lastOriginRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      lastOriginTs = performance.now();
    }
  }, { passive: true, capture: true });

  const setActiveMiniTool = (tool) => {
    if (!tool || !miniBar) return;
    activeMiniTool = tool;
    if (mtbIcon) mtbIcon.textContent = tool.icon;
    if (mtbName) mtbName.textContent = tool.name;
    if (mtbMeta) mtbMeta.textContent = `${tool.cat} · Tap to expand`;
    miniBar.dataset.miniTool = tool.id;
    miniBar.classList.add('show');
  };
  window.__nkSetActiveMiniTool = setActiveMiniTool;

  const findTargetRectForTool = (toolId) => {
    // 1. Prefer the exact visible card/tile if inside viewport
    if (toolId) {
      const candidates = [...document.querySelectorAll(`[data-tool="${toolId}"], [data-dp-tool="${toolId}"]`)];
      for (const el of candidates) {
        if (el.closest('#modal') || el.closest('.dp-overlay')) continue;
        const box = el.closest('.toolcard, .shelf-card') || el;
        const r = box.getBoundingClientRect();
        if (r.width > 20 && r.height > 20 && r.bottom > 0 && r.top < window.innerHeight) {
          return r;
        }
      }
    }
    // 2. Otherwise morph cleanly into the floating Mini-Tool Bar!
    if (miniBar && miniBar.classList.contains('show')) {
      const r = miniBar.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) return r;
    }
    return lastOriginRect;
  };

  // ── Pure GPU 60fps Tool Open & Close Motion (zero clip-path stutter!) ──
  const shellEl = document.querySelector('.os-shell');
  const isDesktopPointer = matchMedia('(hover:hover) and (pointer:fine)').matches;
  let activeAnim = null, backdropAnim = null, shellAnim = null;
  let lastDragOffsetY = 0;
  let lastDragScale = 1;
  const cancelActiveAnim = () => {
    [activeAnim, backdropAnim, shellAnim].forEach((a) => {
      if (a) { try { a.cancel(); } catch (_) {} }
    });
    activeAnim = null; backdropAnim = null; shellAnim = null;
  };

  window.__nkMorphOpen = () => {
    if (!modalEl || !dialogEl) return;
    cancelMorphTimer();
    cancelActiveAnim();
    lastDragOffsetY = 0; lastDragScale = 1;
    miniBar?.classList.add('is-hidden-for-modal');
    dialogEl.classList.remove('is-dragging');
    modalEl.style.opacity = '';
    dialogEl.style.transform = '';
    dialogEl.style.opacity = '';
    if (shellEl) { shellEl.style.transform = ''; shellEl.style.opacity = ''; }

    modalEl.classList.add('open');
    clearOriginRect();
    if (reducedMotion || typeof dialogEl.animate !== 'function') return;

    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const mobile = window.innerWidth <= 820;

    // Desktop-only 3D background push-back (skip full-page scale on mobile WebView!)
    if (isDesktopPointer && shellEl) {
      shellAnim = shellEl.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(0.968)' }],
        { duration: 300, easing: ease, fill: 'forwards' }
      );
    }

    backdropAnim = modalEl.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 220, easing: ease, fill: 'none' }
    );
    backdropAnim.onfinish = () => { backdropAnim = null; };

    activeAnim = dialogEl.animate(
      [
        { transform: mobile ? 'translate3d(0,56px,0) scale(0.965)' : 'translate3d(0,26px,0) scale(0.96)', opacity: 0 },
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }
      ],
      { duration: mobile ? 270 : 280, easing: ease, fill: 'none' }
    );
    activeAnim.onfinish = () => { activeAnim = null; };
  };

  window.__nkMorphClose = (finishCb) => {
    if (!modalEl || !dialogEl) { finishCb?.(); return; }
    cancelMorphTimer();
    cancelActiveAnim();
    const curY = lastDragOffsetY;
    const curSc = lastDragScale;
    lastDragOffsetY = 0; lastDragScale = 1;
    dialogEl.style.transform = '';
    miniBar?.classList.remove('is-hidden-for-modal');

    let done = false;
    const finishOnce = () => {
      if (done) return;
      done = true;
      cancelMorphTimer();
      cancelActiveAnim();
      if (shellEl) { shellEl.style.transform = ''; shellEl.style.opacity = ''; }
      modalEl.style.opacity = '';
      dialogEl.style.transform = '';
      finishCb?.();
    };

    if (!reducedMotion && typeof dialogEl.animate === 'function') {
      const closeEase = 'cubic-bezier(0.32, 0.72, 0, 1)';
      const mobile = window.innerWidth <= 820;

      if (isDesktopPointer && shellEl) {
        shellAnim = shellEl.animate(
          [{ transform: 'scale(0.968)' }, { transform: 'scale(1)' }],
          { duration: 220, easing: closeEase, fill: 'forwards' }
        );
      }

      const startOpacity = parseFloat(modalEl.style.opacity || '1');
      modalEl.style.opacity = '';
      backdropAnim = modalEl.animate(
        [{ opacity: Number.isFinite(startOpacity) ? startOpacity : 1 }, { opacity: 0 }],
        { duration: 200, easing: closeEase, fill: 'forwards' }
      );

      activeAnim = dialogEl.animate(
        [
          { transform: `translate3d(0,${curY}px,0) scale(${curSc})`, opacity: 1 },
          { transform: mobile ? `translate3d(0,${Math.max(64, curY + 56)}px,0) scale(0.955)` : 'translate3d(0,22px,0) scale(0.96)', opacity: 0 }
        ],
        { duration: 210, easing: closeEase, fill: 'forwards' }
      );
      activeAnim.onfinish = finishOnce;
      // Safety fallback in case a WebView throttles WAAPI onfinish
      morphTimer = setTimeout(finishOnce, 290);
    } else {
      finishOnce();
    }
  };

  // Interactive 1:1 Swipe-Down to Dismiss Sheet (live 3D depth sync with .os-shell!)
  const dragHead = $('#dialogDragHead'), grabHandle = document.querySelector('.sheet-grab');
  let dragStartY = 0, dragY = 0, dragStartT = 0, isDragging = false;
  const startDrag = (e) => {
    if (window.innerWidth > 820 || !modalEl?.classList.contains('open')) return;
    if (e.target.closest('button')) return;
    cancelMorphTimer();
    isDragging = true;
    dragStartY = e.touches[0].clientY;
    dragY = 0;
    dragStartT = performance.now();
    dialogEl?.classList.add('is-dragging');
  };
  const moveDrag = (e) => {
    if (!isDragging || !dialogEl || !modalEl) return;
    const raw = e.touches[0].clientY - dragStartY;
    dragY = raw > 0 ? raw : raw * 0.16;
    const progress = Math.min(1, Math.max(0, dragY / 320));
    const sc = 1 - progress * 0.08;
    dialogEl.style.transform = `translate3d(0,${dragY}px,0) scale(${sc})`;
    modalEl.style.opacity = String(1 - progress * 0.58);
  };
  const endDrag = () => {
    if (!isDragging || !dialogEl || !modalEl) return;
    isDragging = false;
    dialogEl.classList.remove('is-dragging');
    const vel = dragY / Math.max(1, performance.now() - dragStartT);
    const progress = Math.min(1, Math.max(0, dragY / 360));
    const curSc = 1 - progress * 0.11;
    if (dragY > 88 || vel > 0.48) {
      lastDragOffsetY = dragY;
      lastDragScale = curSc;
      $('#close')?.click();
    } else {
      dialogEl.style.transform = '';
      modalEl.style.opacity = '';
      if (shellEl) { shellEl.style.transform = ''; shellEl.style.opacity = ''; }
      if (!reducedMotion && typeof dialogEl.animate === 'function') {
        activeAnim = dialogEl.animate(
          [
            { transform: `translate3d(0,${dragY}px,0) scale(${curSc})` },
            { transform: 'translate3d(0,0,0) scale(1)' }
          ],
          { duration: 360, easing: 'cubic-bezier(0.18, 1.14, 0.36, 1)', fill: 'none' }
        );
        activeAnim.onfinish = () => { activeAnim = null; };
        if (shellEl) {
          shellAnim = shellEl.animate(
            [
              { transform: `scale(${0.955 + progress * 0.045})`, opacity: 0.7 + progress * 0.3 },
              { transform: 'scale(0.955)', opacity: 0.7 }
            ],
            { duration: 340, easing: 'cubic-bezier(0.2, 0.96, 0.24, 1)', fill: 'forwards' }
          );
        }
      }
    }
  };
  [dragHead, grabHandle].forEach((el) => {
    el?.addEventListener('touchstart', startDrag, { passive: true });
    el?.addEventListener('touchmove', moveDrag, { passive: true });
    el?.addEventListener('touchend', endDrag, { passive: true });
    el?.addEventListener('touchcancel', endDrag, { passive: true });
  });

  // Mini-Tool Bar buttons
  const openFromMini = () => {
    if (!activeMiniTool) return;
    lastOriginRect = miniBar.getBoundingClientRect();
    window.__dpOpenTool?.(activeMiniTool.id);
  };
  $('#mtbLaunch')?.addEventListener('click', openFromMini);
  $('#mtbOpenBtn')?.addEventListener('click', openFromMini);
  $('#mtbDismiss')?.addEventListener('click', (e) => {
    e.stopPropagation();
    miniBar?.classList.remove('show');
    activeMiniTool = null;
  });

  // Initial render
  renderHome();
  syncRailGlider(true);
  syncMobileGlider(true);
  window.addEventListener('resize', () => { syncRailGlider(true); syncMobileGlider(true); }, { passive: true });
  window.addEventListener('storage', () => { updateStats(); if (currentView === 'home') renderHome(); });

  // Service worker: relative scope (works on Firebase AND GitHub Pages) + auto-reload on version bump
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'NK_SW_UPDATED' && !reloaded) {
        reloaded = true;
        location.reload();
      }
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => { reg.update().catch(() => {}); })
        .catch(() => {});
    });
  }
})();
