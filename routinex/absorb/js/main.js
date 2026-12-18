// RoutineX · ห้อง A — runtime: native-scroll choreography, stage driver, small interactions.
// Contract: all copy lives in the DOM. This file only reveals it in sequence and drives the canvas.
import { createProgress } from './progress.js?v=short1';
import { createOpening } from './opening.js?v=tract4';
import { createStage, EXIT, SCENE_FROM } from './stage.js?v=tract4';
import { clamp, lerp, sstep } from './gl.js?v=smooth1';

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
const mqStack = matchMedia('(max-aspect-ratio: 1/1), (max-width: 820px)');
const mqTouch = matchMedia('(pointer: coarse)');
const compactView = () => mqStack.matches || mqTouch.matches || Math.min(innerWidth, innerHeight) < 520;

const canvas = $('#stage');
// Each chapter plays a span of stage time: data-t="from,to" (defaults to its own index → index + 1).
// A short chapter may fly through a long span; the stage only ever sees T, never the chapter number.
const chapters = $$('.chapter').map((el, i) => {
  const [a, b] = (el.dataset.t || '').split(',').map(Number);
  const t0 = Number.isFinite(a) ? a : i, t1 = Number.isFinite(b) ? b : t0 + 1;
  return {
    el, i, t0, t1, dormant: false, land: parseFloat(el.dataset.land),
    // data-until / data-from: story time by which a beat's text is gone, or from which it may appear.
    beats: $$('.beat', el).map((b) => ({ el: b, pos: b.dataset.pos === 'l' ? -1 : b.dataset.pos === 'r' ? 1 : 0, o: -1, until: parseFloat(b.dataset.until), from: parseFloat(b.dataset.from) })),
    top: 0, height: 0, travel: 1,
  };
});
const tOf = (c, p) => c.t0 + clamp(p) * (c.t1 - c.t0);
const chapterAt = (T) => { for (let i = chapters.length - 1; i > 0; i--) if (T >= chapters[i].t0) return chapters[i]; return chapters[0]; };

const st = {
  flow: false, reduced: mqReduce.matches, userFlow: false,
  vh: innerHeight, T: 0, Ts: 0, time: 0, last: 0, endY: Infinity, covered: false,
  lens: 0, lensV: [0, 0, 0], water: 0, waterV: 0,
  pointer: [0, 0], pointerT: [0, 0],
  stage: null, stageAttempted: false, tone: -1, layout: mqStack.matches ? 'stack' : 'side',
  dirty: true, sides: [], hidden: false, drawer: false,
};

const progress = createProgress();
let entered = false;
let checkpointTimer = 0;
function checkpoint() {
  if (entered && rzT === null) progress.save(scrollT(), st.flow, scrollY);
}

// ───────────────────────── layout / scroll ─────────────────────────
const viewportProbe = document.createElement('div');
viewportProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:100svh;';
document.body.append(viewportProbe);
// Only the text frame follows browser chrome. Story lengths and GPU surfaces stay fixed.
function fitReadingViewport() {
  const visual = window.visualViewport;
  if (visual && Math.abs(visual.scale - 1) > .02) return;
  const height = Math.floor(Math.min(st.viewportH || innerHeight, innerHeight, visual?.height || innerHeight));
  if (height === st.readHeight) return;
  st.readHeight = height;
  root.style.setProperty('--read-h', height + 'px');
}
window.visualViewport?.addEventListener('resize', fitReadingViewport, { passive: true });
let measuredWidth = innerWidth;
function measure(resetViewport = false) {
  // Stable viewport units keep chapter lengths unchanged as mobile browser bars move.
  if (!st.viewportH || resetViewport) st.viewportH = viewportProbe.offsetHeight || innerHeight;
  st.vh = st.viewportH;
  fitReadingViewport();
  measuredWidth = innerWidth;
  root.style.setProperty('--unit-vh', (st.vh / 100) + 'px');
  const sy = scrollY;
  st.layout = mqStack.matches ? 'stack' : 'side';
  const pinH = st.vh;
  document.documentElement.style.setProperty('--pinh', pinH + 'px');
  for (const c of chapters) {
    const r = c.el.getBoundingClientRect();
    c.top = r.top + sy; c.height = r.height;
    c.travel = Math.max(1, c.height - pinH);
  }
  // beat centres → stage "which side is the text on" curve
  st.sides = [];
  for (const c of chapters) {
    const n = c.beats.length;
    c.beats.forEach((b, j) => { st.sides.push([tOf(c, (j + 0.5) / n), b.pos]); });
  }
  // Past this scroll position the summary sheet fully covers the pinned scene.
  const lastC = chapters[chapters.length - 1];
  st.endY = lastC.top + lastC.travel;
  st.dirty = true;
}
function sideAt(T) {
  const s = st.sides;
  if (!s.length) return 0;
  if (T <= s[0][0]) return s[0][1];
  for (let i = 0; i < s.length - 1; i++) {
    if (T < s[i + 1][0]) {
      const u = (T - s[i][0]) / (s[i + 1][0] - s[i][0]);
      return lerp(s[i][1], s[i + 1][1], sstep(0.35, 0.65, u));
    }
  }
  return s[s.length - 1][1];
}

