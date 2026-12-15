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
   Directory features: the filter sidebar and list (finder), location / topic tabs, open-now status, clinics added on this device. */
(() => {
  'use strict';
  let PG = JSON.parse((document.getElementById('kg-page') || {}).textContent || '{}');
  const MS = PG.lang === 'ms';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden'; };
  const BP = () => innerWidth >= 1200 ? 'desktop' : innerWidth >= 810 ? 'tablet' : 'phone';
  const UP = (() => { const s = document.querySelector('script[src*="assets/kg.js"]'); return s ? new URL(s.getAttribute('src').replace(/assets\/kg\.js.*$/, '') || './', location.href).href : ''; })();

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

  /* ---------------------------------------------------------------- tabs: filter cards (/locations/ and /guides/) */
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
    parallax();
  }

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
    const mine = store.get().filter(c => (!t || c.type === t) && (!l || c.loc === l)); if (!mine.length) return;
    const all = [...list.querySelectorAll('[data-kg-id]')]; if (!all.length) return;
    const proto = all.find(r => !r.querySelector('.kg-spon')) || all[0];
    const anchor = all.find(r => !r.querySelector('.kg-spon'));          // new clinics go after the sponsored ones
    const want = new URLSearchParams(location.search).get('new');
    mine.forEach(c => {
      const row = proto.cloneNode(true); row.dataset.kgId = c.id; row.hidden = false;
      const body = row.querySelector('[data-framer-name="Body"]'); const ps = [...body.querySelectorAll('p.framer-text, h2.framer-text, h3.framer-text')];
      setText(ps[0], c.name); ps[1].innerHTML = `<span class="kg-new">${MS ? 'Baharu' : 'New'}</span> ${esc(c.area)}, ${esc(c.locName)}`;
      const sv = row.querySelector('.kg-svc'); if (sv) { sv.textContent = (c.services || '').split(/\n|,/).map(x => x.trim()).filter(Boolean).join(', '); }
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

  /* ---------------------------------------------------------------- finder: the filters beside the list
     Every choice is a tick: places (with areas under them) and treatments (with services under them) can be picked together.
       inside one group any of the picks will do, between the groups both must fit:
       (Kepong or Mont Kiara or anywhere in Penang) and (Dental with root canal, or any GP clinic) and open now.
     The picks live in the address (?type=dental,gp-clinic&location=penang&area=kepong&service=root-canal&open=1).
     Find a clinic holds every clinic. A type / place page holds only its own: the first pick there that needs more clinics
     fetches Find a clinic and swaps it in without a page load (on a phone the panel stays open). */
  function finder() {
    const root = document.querySelector('[data-kg-find]'), K = window.KG || {}; if (!root || !K.index) return;
    const side = root.querySelector('.kg-side'), bar = document.querySelector('.kg-bar'), head = root.querySelector('.kg-list-head');
    const count = root.querySelector('.kg-count'), none = root.querySelector('.kg-none'), more = root.querySelector('.kg-more'), box = root.querySelector('.kg-picks-in');
    const EASE = 'cubic-bezier(.22,1,.36,1)', STEP = 12, HOME = `${UP}${MS ? 'ms/' : ''}find-a-clinic/`;
    const st = { type: new Set(), loc: new Set(), area: new Set(), svc: new Set(), open: false };
    const Q = { type: 'type', loc: 'location', area: 'area', svc: 'service' }, UNDER = { type: 'svc', loc: 'area' };
    let shown = STEP, run = 0, here = location.pathname;
    // clinics added on this device join the index: [type, place, area, services, hours]
    store.get().forEach(c => { const T = (K.types || []).find(x => x.id === c.type), L = (K.locs || []).find(x => x.id === c.loc);
      if (T && L) K.index[c.id] = [T.slug, L.slug, (c.area || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), [], null]; });
    const IX = K.index, LIST = Object.values(IX), OPTS = $$('.kg-opt', side), OF = {};      // OF: area -> its place, service -> its type
    $$('.kg-fold', side).forEach(x => $$('.kg-opt', x).forEach(b => { OF[b.dataset.v] = x.dataset.of; }));
    const opt = (f, v) => OPTS.find(b => b.dataset.f === f && b.dataset.v === v), label = b => b.querySelector('span').textContent;
    const whole = () => PG.page === 'find', rows = () => $$('[data-kg-id]', root);
    OPTS.forEach(b => b.setAttribute('role', 'checkbox'));

    /* ---- which clinics fit */
    let openAt = -1, openIs = {};
    const isOpen = h => { const m = Math.floor(Date.now() / 60000); if (m !== openAt) { openAt = m; openIs = {}; } if (!h) return false; return h in openIs ? openIs[h] : (openIs[h] = status(K.hours[h]).open); };
    const under = (f, v) => [...st[f]].filter(x => OF[x] === v);
    const okPlace = c => { if (!st.loc.size) return true; if (!st.loc.has(c[1])) return false; const a = under('area', c[1]); return !a.length || a.includes(c[2]); };
    const okType = c => { if (!st.type.size) return true; if (!st.type.has(c[0])) return false; const s = under('svc', c[0]); return !s.length || s.some(v => c[3].includes(v)); };
    const okOpen = c => !st.open || isOpen(c[4]), hit = c => !!c && okPlace(c) && okType(c) && okOpen(c);
    const num = fn => LIST.reduce((n, c) => n + (fn(c) ? 1 : 0), 0);
    // beside each choice: how many clinics it has, given what is picked in the other group
    const own = (f, v) => num(f === 'type' ? c => c[0] === v && okPlace(c) && okOpen(c) : f === 'svc' ? c => c[0] === OF[v] && c[3].includes(v) && okPlace(c) && okOpen(c)
      : f === 'loc' ? c => c[1] === v && okType(c) && okOpen(c) : c => c[1] === OF[v] && c[2] === v && okType(c) && okOpen(c));

    /* ---- address <-> picks */
    function read() {
      const q = new URLSearchParams(location.search), g = f => (q.get(Q[f]) || '').split(',').filter(v => v && opt(f, v));
      st.type = new Set(PG.t ? [PG.t] : g('type')); st.loc = new Set(PG.l ? [PG.l] : g('loc')); st.open = q.get('open') === '1';
      [['svc', 'type', PG.t], ['area', 'loc', PG.l]].forEach(([f, up, fixed]) => { st[f] = new Set(g(f).filter(v => !fixed || OF[v] === fixed)); st[f].forEach(v => st[up].add(OF[v])); });
      shown = STEP;
    }
    const query = all => { const q = []; ['type', 'loc', 'area', 'svc'].forEach(f => { if (st[f].size && (all || UNDER[f] === undefined)) q.push(Q[f] + '=' + [...st[f]].join(',')); }); if (st.open) q.push('open=1'); return q.length ? '?' + q.join('&') : ''; };

    /* ---- the filters show what is picked */
    function tick(el, v) { v = String(v); if (el.textContent === v) return; el.textContent = v; if (!reduce) el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); }
    // what the list is narrowed to: a place with areas picked shows as its areas, a type with services picked as its services;
    // a type / place page's own type and place are its title, not a pick
    function picked() {
      const r = []; if (st.open) r.push(['open', '1', label(side.querySelector('.kg-switch'))]);
      ['loc', 'type'].forEach(f => st[f].forEach(v => { const u = under(UNDER[f], v); u.length ? u.forEach(x => r.push([UNDER[f], x, label(opt(UNDER[f], x))])) : (whole() || v !== PG[f === 'type' ? 't' : 'l']) && r.push([f, v, label(opt(f, v))]); }));
      return r;
    }
    function paint() {
      OPTS.forEach(b => { const f = b.dataset.f, v = b.dataset.v, on = st[f].has(v), n = own(f, v);
        b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.classList.toggle('is-zero', !n && !on); tick(b.querySelector('b'), n); });
      $$('.kg-fold', side).forEach(x => { const on = st.type.has(x.dataset.of) || st.loc.has(x.dataset.of); x.classList.toggle('is-open', on); x.inert = !on; });
      $$('[data-kg-wipe]', side).forEach(b => { const on = !!st[b.dataset.kgWipe].size; b.classList.toggle('is-off', !on); b.inert = !on; });
      side.querySelector('.kg-switch').setAttribute('aria-pressed', st.open ? 'true' : 'false');
      const n = num(hit), P = picked();
      tick(count, sentence(n)); chips(P);
      const cl = root.querySelector('.kg-clear'); cl.classList.toggle('is-off', !P.length); cl.inert = !P.length;
      tick(side.querySelector('[data-kg-show]'), MS ? `Tunjuk ${n} klinik` : `Show ${n} ${n === 1 ? 'clinic' : 'clinics'}`);
      if (bar) {
        $$('[data-kg-tab]', bar).forEach(x => { const v = x.dataset.kgTab, on = v === 'all' ? !st.type.size : st.type.has(v); if ((x.dataset.framerName === 'Active') !== on) setTab(x, on); });
        const b = bar.querySelector('.kg-fbtn b'); b.hidden = !P.length; if (P.length) tick(b, P.length);
      }
      // picked services come first in each row's line of services
      $$('.kg-svc', root).forEach(p => { const all = p._all || (p._all = $$('span', p)); if (!all.length) return; const k = all.filter(x => st.svc.has(x.dataset.s)), key = k.map(x => x.dataset.s).join();
        if ((p._hit || '') === key) return; p._hit = key; all.forEach(x => x.classList.toggle('is-hit', k.includes(x))); p.replaceChildren(...[...k, ...all.filter(x => !k.includes(x))].flatMap((x, i) => i ? [', ', x] : [x])); });
    }
    // a treatment chip on the phone bar that is half off the screen moves into view
    function chipView(x) { const sc = x && x.closest('[data-framer-name="Tabs"]'); if (!sc || sc.scrollWidth <= sc.clientWidth) return;
      const r = x.getBoundingClientRect(), s = sc.getBoundingClientRect(), d = r.left < s.left + 36 ? r.left - s.left - 36 : r.right > innerWidth - 24 ? r.right - innerWidth + 24 : 0;
      if (d) sc.scrollBy({ left: d, behavior: reduce ? 'auto' : 'smooth' }); }
    const soft = t => t.replace(/^([A-Z])(?![A-Z])/, c => c.toLowerCase());                 // "Root canal" -> "root canal", "ENT" stays
    function sentence(n) {
      const T = whole() && st.type.size === 1 && opt('type', [...st.type][0]), and = MS ? ' dan ' : ' and ';
      const noun = T ? (n === 1 ? T.dataset.one : T.dataset.many) : MS ? 'klinik' : n === 1 ? 'clinic' : 'clinics';
      const where = []; st.loc.forEach(v => { const a = under('area', v); a.length ? a.forEach(x => where.push(label(opt('area', x)))) : whole() && where.push(label(opt('loc', v))); });
      const svc = [...st.svc].map(v => soft(label(opt('svc', v))));
      return `${n} ${noun}` + (st.open ? (MS ? ' buka sekarang' : ' open now') : '') + (where.length && where.length < 3 ? (MS ? ' di ' : ' in ') + where.join(and) : '') + (svc.length === 1 && st.type.size === 1 ? (MS ? ' untuk ' : ' for ') + svc[0] : '');
    }
    // the picks above the list, each with its own off switch; they glide together when one goes
    function chips(P) {
      const want = new Map(P.map(p => [p[0] + ':' + p[1], p])), old = $$('.kg-pick:not(.is-gone)', box), was = new Map(old.map(x => [x, x.getBoundingClientRect()])), o = box.getBoundingClientRect();
      old.forEach(x => { if (want.has(x.dataset.k)) return; x.classList.add('is-gone'); x.inert = true; if (reduce) { x.remove(); return; }
        const r = was.get(x); Object.assign(x.style, { position: 'absolute', left: r.left - o.left + box.scrollLeft + 'px', top: r.top - o.top + 'px' });
        x.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.85)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).onfinish = () => x.remove(); setTimeout(() => x.remove(), 400); });
      want.forEach((p, k) => { let x = old.find(e => e.dataset.k === k); const fresh = !x;
        if (fresh) { x = document.createElement('button'); x.type = 'button'; x.className = 'kg-pick'; x.dataset.k = k; x.dataset.f = p[0]; x.dataset.v = p[1];
          x.innerHTML = `<span>${esc(p[2])}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>`; x.setAttribute('aria-label', (MS ? 'Buang ' : 'Remove ') + p[2]); }
        box.append(x); if (reduce) return;
        if (fresh) x.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
        else { const a = was.get(x), z = x.getBoundingClientRect(), dx = a.left - z.left, dy = a.top - z.top; if (Math.abs(dx) + Math.abs(dy) > 1) x.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 380, easing: EASE }); } });
      box.closest('.kg-picks').classList.toggle('is-on', !!P.length);
    }

    /* ---- the list: rows that no longer fit fade, the ones that stay glide to their new place, new ones rise in */
    function render(anim) {
      const my = ++run, all = rows(), cur = all.filter(r => !r.hidden), keep = all.filter(r => hit(IX[r.dataset.kgId])), next = new Set(keep.slice(0, shown));
      const near = r => { const b = r.getBoundingClientRect(); return b.bottom > -100 && b.top < innerHeight + 100; };
      all.forEach(r => r.getAnimations().forEach(a => a.cancel()));
      const gone = anim && !reduce ? cur.filter(r => !next.has(r) && near(r)) : [];
      gone.forEach(r => r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-out', fill: 'forwards' }));
      const commit = () => {
        if (my !== run) return;
        const was = new Map(cur.filter(r => next.has(r)).map(r => [r, r.getBoundingClientRect().top]));
        all.forEach(r => { r.hidden = !next.has(r); }); gone.forEach(r => r.getAnimations().forEach(a => a.cancel()));
        const empty = !keep.length; if (none.hidden === empty) { none.hidden = !empty; if (empty && !reduce) none.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: EASE }); }
        more.hidden = keep.length <= shown;
        if (anim && !reduce) { let i = 0; next.forEach(r => { if (!near(r)) return;
          if (was.has(r)) { const d = was.get(r) - r.getBoundingClientRect().top; if (Math.abs(d) > 1) r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 480, easing: EASE }); }
          else r.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(i++, 5) * 45, easing: EASE, fill: 'backwards' }); }); }
        parallax();
      };
      gone.length ? setTimeout(commit, 130) : commit();
    }
    // a choice made further down the list brings the top of the new list back into view
    function toTop() { const top = head.getBoundingClientRect().top, edge = navH() + (bar && vis(bar) ? bar.getBoundingClientRect().height : 0) + 20; if (top < edge) scrollToY(scrollY + top - edge, 700); }

    /* ---- another list page, swapped in */
    const pages = new Map();
    const get = u => { const k = u.split(/[?#]/)[0]; if (!pages.has(k)) { const p = fetch(k).then(r => { if (!r.ok) throw r.status; return r.text(); }); pages.set(k, p); p.catch(() => pages.delete(k)); } return pages.get(k); };
    const full = (n, base) => { $$('[href],[src],[srcset]', n).forEach(e => {
      const h = e.getAttribute('href'); if (h && !h.startsWith('#') && !/^(tel|mailto|data|javascript):/.test(h)) e.setAttribute('href', new URL(h, base).href);
      const s = e.getAttribute('src'); if (s && !s.startsWith('data:')) { const a = new URL(s, base).href; if (a !== s) e.setAttribute('src', a); }
      const ss = e.getAttribute('srcset'); if (ss) { const a = ss.split(',').map(x => { const [u, w] = x.trim().split(/\s+/); return new URL(u, base).href + (w ? ' ' + w : ''); }).join(', '); if (a !== ss) e.setAttribute('srcset', a); } }); };
    let going = false;                                                                           // the full list is on its way: a pick made meanwhile joins it
    async function visit(u, push) {
      const my = ++run; going = true; root.classList.add('is-busy');
      let d; try { d = new DOMParser().parseFromString(await get(u), 'text/html'); if (!d.querySelector('[data-kg-find]')) throw 0; } catch (e) { location.href = u; return; }
      if (my !== run) return; going = false;
      full(document.body, location.href); full(d.body, u);
      if (push) history.pushState(null, '', u); here = location.pathname;
      document.title = d.title; $$('link[rel="canonical"],link[rel="alternate"]', document.head).forEach(x => x.remove()); $$('link[rel="canonical"],link[rel="alternate"]', d.head).forEach(x => document.head.append(x));
      PG = JSON.parse(d.getElementById('kg-page').textContent);
      $$('[data-kg-slot]').forEach(o => { const n = d.querySelector(`[data-kg-slot="${o.dataset.kgSlot}"]`); o.replaceChildren(...(n ? n.childNodes : []));
        if (o.dataset.kgSlot !== 'map') $$('[style*="translateY(80px)"]', o).forEach(x => { x.dataset.kgRev = 1; x.style.opacity = 1; x.style.transform = 'none'; });
        if (o.dataset.kgSlot === 'head' && !reduce) o.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); });
      const fl = $$('a[hreflang]'), nl = $$('a[hreflang]', d); fl.forEach((a, i) => { if (nl[i]) a.href = nl[i].getAttribute('href'); });
      reveals(); localRows(); openNow(); hoverBind(root); parallaxCollect();
      root.classList.remove('is-busy');
      if (push) shown = STEP; else read();
      rows().forEach(r => { r.hidden = true; }); paint(); render(true); toTop();
    }

    /* ---- a pick */
    function changed(wide) {
      shown = STEP; paint();
      if ((wide || going) && !whole()) { visit(HOME + query(true), true); return; }      // this page does not hold those clinics: go on in the full list
      try { history.replaceState(null, '', location.pathname + query(whole())); } catch (e) {}
      render(true); toTop();
    }
    const drop = (f, v) => { st[f].delete(v); if (UNDER[f]) under(UNDER[f], v).forEach(x => st[UNDER[f]].delete(x)); };
    function pick(f, v) {
      if (f === 'open') st.open = !st.open; else if (st[f].has(v)) drop(f, v); else st[f].add(v);
      changed(f === 'type' || f === 'loc');
    }
    function wipe(f) { st[f].clear(); st[UNDER[f]].clear(); changed(true); }
    function clear() { Object.values(st).forEach(x => x.clear && x.clear()); st.open = false; changed(true); }

    /* ---- phone and tablet: the filters open as a panel over the page */
    const fb = bar && bar.querySelector('[data-kg-open]'); let back = null;
    function panel(on) {
      if (root.classList.contains('is-open') === on) return;
      root.classList.toggle('is-open', on); document.documentElement.classList.toggle('kg-lock', on); if (fb) fb.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) { back = document.activeElement; side.setAttribute('role', 'dialog'); side.setAttribute('aria-modal', 'true'); const x = side.querySelector('.kg-x'); setTimeout(() => x.focus({ preventScroll: true }), 60); }
      else { side.removeAttribute('role'); side.removeAttribute('aria-modal'); if (back) back.focus({ preventScroll: true }); }
    }
    if (fb) fb.addEventListener('click', () => panel(true));
    addEventListener('resize', () => { if (innerWidth >= 1200) panel(false); });
    document.addEventListener('keydown', e => {
      if (e.key === ' ' && e.target.matches && e.target.matches('a.kg-opt')) { e.preventDefault(); e.target.click(); return; }
      if (!root.classList.contains('is-open')) return;
      if (e.key === 'Escape') { panel(false); return; }
      if (e.key === 'Tab') { const f = $$('a[href],button', side).filter(x => !x.closest('[inert]') && vis(x)); const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    });

    root.addEventListener('click', e => {
      const b = e.target.closest('[data-f],[data-kg-wipe],[data-kg-clear],[data-kg-more],[data-kg-close]'); if (!b) return;
      if (b.dataset.f) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); pick(b.dataset.f, b.dataset.v); }
      else if (b.dataset.kgWipe) wipe(b.dataset.kgWipe);
      else if (b.hasAttribute('data-kg-clear')) clear();
      else if (b.hasAttribute('data-kg-more')) { shown += STEP; if (!going) render(true); }
      else panel(false);
    });
    if (bar) {
      $$('[data-framer-name="Tabs"]', bar).forEach(t => t.addEventListener('scroll', () => t.classList.toggle('is-moved', t.scrollLeft > 4), { passive: true }));
      bar.addEventListener('click', e => { const b = e.target.closest('[data-kg-tab]'); if (!b) return; if (b.dataset.kgTab === 'all') { if (st.type.size) wipe('type'); } else pick('type', b.dataset.kgTab); chipView(b); });
    }
    // the full list is fetched while the pointer is still over the filters, so the first pick does not wait
    side.addEventListener('pointerover', () => { if (!whole()) get(HOME).catch(() => {}); });
    addEventListener('popstate', () => { if (location.pathname !== here) visit(location.href, false); else { going = false; root.classList.remove('is-busy'); read(); paint(); render(true); } });

    const w = new URLSearchParams(location.search).get('new');
    read(); if (w) shown = 99; paint(); render(false);
    if (bar) chipView($$('[data-kg-tab]', bar).find(x => st.type.has(x.dataset.kgTab) && vis(x)));
    root.classList.add('is-ready');
    setInterval(() => { if (st.open && !going) { paint(); render(true); } }, 60000);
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
    pageIn(); reveals(); parallaxCollect(); smooth(); counters(); hoverBind(); menus(); tabs(); openNow(); localRows(); finder(); localProfile(); forms();
    let ticking = false;
    const onScroll = () => { if (ticking || S.run) return; ticking = true; requestAnimationFrame(() => { ticking = false; parallax(); }); };
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', () => { parallax(); }, { passive: true });
    parallax();
    setInterval(openNow, 60000);
    let lastBP = BP(); addEventListener('resize', () => { const b = BP(); if (b !== lastBP) { lastBP = b; parallaxCollect(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
