/* Xircle welcome page runtime.
   - No browser storage, no network calls. A YouTube player is created only after a visitor presses Play,
     and removed when the dialog closes.
   - Episodes play the 16:9 upload on wide screens and the 9:16 upload on narrow ones.
   - Everything here is an enhancement: without this file every clip is still a plain YouTube link. */
(() => {
  'use strict';
  const d = document, root = d.documentElement;
  const $ = (s, r = d) => r.querySelector(s);
  const $$ = (s, r = d) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const narrowMq = matchMedia('(max-width: 820px)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const reduce = () => reduceMq.matches;
  const ASSET = '/xircle/assets/welcome/';
  const YT_ID = /^[\w-]{11}$/;
  const pad = n => String(n).padStart(2, '0');

  root.classList.add('js');
  root.classList.toggle('rm', reduce());
  reduceMq.addEventListener?.('change', () => { root.classList.toggle('rm', reduce()); if (reduce()) pauseAll(); });

  let lang = 'th'; // 'en' while the English dictionary is applied (see the language block at the end)

  /* ── small helpers ── */
  const arm = v => { if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src; };
  const play = v => { if (!v || reduce()) return; arm(v); const p = v.play(); if (p) p.catch(() => {}); };
  const stop = v => { if (v && !v.paused) v.pause(); };
  const pauseAll = () => $$('video').forEach(stop);
  function tween(ms, fn, done) {
    const t0 = performance.now();
    const step = t => { const k = clamp((t - t0) / ms); fn(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(step); else if (done) done(); };
    requestAnimationFrame(step);
  }
  function countUp(scope) {
    if (reduce()) return;
    $$('[data-count]', scope).forEach(b => { const to = +b.dataset.count; if (!(to > 0)) return; tween(1100, k => { b.textContent = Math.round(to * k); }); });
  }

  /* ── reveal on scroll ── */
  const revealIO = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); countUp(e.target); }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  $$('.reveal').forEach(el => revealIO.observe(el));

  /* ── nav: current chapter + progress ── */
  const navNow = $('#nav-now'), navBar = $('#nav-bar'), navLinks = $$('.nav-links a');
  const chapterIO = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      if (navNow) navNow.textContent = e.target.dataset.now;
      navLinks.forEach(a => a.getAttribute('href') === '#' + e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    }
  }, { rootMargin: '-45% 0px -54% 0px' });
  $$('[data-now]').forEach(s => chapterIO.observe(s));

  /* ── manifesto: three short lines, one at a time ── */
  const manifesto = $('#first-day'), lines = $$('#lines span');
  function setLines(p) {
    const idx = p < 0.3 ? 0 : p < 0.6 ? 1 : 2;
    lines.forEach((l, i) => { l.classList.toggle('on', i === idx); l.classList.toggle('past', i < idx); });
    manifesto.classList.toggle('end', p > 0.72);
  }

  /* ── Band night scene ── */
  const hero = $('#overview'), scene = $('#band-scene'), clock = $('#band-clock'), beats = $$('#band-beats .beat');
  function setBand(p) {
    bandP = p;
    scene.style.setProperty('--p', p.toFixed(4));
    seqDraw(p);
    scene.style.setProperty('--head', clamp(1 - p / 0.1).toFixed(3));
    scene.style.setProperty('--line', clamp((p - 0.5) / 0.24).toFixed(3));
    scene.style.setProperty('--dawn', clamp((p - 0.8) / 0.2).toFixed(3));
    // two passes of light: one early in the night, one as dawn arrives
    scene.style.setProperty('--sheen', (p < 0.12 ? 0 : p < 0.46 ? (p - 0.12) / 0.34 : p < 0.7 ? 0 : clamp((p - 0.7) / 0.28)).toFixed(3));
    const minutes = (22 * 60 + 30 + Math.round(p * 96) * 5) % 1440; // 22:30 → 06:30
    clock.textContent = pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
    const idx = p < 0.1 ? -1 : p < 0.3 ? 0 : p < 0.5 ? 1 : p < 0.78 ? 2 : 3;
    beats.forEach((b, i) => b.classList.toggle('on', i === idx));
  }

  /* ── Band: scroll-driven product sequence ──
     74 frames cut from one generated presentation clip of the real product photo. They load only when the night
     scene is near, never with reduced motion or data saver, and narrow screens take every second frame. */
  const SEQ_FRAMES = 74;
  const seqCanvas = $('#band-seq');
  let seqImgs = [], seqReady = false, seqLast = -1;
  function seqDraw(p) {
    if (!seqReady) return;
    const f = clamp((p - 0.03) / 0.95) * (seqImgs.length - 1);
    if (Math.abs(f - seqLast) < 0.01) return;
    seqLast = f;
    const i = Math.floor(f), t = f - i, ctx = seqCanvas.getContext('2d'), w = seqCanvas.width, h = seqCanvas.height;
    ctx.globalAlpha = 1; ctx.drawImage(seqImgs[i], 0, 0, w, h);
    if (t > 0.02 && seqImgs[i + 1]) { ctx.globalAlpha = t; ctx.drawImage(seqImgs[i + 1], 0, 0, w, h); ctx.globalAlpha = 1; }
  }
  function seqLoad() {
    if (seqImgs.length || !seqCanvas || !scene || reduce() || (navigator.connection && navigator.connection.saveData)) return;
    const step = narrowMq.matches ? 2 : 1, ids = [];
    for (let i = 0; i < SEQ_FRAMES; i += step) ids.push(i);
    if (ids[ids.length - 1] !== SEQ_FRAMES - 1) ids.push(SEQ_FRAMES - 1);
    let left = ids.length, failed = false;
    seqImgs = ids.map(i => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = im.onerror = e => {
        if (e.type === 'error') failed = true;
        if (--left > 0 || failed) return;
        seqReady = true; scene.classList.add('has-seq'); seqDraw(bandP);
      };
      im.src = `${ASSET}band-seq/f${String(i).padStart(3, '0')}.webp`;
      return im;
    });
  }
  let bandP = 0;
  /* ── 24/7 card: the dawn clip plays once each time the card comes into view ── */
  const allday = $('#allday'), alldayVid = allday && $('video', allday);
  if (alldayVid) {
    if (!reduce() && alldayVid.dataset.posterMotion) alldayVid.poster = alldayVid.dataset.posterMotion;
    new IntersectionObserver(es => {
      const seen = es[0].isIntersecting;
      allday.classList.toggle('on', seen);
      if (!seen) { stop(alldayVid); return; }
      if (alldayVid.currentTime > 0) alldayVid.currentTime = 0;
      play(alldayVid);
    }, { threshold: 0.5 }).observe(allday);
  }

  if (scene && seqCanvas) new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); seqLoad(); } }, { rootMargin: '160% 0px' }).observe(scene);

  let raf = 0;
  const onFrame = []; // later sections add their own scroll work here
  function frame() {
    raf = 0;
    const vh = innerHeight, y = scrollY, max = root.scrollHeight - vh;
    if (navBar) navBar.style.transform = `scaleX(${max > 0 ? clamp(y / max).toFixed(4) : 0})`;
    if (hero && y < vh * 1.3) hero.style.setProperty('--hp', (reduce() ? 0 : clamp(y / (vh * 0.9))).toFixed(3));
    if (manifesto && lines.length && !reduce()) {
      const r = manifesto.getBoundingClientRect(), total = r.height - vh;
      if (total > 0 && r.top < vh && r.bottom > 0) setLines(clamp(-r.top / total));
    }
    for (const fn of onFrame) fn(vh);
    if (scene && !reduce()) {
      const r = scene.getBoundingClientRect(), total = r.height - vh;
      if (total > 0 && r.top < vh && r.bottom > 0) setBand(clamp(-r.top / total));
    }
  }
  const requestFrame = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', requestFrame, { passive: true });
  addEventListener('resize', requestFrame);
  frame();

  /* ── hero film: gentle tilt toward the pointer ── */
  const film = $('#film'), stage = $('.film-stage');
  if (film && stage && finePointer.matches) {
    film.addEventListener('pointermove', e => {
      if (reduce()) return;
      const r = film.getBoundingClientRect(), k = narrowMq.matches ? 1 : 0; // the full-screen stage does not lean
      stage.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 7 * k + 'deg');
      stage.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 5 * k + 'deg');
    });
    film.addEventListener('pointerleave', () => { stage.style.setProperty('--rx', '0deg'); stage.style.setProperty('--ry', '0deg'); });
    // the pointer is a lens: the out-of-focus montage is sharp around it
    stage.addEventListener('pointermove', e => {
      const r = stage.getBoundingClientRect();
      stage.style.setProperty('--lx', (e.clientX - r.left).toFixed(0) + 'px');
      stage.style.setProperty('--ly', (e.clientY - r.top).toFixed(0) + 'px');
      stage.style.setProperty('--lr', Math.round(clamp(r.height * 0.42, 150, 260)) + 'px');
    });
    stage.addEventListener('pointerleave', () => stage.style.setProperty('--lr', '0px'));
  }

  /* ── hero film, wide screens: a montage cut from the film itself plays out of focus behind Play ── */
  const live = stage && $('.film-live', stage);
  if (live) {
    const nowName = $('#film-now'), ticks = $$('.film-ticks i', stage), heroDlg = $('#video-dialog');
    const names = (live.dataset.names || '').split('|'), cues = (live.dataset.cues || '').split(',').map(Number);
    let stageSeen = false, loaded = d.readyState === 'complete';
    const liveSync = () => {
      const ok = loaded && stageSeen && !narrowMq.matches && !reduce() && !(navigator.connection && navigator.connection.saveData) && !(heroDlg && heroDlg.open);
      ok ? play(live) : stop(live);
    };
    live.addEventListener('playing', () => stage.classList.add('live'));
    live.addEventListener('timeupdate', () => {
      let k = 0;
      cues.forEach((c, i) => { if (live.currentTime >= c) k = i; });
      if (nowName && names[k] && nowName.textContent !== names[k]) nowName.textContent = names[k];
      ticks.forEach((t, i) => t.classList.toggle('on', i === k));
    });
    new IntersectionObserver(es => { stageSeen = es[0].isIntersecting; liveSync(); }, { threshold: 0.2 }).observe(stage);
    if (!loaded) addEventListener('load', () => { loaded = true; liveSync(); }, { once: true });
    narrowMq.addEventListener?.('change', liveSync);
    reduceMq.addEventListener?.('change', () => { if (reduce()) stage.classList.remove('live'); liveSync(); });
    if (heroDlg) heroDlg.addEventListener('close', liveSync);
    // frosted top: a small copy of the frame feeds the blurred layer under the headline (the still, until the montage plays)
    const soft = $('.film-soft', stage), sctx = soft && soft.getContext && soft.getContext('2d'), still = $('img', stage);
    if (sctx) {
      const softStill = () => { if (!stage.classList.contains('live') && still && still.complete && still.naturalWidth) sctx.drawImage(still, 0, 0, soft.width, soft.height); };
      softStill();
      if (still) still.addEventListener('load', softStill);
      let softRaf = 0;
      const softDraw = () => {
        softRaf = 0;
        if (live.paused || live.ended) return;
        if (live.readyState >= 2) sctx.drawImage(live, 0, 0, soft.width, soft.height);
        softRaf = requestAnimationFrame(softDraw);
      };
      live.addEventListener('playing', () => { if (!softRaf) softRaf = requestAnimationFrame(softDraw); });
    }
    // the lens: while the pointer is on the stage, a canvas keeps a sharp copy of the current frame (CSS shows it only around the pointer)
    const lens = $('.film-lens', stage), lctx = lens && lens.getContext && lens.getContext('2d');
    if (lctx && finePointer.matches) {
      let lensOn = false, lensTail = 0, lensRaf = 0;
      const lensDraw = () => {
        lensRaf = 0;
        if (!stage.classList.contains('live')) return;
        if (live.readyState >= 2) lctx.drawImage(live, 0, 0, lens.width, lens.height);
        if (lensOn || performance.now() < lensTail) lensRaf = requestAnimationFrame(lensDraw);
      };
      stage.addEventListener('pointermove', () => { lensOn = true; if (!lensRaf) lensRaf = requestAnimationFrame(lensDraw); });
      stage.addEventListener('pointerleave', () => { lensOn = false; lensTail = performance.now() + 600; });
    }
  }

  /* ── highlights: scroll down and the cards pass one by one ──
     The section is tall and its stage is pinned. Vertical scroll moves the row sideways: it rests on each card long
     enough for the clip to play, then glides to the next. With reduced motion the cards are stacked instead. */
  const hlScroll = $('#hl-scroll'), hlPin = $('#hl-pin'), track = $('#hl-track'), hlCtrl = $('.hl-ctrl'), dotsBox = $('#hl-dots'), hlCount = $('#hl-count');
  const cards = track ? $$('.hl-card', track) : [];
  let hlIdx = -1, hlVisible = false;
  const dots = cards.map((_, i) => {
    const b = d.createElement('button');
    b.type = 'button'; b.className = 'hl-dot'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `ไฮไลต์ ${i + 1} จาก ${cards.length}`);
    b.addEventListener('click', () => hlGo(i));
    dotsBox.append(b);
    return b;
  });
  /* Food Scan card: the dishes come in one by one, and each sends its protein, carbs and fat up to the meal total.
     The per-dish numbers live in the markup (data-p / data-c / data-f, grams); energy is 4, 4 and 9 kcal per gram. */
  const scanCard = $('.hl-scan');
  const scanTags = scanCard ? $$('.scan-tags li', scanCard) : [];
  const scanBox = {};
  if (scanCard) for (const k of ['p', 'c', 'f', 'k']) scanBox[k] = $(`[data-sum="${k}"]`, scanCard);
  const scanSteps = [];
  scanTags.reduce((t, li) => {
    const n = { p: +li.dataset.p || 0, c: +li.dataset.c || 0, f: +li.dataset.f || 0 };
    const sum = { p: t.p + n.p, c: t.c + n.c, f: t.f + n.f, k: t.k + 4 * n.p + 4 * n.c + 9 * n.f };
    scanSteps.push({ li, n, sum });
    return sum;
  }, { p: 0, c: 0, f: 0, k: 0 });
  const scanShown = { p: 0, c: 0, f: 0, k: 0 };
  let scanRun = 0, scanTimers = [];
  function scanSettle() { // stop any run and show the finished totals
    if (!scanCard) return;
    scanRun++;
    scanTimers.forEach(clearTimeout); scanTimers = [];
    $$('.fly', scanCard).forEach(n => n.remove());
    scanCard.classList.remove('summing');
    scanTags.forEach(li => li.classList.remove('in'));
    const end = scanSteps.length ? scanSteps[scanSteps.length - 1].sum : null;
    if (end) for (const k in scanBox) if (scanBox[k]) { scanShown[k] = end[k]; scanBox[k].textContent = end[k]; }
  }
  function scanBump(k, to, id) {
    const el = scanBox[k], from = scanShown[k];
    if (!el) return;
    tween(380, t => { if (id !== scanRun) return; scanShown[k] = from + (to - from) * t; el.textContent = Math.round(scanShown[k]); });
    const cell = el.closest('div');
    cell.classList.remove('bump'); void cell.offsetWidth; cell.classList.add('bump');
  }
  function scanFly(src, k, n, id, land) { // a "+n" chip travels from the dish to its total
    const cell = scanBox[k] && scanBox[k].closest('div');
    if (!src || !cell || !scanCard.animate) { land(); return; }
    const base = scanCard.getBoundingClientRect(), a = src.getBoundingClientRect(), b = cell.getBoundingClientRect();
    const x0 = a.left + a.width / 2 - base.left, y0 = a.top + a.height / 2 - base.top;
    const x1 = b.left + b.width / 2 - base.left, y1 = b.top + b.height * 0.62 - base.top;
    const chip = d.createElement('span');
    chip.className = `fly m-${k}`; chip.textContent = `+${n}`;
    scanCard.append(chip);
    const at = (x, y, s) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${s})`;
    const anim = chip.animate([
      { transform: at(x0, y0, 0.6), opacity: 0 },
      { transform: at(x0, y0 - 8, 1), opacity: 1, offset: 0.2 },
      { transform: at(x1, y1, 0.92), opacity: 1, offset: 0.88 },
      { transform: at(x1, y1, 0.5), opacity: 0 }
    ], { duration: 760, easing: 'cubic-bezier(.45,0,.2,1)' });
    anim.onfinish = () => { chip.remove(); if (id === scanRun) land(); };
  }
  function scanStart() {
    scanSettle();
    if (!scanCard || !scanSteps.length || reduce()) return;
    const id = scanRun;
    for (const k in scanBox) if (scanBox[k]) { scanShown[k] = 0; scanBox[k].textContent = '0'; }
    scanCard.classList.add('summing');
    scanSteps.forEach((st, i) => {
      scanTimers.push(setTimeout(() => {
        if (id !== scanRun) return;
        st.li.classList.add('in');
        scanTimers.push(setTimeout(() => {
          if (id !== scanRun) return;
          let energy = false;
          const land = k => () => { scanBump(k, st.sum[k], id); if (!energy) { energy = true; scanBump('k', st.sum.k, id); } };
          for (const k of ['p', 'c', 'f']) if (st.n[k]) scanFly($(`.m-${k}`, st.li), k, st.n[k], id, land(k));
        }, 280));
      }, 700 + i * 780));
    });
  }

  function hlSet(i) {
    if (i === hlIdx) return;
    hlIdx = i;
    cards.forEach((c, k) => {
      c.classList.toggle('on', k === i);
      if (c === scanCard) k === i ? scanStart() : scanSettle();
      const v = $('video', c);
      if (!v) return;
      if (k === i && 'once' in v.dataset && v.currentTime > 0) v.currentTime = 0; // one-shot clips start again each time their card comes forward
      (k === i && hlVisible) ? play(v) : stop(v);
    });
    dots.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    if (hlCount) hlCount.textContent = `${i + 1} / ${cards.length}`;
    if (hlCtrl) hlCtrl.classList.toggle('last', i === cards.length - 1);
  }
  function hlRefresh() {
    const v = cards[hlIdx] && $('video', cards[hlIdx]);
    if (v) hlVisible ? play(v) : stop(v);
  }
  function hlGo(i) { // bring card i to rest by scrolling the page to its place in the section
    const k = clamp(i, 0, cards.length - 1), span = hlScroll.offsetHeight - innerHeight;
    scrollTo({ top: scrollY + hlScroll.getBoundingClientRect().top + span * (k + 0.2) / cards.length, behavior: reduce() ? 'auto' : 'smooth' });
  }
  function hlMove(vh) {
    if (reduce()) { track.style.transform = ''; return; }
    const r = hlScroll.getBoundingClientRect(), span = r.height - vh, n = cards.length;
    if (span <= 0 || r.bottom < -vh || r.top > vh * 2) return;
    const P = clamp(-r.top / span) * n, i = Math.min(n - 1, Math.floor(P)), f = P - i;
    const g = i < n - 1 && f > 0.62 ? (f - 0.62) / 0.38 : 0, e = g * g * (3 - 2 * g); // rest, then glide
    const x = k => cards[k].offsetLeft - (track.clientWidth - cards[k].clientWidth) / 2;
    track.style.transform = `translate3d(${-(x(i) + (i < n - 1 ? (x(i + 1) - x(i)) * e : 0)).toFixed(1)}px,0,0)`;
    hlSet(e > 0.5 ? i + 1 : i);
    dots.forEach((b, k) => b.style.setProperty('--f', k === i ? Math.min(1, f / 0.62).toFixed(3) : '0'));
  }
  if (hlScroll && track && cards.length) {
    // one-shot clips open on their first frame when motion is allowed; the still in the markup stays for everyone else
    if (!reduce()) $$('video[data-poster-motion]', track).forEach(v => { v.poster = v.dataset.posterMotion; });
    // a clip can mark the moment its headline number belongs on screen (the Habit Score ring closing)
    $$('video[data-mark]', track).forEach(v => {
      const card = v.closest('.hl-card'), mark = +v.dataset.mark || 1;
      let counted = false;
      const sync = () => {
        const scored = reduce() || (v.duration > 0 && v.currentTime >= v.duration * mark);
        card.classList.toggle('scored', scored);
        if (scored && !counted) { counted = true; countUp(card); } else if (!scored) counted = false;
      };
      v.addEventListener('timeupdate', sync); v.addEventListener('seeked', sync); v.addEventListener('ended', sync);
      sync();
    });
    // a clip can name the moments where its chapters start: the matching row of the app screen beside it lights up,
    // the sleep line is drawn up to "now", and the totals arrive with the last chapter (morning)
    $$('video[data-cues]', track).forEach(v => {
      const card = v.closest('.hl-card'), rows = $$('[data-row]', card);
      const cues = v.dataset.cues.split(',').map(Number).filter(n => n >= 0), names = (v.dataset.rows || '').split(',');
      const sync = () => {
        if (reduce()) { card.classList.remove('cued', 'woke'); return; }
        let idx = 0;
        cues.forEach((c, i) => { if (v.currentTime >= c) idx = i; });
        card.classList.add('cued');
        card.classList.toggle('woke', idx === cues.length - 1);
        card.style.setProperty('--p', (v.duration > 0 ? clamp(v.currentTime / v.duration) : 0).toFixed(3));
        rows.forEach(li => li.classList.toggle('cur', li.dataset.row === names[idx]));
      };
      v.addEventListener('timeupdate', sync); v.addEventListener('seeked', sync); v.addEventListener('ended', sync);
      sync();
    });
    track.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); hlGo(hlIdx + 1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); hlGo(hlIdx - 1); } });
    new IntersectionObserver(es => { hlVisible = es[0].isIntersecting; hlRefresh(); }, { threshold: 0.4 }).observe(hlPin);
    hlSet(0);
    onFrame.push(hlMove);
    requestFrame();
  }

  /* ── Band colours ── */
  const swatches = $$('.sw'), lookImg = $('#look-img'), lookName = $('#look-name');
  function pick(b) {
    swatches.forEach(x => { x.setAttribute('aria-checked', x === b ? 'true' : 'false'); x.tabIndex = x === b ? 0 : -1; });
    const src = `${ASSET}band-${b.dataset.color}.webp`;
    lookName.textContent = b.dataset.name;
    lookImg.classList.add('swap');
    const pre = new Image();
    const done = () => { lookImg.src = src; lookImg.alt = `Xircle Band สี ${b.dataset.name}`; requestAnimationFrame(() => lookImg.classList.remove('swap')); };
    pre.onload = () => setTimeout(done, reduce() ? 0 : 180); pre.onerror = done; pre.src = src;
  }
  swatches.forEach((b, i) => {
    b.tabIndex = i === 0 ? 0 : -1;
    b.addEventListener('click', () => pick(b));
    b.addEventListener('keydown', e => {
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const next = swatches[(i + dir + swatches.length) % swatches.length]; next.focus(); pick(next);
    });
  });

  /* ── Scale: step on (sample numbers only) ── */
  const weigh = $('#weigh'), weighBtn = $('#weigh-btn'), lcdNum = $('#lcd-num'), lcdPct = $('#lcd-pct');
  const vals = $$('#vals b');
  let weighing = false;
  function weighDone() {
    weigh.dataset.state = 'done'; lcdNum.textContent = '61.4'; lcdPct.textContent = '24.8';
    weighBtn.textContent = 'ชั่งอีกครั้ง'; weighing = false;
  }
  function runWeigh() {
    if (weighing) return;
    weighing = true;
    if (reduce()) { vals.forEach(b => { b.textContent = b.dataset.to; }); weighDone(); return; }
    weigh.dataset.state = 'on'; lcdNum.textContent = '0.0'; lcdPct.textContent = '--.-';
    vals.forEach(b => { b.textContent = '0.0'; });
    setTimeout(() => tween(1500, k => { lcdNum.textContent = Math.max(0, 61.4 * k + Math.sin(k * 20) * (1 - k) * 1.8).toFixed(1); }, () => {
      weighDone();
      vals.forEach((b, i) => setTimeout(() => tween(750, k => { b.textContent = (+b.dataset.to * k).toFixed(1); }), i * 90));
    }), 480);
  }
  if (weigh && weighBtn) {
    weighBtn.addEventListener('click', runWeigh);
    const weighIO = new IntersectionObserver(es => { if (es[0].isIntersecting) { weighIO.disconnect(); if (!reduce()) runWeigh(); } }, { threshold: 0.55 });
    weighIO.observe($('.weigh-stage', weigh));
  }

  /* ── app day: the phone follows the story ── */
  const screens = $$('#phone-screen > *'), dayBeats = $$('.day-beat');
  if (dayBeats.length) {
    dayBeats[0].classList.add('on');
    const dayIO = new IntersectionObserver(es => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const key = e.target.dataset.screen;
        dayBeats.forEach(b => b.classList.toggle('on', b === e.target));
        screens.forEach(s => { const on = s.dataset.screen === key; s.classList.toggle('on', on); if (s.tagName === 'VIDEO') (on && !narrowMq.matches) ? play(s) : stop(s); });
      }
    }, { rootMargin: '-46% 0px -46% 0px' });
    dayBeats.forEach(b => dayIO.observe(b));
  }

  /* ── tour: nine one-minute episodes ── */
  const list = $('#tour-list'), tourUi = $('#tour-ui'), tv = $('#tour-video'), segBox = $('#tour-segs');
  const eps = $$('.ep', list || d).map(a => ({ a, n: +a.dataset.ep, h: a.dataset.h, v: a.dataset.v, title: $('.ep-t', a).textContent, blurb: a.dataset.blurb || '' }))
    .filter(e => YT_ID.test(e.h) && YT_ID.test(e.v));
  let cur = 0, auto = true, tourVisible = false;
  const railVid = d.createElement('video');
  railVid.muted = true; railVid.playsInline = true; railVid.loop = true; railVid.preload = 'none'; railVid.setAttribute('aria-hidden', 'true'); railVid.tabIndex = -1;

  function markEp(i) {
    const index = (i + eps.length) % eps.length;
    if (cur !== index) {
      $('#xc-draft').hidden = true;
      $('#xc-feedback').textContent = '';
    }
    cur = index;
    $('#xc-ask').textContent = 'EP.' + eps[cur].n + ' · ลองทำตามแล้วเป็นอย่างไรบ้างครับ';
    eps.forEach((x, k) => { x.a.classList.toggle('on', k === cur); k === cur ? x.a.setAttribute('aria-current', 'true') : x.a.removeAttribute('aria-current'); });
    return eps[cur];
  }
  function setEp(i) { // wide layout: stage + list
    const e = markEp(i);
    $('#tour-ep').textContent = `EP.${e.n}`; $('#tour-name').textContent = e.title; $('#tour-blurb').textContent = e.blurb;
    Array.from(segBox.children).forEach((s, k) => s.style.setProperty('--w', k < cur ? '100%' : '0%'));
    if (narrowMq.matches) return;
    stop(tv);
    tv.poster = `${ASSET}tour/ep${pad(e.n)}-h.webp`; tv.dataset.src = `${ASSET}tour/ep${pad(e.n)}-h.mp4`;
    tv.removeAttribute('src'); tv.load();
    if (tourVisible && !dlg.open) play(tv);
  }
  function setRail(i) { // narrow layout: swipeable vertical cards
    const e = markEp(i), media = $('.ep-media', e.a);
    if (railVid.parentNode !== media) {
      stop(railVid);
      railVid.poster = `${ASSET}tour/ep${pad(e.n)}-v.webp`; railVid.dataset.src = `${ASSET}tour/ep${pad(e.n)}-v.mp4`;
      railVid.removeAttribute('src'); railVid.load();
      media.insertBefore(railVid, $('.ep-go', media));
    }
    if (tourVisible && !dlg.open) play(railVid);
  }
  const tourLayout = () => { if (!eps.length) return; if (narrowMq.matches) { stop(tv); setRail(cur); } else { stop(railVid); railVid.remove(); setEp(cur); } };

  /* ── player ── */
  const dlg = $('#video-dialog'), pFrame = $('#player-frame'), pTitle = $('#player-title'), pYt = $('#player-yt'), pNav = $('#player-nav'), pPos = $('#player-pos');
  let lastFocus = null, playingEp = -1;
  const canDialog = !!(dlg && typeof dlg.showModal === 'function');
  function openVideo(id, title, vertical) {
    if (!canDialog || !YT_ID.test(id)) return false;
    if (!dlg.open) lastFocus = d.activeElement;
    pauseAll();
    pFrame.textContent = '';
    const f = d.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
    f.title = title; f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen'; f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    pFrame.append(f);
    pTitle.textContent = title; pYt.href = `https://www.youtube.com/watch?v=${id}`;
    dlg.classList.toggle('is-vertical', !!vertical);
    if (!dlg.open) dlg.showModal();
    return true;
  }
  function openEpisode(i) {
    if (!eps.length) return false;
    playingEp = (i + eps.length) % eps.length;
    const e = eps[playingEp], vertical = narrowMq.matches;
    auto = false;
    pNav.hidden = false; pPos.textContent = `${e.n} / ${eps.length}`;
    narrowMq.matches ? markEp(playingEp) : setEp(playingEp);
    const url = new URL(location.href);
    url.searchParams.set('ep', e.n);
    url.hash = '';
    try { history.replaceState(history.state, '', url); } catch { /* embedded browser */ }
    report('ep' + e.n);
    return openVideo(vertical ? e.v : e.h, `EP.${e.n} ${e.title}`, vertical);
  }
  if (canDialog) {
    dlg.addEventListener('close', () => {
      pFrame.textContent = ''; playingEp = -1;
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      hlRefresh(); tourLayout();
    });
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    $('#player-close').addEventListener('click', () => dlg.close());
    $('#player-prev').addEventListener('click', () => openEpisode(playingEp - 1));
    $('#player-next').addEventListener('click', () => openEpisode(playingEp + 1));
    d.addEventListener('click', e => {
      const a = e.target.closest('[data-ep],[data-play]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const en = lang === 'en'; // the episodes are Thai-only and hidden in English; the film has an English upload
      const ok = a.dataset.ep ? (!en && openEpisode(+a.dataset.ep - 1)) : (pNav.hidden = true, openVideo((en && a.dataset.playEn) || a.dataset.play, (en && a.dataset.titleEn) || a.dataset.title || 'วิดีโอ', false));
      if (ok) e.preventDefault();
    });
  }

  if (eps.length && tv) {
    eps.forEach(() => segBox.append(d.createElement('i')));
    tv.addEventListener('timeupdate', () => { if (tv.duration) segBox.children[cur]?.style.setProperty('--w', (tv.currentTime / tv.duration * 100).toFixed(1) + '%'); });
    tv.addEventListener('ended', () => { if (auto && tourVisible) setEp(cur + 1); else { tv.currentTime = 0; play(tv); } });
    eps.forEach((e, k) => {
      const preview = () => { if (narrowMq.matches || k === cur) return; auto = false; setEp(k); };
      e.a.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse') preview(); });
      e.a.addEventListener('focus', preview);
    });
    $('#tour-open').addEventListener('click', () => openEpisode(cur));
    // narrow layout: the card nearest the middle of the rail becomes the live one
    const railIO = new IntersectionObserver(es => {
      for (const en of es) { if (!narrowMq.matches || !en.isIntersecting || en.intersectionRatio < 0.7) continue; const k = eps.findIndex(x => x.a === en.target); if (k > -1) setRail(k); }
    }, { root: list, threshold: [0.7] });
    eps.forEach(e => railIO.observe(e.a));
    new IntersectionObserver(es => {
      tourVisible = es[0].isIntersecting;
      const active = narrowMq.matches ? railVid : tv;
      (tourVisible && !dlg.open) ? play(active) : (stop(tv), stop(railVid));
    }, { threshold: 0.3 }).observe(tourUi);
    narrowMq.addEventListener?.('change', tourLayout);

    // deep link: /xircle/?ep=4 selects that episode and brings the tour into view
    const params = new URLSearchParams(location.search), asked = params.getAll('ep');
    const want = params.get('lang') !== 'en' && asked.length === 1 && /^[1-9]$/.test(asked[0]) ? +asked[0] : 0;
    if (want && want <= eps.length) { cur = want - 1; auto = false; }
    tourLayout();
    if (want && !location.hash) {
      try { history.scrollRestoration = 'manual'; } catch { /* older browsers keep their own position */ }
      const bring = () => {
        (narrowMq.matches ? $('#tour') : tourUi).scrollIntoView({ behavior: 'instant', block: narrowMq.matches ? 'start' : 'center' });
        if (narrowMq.matches) { setRail(want - 1); const li = eps[want - 1].a.parentNode; list.scrollLeft = li.offsetLeft - (list.clientWidth - li.clientWidth) / 2; }
      };
      if (d.readyState === 'complete') bring(); else addEventListener('load', bring, { once: true });
    }
  }

  /* Try a day with the real screens and the existing illustrated meal. */
  const report = detail => d.dispatchEvent(new CustomEvent('room-action', { detail }));
  const shots = {
    home: ['home-ui.webp', 1], food: ['scan-short-poster.jpg', 4],
    move: ['move-ui.webp', 6], sleep: ['sleep-ui.webp', 3]
  };
  const shortcut = $('.hero-next');
  shortcut.href = '#try';
  shortcut.firstChild.nodeValue = 'ลองใช้แอป ';
  let shot = 'home';
  $$('[data-shot]').forEach(b => b.addEventListener('click', () => {
    shot = b.dataset.shot;
    $$('[data-shot]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $$('[data-example]').forEach(x => { x.hidden = x.dataset.example !== shot; });
    $('.xc-receipt').hidden = shot !== 'food';
    $('#xc-screen').src = '/xircle/assets/real-app/' + shots[shot][0];
    if (!reduce()) $('#xc-screen').animate?.([{ opacity: .5, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], 280);
    report('demo');
  }));
  $('#xc-watch').addEventListener('click', () => {
    const i = shots[shot][1] - 1;
    if (!canDialog || !openEpisode(i)) location.href = eps[i].a.href;
  });
  function sumMeal() {
    let grams = 0, kcal = 0;
    $$('.xc-dishes button').forEach((b, i) => {
      if (b.getAttribute('aria-pressed') !== 'true') return;
      const {p,c,f} = scanTags[i].dataset;
      grams += +p;
      kcal += 4*p + 4*c + 9*f;
    });
    $('#xc-total').textContent = kcal + ' kcal';
    $('#xc-kcal').textContent = String(kcal);
    $('#xc-protein').textContent = String(grams);
  }
  scanTags.forEach((tag,i) => {
    const b = d.createElement('button');
    b.type = 'button';
    b.textContent = $('b',tag).textContent;
    b.setAttribute('aria-pressed', String(i === 0));
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      sumMeal();
    });
    $('.xc-dishes').append(b);
  });
  sumMeal();

  const kits = $$('[data-kit]'), steps = $$('.steps .step');
  function chooseKit(kit) {
    kits.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kit === kit)));
    let count = 0;
    steps.forEach((step, i) => {
      step.hidden = i !== 0 && kit !== 'all' && kit !== ['app','band','scale'][i];
      if (!step.hidden) $('.step-n',step).textContent = String(++count);
    });
    $('.steps').style.setProperty('--columns', count);
    $('#xc-count').textContent = 'ทำตาม ' + count + ' ขั้นตอน';
  }
  $('#start-title').textContent = 'เริ่มจากอุปกรณ์ที่คุณมี';
  chooseKit('all');
  kits.forEach(b => b.addEventListener('click', () => { chooseKit(b.dataset.kit); report('setup'); }));

  // Share only an episode and an explicit public referral. No free-form return URL.
  const back = new URLSearchParams(location.search).get('back');
  if (back === 'day7' || back === 'control') {
    const link = $('#xc-back');
    link.hidden = false;
    if (back === 'control') {
      link.href = '/routinex/control/#more';
      link.textContent = 'กลับห้อง C →';
    }
  }
  const feedback = $('#xc-feedback');
  async function copyText(value, message) {
    try {
      await navigator.clipboard.writeText(value);
      feedback.textContent = message;
    } catch {
      feedback.textContent = 'กดค้างเพื่อคัดลอก ' + value;
    }
  }
  $('#xc-copy').addEventListener('click', () => {
    auto = false;
    const url = new URL('/xircle/', location.origin);
    url.searchParams.set('ep', eps[cur].n);
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref && /^[\w-]{1,32}$/.test(ref)) url.searchParams.set('ref',ref);
    copyText(url.href, 'คัดลอกลิงก์ EP.' + eps[cur].n + ' แล้ว');
  });
  $('#xc-ok').addEventListener('click', () => {
    auto = false;
    $('#xc-draft').hidden = true;
    feedback.textContent = 'ทำตาม EP.' + eps[cur].n + ' ได้แล้ว เก่งมากครับ';
    if (feedback.dataset.done !== String(cur)) report('confirmed');
    feedback.dataset.done = String(cur);
  });
  $('#xc-help').addEventListener('click', () => {
    auto = false;
    $('#xc-text').textContent = 'ช่วยแนะนำขั้นตอนนี้หน่อยครับ ลองทำตาม Xircle EP.' + eps[cur].n + ' เรื่อง “' + eps[cur].title + '” แล้วยังติดอยู่';
    $('#xc-draft').hidden = false;
    feedback.textContent = 'ตรวจข้อความก่อนคัดลอก ยังไม่ได้ส่งให้ใคร';
    report('help');
  });
  $('#xc-note').addEventListener('click', () => copyText($('#xc-text').textContent, 'คัดลอกแล้ว วางในแชตกับ X-VISOR ได้เลย'));

  /* ── language ──
     The page is Thai. English is a dictionary (welcome.en.js) from each Thai text to English, applied to text nodes
     and to aria-label / alt / title. While English is on, a MutationObserver translates whatever the page writes
     later (the chapter name in the bar, the weigh button, the player title). Nothing is stored: the choice lives in
     the address as ?lang=en. In English the nine-episode tour is hidden by CSS and Play opens the English film. */
  const EN = window.XIRCLE_EN, langBtn = $('#lang'), filmLink = $('.film-stage');
  const THAI = /[\u0E00-\u0E7F]/, LANG_ATTRS = ['aria-label', 'alt', 'title'];
  const thTitle = d.title;
  let langMO = null;
  const toEn = th => {
    const key = th.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(EN.t, key)) return EN.t[key];
    for (const [re, out] of EN.rules) if (re.test(key)) return key.replace(re, out);
    return null;
  };
  function langText(node) {
    if (lang === 'en') {
      const src = THAI.test(node.nodeValue) ? node.nodeValue : node.__th; // fresh Thai from the page wins over what we kept
      if (src == null) return;
      const en = toEn(src);
      if (en == null) return;
      const out = src.match(/^\s*/)[0] + en + src.match(/\s*$/)[0];
      node.__th = src; node.__en = out;
      if (node.nodeValue !== out) node.nodeValue = out;
    } else if (node.__th != null) {
      if (node.nodeValue === node.__en) node.nodeValue = node.__th;
      node.__th = node.__en = null;
    }
  }
  function langAttrs(el) {
    for (const a of LANG_ATTRS) {
      const cur = el.getAttribute(a);
      if (cur == null) continue;
      const kept = el.__thA || (el.__thA = {});
      if (lang === 'en') {
        const src = THAI.test(cur) ? cur : kept[a];
        if (src == null) continue;
        const en = toEn(src);
        if (en == null) continue;
        kept[a] = src;
        if (cur !== en) el.setAttribute(a, en);
      } else if (kept[a] != null) { el.setAttribute(a, kept[a]); kept[a] = null; }
    }
  }
  function langSweep(from) {
    const w = d.createTreeWalker(from, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === 1) langAttrs(n);
      else if (n.parentNode && !/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) langText(n);
    }
  }
  function setLang(next, record) {
    if (!EN || next === lang) return;
    lang = next;
    const en = next === 'en';
    if (langMO) { langMO.disconnect(); langMO = null; }
    root.lang = next;
    d.title = en ? EN.title : thTitle;
    langSweep(d.body);
    if (en) {
      langMO = new MutationObserver(list => {
        for (const m of list) {
          if (m.type === 'characterData') langText(m.target);
          else if (m.type === 'attributes') langAttrs(m.target);
          else m.addedNodes.forEach(n => { if (n.nodeType === 3) langText(n); else if (n.nodeType === 1) langSweep(n); });
        }
      });
      langMO.observe(d.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: LANG_ATTRS });
    }
    if (filmLink) filmLink.href = `https://youtu.be/${en ? EN.film.id : filmLink.dataset.play}`;
    if (langBtn) {
      langBtn.textContent = en ? 'ไทย' : 'EN';
      langBtn.lang = en ? 'th' : 'en';
      langBtn.setAttribute('aria-label', en ? 'เปลี่ยนเป็นภาษาไทย' : 'Switch to English');
    }
    if (record) {
      const url = new URL(location.href);
      if (en) url.searchParams.set('lang', 'en');
      else url.searchParams.delete('lang');
      try { history.replaceState(history.state, '', url); } catch { /* keep the current address */ }
      if (!en && !url.hash && url.searchParams.getAll('ep').length === 1 && /^[1-9]$/.test(url.searchParams.get('ep'))) {
        cur = Number(url.searchParams.get('ep')) - 1;
        auto = false;
        tourLayout();
        if (narrowMq.matches) {
          const li = eps[cur].a.parentNode;
          list.scrollLeft = li.offsetLeft - (list.clientWidth - li.clientWidth) / 2;
        }
      }
    }
    requestFrame();
  }
  if (langBtn && EN) {
    langBtn.hidden = false;
    langBtn.addEventListener('click', () => setLang(lang === 'en' ? 'th' : 'en', true));
    if (new URLSearchParams(location.search).get('lang') === 'en') setLang('en', false);
  }
})();