function scrollT() {
  const y = scrollY;
  if (st.flow) {
    // flow mode: T follows the chapter under the middle of the viewport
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

// per-beat opacity from scroll progress inside its chapter
function updateBeats(dt = 0.016) {
  const y = scrollY;
  let maxO = 0, curSide = 0;
  for (const c of chapters) {
    const dormant = !st.flow && (y + st.vh < c.top || y > c.top + c.height);
    if (dormant !== c.dormant) { c.dormant = dormant; c.el.classList.toggle('is-dormant', dormant); }
    if (dormant) continue;
    const p = st.flow ? 0.5 : clamp((y - c.top) / c.travel, -0.2, 1.2);
    const fadeP = clamp(0.42 * st.vh / c.travel, 0.03, 0.17);
    const n = c.beats.length;
    c.beats.forEach((b, j) => {
      const a = j / n, e = (j + 1) / n;
      let o = 1, ey = 0, bp = 0;
      if (!st.flow) {
        let vin = sstep(a - fadeP * 0.25, a + fadeP * 0.75, p);
        if (c.i === 0 && j === 0) vin = 1;
        const vout = (c.i === chapters.length - 1 && j === n - 1) ? 1 : 1 - sstep(e - fadeP * 0.75, e + fadeP * 0.25, p);
        o = Math.min(vin, vout);
        // the way out of the gut is left to the picture alone: no text over it
        if (b.until) o *= 1 - sstep(b.until - .1, b.until, st.Ts);
        if (b.from) o *= sstep(b.from, b.from + .12, st.Ts);
        ey = (1 - vin) * 34 - (1 - vout) * 34;
        bp = clamp((p - a) / (e - a));
        const es = c.i === 0 && j === 0 ? 1 : clamp((p - a + fadeP * 0.2) / (fadeP * 1.7));
        // a beat that is on screen always settles to fully revealed, even when scroll stopped early in its slot
        const tgt = o > 0.45 ? 1 : 0;
        b.ae = b.ae == null ? tgt : b.ae + (tgt - b.ae) * (1 - Math.exp(-dt * 5.5));
        if (Math.abs(tgt - b.ae) < 0.003) b.ae = tgt;
        const enter = st.reduced ? 1 : Math.max(es, b.ae);
        if (Math.abs(o - b.o) > 0.002 || b.bp !== bp || Math.abs(enter - (b.en ?? -1)) > 0.002) {
          b.en = enter;
          b.el.style.setProperty('--o', o.toFixed(3));
          b.el.style.setProperty('--y', ey.toFixed(1));
          b.el.style.setProperty('--e', enter.toFixed(3));
          b.el.style.setProperty('--bp', bp.toFixed(3));
          b.el.style.setProperty('--vis', o > 0.004 ? 'visible' : 'hidden');
          b.el.style.setProperty('--beat-display', o > 0.004 ? 'flex' : 'none');
          b.el.classList.toggle('on', o > 0.55);
          b.o = o; b.bp = bp;
          const tr = $('.tract', b.el);
          if (tr) tr.style.setProperty('--tp', sstep(0.12, 0.85, bp).toFixed(3));
        }
      }
      if (o > maxO) { maxO = o; }
    });
  }
  st.textPresence = maxO;
}

// ───────────────────────── tone & veil ─────────────────────────
const veilEl = $('.veil'), progEl = $('.rail__bar') || root;
const INK = [27, 23, 20], CREAM = [247, 238, 226], PAPER = [246, 239, 228], PLUM = [26, 15, 20];
function applyTone(lum, side) {
  if (st.flow) { const f = INK.join(' '), b = PAPER.join(' '); if (st.fg !== f) { root.style.setProperty('--fg-rgb', f); root.style.setProperty('--bg-rgb', b); st.fg = f; root.classList.remove('dark'); st.vaS = '0'; veilEl.style.setProperty('--va', '0'); } return; }
  const k = sstep(0.34, 0.5, lum); // 0 = dark scene, 1 = light
  const mix = (a, b) => a.map((v, i) => Math.round(lerp(v, b[i], k))).join(' ');
  const fg = mix(CREAM, INK), bg = mix(PLUM, PAPER);
  if (fg !== st.fg) { root.style.setProperty('--fg-rgb', fg); root.style.setProperty('--bg-rgb', bg); st.fg = fg; }
  root.classList.toggle('dark', k < 0.5);
  const stack = st.layout === 'stack';
  const pres = st.flow ? 0.5 : (st.textPresence || 0);
  const dk = k < 0.5;
  const va = stack ? (dk ? 0.78 : 0.62) * pres : ((dk ? 0.86 : 0.55) * Math.abs(side) + 0.04) * pres;
  // set on the veil itself, not on <html>: a variable changed at the root makes the browser
  // re-style the whole page on every frame
  const vaS = va.toFixed(3), vang = stack ? '0deg' : side < 0 ? '90deg' : '270deg';
  if (vaS !== st.vaS) { st.vaS = vaS; veilEl.style.setProperty('--va', vaS); }
  if (vang !== st.vang) { st.vang = vang; veilEl.style.setProperty('--vang', vang); }
  const meta = $('meta[name=theme-color]');
  if (meta && st.metaK !== Math.round(k)) { st.metaK = Math.round(k); meta.content = k > 0.5 ? '#f5efe6' : '#1a0f14'; }
}

// Begin with the food scene; a poster covers loading without blocking scrolling.
const opening = createOpening({ video: $('#mealVideo'), layer: $('#mealFilm'), isReading: () => st.flow || st.reduced });

// Glass film. It lives behind the canvas and is seen through the tunnel mouth, already playing,
// so coming out of the gut is one continuous move: the opening grows until the film fills the screen.
const film = $('#film'), vid = $('#filmVideo'), replayBtn = $('#filmReplay');
// Film and canvas can have different CSS heights on mobile. Observe their display
// boxes without resizing the GPU or changing the story's stable scroll distances.
const filmGeometry = { scene: [canvas.clientWidth, canvas.clientHeight], video: [vid.clientWidth, vid.clientHeight] };
const filmObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    filmGeometry[entry.target === canvas ? 'scene' : 'video'] = [entry.contentRect.width, entry.contentRect.height];
  }
});
filmObserver.observe(canvas); if (vid) filmObserver.observe(vid);
// load: fetch early so the first frame is decoded before the mouth is in sight · show: the film is on
// screen from here and always moving · far: while the opening is still small the film keeps to its
// first seconds, so most of it is still to come at the exit · commit: no loop or rewind after this.
const FILM = { load: 4.5, unload: 4.0, show: EXIT.see - .08, far: 5.9, commit: 5.98, loop: 2.6, depth: 30 };
const HEVC = 'video/mp4; codecs="hvc1.2.4.L120.B0"';
const filmS = { started: false, failed: false, blocked: false, playing: false, done: false, live: false, alt: false };
function tryPlay() {
  if (filmS.failed) return;
  const pr = vid.play();
  if (pr) pr.then(() => { filmS.blocked = false; }).catch((e) => { if (e?.name === 'NotAllowedError') filmS.blocked = true; });
}
function loadFilm() {
  if (filmS.started || !vid || st.flow || st.reduced) return;
  filmS.started = true; filmS.alt = !vid.canPlayType(HEVC);
  // modest phones and data-saver get a 720p copy: a third of the bytes and far less to decode
  const net = navigator.connection;
  const lite = compactView() && (navigator.deviceMemory <= 4 || net?.saveData || /2g|3g/.test(net?.effectiveType || ''));
  vid.src = lite ? 'assets/ritual-720.mp4' : filmS.alt ? 'assets/ritual-h264.mp4' : 'assets/ritual.mp4'; vid.preload = 'auto'; vid.load();
}
function rewind() { filmS.done = false; if (vid.currentTime > 0) { try { vid.currentTime = 0; } catch (e) {} } }
function releaseFilm() {
  if (!vid || !filmS.started) return;
  filmS.started = false; filmS.playing = false; filmS.done = false; filmS.live = false;
  vid.pause(); vid.removeAttribute('src'); vid.load();
}
function updateFilm(T) {
  if (!film) return;
  const active = !st.flow && !st.reduced;
  // Without WebGL there is no tunnel to look through: the film simply appears where the glass scene starts.
  const show = active && T > (st.stage ? FILM.show : EXIT.out - .1);
  if (show !== filmS.shown) { filmS.shown = show; film.style.setProperty('--fv', show ? 'visible' : 'hidden'); }
  if (active && T > FILM.load && !st.hidden) loadFilm();
  if (!active || T < FILM.unload) releaseFilm();

  // Where the film sits: the glass stays in the mouth while it is ahead, grows as it comes closer,
  // fills the screen as the camera comes out, then eases back to its resting frame.
  const [sw, sh] = filmGeometry.scene, [bw, bh] = filmGeometry.video;
  const stack = st.layout === 'stack';
  const fx = stack ? .6 : .62, fy = .52, oy = stack ? 0 : fy;       // focal point and scale origin, in film-box units
  const burst = stack ? Math.max(1.2, sh / Math.max(bh, 1) * 1.02) : 1.24;
  const portal = show ? st.portal : null;
  let scale = 1, dx = 0, dy = 0;
  if (portal && bw > 0 && bh > 0) {
    const px = portal[0] * sw, py = portal[1] * sh, r = portal[2] * sh, dist = portal[3];
    // far away the glass is small in the opening; never smaller than the opening itself
    const cover = Math.max(Math.min(r, px) / (fx * bw), Math.min(r, sw - px) / ((1 - fx) * bw), Math.min(r, py) / (fy * bh));
    // the last stretch is fast: ease the growth over story time so the film swells instead of popping
    const swell = burst * lerp(.5, 1, sstep(5.86, 6.07, T));
    scale = Math.min(burst, Math.max(burst * FILM.depth / (dist + FILM.depth), cover * 1.08, swell));
    const lock = sstep(2.5, 11, dist);
    dx = (px - fx * bw) * lock;
    dy = (py - (oy + (fy - oy) * scale) * bh) * lock;
  } else if (show) {
    scale = lerp(burst, 1, sstep(EXIT.out, EXIT.settled, T));
  }
  const pose = dx.toFixed(1) + '|' + dy.toFixed(1) + '|' + scale.toFixed(4);
  if (pose !== filmS.pose) {
    filmS.pose = pose;
    film.style.setProperty('--film-dx', dx.toFixed(1) + 'px');
    film.style.setProperty('--film-dy', dy.toFixed(1) + 'px');
    film.style.setProperty('--fs', scale.toFixed(4));
  }

  // Playback: one continuous run. Start once the opening is clearly in sight and keep going through
  // the exit; rewind only while the mouth is still out of sight, where nobody sees it.
  const live = show && !st.hidden && !st.covered;
  if (live && filmS.done && T < FILM.far) rewind();
  filmS.live = live;
  if (filmS.started && !filmS.failed) {
    if (live) { if (vid.paused && !filmS.done && !filmS.blocked) tryPlay(); }
    else { if (!vid.paused) vid.pause(); if (T < FILM.show) rewind(); }
  }
  if (replayBtn) {
    replayBtn.hidden = filmS.failed || !(live && T > EXIT.settled - .1 && (filmS.done || filmS.blocked));
    replayBtn.textContent = filmS.blocked && !filmS.done ? 'เล่นภาพ' : 'เล่นภาพอีกครั้ง';
  }
}
if (vid) {
  vid.addEventListener('playing', () => { filmS.playing = true; filmS.blocked = false; if (replayBtn) replayBtn.hidden = true; });
  vid.addEventListener('pause', () => { filmS.playing = false; });
  vid.addEventListener('ended', () => {
    filmS.playing = false;
    // Still inside the tunnel with the film far ahead: let it run again rather than wait on its last frame.
    if (filmS.live && st.Ts < FILM.commit) { rewind(); tryPlay(); } else filmS.done = true;
  });
  vid.addEventListener('timeupdate', () => { if (filmS.live && st.Ts < FILM.far && vid.currentTime > FILM.loop) rewind(); });
  vid.addEventListener('canplay', () => { if (filmS.live && !filmS.done && vid.paused) tryPlay(); });
  // If this browser cannot decode the first file, try the H.264 copy once. After that the poster
  // (the film's own first frame) stays in the scene and only playback stops.
  vid.addEventListener('error', () => {
    if (!filmS.started) return;
    if (!filmS.alt) { filmS.alt = true; vid.src = 'assets/ritual-h264.mp4'; vid.load(); return; }
    filmS.failed = true; filmS.playing = false; if (replayBtn) replayBtn.hidden = true;
  });
  // Autoplay refused (for example Low Power Mode): the next touch anywhere starts the film.
  for (const type of ['pointerdown', 'touchend', 'click']) addEventListener(type, () => { if (filmS.blocked && filmS.live && !filmS.done) tryPlay(); }, { passive: true });
}
replayBtn?.addEventListener('click', () => { filmS.blocked = false; rewind(); loadFilm(); tryPlay(); });

