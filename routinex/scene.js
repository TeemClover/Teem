// RoutineX · ห้อง C / D — เครื่องเลื่อนฉากแบบเบา
// สัญญาเดียวกับห้อง A / B: ข้อความทั้งหมดอยู่ใน DOM ไฟล์นี้แค่เผยทีละช่วงตามการเลื่อน
// ต่างกันที่ตัวฉาก: ไม่มี WebGL ฉากเป็น HTML/CSS ธรรมดาใน .scene ที่อ่านค่า --T (เวลาของฉาก) แล้วคำนวณเอง
//   data-t="from,to" บน .chapter = ช่วงเวลาของฉากที่ตอนนั้นเล่น   data-tone="dark" = ตอนนั้นตัวหนังสือสีสว่าง
//   <video data-span="from,to" data-src="…"> ใน .scene = เล่นเฉพาะช่วงเวลานั้น
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function createRoom({ key = 'room', onFrame, onFlow } = {}) {
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqStack = matchMedia('(max-aspect-ratio: 1/1), (max-width: 820px)');
  const mqTouch = matchMedia('(pointer: coarse)');
  const compactView = () => mqStack.matches || mqTouch.matches || Math.min(innerWidth, innerHeight) < 520;

  const scene = $('.scene');
  const themeMeta = $('meta[name=theme-color]');
  const themeLight = themeMeta?.content || '#f5efe6';
  const themeDark = root.dataset.themeDark || '#14100f';

  const chapters = $$('.chapter').map((el, i) => {
    const [a, b] = (el.dataset.t || '').split(',').map(Number);
    const t0 = Number.isFinite(a) ? a : i, t1 = Number.isFinite(b) ? b : t0 + 1;
    return {
      el, i, t0, t1, dormant: false, dark: el.dataset.tone === 'dark',
      beats: $$('.beat', el).map((b) => ({ el: b, o: -1, steps: +b.dataset.steps || 0, ph: -1 })),
      top: 0, height: 0, travel: 1,
    };
  });
  if (!chapters.length) return null;
  const tEnd = chapters[chapters.length - 1].t1;
  const tOf = (c, p) => c.t0 + clamp(p) * (c.t1 - c.t0);
  const chapterAt = (T) => { for (let i = chapters.length - 1; i > 0; i--) if (T >= chapters[i].t0) return chapters[i]; return chapters[0]; };

  const st = {
    flow: false, reduced: mqReduce.matches, userFlow: false,
    vh: innerHeight, Ts: 0, last: 0, endY: Infinity, covered: false,
    layout: mqStack.matches ? 'stack' : 'side', textPresence: 0, dark: null, tv: '',
  };

  // ───────── จำตำแหน่งของผู้อ่านในแท็บนี้ (ไม่ข้ามแท็บ ไม่ข้ามคน) ─────────
  const store = `routinex.${key}.progress.v1`;
  let entry = history.state?.[key + 'Entry'];
  if (!entry) {
    entry = Date.now().toString(36) + Math.random().toString(36).slice(2);
    try { history.replaceState({ ...history.state, [key + 'Entry']: entry }, ''); } catch (e) { /* ignore */ }
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const progress = {
    save(T, flow, y) {
      if (!Number.isFinite(T)) return;
      try { sessionStorage.setItem(store, JSON.stringify({ entry, T, y: Number.isFinite(y) ? Math.round(y) : null, flow: !!flow, hash: location.hash, at: Date.now() })); } catch (e) { /* ignore */ }
    },
    restore() {
      try {
        const v = JSON.parse(sessionStorage.getItem(store));
        if (v?.entry !== entry || v.hash !== location.hash || Date.now() - v.at > 12 * 60 * 60 * 1000 || !Number.isFinite(v.T) || v.T < 0 || v.T > tEnd + 0.001) return null;
        return v;
      } catch (e) { return null; }
    },
  };
  let entered = false, checkpointTimer = 0, rz = 0, rzT = null, rzOff = null;
  function checkpoint() { if (entered && rzT === null) progress.save(scrollT(), st.flow, scrollY); }

  // ───────── วัดขนาด / ตำแหน่งเลื่อน ─────────
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:100svh;';
  document.body.append(probe);
  // กรอบข้อความเท่านั้นที่ตามแถบของเบราว์เซอร์ ความยาวของเรื่องและตำแหน่งเลื่อนคงที่
  function fitReadingViewport() {
    const vv = window.visualViewport;
    if (vv && Math.abs(vv.scale - 1) > 0.02) return;
    const h = Math.floor(Math.min(st.viewportH || innerHeight, innerHeight, vv?.height || innerHeight));
    if (h === st.readHeight) return;
    st.readHeight = h; root.style.setProperty('--read-h', h + 'px');
  }
  window.visualViewport?.addEventListener('resize', fitReadingViewport, { passive: true });
  let measuredWidth = innerWidth;
  function measure(resetViewport = false) {
    if (!st.viewportH || resetViewport) st.viewportH = probe.offsetHeight || innerHeight;
    st.vh = st.viewportH;
    fitReadingViewport();
    measuredWidth = innerWidth;
    root.style.setProperty('--unit-vh', (st.vh / 100) + 'px');
    root.style.setProperty('--pinh', st.vh + 'px');
    const sy = scrollY;
    st.layout = mqStack.matches ? 'stack' : 'side';
    for (const c of chapters) {
      const r = c.el.getBoundingClientRect();
      c.top = r.top + sy; c.height = r.height;
      c.travel = Math.max(1, c.height - st.vh);
    }
    // เลยตำแหน่งนี้ไป แผ่นสรุปคลุมฉากทั้งหมดแล้ว
    const lastC = chapters[chapters.length - 1];
    st.endY = lastC.top + lastC.travel;
  }
  function scrollT() {
    const y = scrollY;
    if (st.flow) {
      const mid = y + st.vh * 0.55;
      for (let i = chapters.length - 1; i >= 0; i--) {
        const c = chapters[i];
        if (mid >= c.top || i === 0) return tOf(c, (mid - c.top) / Math.max(c.height, 1));
      }
    }
    for (let i = chapters.length - 1; i >= 0; i--) {
      const c = chapters[i];
      if (y >= c.top - 0.5 || i === 0) return tOf(c, (y - c.top) / c.travel);
    }
    return 0;
  }

  // ความทึบของแต่ละช่วงข้อความ คิดจากความคืบหน้าในตอนของมัน ช่วงที่มองไม่เห็นถูกถอดออกจากเลย์เอาต์และ inert
  function updateBeats(dt = 0.016) {
    const y = scrollY;
    let maxO = 0;
    for (const c of chapters) {
      const dormant = !st.flow && (y + st.vh < c.top || y > c.top + c.height);
      if (dormant !== c.dormant) { c.dormant = dormant; c.el.classList.toggle('is-dormant', dormant); }
      if (dormant) continue;
      const p = st.flow ? 0.5 : clamp((y - c.top) / c.travel, -0.2, 1.2);
      const fadeP = clamp(0.42 * st.vh / c.travel, 0.03, 0.17);
      const n = c.beats.length;
      c.beats.forEach((b, j) => {
        const a = j / n, e = (j + 1) / n;
        let o = 1;
        if (!st.flow) {
          let vin = sstep(a - fadeP * 0.25, a + fadeP * 0.75, p);
          if (c.i === 0 && j === 0) vin = 1;
          const vout = (c.i === chapters.length - 1 && j === n - 1) ? 1 : 1 - sstep(e - fadeP * 0.75, e + fadeP * 0.25, p);
          o = Math.min(vin, vout);
          const ey = (1 - vin) * 34 - (1 - vout) * 34;
          const bp = clamp((p - a) / (e - a));
          const es = c.i === 0 && j === 0 ? 1 : clamp((p - a + fadeP * 0.2) / (fadeP * 1.7));
          // ช่วงที่อยู่บนจอจะเผยจนครบเสมอ แม้ผู้อ่านหยุดเลื่อนตั้งแต่ต้นช่วง
          const tgt = o > 0.45 ? 1 : 0;
          b.ae = b.ae == null ? tgt : b.ae + (tgt - b.ae) * (1 - Math.exp(-dt * 5.5));
          if (Math.abs(tgt - b.ae) < 0.003) b.ae = tgt;
          const enter = st.reduced ? 1 : Math.max(es, b.ae);
          if (Math.abs(o - b.o) > 0.002 || b.bp !== bp || Math.abs(enter - (b.en ?? -1)) > 0.002) {
            b.en = enter;
            const s = b.el.style;
            s.setProperty('--o', o.toFixed(3)); s.setProperty('--y', ey.toFixed(1)); s.setProperty('--e', enter.toFixed(3)); s.setProperty('--bp', bp.toFixed(3));
            s.setProperty('--vis', o > 0.004 ? 'visible' : 'hidden');
            s.setProperty('--beat-display', o > 0.004 ? 'flex' : 'none');
            const shown = o > 0.004;
            if (shown === b.el.inert) b.el.inert = !shown;
            b.el.classList.toggle('on', o > 0.55);
            b.o = o; b.bp = bp;
            if (b.steps) {
              const ph = Math.min(b.steps - 1, Math.floor(bp * b.steps));
              if (ph !== b.ph) { b.ph = ph; b.el.dataset.ph = ph; }
            }
          }
        }
        if (o > maxO) maxO = o;
      });
    }
    st.textPresence = maxO;
  }

  // ตัวหนังสือสว่างบนฉากมืด หรือเข้มบนฉากสว่าง ตามที่ตอนนั้นประกาศไว้ (data-tone)
  function applyTone(T) {
    const dark = !st.flow && chapterAt(T + 0.0001).dark;
    if (dark !== st.dark) {
      st.dark = dark; root.classList.toggle('dark', dark);
      if (themeMeta) themeMeta.content = dark ? themeDark : themeLight;
    }
    const stack = st.layout === 'stack';
    const va = st.flow ? 0 : (stack ? (dark ? 0.84 : 0.7) : (dark ? 0.9 : 0.84)) * st.textPresence;
    const vs = va.toFixed(3);
    if (vs !== st.va) { st.va = vs; root.style.setProperty('--va', vs); }
    const ang = stack ? '0deg' : '90deg';
    if (ang !== st.vang) { st.vang = ang; root.style.setProperty('--vang', ang); }
  }

  // คลิปในฉากเล่นเฉพาะช่วงเวลาของมัน และโหลดเมื่อใกล้ถึงเท่านั้น
  const vids = scene ? $$('video[data-span]', scene).map((el) => {
    const [a, b] = el.dataset.span.split(',').map(Number);
    return { el, a, b, on: false };
  }) : [];
  function updateVideos(T, allow) {
    for (const v of vids) {
      const near = allow && T >= v.a - 0.6 && T <= v.b + 0.2;
      if (near && !v.el.src && v.el.dataset.src) { v.el.src = v.el.dataset.src; v.el.load(); }
      const on = allow && T >= v.a && T <= v.b;
      if (on === v.on) continue;
      v.on = on;
      if (on) v.el.play()?.catch?.(() => {}); else v.el.pause();
    }
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) { st.last = now; return; }
    const dt = Math.min(0.1, (now - (st.last || now)) / 1000); st.last = now;
    const target = scrollT();
    const diff = target - st.Ts;
    // กระโดดข้ามหลายตอน: ไม่ต้องวาดทุกฉากที่ข้ามไป
    st.Ts = Math.abs(diff) > 1.25 ? target : Math.abs(diff) > 0.0004 ? st.Ts + diff * (1 - Math.exp(-dt * (st.reduced ? 3 : 7.5))) : target;
    updateBeats(dt);
    const covered = !st.flow && scrollY >= st.endY - 1;
    if (covered !== st.covered) {
      st.covered = covered; root.classList.toggle('on-sheet', covered);
      if (covered) { root.classList.remove('dark'); if (themeMeta) themeMeta.content = themeLight; }
      st.dark = null;
    }
    updateRail(st.Ts);
    if (covered || st.flow) { updateVideos(0, false); if (st.flow) applyTone(target); return; }
    applyTone(target);
    const tv = st.Ts.toFixed(4);
    if (tv !== st.tv) { st.tv = tv; scene?.style.setProperty('--T', tv); }
    updateVideos(target, !st.reduced);
    onFrame?.({ T: st.Ts, target, dt, now, st });
  }

  // ───────── แถบนำทาง / กระโดดไปตอนต่าง ๆ ─────────
  const railLinks = $$('#rail a');
  let railI = -1;
  function updateRail(T) {
    const i = st.covered ? chapters.length : chapterAt(T + 0.001).i;
    if (i !== railI) {
      railI = i;
      railLinks.forEach((a, j) => a.setAttribute('aria-current', j === i ? 'true' : 'false'));
      root.dataset.ch = i;
    }
    const y0 = chapters[0].top, span = st.endY - y0;
    const pv = (Number.isFinite(span) && span > 0 ? clamp((scrollY - y0) / span) : 0).toFixed(4);
    if (pv !== st.pv) { st.pv = pv; root.style.setProperty('--prog', pv); }
  }
  function seek(T, smoothScroll = true) {
    const c = chapterAt(T);
    const p = clamp((T - c.t0) / Math.max(c.t1 - c.t0, 1e-4));
    const y = st.flow ? Math.max(0, c.top + p * c.height - st.vh * 0.55) : c.top + p * c.travel;
    scrollTo({ top: y, behavior: smoothScroll && !st.reduced ? 'smooth' : 'auto' });
  }
  // ใต้เรื่องคือแผ่นสรุป ซึ่ง T ไม่ขยับแล้ว: จำตำแหน่งเป็นระยะจากขอบบนของแผ่นแทน
  const sheetEl = $('#more');
  const sheetTop = () => (sheetEl ? sheetEl.getBoundingClientRect().top + scrollY : Infinity);
  const sheetOff = () => { const o = scrollY - sheetTop(); return o > 0 ? o : null; };
  const keepPlace = (T, off) => { if (off != null) scrollTo({ top: sheetTop() + off, behavior: 'auto' }); else seek(T, false); };
  // "#more" (แถบนำทาง ลิงก์ข้าม) เลื่อนไปแผ่นสรุปโดยไม่สร้างประวัติใหม่ ตำแหน่งที่จำไว้จึงยังเป็นของหน้านี้
  $$('a[href="#more"]').forEach((a) => a.addEventListener('click', (e) => {
    if (!sheetEl) return;
    e.preventDefault();
    scrollTo({ top: sheetTop(), behavior: st.reduced ? 'auto' : 'smooth' });
    if (a.classList.contains('skip')) { sheetEl.tabIndex = -1; sheetEl.focus({ preventScroll: true }); }
  }));
  function goChapter(i) {
    const c = chapters[i]; if (!c) return;
    const fadeP = clamp(0.42 * st.vh / c.travel, 0.03, 0.17);
    const off = i === 0 ? 0 : Math.min(fadeP * 1.25, 0.5 / c.beats.length);
    seek(tOf(c, off));
    history.replaceState(history.state, '', '#ch' + i);
  }
  $$('a[href^="#ch"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const m = /^#ch(\d+)$/.exec(a.getAttribute('href'));
      if (!m) return;
      e.preventDefault(); goChapter(+m[1]);
    });
  });
  addEventListener('hashchange', () => {
    const m = /^#ch(\d+)$/.exec(location.hash);
    if (m && chapters[+m[1]]) goChapter(+m[1]);
  });
  // โฟกัสจากคีย์บอร์ดต้องอยู่ในช่วงที่มองเห็น
  chapters.forEach((c) => c.beats.forEach((b, j) => {
    b.el.addEventListener('focusin', () => {
      if (st.flow) return;
      if ((parseFloat(b.el.style.getPropertyValue('--o')) || 0) < 0.4) scrollTo({ top: c.top + ((j + 0.5) / c.beats.length) * c.travel, behavior: 'auto' });
    });
  }));

  // ───────── ลิ้นชัก (แหล่งอ้างอิง / รายละเอียดสินค้า) ─────────
  const drawers = Object.fromEntries($$('aside.drawer[id]').map((d) => [d.id, d]));
  const scrim = $('#scrim');
  let openDlg = null, lastFocus = null;
  const inertTargets = () => ['#story', '#bar', '#rail', '.skip'].flatMap((q) => $$(q));
  const focusables = (el) => $$('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])', el).filter((n) => !n.hidden && n.offsetParent !== null);
  const markOpeners = (id) => $$('[data-open][aria-controls]').forEach((b) => b.setAttribute('aria-expanded', b.dataset.open === id ? 'true' : 'false'));
  function openDrawer(id, from) {
    if (openDlg) return;
    const d = drawers[id]; if (!d || !scrim) return;
    lastFocus = from || document.activeElement;
    if (lastFocus?.closest?.('dialog.rx-dd')) lastFocus = window.RoomUI?.opener || lastFocus;
    d.hidden = false; scrim.hidden = false; openDlg = d;
    inertTargets().forEach((e) => { e.inert = true; });
    markOpeners(id);
    requestAnimationFrame(() => { const f = focusables(d)[0] || d; f.focus({ preventScroll: true }); });
  }
  function closeDrawer() {
    if (!openDlg) return;
    openDlg.hidden = true; scrim.hidden = true; openDlg = null;
    inertTargets().forEach((e) => { e.inert = false; });
    chapters.forEach((c) => c.beats.forEach((b) => { if (!st.flow && b.o >= 0) b.el.inert = !(b.o > 0.004); }));
    markOpeners(null);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  $$('[data-open]').forEach((b) => b.addEventListener('click', (e) => openDrawer(b.dataset.open, e.currentTarget)));
  $$('[data-close]').forEach((b) => b.addEventListener('click', closeDrawer));
  scrim?.addEventListener('click', closeDrawer);
  addEventListener('keydown', (e) => {
    if (!openDlg) return;
    if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); return; }
    if (e.key === 'Tab') {
      const f = focusables(openDlg); if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !openDlg.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !openDlg.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  });

  // ───────── โหมดอ่านต่อเนื่อง ─────────
  const readBtn = $('#readToggle');
  function setFlow(on, fromUser) {
    st.flow = on; if (fromUser) st.userFlow = on;
    root.classList.toggle('flow', on);
    readBtn?.setAttribute('aria-pressed', on ? 'true' : 'false');
    chapters.forEach((c) => c.beats.forEach((b) => { b.el.inert = false; b.o = -1; b.bp = NaN; }));
    st.dark = null;
    onFlow?.(on);
    requestAnimationFrame(() => { measure(); });
  }
  readBtn?.addEventListener('click', () => {
    const ref = scrollT(), off = sheetOff();
    setFlow(!st.flow, true);
    requestAnimationFrame(() => requestAnimationFrame(() => keepPlace(ref, off)));
  });

  addEventListener('scroll', () => {
    if (!checkpointTimer) checkpointTimer = setTimeout(() => { checkpointTimer = 0; checkpoint(); }, 200);
  }, { passive: true });
  addEventListener('pagehide', checkpoint);
  addEventListener('resize', () => {
    fitReadingViewport();
    // บนมือถือ ความสูงที่เปลี่ยนคือแถบของเบราว์เซอร์ ไม่ใช่เลย์เอาต์ใหม่: ไม่วัดใหม่ ไม่เลื่อนเอง
    if (compactView() && Math.abs(innerWidth - measuredWidth) < 4) return;
    if (rzT == null) { rzT = scrollT(); rzOff = sheetOff(); }
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      measuredWidth = innerWidth; measure(true);
      if (rzOff != null || !st.flow) keepPlace(rzT, rzOff);
      rzT = null; rzOff = null;
    });
  });
  mqReduce.addEventListener?.('change', () => { st.reduced = mqReduce.matches; if (st.reduced) setFlow(true); });
  document.addEventListener('visibilitychange', () => {
    st.last = 0;
    if (document.hidden) { checkpoint(); updateVideos(0, false); }
  });

  // ───────── เริ่ม ─────────
  if (st.reduced) { st.flow = true; root.classList.add('flow'); readBtn?.setAttribute('aria-pressed', 'true'); }
  else if (root.dataset.wd) { root.classList.add('js'); delete root.dataset.wd; }
  chapters.forEach((c) => c.beats.forEach((b) => b.el.style.setProperty('--n', $$('.ln', b.el).length || 1)));
  const saved = progress.restore();
  if (saved?.flow && !st.flow) setFlow(true, true);
  measure();
  if (saved) {
    st.Ts = saved.T;
    // คนที่อ่านลงไปถึงแผ่นสรุปแล้ว กลับมาที่เดิม ไม่ใช่ฉากสุดท้าย
    requestAnimationFrame(() => {
      if (saved.flow === st.flow && Number.isFinite(saved.y) && saved.y > sheetTop()) scrollTo({ top: saved.y, behavior: 'auto' });
      else seek(saved.T, false);
      updateBeats();
    });
  } else if (location.hash && /^#ch\d+$/.test(location.hash)) requestAnimationFrame(() => goChapter(+location.hash.slice(3)));
  // สีตัวหนังสือของตอนแรกต้องถูกตั้งก่อนเผยหน้า ไม่งั้นจะกะพริบสีผิดหนึ่งเฟรม
  applyTone(scrollT());
  scene?.style.setProperty('--T', st.Ts.toFixed(4));
  root.classList.add('ready');
  entered = true;
  requestAnimationFrame(tick);
  if (document.fonts?.ready) document.fonts.ready.then(() => { measure(); });
  setTimeout(measure, 600); setTimeout(measure, 2000);

  return { seek: (T) => seek(T, false), goChapter, setFlow, state: st, chapters, get T() { return st.Ts; } };
}

// ใช้ตอนสคริปต์ของห้องพัง: หน้าไม่ค้างว่าง กลับเป็นหน้าอ่านธรรมดา
export function failSafe(e) { console.error(e); root.classList.remove('js'); root.classList.add('flow'); }
