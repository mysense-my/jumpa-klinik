/* Jumpa Klinik runtime. Our own code: no Framer code runs on these pages.
   Motion copied from the Kindred template's own settings:
     section reveals   opacity 0, y 80 -> spring stiffness 250 / damping 54 / mass 1, once, as soon as a pixel shows
     parallax images   ParallaxImage(intensity 10, reverse): scale 1.1, y = clamp(progress) * 10/(2*1.1) %
     smooth scroll     Lenis 1.1.9, duration 1.5 (wheel only; touch scrolls natively, as Lenis does by default)
     page change       wipe mask (90deg, 90% soft edge) + fade, 0.6s cubic-bezier(.27,0,.51,1)
     counters          each digit rolls up, 0.96s ease-in-out, 0.1s apart, when half the number is in view
     hover looks       recorded from the live template (assets/kg-hover.js), per component timing
     phone menu        64 -> full height, 0.3s cubic-bezier(.44,0,.56,1)
     location switcher dropdown on hover (desktop), on tap (tablet)
   Directory features: location / area / type tabs, open-now status, clinics added on this device. */
(() => {
  'use strict';
  const PG = JSON.parse((document.getElementById('kg-page') || {}).textContent || '{}');
  const MS = PG.lang === 'ms';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden'; };
  const BP = () => innerWidth >= 1200 ? 'desktop' : innerWidth >= 810 ? 'tablet' : 'phone';
  const UP = (() => { const s = document.querySelector('script[src*="assets/kg.js"]'); return s ? s.getAttribute('src').replace(/assets\/kg\.js.*$/, '') : ''; })();

  /* ---------------------------------------------------------------- springs -> CSS linear() */
  const clamp = (a, b, v) => Math.min(b, Math.max(a, v));
  function findSpring(durS, bounce, mass = 1) {
    const safeMin = 0.001; const ratio = clamp(0.05, 1, 1 - bounce); const d = clamp(0.01, 10, durS);
    let env, der; const ang = (f, r) => f * Math.sqrt(1 - r * r);
    if (ratio < 1) {
      env = f => { const e = f * ratio, delta = e * d, a = e, b = ang(f, ratio), c = Math.exp(-delta); return safeMin - (a / b) * c; };
      der = f => { const e = f * ratio, delta = e * d, ee = ratio * ratio * f * f * d, ff = Math.exp(-delta), g = ang(f * f, ratio); const fac = -env(f) + safeMin > 0 ? -1 : 1; return fac * ((0 - ee) * ff) / g; };
    } else { env = f => -safeMin + Math.exp(-f * d) * (f * d + 1); der = f => Math.exp(-f * d) * (-f * d * d); }
    let f = 5 / d; for (let i = 1; i < 12; i++) f = f - env(f) / der(f);
    if (!isFinite(f)) return { stiffness: 100, damping: 10, mass };
    const stiffness = f * f * mass; return { stiffness, damping: ratio * 2 * Math.sqrt(mass * stiffness), mass };
  }
  const cache = new Map();
  function spring(t) {
    let k, c; const m = t.mass || 1;
    if (t.stiffness == null && t.duration != null) ({ stiffness: k, damping: c } = findSpring(t.duration, t.bounce ?? 0.25, m)); else { k = t.stiffness ?? 100; c = t.damping ?? 10; }
    const key = k.toFixed(3) + '|' + c.toFixed(3) + '|' + m;
    if (!cache.has(key)) {
      let x = 0, v = 0, time = 0, settled = 0; const dt = 1 / 1000, pts = [0];
      while (time < 10) {
        for (let i = 0; i < 10; i++) { const a = (-k * (x - 1) - c * v) / m; v += a * dt; x += v * dt; time += dt; }
        pts.push(x);
        if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.01) { if (++settled > 2) break; } else settled = 0;
      }
      pts[pts.length - 1] = 1;
      const step = Math.max(1, Math.floor(pts.length / 120)); const out = [];
      for (let i = 0; i < pts.length; i += step) out.push(+pts[i].toFixed(4) + ' ' + (i / (pts.length - 1) * 100).toFixed(2) + '%');
      if (!out[out.length - 1].endsWith(' 100.00%')) out.push('1 100%');
      cache.set(key, { dur: (pts.length - 1) * 10, easing: `linear(${out.join(',')})` });
    }
    return cache.get(key);
  }
  const REVEAL = spring({ stiffness: 250, damping: 54, mass: 1 });

  /* ---------------------------------------------------------------- section reveals */
  function reveals() {
    const els = $$('section [data-framer-name="Container"]').filter(e => /translateY\(80px\)/.test(e.getAttribute('style') || '') || e.closest('section') && e.parentElement === e.closest('section'));
    els.forEach(el => {
      if (el.dataset.kgRev) return; el.dataset.kgRev = 1;
      el.style.opacity = '0'; el.style.transform = 'translateY(80px)';
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return; io.disconnect();
        if (reduce) { el.style.opacity = 1; el.style.transform = 'none'; return; }
        const an = el.animate([{ opacity: 0, transform: 'translateY(80px)' }, { opacity: 1, transform: 'none' }], { duration: REVEAL.dur, easing: REVEAL.easing, fill: 'both' });
        an.onfinish = () => { el.style.opacity = 1; el.style.transform = 'none'; an.cancel(); };
      }), { threshold: 0 });
      io.observe(el);
    });
  }

  /* ---------------------------------------------------------------- parallax images (ParallaxImage, intensity 10, reverse) */
  const PH = 1 + 10 / 100, PG_ = 10 / (2 * PH);
  let pimgs = [];
  function parallaxCollect() { pimgs = $$('[data-framer-name="Parallax Image"] img'); }
  function parallax() {
    if (reduce) return;
    const ih = innerHeight, todo = [];
    for (const img of pimgs) {                        // all reads first, then all writes (no layout thrash)
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < -100 || r.top > ih + 100 || r.height < 1) continue;
      todo.push([img, clamp(-1, 1, (r.top + r.height / 2 - ih / 2) / (ih / 2 + r.height / 2)) * PG_]);
    }
    for (const [img, o] of todo) img.style.transform = `translate3d(0, ${o}%, 0) scale(${PH})`;
  }

  /* ---------------------------------------------------------------- smooth scroll: Lenis 1.1.9 as the template runs it
     Smooth Scroll intensity 15 -> new Lenis({ duration: 1.5 }), easing t => min(1, 1.001 - 2^(-10t)), wheel only.
     Each wheel tick restarts the glide from the current (unrounded) position to the new target, and the glide then
     advances by the time between frames, as Lenis does. (It used to advance by the time since the tick: ticks every
     ~9ms against frames every ~17ms made each frame's step swing 12x, so the scroll surged and stalled.) */
  const LEASE = t => Math.min(1, 1.001 - Math.pow(2, -10 * t));
  const maxY = () => document.documentElement.scrollHeight - innerHeight;
  const S = { cur: 0, target: 0, from: 0, to: 0, time: 0, dur: 1.5, run: false, raf: 0, last: 0 };
  const sSync = () => { S.cur = S.target = scrollY; };
  function sFrame(now) {
    const dt = S.last ? (now - S.last) / 1000 : 1 / 60; S.last = now;
    S.time += dt;
    const p = clamp(0, 1, S.time / S.dur), done = p >= 1;
    S.cur = S.from + (S.to - S.from) * (done ? 1 : LEASE(p));
    window.scrollTo(0, S.cur); parallax();             // parallax in the same frame as the scroll, not one behind
    if (done) { S.run = false; S.raf = 0; S.last = 0; } else S.raf = requestAnimationFrame(sFrame);
  }
  function sStop() { if (!S.run) return; cancelAnimationFrame(S.raf); S.raf = 0; S.run = false; S.last = 0; sSync(); }
  function scrollToY(y, dur = 1500) {
    y = clamp(0, maxY(), y);
    if (reduce) { window.scrollTo(0, y); return; }
    if (!S.run) sSync();
    if (y === S.target) return;                       // Lenis: same target, no restart (e.g. at the bottom)
    S.target = S.to = y; S.from = S.cur; S.time = 0; S.dur = dur / 1000; S.run = true;
    if (!S.raf) { S.last = 0; S.raf = requestAnimationFrame(sFrame); }
  }
  function smooth() {
    if (reduce || matchMedia('(hover: none)').matches) return;
    addEventListener('wheel', e => {
      if (e.ctrlKey || e.deltaY === 0 || document.documentElement.classList.contains('kg-lock')) return;
      for (const el of e.composedPath()) {             // inner scroll areas (open menu, dropdown) scroll natively
        if (!(el instanceof Element) || el === document.body || el === document.documentElement) break;
        if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return;
      }
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 100 / 6 : e.deltaMode === 2 ? innerHeight : 1);
      if (!S.run) sSync();
      scrollToY(S.target + dy, 1500);
    }, { passive: false });
    addEventListener('scroll', () => { if (!S.run) sSync(); }, { passive: true });   // keyboard / scrollbar
    ['keydown', 'pointerdown', 'touchstart'].forEach(ev => addEventListener(ev, sStop, { passive: true }));
  }
  // in-page links glide with the same easing
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const id = a.getAttribute('href').slice(1); const t = id && document.getElementById(id); if (!t) return;
    e.preventDefault(); scrollToY(t.getBoundingClientRect().top + scrollY - navH(), 1500);
  });
  const navH = () => { const n = $$('nav').find(vis); return n ? n.getBoundingClientRect().height : 78; };

  /* ---------------------------------------------------------------- page change: wipe + fade (0.6s) */
  function pageIn() {
    let came = false; try { came = sessionStorage.getItem('kg-nav') === '1'; sessionStorage.removeItem('kg-nav'); } catch (e) {}
    const m = document.getElementById('main'); if (!m || !came || reduce) return;
    const st = m.style;
    st.webkitMaskImage = st.maskImage = 'linear-gradient(90deg, #000 33.333%, transparent 63.333%)';
    st.webkitMaskSize = st.maskSize = '300% 100%';
    st.webkitMaskRepeat = st.maskRepeat = 'no-repeat';
    const an = m.animate([{ maskPosition: '100% 0', webkitMaskPosition: '100% 0', opacity: 0 }, { maskPosition: '0% 0', webkitMaskPosition: '0% 0', opacity: 1 }],
      { duration: 600, easing: 'cubic-bezier(.27,0,.51,1)', fill: 'both' });
    an.onfinish = () => { st.webkitMaskImage = st.maskImage = ''; an.cancel(); };
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || a.target === '_blank') return;
    const u = new URL(a.href, location.href);
    if (u.origin === location.origin && !a.getAttribute('href').startsWith('#') && !/^(tel|mailto):/.test(a.getAttribute('href'))) { try { sessionStorage.setItem('kg-nav', '1'); } catch (er) {} }
  });

  /* ---------------------------------------------------------------- counters (digits roll up) */
  const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function counters() {
    $$('[data-kg-count]').forEach(root => {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting || e.intersectionRatio < 0.5) return; io.disconnect();
        $$('[data-kg-digit]', root).forEach((d, i) => roll(d, +d.dataset.kgDigit, i));
      }), { threshold: [0, 0.5, 1] });
      io.observe(root);
    });
  }
  function roll(d, to, i) {
    const box = d.parentElement; const next = d.cloneNode(true); next.removeAttribute('data-kg-digit');
    next.style.position = 'absolute'; next.style.left = '0'; next.style.right = '0'; next.style.top = '0'; next.style.textAlign = 'center';
    box.appendChild(next);
    const set = v => { const lo = Math.floor(v), f = v - lo; d.textContent = lo; d.style.transform = `translateY(${-f * 100}%)`;
      next.textContent = lo + 1; next.style.transform = `translateY(${(1 - f) * 100}%)`; next.style.visibility = f > 0 && lo + 1 <= 9 ? 'visible' : 'hidden'; };
    if (reduce || to === 0) { set(to); return; }
    const dur = 960, t0 = performance.now() + i * 100;
    const tick = now => { const t = clamp(0, 1, (now - t0) / dur); set(to * easeInOut(t)); if (t < 1) requestAnimationFrame(tick); else set(to); };
    requestAnimationFrame(tick);
  }

  /* ---------------------------------------------------------------- hover looks (recorded on the template) */
  const HV = () => (window.KG_HOVER || {})[BP()] || {};
  const typeKey = e => { const ks = (e.getAttribute('class') || '').split(/\s+/); const s = ks.find(x => /^framer-[A-Za-z0-9]{5}$/.test(x)); const v = ks.find(x => x.startsWith('framer-v-')); return s && v ? s + '|' + v : null; };
  const keyOf = n => { const c = (n.getAttribute('class') || '').split(/\s+/).filter(k => /^framer-[a-z0-9]+$/.test(k) && !k.startsWith('framer-v-') && k !== 'framer-text' && k !== 'framer-image'); return n.tagName.toLowerCase() + '.' + (c[c.length - 1] || ''); };
  function resolve(root, path) {
    let cur = root;
    for (const [k, n] of path) { const c = [...cur.children].filter(x => keyOf(x) === k)[n]; if (!c) return null; cur = c; }
    return cur;
  }
  function hoverBind(scope = document) {
    if (matchMedia('(hover: none)').matches) return;
    $$('[class*="framer-v-"]', scope).forEach(el => {
      if (el._kgH) return; const t = typeKey(el); if (!t) return; el._kgH = 1;
      el.addEventListener('mouseenter', () => hover(el, true));
      el.addEventListener('mouseleave', () => hover(el, false));
    });
  }
  function hover(el, on) {
    const rec = HV()[typeKey(el)]; if (!rec) return;
    const dur = rec.d, easing = rec.e === 'spring' ? spring({ type: 'spring', bounce: 0.2, duration: 0.4 }).easing : rec.e;
    el.style.setProperty('--kg-d', dur + 'ms'); el.style.setProperty('--kg-e', easing);
    el.classList.add('kg-tr'); clearTimeout(el._kgT); el._kgT = setTimeout(() => el.classList.remove('kg-tr'), dur + 60);
    if (on) {
      el._kgSave = [];
      for (const c of rec.c) {
        const n = resolve(el, c.p); if (!n) continue;
        const save = { n, cls: n.getAttribute('class'), st: {} };
        for (const k of Object.keys(c.set).concat(c.unset)) save.st[k] = n.style.getPropertyValue(k);
        el._kgSave.push(save);
        c.add.forEach(k => n.classList.add(k)); c.rem.forEach(k => n.classList.remove(k));
        for (const [k, v] of Object.entries(c.set)) n.style.setProperty(k, v);
        c.unset.forEach(k => n.style.removeProperty(k));
      }
    } else {
      (el._kgSave || []).forEach(s => { s.n.setAttribute('class', s.cls); for (const [k, v] of Object.entries(s.st)) v ? s.n.style.setProperty(k, v) : s.n.style.removeProperty(k); });
      el._kgSave = null;
    }
  }

  /* ---------------------------------------------------------------- phone menu + location switcher */
  function menus() {
    const M = window.KG_MENU || {};
    // phone: the Menu Toggle opens the drawer (nav 64 -> full height)
    $$('[data-framer-name="Menu Toggle"]').forEach(tg => {
      const nav = tg.closest('nav'); if (!nav || nav._kgM) return; nav._kgM = 1;
      tg.setAttribute('role', 'button'); tg.setAttribute('tabindex', '0'); tg.setAttribute('aria-label', 'Menu'); tg.setAttribute('aria-expanded', 'false');
      const toggle = () => setMenu(nav, tg, !nav.classList.contains('kg-open'));
      tg.addEventListener('click', toggle); tg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    });
    // desktop/tablet: location switcher dropdown
    $$('[data-kg-switch]').forEach(sw => {
      if (sw._kgS) return; sw._kgS = 1;
      sw.setAttribute('role', 'button'); sw.setAttribute('tabindex', '0'); sw.setAttribute('aria-haspopup', 'true'); sw.setAttribute('aria-expanded', 'false');
      const dd = buildDropdown(sw);
      let hideT = 0;
      const open = () => { clearTimeout(hideT); placeDropdown(sw, dd); dd.classList.add('kg-on'); sw.setAttribute('aria-expanded', 'true'); };
      const close = () => { hideT = setTimeout(() => { dd.classList.remove('kg-on'); sw.setAttribute('aria-expanded', 'false'); }, 120); };
      if (matchMedia('(hover: hover)').matches) {
        sw.addEventListener('mouseenter', open); sw.addEventListener('mouseleave', close);
        dd.addEventListener('mouseenter', () => clearTimeout(hideT)); dd.addEventListener('mouseleave', close);
      }
      sw.addEventListener('click', e => { e.stopPropagation(); dd.classList.contains('kg-on') ? close() : open(); });
      sw.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dd.classList.contains('kg-on') ? close() : open(); } if (e.key === 'Escape') close(); });
      document.addEventListener('click', e => { if (!dd.contains(e.target)) close(); });
      addEventListener('scroll', () => { if (dd.classList.contains('kg-on')) placeDropdown(sw, dd); }, { passive: true });
    });
  }
  // the template's X icon (Menu Toggle swaps Menu -> X when open), added once as a sprite symbol
  function xIcon() {
    if (document.getElementById('kg-x')) return;
    const d = document.createElement('div'); d.style.display = 'none';
    d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="kg-x" viewBox="0 0 24 24"><path d="M 12 0 L 0 12" fill="transparent" stroke-linecap="round" stroke-linejoin="round" stroke-width="var(--js9iwy, 2)" stroke="var(--1m973uw, rgb(0,0,0))" transform="translate(6 6)"/><path d="M 0 0 L 12 12" fill="transparent" stroke-linecap="round" stroke-linejoin="round" stroke-width="var(--js9iwy, 2)" stroke="var(--1m973uw, rgb(0,0,0))" transform="translate(6 6)"/></symbol></svg>';
    document.body.appendChild(d);
  }
  function setMenu(nav, tg, on) {
    xIcon();
    nav.classList.toggle('kg-open', on); tg.setAttribute('aria-expanded', on ? 'true' : 'false');
    document.documentElement.classList.toggle('kg-lock', on);
    const use = tg.querySelector('use');
    if (use) { if (!use.dataset.kgMenu) use.dataset.kgMenu = use.getAttribute('href'); use.setAttribute('href', on ? '#kg-x' : use.dataset.kgMenu); }
    const bar = nav.querySelector('[data-framer-name="Bar"]');
    const closedH = bar ? bar.getBoundingClientRect().height : 64;
    // open = the drawer's own height, never taller than the screen (template: max-height 100vh, scrolls inside)
    const from = nav.getBoundingClientRect().height;
    nav.style.height = 'auto'; const content = nav.scrollHeight; nav.style.height = from + 'px';
    const to = on ? Math.min(content, innerHeight) : closedH;
    nav.style.overflowY = 'hidden';
    if (reduce) { nav.style.height = on ? to + 'px' : ''; nav.style.overflowY = on ? 'auto' : ''; return; }
    nav.style.height = to + 'px';
    nav.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 300, easing: 'cubic-bezier(.44,0,.56,1)' }).onfinish = () => {
      if (on) { nav.style.overflowY = 'auto'; nav.style.overscrollBehavior = 'contain'; } else { nav.style.height = ''; nav.style.overflowY = ''; nav.scrollTop = 0; }
    };
  }
  function buildDropdown(sw) {
    // the template's own overlay ("Our clinics" panel), re-filled with our six locations at build time
    const dd = document.createElement('div'); dd.className = 'kg-dd'; dd.setAttribute('role', 'menu');
    const html = ((window.KG || {}).dd || {});
    const paint = () => { dd.innerHTML = (html[BP() === 'desktop' ? 'desktop' : 'tablet'] || '').split('{UP}').join(UP); dd._bp = BP(); };
    paint(); dd._paint = paint;
    (document.getElementById('overlay') || document.body).appendChild(dd);
    return dd;
  }
  function placeDropdown(sw, dd) {
    if (dd._bp !== BP()) dd._paint();
    // placement bottom, alignment start, offsetY 28, collision padding 20 (template settings)
    const r = sw.getBoundingClientRect(); const w = dd.offsetWidth || 320;
    dd.style.left = Math.round(clamp(20, innerWidth - w - 20, r.left)) + 'px'; dd.style.top = Math.round(r.bottom + 28) + 'px';
    // open: desktop 0.3s cubic-bezier(.44,0,.56,1), tablet 0.4s cubic-bezier(.22,1,.36,1)
    dd.style.setProperty('--kg-dd-in', BP() === 'desktop' ? '.3s cubic-bezier(.44,0,.56,1)' : '.4s cubic-bezier(.22,1,.36,1)');
  }

  /* ---------------------------------------------------------------- tabs: filter cards (location / area / type) */
  function tabs() {
    $$('[data-kg-filter]').forEach(sec => {
      const key = sec.dataset.kgFilter;
      const groups = $$('[data-framer-name="Tabs"]', sec);
      sec.addEventListener('click', e => {
        const b = e.target.closest('[data-kg-tab]'); if (!b) return;
        const v = b.dataset.kgTab;
        groups.forEach(g => $$('[data-kg-tab]', g).forEach(x => setTab(x, x.dataset.kgTab === v)));
        apply(key, v);
        try { history.replaceState(null, '', v === 'all' ? location.pathname : location.pathname + '?' + key + '=' + v); } catch (er) {}
      });
      const q = new URLSearchParams(location.search).get(key);
      if (q) { const b = sec.querySelector(`[data-kg-tab="${q}"]`); if (b) b.click(); }
    });
  }
  let ACT = null, DEF = null;
  function setTab(btn, on) {
    // the Active / Default looks are the template's own two variants; copy one onto the other
    if (!ACT) { const a = document.querySelector('[data-framer-name="Active"][data-kg-tab]'); const d = document.querySelector('[data-framer-name="Default"][data-kg-tab]');
      if (a && d) { ACT = { cls: a.getAttribute('class'), st: a.getAttribute('style'), p: a.querySelector('p') }; DEF = { cls: d.getAttribute('class'), st: d.getAttribute('style'), p: d.querySelector('p') }; ACT.pc = ACT.p.getAttribute('class'); ACT.ps = ACT.p.getAttribute('style'); DEF.pc = DEF.p.getAttribute('class'); DEF.ps = DEF.p.getAttribute('style'); } }
    if (!ACT) return;
    const s = on ? ACT : DEF; const p = btn.querySelector('p');
    btn.classList.add('kg-tr'); btn.style.setProperty('--kg-d', '400ms'); btn.style.setProperty('--kg-e', spring({ bounce: 0.2, duration: 0.4 }).easing);
    btn.setAttribute('class', s.cls + ' kg-tr'); btn.setAttribute('style', (s.st || '') + ';--kg-d:400ms');
    btn.setAttribute('data-framer-name', on ? 'Active' : 'Default'); btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (p) { s.pc ? p.setAttribute('class', s.pc) : p.removeAttribute('class'); s.ps ? p.setAttribute('style', s.ps) : p.removeAttribute('style'); }
    setTimeout(() => btn.classList.remove('kg-tr'), 450);
  }
  function apply(key, v) {
    const attr = { loc: 'kgLocs', area: 'kgArea', type: 'kgType' }[key];
    const items = $$('[data-kg-locs],[data-kg-area],[data-kg-type],[data-kg-loc]').filter(e => !e.closest('[data-kg-filter]') && !e.matches('[data-kg-tab]'));
    const match = e => {
      if (v === 'all') return true;
      if (key === 'loc') return (e.dataset.kgLocs ? e.dataset.kgLocs.split(' ') : [e.dataset.kgLoc]).includes(v);
      if (key === 'area') return e.dataset.kgArea === v;
      if (key === 'type') return e.dataset.kgType === v;
    };
    const cards = items.filter(e => (key === 'loc' && (e.dataset.kgLocs || e.dataset.kgLoc)) || (key === 'area' && e.dataset.kgArea) || (key === 'type' && e.dataset.kgType));
    cards.forEach(e => {
      const show = match(e), el = e.closest('[class$="-container"]') && e.parentElement.children.length === 1 ? e.parentElement : e;
      if (show && el.hidden) { el.hidden = false; if (!reduce) el.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.22,1,.36,1)' }); }
      else if (!show && !el.hidden) { el.hidden = true; }
    });
    // a section with nothing left (Find a clinic: a clinic type) folds away too
    $$('section[id]').forEach(s => { const cs = cards.filter(c => s.contains(c)); if (!cs.length) return; s.hidden = cs.every(c => (c.closest('[hidden]') !== null)); });
    // links on Find a clinic follow the chosen location
    if (PG.page === 'find') $$('[data-kg-type][href]').forEach(a => { a.setAttribute('href', UP + a.dataset.kgType + '/' + (v === 'all' ? '' : slugOf(v) + '/')); });
    parallax();
  }
  const slugOf = id => (((window.KG || {}).locs || []).find(l => l.id === id) || {}).slug || id;

  /* ---------------------------------------------------------------- open now (Malaysia time) */
  function myNow() { const d = new Date(Date.now() + (d0 => d0)(0)); const u = d.getTime() + d.getTimezoneOffset() * 60000; const m = new Date(u + 8 * 3600000); return { day: (m.getDay() + 6) % 7, min: m.getHours() * 60 + m.getMinutes() }; }
  const hm = m => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
  function status(hours) {
    const { day, min } = myNow(); const t = hours[day];
    const L = MS ? { open24: 'Buka 24 jam', openNow: 'Buka sekarang, tutup ', closed: 'Tutup, buka ', tmr: ' esok', on: ' pada ' } : { open24: 'Open 24 hours', openNow: 'Open now, closes ', closed: 'Closed, opens ', tmr: ' tomorrow', on: ' on ' };
    const days = MS ? ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    if (t && t[0] === 0 && t[1] === 1440) return { open: true, text: L.open24 };
    if (t && min >= t[0] && min < t[1]) return { open: true, text: L.openNow + hm(t[1]) };
    if (t && min < t[0]) return { open: false, text: L.closed + hm(t[0]) };
    for (let i = 1; i <= 7; i++) { const n = hours[(day + i) % 7]; if (n) return { open: false, text: L.closed + hm(n[0]) + (i === 1 ? L.tmr : L.on + days[(day + i) % 7]) }; }
    return { open: false, text: MS ? 'Tutup' : 'Closed' };
  }
  function openNow() {
    $$('[data-kg-hours]').forEach(b => {
      let h; try { h = JSON.parse(b.dataset.kgHours); } catch (e) { return; }
      const s = status(h); const base = b.dataset.kgBase || b.textContent.trim(); b.dataset.kgBase = base;
      const a = b.querySelector('a') || b;
      a.innerHTML = `<span class="kg-dot ${s.open ? 'is-open' : ''}"></span>${s.text}${base && !/^Open 24|^Buka 24/.test(base) ? '<br><span class="kg-sub">' + base + '</span>' : ''}`;
    });
  }

  /* ---------------------------------------------------------------- clinics added on this device */
  const store = { get: () => { try { return JSON.parse(localStorage.getItem('kg-clinics') || '[]'); } catch (e) { return []; } },
    set: v => { try { localStorage.setItem('kg-clinics', JSON.stringify(v)); } catch (e) {} } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const setText = (el, s) => { if (!el) return; const a = el.querySelector('a') || el; a.textContent = s; };
  function localRows() {
    const list = document.querySelector('[data-kg-list]'); if (!list) return;
    const [t, l] = list.dataset.kgList.split('|');
    const mine = store.get().filter(c => c.type === t && c.loc === l); if (!mine.length) return;
    const all = [...list.querySelectorAll('[data-kg-id]')]; if (!all.length) return;
    const proto = all.find(r => !r.querySelector('.kg-spon')) || all[0];
    const anchor = all.find(r => !r.querySelector('.kg-spon'));          // new clinics go after the sponsored ones
    const want = new URLSearchParams(location.search).get('new');
    mine.forEach(c => {
      const row = proto.cloneNode(true); row.dataset.kgId = c.id; row.dataset.kgArea = (c.area || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const body = row.querySelector('[data-framer-name="Body"]'); const ps = [...body.querySelectorAll('p.framer-text, h2.framer-text, h3.framer-text')];
      setText(ps[0], c.name); ps[1].innerHTML = `<span class="kg-new">${MS ? 'Baharu' : 'New'}</span> ${esc(c.area)}, ${esc(c.locName)}`;
      const det = n => row.querySelector(`[data-framer-name="${n}"]`);
      const v2 = n => { const e = det(n); return e ? e.querySelectorAll('p.framer-text')[1] : null; };
      setText(v2('Address'), c.panels || (MS ? 'Tanya klinik' : 'Ask the clinic'));
      const hv = v2('Opening hours'); if (hv) { hv.removeAttribute('data-kg-hours'); setText(hv, c.hours || (MS ? 'Tanya klinik' : 'Ask the clinic')); }
      setText(v2('Phone'), c.phone);
      row.querySelectorAll('[data-framer-name="Primary"]').forEach(a => a.setAttribute('href', `${UP}clinic/new/?id=${c.id}`));
      row.querySelectorAll('[data-framer-name="Outline"]').forEach(a => a.setAttribute('href', 'tel:' + String(c.phone).replace(/[^0-9+]/g, '')));
      row.querySelectorAll('img').forEach(i => { const s = (((window.KG || {}).types || []).find(x => x.id === c.type) || {}).room; if (s) { i.src = UP + 'assets/img/' + s + '-1600.jpg'; i.srcset = ''; } });
      row.querySelectorAll('a[rel]').forEach(a => a.removeAttribute('rel'));
      row.querySelectorAll('.kg-spon').forEach(x => x.remove());
      anchor ? anchor.parentElement.insertBefore(row, anchor) : all[all.length - 1].after(row);
      if (c.id === want) { row.classList.add('kg-flash'); setTimeout(() => {
        // ignore the section's reveal offset (it may still be sliding up when we measure)
        const rv = row.closest('[data-kg-rev]'); const ty = rv ? new DOMMatrix(getComputedStyle(rv).transform).m42 : 0;
        scrollToY(row.getBoundingClientRect().top - ty + scrollY - navH() - 24, 1200); }, 500); }
    });
    hoverBind(list); parallaxCollect();
  }
  function localProfile() {
    if (PG.page !== 'profile-new') return;
    const id = new URLSearchParams(location.search).get('id'); const c = store.get().find(x => x.id === id);
    const main = document.getElementById('main'); if (!main) return;
    if (!c) { location.replace(UP + 'for-clinics/list-your-clinic/'); return; }
    const T = ((window.KG || {}).types || []).find(x => x.id === c.type) || {};
    const hero = main.querySelector('section[data-framer-name="Hero"]');
    const hb = [...hero.querySelectorAll('h1.framer-text')]; hb.forEach(h => h.textContent = c.name);
    const eyebrow = hero.querySelectorAll('[data-framer-name="Light"] p'); eyebrow.forEach(p => p.textContent = `${T.name || ''} · ${c.area}`);
    const ps = [...hero.querySelectorAll('p.framer-text')].filter(p => !p.closest('[data-framer-name="Light"],[data-framer-name="Primary"],[data-framer-name="Outline"]'));
    if (ps[0]) ps[0].textContent = MS ? 'Klinik ini ditambah pada peranti ini.' : 'Added on this device. In the live directory, we check every listing with the clinic before it goes live.';
    if (ps[1]) ps[1].textContent = c.services ? c.services.split(/\n|,/).map(s => s.trim()).filter(Boolean).join(' · ') : '';
    hero.querySelectorAll('[data-framer-name="Primary"]').forEach(a => { a.href = 'tel:' + String(c.phone).replace(/[^0-9+]/g, ''); setText(a.querySelector('p'), 'Call ' + c.phone); });
    hero.querySelectorAll('[data-framer-name="Outline"]').forEach(a => { a.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([c.name, c.address, c.area, c.locName].filter(Boolean).join(', ')); a.target = '_blank'; a.rel = 'noopener'; });
    const be = main.querySelector('section[data-framer-name="Branch Essentials"]');
    const put = (n, v) => be.querySelectorAll(`[data-framer-name="${n}"]`).forEach(e => { const p = e.querySelectorAll('p.framer-text')[1]; if (p) setText(p, v); });
    put('Address', [c.address, `${c.area}, ${c.locName}`].filter(Boolean).join('\n')); put('Weekdays', c.hours || 'Ask the clinic'); put('Saturday', '—'); put('Sunday', '—');
    put('Phone', c.phone); put('Email', c.panels || 'Ask the clinic'); put('Parking & access', c.whatsapp ? 'WhatsApp ' + c.whatsapp : 'Ask the clinic');
    be.querySelectorAll('[data-kg-hours]').forEach(b => { b.removeAttribute('data-kg-hours'); b.textContent = c.hours || ''; });
    const h2 = be.querySelector('h2.framer-text'); if (h2) h2.textContent = 'Visiting ' + c.name;
    document.title = c.name + ' · Jumpa Klinik';
  }

  /* ---------------------------------------------------------------- forms */
  function forms() {
    $$('form').forEach(f => {
      f.addEventListener('submit', e => {
        e.preventDefault();
        const kind = f.dataset.kgForm || 'news';
        const bad = $$('[required]', f).filter(x => x.type === 'checkbox' ? !x.checked : (!String(x.value || '').trim() || (x.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.value))));
        $$('.kg-bad', f).forEach(x => x.classList.remove('kg-bad'));
        if (bad.length) { bad.forEach(x => (x.type === 'checkbox' ? (x.closest('label') || x) : x).classList.add('kg-bad')); bad[0].focus(); return; }
        const btn = f.querySelector('button[type="submit"], button'); const lab = btn && btn.querySelector('p');
        const done = txt => { if (lab) { lab.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 150, fill: 'forwards' }).onfinish = () => { lab.textContent = txt; lab.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 250, fill: 'forwards' }); }; } };
        const fd = Object.fromEntries(new FormData(f).entries());
        if (kind === 'signup') {
          const K = window.KG || {}; const T = (K.types || []).find(t => t.name === fd.type) || {}; const Lc = (K.locs || []).find(l => l.name === fd.loc) || {};
          const c = { id: 'n' + Date.now().toString(36), name: fd.name, email: fd.email, phone: fd.phone, type: T.id, loc: Lc.id, locName: Lc.name,
            area: fd.area, address: fd.address, hours: fd.hours, panels: fd.panels, whatsapp: fd.whatsapp, services: fd.services, added: new Date().toISOString() };
          const all = store.get(); all.push(c); store.set(all);
          done(MS ? 'Disenaraikan' : 'Listed. Opening your listing…');
          setTimeout(() => { try { sessionStorage.setItem('kg-nav', '1'); } catch (er) {} location.href = `${UP}${T.slug}/${Lc.slug}/?new=${c.id}`; }, 1100);
          return;
        }
        if (kind === 'contact') { try { const m = JSON.parse(localStorage.getItem('kg-messages') || '[]'); m.push(Object.assign({ at: new Date().toISOString() }, fd)); localStorage.setItem('kg-messages', JSON.stringify(m)); } catch (er) {} }
        done(kind === 'contact' ? 'Sent. Thank you' : 'Joined');
        f.reset();
      });
    });
    // a field marked wrong clears as soon as it is fixed
    const clear = e => { const t = e.target; if (!t.classList) return; t.classList.remove('kg-bad'); const l = t.closest && t.closest('label'); if (l) l.classList.remove('kg-bad'); };
    document.addEventListener('input', clear); document.addEventListener('change', clear);
  }

  /* ---------------------------------------------------------------- go */
  function go() {
    window.__kgReady = true;
    pageIn(); reveals(); parallaxCollect(); smooth(); counters(); hoverBind(); menus(); tabs(); openNow(); localRows(); localProfile(); forms();
    let ticking = false;
    const onScroll = () => { if (ticking || S.run) return; ticking = true; requestAnimationFrame(() => { ticking = false; parallax(); }); };
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', () => { parallax(); }, { passive: true });
    parallax();
    setInterval(openNow, 60000);
    let lastBP = BP(); addEventListener('resize', () => { const b = BP(); if (b !== lastBP) { lastBP = b; parallaxCollect(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