// ───────────────────────── stage loop ─────────────────────────
function initStage() {
  const stage = createStage(canvas);
  if (!stage) { root.classList.add('no-gl'); return null; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); const ref = scrollT(), off = sheetOff(); root.classList.add('no-gl'); st.stage = null; setFlow(true, true); requestAnimationFrame(() => keepPlace(ref, off)); });
  return stage;
}
function ensureStage() {
  if (st.stageAttempted || st.flow || st.reduced) return;
  st.stageAttempted = true; st.stage = initStage();
  if (!st.stage) return;
  const small = compactView();
  st.stage.S.dprCap = small ? 1 : 2;
  st.stage.S.qMax = small ? 0.66 : 1; st.stage.S.q = small ? 0.55 : 1;
  resizeStage();
  // Built ahead of time, while the opening film still covers the canvas: every scene gets drawn
  // once out of sight, so no shader is used for the first time in the middle of a scroll.
  warm.list = st.Ts < WARM_UNTIL ? [1.3, 1.95, 2.2, 2.5, 2.9, 3.4, 4.35, 5.35, 5.6, 5.95, 6.05] : null;
}
function dropStage() { root.classList.add('no-gl'); st.stage = null; }

// ── warm-up and a first speed check, both hidden under the opening film ──
const WARM_UNTIL = SCENE_FROM - 0.1;
const warm = { list: null, sync: null, t0: 0, ticks: 0, step: 0, base: 0, done: false };
const PROBE = 12;
const warmArgs = (T) => ({ T, time: 3, sideAt, layout: st.layout, lens: st.lensV, pointer: [0, 0] });
function warmStage() {
  const stage = st.stage;
  if (!stage || warm.done) return;
  if (!stage.status.ready) { if (!stage.poll() && stage.status.failed) dropStage(); return; }
  const gl = stage.gl;
  if (!warm.list || st.Ts >= WARM_UNTIL) { if (warm.sync) gl.deleteSync(warm.sync); warm.sync = null; warm.done = true; return; }
  if (warm.list.length) { stage.frame(warmArgs(warm.list.shift())); return; }
  // Timing without ever making the page wait: the GPU raises a flag when it has finished what it was
  // given. step 0 lets it finish the warm-up frames, step 1 times an empty hand-off (the browser's own
  // delay), step 2 times a few frames of the heaviest scene. The difference is the cost of a frame.
  const fence = () => { warm.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); warm.t0 = performance.now(); warm.ticks = 0; };
  if (!warm.sync) { fence(); return; }
  const r = gl.clientWaitSync(warm.sync, 0, 0);
  if (r === gl.TIMEOUT_EXPIRED && ++warm.ticks < 240) return;
  const took = performance.now() - warm.t0;
  gl.deleteSync(warm.sync); warm.sync = null;
  if (r !== gl.ALREADY_SIGNALED && r !== gl.CONDITION_SATISFIED) { warm.done = true; return; }
  if (warm.step === 0) { warm.step = 1; fence(); return; }
  if (warm.step === 1) {
    warm.step = 2; warm.base = took;
    for (let i = 0; i < PROBE; i++) stage.frame(warmArgs(i % 2 ? 3.6 : 2.1));   // the two heaviest scenes
    fence(); return;
  }
  warm.done = true;
  fitQuality(Math.max(0, took - warm.base) / PROBE);
}
// Keep the GPU's work per frame inside what the frame rate allows by drawing fewer pixels.
// The scene is soft tissue and blur, so a lower drawing size costs little to the eye.
function fitQuality(ms) {
  const S = st.stage.S, small = compactView();
  const budget = small ? 20 : 8;                   // 30 fps on phones, 60 on desktop, with headroom
  st.gpuMs = ms;
  // a graphics chip this slow also struggles with blur-behind and grain: swap them for plain fills
  if (ms > 6) root.classList.add('lite');
  if (ms <= budget) return;
  const cur = Math.min(devicePixelRatio || 1, S.dprCap);
  S.dprCap = Math.max(small ? 0.6 : 1, cur * Math.max(0.5, Math.sqrt(budget / ms)));
  S.q = Math.max(0.32, S.q - 0.16);
  resizeStage();
}
function resizeStage() {
  if (!st.stage) return;
  const cap = st.stage.S.dprCap;
  const dpr = Math.min(devicePixelRatio || 1, cap);
  st.stage.resize(innerWidth, st.vh, dpr);
  st.dirty = true;
}

let acc = 0, accN = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (document.hidden) { st.hidden = true; st.last = now; return; }
  st.hidden = false;
  const target = scrollT();
  const inOpening = target < SCENE_FROM;
  const frameBudget = compactView() && target >= SCENE_FROM ? 1000 / 30 : 1000 / 60;
  if (st.last && now - st.last < frameBudget - 1) return;
  const dt = Math.min(0.1, (now - (st.last || now)) / 1000); st.last = now;
  const rate = st.reduced ? 3 : 7.5;
  const diff = target - st.Ts;
  const moving = Math.abs(diff) > 0.0004;
  // A fast swipe across chapters should not decode every scene skipped on the way.
  st.Ts = inOpening || Math.abs(diff) > 1.25 ? target : moving ? st.Ts + diff * (1 - Math.exp(-dt * rate)) : target;
  // Water selection belongs only to the later mixing scene.
  const wd = st.water - st.waterV; if (Math.abs(wd) > 0.002) { st.waterV += wd * (1 - Math.exp(-dt * 5)); root.style.setProperty('--wash', st.waterV.toFixed(3)); film?.classList.toggle('washed', st.waterV > 0.004); }
  const pd = [st.pointerT[0] - st.pointer[0], st.pointerT[1] - st.pointer[1]];
  if (Math.abs(pd[0]) + Math.abs(pd[1]) > 0.001) { st.pointer[0] += pd[0] * (1 - Math.exp(-dt * 3)); st.pointer[1] += pd[1] * (1 - Math.exp(-dt * 3)); st.dirty = true; }

  updateBeats(dt);
  opening.update(st.Ts, !!st.stage?.status.ready, dt);
  // The summary sheet now hides the scene: stop drawing and decoding behind it.
  const covered = !st.flow && scrollY >= st.endY - 1;
  if (covered !== st.covered) {
    st.covered = covered; root.classList.toggle('on-sheet', covered); st.dirty = true;
    if (covered) { root.classList.remove('dark'); filmS.live = false; vid?.pause(); const meta = $('meta[name=theme-color]'); if (meta) { meta.content = '#f5efe6'; st.metaK = 1; } }
  }
  if (covered) { updateRail(st.Ts); return; }
  const idle = !st.reduced && !st.flow;
  if (idle) st.time += dt;
  if (!st.flow && chapters.some((c) => c.beats.some((b) => b.ae != null && b.ae !== (b.o > 0.45 ? 1 : 0)))) st.dirty = true;
  if (st.flow) { applyTone(1, 0); updateFilm(st.Ts); updateRail(st.Ts); return; }
  // The opaque opening film does not need a second renderer running behind it.
  if (st.Ts < SCENE_FROM) { warmStage(); applyTone(1, sideAt(st.Ts)); updateFilm(st.Ts); updateRail(st.Ts); return; }
  ensureStage();
  if (st.stage && !st.stage.status.ready && !st.stage.poll() && st.stage.status.failed) dropStage();
  if (!st.stage || !st.stage.status.ready) { updateFilm(st.Ts); updateRail(st.Ts); return; }
  warm.done = true;
  if (!(idle || moving || st.dirty || st.pointer[0] || st.pointer[1])) return;
  st.dirty = false;

  const time = st.reduced || st.flow ? st.Ts * 5 : st.time;
  if (st.resizeNext) { st.resizeNext = false; resizeStage(); }
  const out = st.stage.frame({ T: st.Ts, time, sideAt, layout: st.layout, lens: st.lensV, pointer: st.pointer });
  st.portal = out.portal;
  applyTone(out.tone, sideAt(st.Ts));
  updateFilm(st.Ts);
  updateRail(st.Ts);

  // quality governor: a ladder that only goes down, so quality never flickers back and forth.
  // 1 plain fills instead of blur · 2 fewer particles and fewer pixels (phones may go below screen size)
  if (idle) {
    acc += dt; accN++;
    if (accN >= 30) {
      const ms = acc / accN * 1000, small = compactView();
      acc = 0; accN = 0;
      const S = st.stage.S;
      if (ms > (small ? 44 : 21)) {
        const hadLite = root.classList.contains('lite'); root.classList.add('lite');
        S.q = Math.max(0.32, S.q - 0.16);
        const floor = small ? 0.6 : 1, cur = Math.min(devicePixelRatio || 1, S.dprCap);
        // the new size is applied at the start of the next frame, right before it is drawn:
        // resizing clears the canvas, and doing it here would show one empty frame
        if ((hadLite || small) && cur > floor + 0.01) { S.dprCap = Math.max(floor, cur * 0.8); st.resizeNext = true; }
      } else if (ms < 13 && S.q < S.qMax) S.q = Math.min(S.qMax, S.q + 0.08);
    }
  }
}

// ───────────────────────── rail / navigation ─────────────────────────
const railLinks = $$('#rail a');
let railI = -1;
function updateRail(T) {
  const i = st.covered ? chapters.length : chapterAt(T + 0.001).i;
  if (i !== railI) {
    railI = i;
    railLinks.forEach((a, j) => a.setAttribute('aria-current', j === i ? 'true' : 'false'));
  }
  const y0 = chapters[0].top, span = st.endY - y0;
  const prog = (Number.isFinite(span) && span > 0 ? clamp((scrollY - y0) / span) : 0).toFixed(3);
  if (prog !== st.prog) { st.prog = prog; progEl.style.setProperty('--prog', prog); }
}
function seek(T, smoothScroll = true) {
  const c = chapterAt(T);
  const p = clamp((T - c.t0) / Math.max(c.t1 - c.t0, 1e-4));
  const y = st.flow ? Math.max(0, c.top + p * c.height - st.vh * 0.55) : c.top + p * c.travel;
  scrollTo({ top: y, behavior: smoothScroll && !st.reduced ? 'smooth' : 'auto' });
}

// Below the story the reader is on the summary sheet, where T no longer moves: keep their place by offset instead.
const sheetEl = $('#more');
const sheetTop = () => sheetEl.getBoundingClientRect().top + scrollY;
const sheetOff = () => { const o = scrollY - sheetTop(); return o > 0 ? o : null; };
const keepPlace = (T, off) => { if (off != null) scrollTo({ top: sheetTop() + off, behavior: 'auto' }); else seek(T, false); };
function goChapter(i) {
  const c = chapters[i]; if (!c) return;
  const fadeP = clamp(0.42 * st.vh / c.travel, 0.03, 0.17);
  const off = i === 0 ? 0 : Math.min(fadeP * 1.25, 0.5 / c.beats.length);
  seek(Number.isFinite(c.land) ? c.land : tOf(c, off));
  history.replaceState(history.state, '', '#ch' + i);
}
$$('a[href^="#ch"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const m = /^#ch(\d+)$/.exec(a.getAttribute('href'));
    if (!m) return;
    e.preventDefault(); goChapter(+m[1]);
  });
});
// "#more" (rail, skip link) scrolls to the sheet without a new history entry, so the saved place still belongs to this entry.
$$('a[href="#more"]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  scrollTo({ top: sheetTop(), behavior: st.reduced ? 'auto' : 'smooth' });
  if (a.classList.contains('skip')) { sheetEl.tabIndex = -1; sheetEl.focus({ preventScroll: true }); }
}));

// keep keyboard focus inside a visible beat
chapters.forEach((c) => c.beats.forEach((b, j) => {
  b.el.addEventListener('focusin', () => {
    if (st.flow) return;
    if ((parseFloat(b.el.style.getPropertyValue('--o')) || 0) < 0.4) {
      const n = c.beats.length;
      scrollTo({ top: c.top + ((j + 0.5) / n) * c.travel, behavior: 'auto' });
    }
  });
}));

// ───────────────────────── interactions ─────────────────────────
function radioGroup(container, onPick) {
  const btns = $$('[role=radio]', container);
  btns.forEach((b, i) => {
    b.addEventListener('click', () => pick(i));
    b.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const n = btns.length, j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      btns[j].focus(); pick(j);
    });
  });
  function pick(i) { btns.forEach((b, j) => { b.setAttribute('aria-checked', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; }); onPick(i, btns[i]); }
  btns.forEach((b, j) => { b.tabIndex = b.getAttribute('aria-checked') === 'true' || (j === 0 && !btns.some((x) => x.getAttribute('aria-checked') === 'true')) ? 0 : -1; });
}

const waterGroup = $('.water');
if (waterGroup) {
  radioGroup(waterGroup, (i) => {
    st.water = i;
    $('#waterOut').textContent = i ? 'ชงกับน้ำ 250–300 มล. รสอ่อนลง' : 'ชงกับน้ำ 150 มล. • ชอบรสอ่อนลง ใช้น้ำ 250–300 มล.';
  });
}
$$('#qa .qa__i button').forEach((b) => b.addEventListener('click', () => {
  const p = b.nextElementSibling, open = b.getAttribute('aria-expanded') === 'true';
  $$('#qa .qa__i button').forEach((o) => { if (o !== b) { o.setAttribute('aria-expanded', 'false'); o.nextElementSibling.hidden = true; } });
  b.setAttribute('aria-expanded', open ? 'false' : 'true'); p.hidden = open;
}));

// sources drawer — non-modal, does not touch scroll position
const drawer = $('#sources');
let lastFocus = null;
function openDrawer(from) {
  lastFocus = from || document.activeElement; if (lastFocus?.closest?.('dialog.rx-dd')) lastFocus = window.RoomUI?.opener || lastFocus; drawer.hidden = false; st.drawer = true;
  $('#srcOpen').setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => $('#srcClose').focus({ preventScroll: true }));
}
function closeDrawer() {
  drawer.hidden = true; st.drawer = false; $('#srcOpen').setAttribute('aria-expanded', 'false');
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
$('#srcOpen').addEventListener('click', (e) => (drawer.hidden ? openDrawer(e.currentTarget) : closeDrawer()));
$('#srcOpen2')?.addEventListener('click', (e) => openDrawer(e.currentTarget));
$$('button[data-src]').forEach((b) => b.addEventListener('click', (e) => openDrawer(e.currentTarget)));
$('#srcClose').addEventListener('click', closeDrawer);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.drawer) closeDrawer(); });

// reading mode
const readBtn = $('#readToggle');
function setFlow(on, fromUser) {
  st.flow = on; if (fromUser) st.userFlow = on;
  root.classList.toggle('flow', on);
  readBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  requestAnimationFrame(() => { measure(); st.dirty = true; });
}
readBtn.addEventListener('click', () => {
  const ref = scrollT(), off = sheetOff();
  setFlow(!st.flow, true);
  requestAnimationFrame(() => requestAnimationFrame(() => keepPlace(ref, off)));
});

addEventListener('pointermove', (e) => {
  if (st.reduced || e.pointerType === 'touch') return;
  st.pointerT = [(e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2];
}, { passive: true });
addEventListener('scroll', () => {
  st.dirty = true;
  if (!checkpointTimer) checkpointTimer = setTimeout(() => { checkpointTimer = 0; checkpoint(); }, 200);
}, { passive: true });
addEventListener('pagehide', checkpoint);
let rz = 0;
let rzT = null, rzOff = null;
addEventListener('resize', () => {
  fitReadingViewport();
  // Height-only events on phones are usually browser chrome, not a new layout.
  // Do not realloc the WebGL surface or scrollTo during an active swipe.
  if (compactView() && Math.abs(innerWidth - measuredWidth) < 4) return;
  if (rzT == null) { rzT = scrollT(); rzOff = sheetOff(); }
  cancelAnimationFrame(rz);
  rz = requestAnimationFrame(() => {
    measuredWidth = innerWidth; measure(true); st.resizeNext = true; st.dirty = true;
    if (rzOff != null || !st.flow) keepPlace(rzT, rzOff);
    rzT = null; rzOff = null;
  });
});
mqReduce.addEventListener?.('change', () => { st.reduced = mqReduce.matches; if (st.reduced) setFlow(true); });
document.addEventListener('visibilitychange', () => {
  st.last = 0;
  if (document.hidden) { checkpoint(); filmS.live = false; vid?.pause(); }
});

// ───────────────────────── boot ─────────────────────────
function boot() {
  if (st.reduced) { st.flow = true; root.classList.add('flow'); readBtn.setAttribute('aria-pressed', 'true'); }
  else if (root.dataset.wd) { root.classList.add('js'); delete root.dataset.wd; }
  chapters.forEach((c) => c.beats.forEach((b) => b.el.style.setProperty('--n', $$('.ln', b.el).length || 1)));
  const saved = progress.restore();
  if (saved?.flow && !st.flow) setFlow(true, true);
  measure();
  if (saved) {
    entered = true; st.Ts = saved.T;
    // A reader who was already down on the summary sheet returns to that spot, not to the last scene.
    requestAnimationFrame(() => {
      if (saved.flow === st.flow && Number.isFinite(saved.y) && saved.y > sheetTop()) scrollTo({ top: saved.y, behavior: 'auto' });
      else seek(saved.T, false);
      updateBeats();
    });
  }
  if (!saved && location.hash && /^#ch\d+$/.test(location.hash)) requestAnimationFrame(() => goChapter(+location.hash.slice(3)));
  root.classList.add('ready');
  entered = true;
  requestAnimationFrame(tick);
  // Get the stage ready in a quiet moment after load, not at the moment the reader scrolls into it.
  const quiet = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 3000 }) : (f) => setTimeout(f, 1200);
  quiet(() => { if (st.Ts < WARM_UNTIL) ensureStage(); });
  if (document.fonts?.ready) document.fonts.ready.then(() => { measure(); });
  // late layout shifts (images) – re-measure a couple of times
  setTimeout(measure, 600); setTimeout(measure, 2000);
}
window.absorb = { seek: (T) => seek(T, false), get T() { return st.Ts; }, state: st, opening: opening.state, film: filmS };
try { boot(); } catch (e) { console.error(e); root.classList.remove('js'); root.classList.add('flow'); }
