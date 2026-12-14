/**
 * บ้าน myClover — scroll-driven 3D house tour (runtime).
 * The DOM sections are the real content: every interactive object in the house is a
 * `[data-item]` link in index.html, which owns its label, description and URL. This module
 * moves the camera per section, opens the dollhouse, lets people pick objects up, plays the
 * house music, and runs the four-clover quest. No telemetry, no network calls beyond the page's
 * own files.
 */
import * as THREE from './vendor/three.module.min.js';
import {RoomEnvironment} from './vendor/RoomEnvironment.js';
import Lenis from './vendor/lenis.mjs';
import {createGovernor, updateGovernor, pixelRatio} from './quality.js';
import {makeTextures, FONT} from './textures.js';
import {buildHouse, H, F2, CLOVER_ROOMS, HERO_CLOVER} from './house.js?v=leaves1';
import {initGuide} from './guide.js';
import {initOfficePortfolio} from './portfolio.js?v=20261109-caio';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const webDeskTrigger = $('#web-desk-trigger');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2; // quint in-out: long rest, confident glide
const lerp = (a, b, t) => a + (b - a) * t;
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = reduceQuery.matches;
reduceQuery.addEventListener?.('change', e => { reduced = e.matches; document.body.classList.toggle('reduced', reduced); });
document.body.classList.toggle('reduced', reduced);
document.documentElement.classList.add('js-ready'); // the inline boot guard in index.html stops waiting
// If this module was only slow, the guard has already declared the house lost. Take that back: slow is not broken.
document.documentElement.classList.remove('static'); document.body.classList.remove('no-webgl');
// the loading intro (intro.js) puts up one storey per stage; before each heavy step the page gets one frame to show it
const intro = n => { try { window.__intro?.(n); } catch {} };
const paint = () => document.hidden ? Promise.resolve() : new Promise(r => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 80); });
intro(1);

/* ---------- smooth scrolling (mouse and trackpad; touch keeps the phone's own scroll) ---------- */
let lenis = null;
if (!reduced && matchMedia('(pointer: fine)').matches) {
  try { lenis = new Lenis({lerp: 0.075, wheelMultiplier: 0.85, anchors: {duration: 1.8}, autoRaf: true}); } catch { lenis = null; }
}

/* ---------- clover quest (per-viewer convenience only) ---------- */
const STORE_KEY = 'mc:tour:clovers:v1';
const found = new Set();
try { for (const id of JSON.parse(store.get(STORE_KEY, '[]'))) if (CLOVER_ROOMS.includes(id)) found.add(id); } catch {}
const LUCKY = [
  'ใบที่สี่ของโคลเวอร์คือ “โชค” อีกสามใบคือความหวัง ความเชื่อ และความรัก วันนี้คุณถือครบทั้งสี่',
  'คนที่หาโคลเวอร์เจอ คือคนที่ยอมมองให้ช้าลงอีกนิด และนั่นคือพรสวรรค์',
  'โชคดีมักมาในรูปบทสนทนาเล็ก ๆ ลองทักเรามาสักประโยค',
  'สิ่งที่คุณอยากเรียน อาจเป็นสิ่งที่เรากำลังอยากสอนพอดี',
  'บ้านหลังนี้ตั้งใจทำไว้รอใครสักคน วันนี้คนนั้นคือคุณ',
  'เรื่องดี ๆ ครั้งต่อไปของคุณ อาจเริ่มจากการกดปุ่มเล็ก ๆ ปุ่มเดียว',
  'คุณไม่ได้มาถึงที่นี่โดยบังเอิญ ความอยากรู้พาคุณมา',
];
// Four clovers earn a prize: the classroom computer that is unlike the other three. Anyone can open it, and it
// looks the same to everyone. A finished hunt adds one line to the lucky card saying where the prize is, and
// a button that walks there from anywhere in the house; opening the computer is still the visitor's own step.
const PRIZE = 'dungeon';
const allFound = () => found.size === CLOVER_ROOMS.length;
function goToPrize() {
  const room = itemLink(PRIZE)?.closest('section'); if (!room) return;
  const top = room.offsetTop + room.offsetHeight / 2 - innerHeight / 2; // where the camera rests on that room
  if (lenis) lenis.scrollTo(top, {duration: 1.8}); else scrollTo({top, behavior: reduced ? 'auto' : 'smooth'});
  scene3d.glow?.(PRIZE, true); setTimeout(() => scene3d.glow?.(PRIZE, false), 9000);
  setTimeout(() => showTip('แตะคอมเครื่องที่ไม่เหมือนใคร 🎁', innerWidth / 2, 90, 5000), reduced ? 0 : 1900);
}
let lastLucky = -1;
const drawLucky = () => { let i; do { i = Math.floor(Math.random() * LUCKY.length); } while (i === lastLucky); lastLucky = i; return LUCKY[i]; };
function openLucky() {
  const dlg = $('#lucky'), all = allFound();
  dlg.classList.toggle('golden', all); // golden: the way to the prize takes the place of the link (tour.css)
  $('#lucky-kicker').textContent = all ? 'ครบ 4 ใบแล้ว 🍀' : `เจอแล้ว ${found.size}/4 ใบ`;
  $('#lucky-title').textContent = all ? 'คุณได้รางวัล' : 'วันนี้คุณโชคดี';
  $('#lucky-message').textContent = drawLucky(); // always a line to keep; "สุ่มอีกใบ" draws another
  for (const part of [$('#lucky-prize'), $('#lucky-go')]) if (part) part.style.display = all ? '' : 'none'; // inline, so no cached stylesheet can show them early
  $('#lucky-close').textContent = 'เก็บไว้ในใจ';
  if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
}
$('#open-lucky')?.addEventListener('click', openLucky);
$('#lucky-go')?.addEventListener('click', goToPrize);
$('#lucky-again')?.addEventListener('click', () => { $('#lucky-message').textContent = drawLucky(); });
const roomName = id => ({living: 'ห้องนั่งเล่น', kitchen: 'ห้องครัว', classroom: 'ห้องเรียน', office: 'ห้องทำงาน'})[id] || 'บ้าน';

function renderCount(pop) {
  const btn = $('#clover-count'); if (!btn) return;
  $$('.leaves g', btn).forEach((leaf, i) => leaf.classList.toggle('on', i < found.size));
  $('.count-text', btn).textContent = `${found.size}/4`;
  btn.setAttribute('aria-label', `โคลเวอร์ที่เก็บได้ ${found.size} จาก 4 ใบ`);
  btn.classList.toggle('complete', allFound());
  if (pop) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  for (const b of $$('[data-find]')) if (found.has(b.dataset.find)) { b.classList.add('found'); b.textContent = '🍀 เก็บใบนี้แล้ว'; }
}
$('#clover-count')?.addEventListener('click', () => {
  if (allFound()) return openLucky();
  const next = CLOVER_ROOMS.find(r => !found.has(r));
  showTip(`เหลืออีก ${4 - found.size} ใบ ลองดูใน${roomName(next)}`, innerWidth / 2, 90, 2600);
});

let tipTimer = 0, tipHoldUntil = 0;
function showTip(text, x, y, ms = 0) {
  const tip = $('#tip'); if (!tip) return;
  tip.textContent = text; tip.hidden = false;
  tip.style.left = `${clamp(x, 90, innerWidth - 90)}px`; tip.style.top = `${Math.max(y, 60)}px`;
  clearTimeout(tipTimer); tipHoldUntil = ms ? performance.now() + ms : 0;
  if (ms) tipTimer = setTimeout(hideTip, ms);
}
function hideTip() { const tip = $('#tip'); if (tip) tip.hidden = true; }

const scene3d = {collect: null, hint: null, pick: null, drop: null, glow: null, visit: null}; // filled once WebGL is up
function collect(id, fromScene) {
  if (!CLOVER_ROOMS.includes(id) || found.has(id)) return;
  found.add(id); store.set(STORE_KEY, JSON.stringify([...found])); renderCount(true);
  if (!fromScene) scene3d.collect?.(id);
  if (allFound()) setTimeout(openLucky, reduced ? 0 : 900);
}
for (const b of $$('[data-find]')) b.addEventListener('click', () => { // accessible path: hint first, then collect
  const id = b.dataset.find; if (found.has(id)) return;
  if (b.dataset.armed) return collect(id, false);
  b.dataset.armed = '1'; b.textContent = `💡 ${b.dataset.hint} (กดอีกครั้งเพื่อเก็บ)`;
  scene3d.hint?.(id);
});
renderCount(false);

/* ---------- house music: the myClover instrumental, only when someone asks for it ---------- */
const song = $('#song'), musicBtn = $('#music');
let musicOn = false;
function paintMusic(on) {
  musicOn = on; if (!musicBtn) return;
  musicBtn.classList.toggle('playing', on); musicBtn.setAttribute('aria-pressed', String(on));
  $('.music-state', musicBtn).textContent = on ? 'กำลังเล่น · แตะเพื่อหยุด' : 'เปิดเพลงประจำบ้าน';
}
function toggleMusic() {
  if (!song) return;
  if (song.paused) song.play().catch(() => paintMusic(false)); else song.pause();
}
musicBtn?.addEventListener('click', toggleMusic);
song?.addEventListener('play', () => paintMusic(true));
song?.addEventListener('pause', () => paintMusic(false));

/* ---------- inspect panel: "picking up" an object ---------- */
const itemLink = id => $(`[data-item="${id}"]`);
const sceneOfItem = id => itemLink(id)?.closest('[data-scene]')?.dataset.scene;
const OPENED_KEY = 'mc:tour:opened:v1';
const opened = new Set();
function readOpened(raw) {
  try { const ids = JSON.parse(raw); return Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && itemLink(id)) : []; } catch { return []; }
}
for (const id of readOpened(store.get(OPENED_KEY, '[]'))) opened.add(id);
function paintOpened(id) {
  const a = itemLink(id); if (!a) return;
  const seen = opened.has(id);
  a.dataset.opened = String(seen);
  a.title = seen ? 'เคยเปิดแล้ว · เปิดซ้ำในแท็บใหม่' : 'ยังไม่เคยเปิด · เปิดในแท็บใหม่';
  scene3d.visit?.(id, seen);
}
function markOpened(id) {
  if (!itemLink(id) || opened.has(id)) return;
  // Merge other tabs' progress before writing; denied storage still works for this visit.
  for (const saved of readOpened(store.get(OPENED_KEY, '[]'))) opened.add(saved);
  opened.add(id); store.set(OPENED_KEY, JSON.stringify([...opened]));
  for (const a of $$('[data-item]')) paintOpened(a.dataset.item);
}
for (const a of $$('[data-item]')) paintOpened(a.dataset.item);
addEventListener('storage', e => {
  if (e.key !== OPENED_KEY) return;
  opened.clear(); for (const id of readOpened(e.newValue)) opened.add(id);
  for (const a of $$('[data-item]')) paintOpened(a.dataset.item);
});
for (const a of $$('a[target="_blank"]')) {
  const visit = e => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    if (a.id === 'inspect-go') { if (inspecting) markOpened(inspecting); }
    else for (const item of $$('[data-item]')) if (item.getAttribute('href') === a.getAttribute('href')) markOpened(item.dataset.item);
  };
  a.addEventListener('click', visit); a.addEventListener('auxclick', visit);
}
let inspecting = null;
function openInspect(id) {
  const a = itemLink(id); if (!a) return;
  markOpened(id);
  const panel = $('#inspect');
  $('#inspect-room').textContent = a.closest('section')?.querySelector('.eyebrow')?.textContent.replace(/^\d+\s*/, '') || 'บ้าน myClover';
  $('#inspect-title').textContent = a.textContent.replace('→', '').trim();
  $('#inspect-desc').textContent = a.dataset.desc || '';
  $('#inspect-go').href = a.getAttribute('href');
  const art = $('#inspect-art'), src = scene3d.art?.(id);
  if (art) {
    art.hidden = true;
    art.onload = () => { if (inspecting === id) art.hidden = false; };
    if (src) art.src = src; else art.removeAttribute('src');
  }
  panel.hidden = false; requestAnimationFrame(() => panel.classList.add('open'));
  if (inspecting && inspecting !== id) scene3d.drop?.(inspecting);
  inspecting = id; scene3d.pick?.(id); hideTip();
}
function closeInspect() {
  const panel = $('#inspect'); if (!inspecting) return;
  scene3d.drop?.(inspecting); inspecting = null;
  if (panel.contains(document.activeElement) && document.body.classList.contains('guided')) {
    requestAnimationFrame(() => $('.guide-feature')?.focus({preventScroll:true}));
  }
  panel.classList.remove('open'); setTimeout(() => { if (!inspecting) panel.hidden = true; }, 250);
}
$('.inspect-close')?.addEventListener('click', closeInspect);
addEventListener('keydown', e => { if (e.key === 'Escape') closeInspect(); });
// hovering or focusing a link in a card lights up the same object in the house
for (const a of $$('[data-item]')) {
  a.addEventListener('pointerenter', () => scene3d.glow?.(a.dataset.item, true));
  a.addEventListener('pointerleave', () => scene3d.glow?.(a.dataset.item, false));
  a.addEventListener('focus', () => scene3d.glow?.(a.dataset.item, true));
  a.addEventListener('blur', () => scene3d.glow?.(a.dataset.item, false));
}

/* The native workbench owns the keyboard and scroll while open. */
initOfficePortfolio({
  onOpen: () => { closeInspect(); lenis?.stop(); },
  onClose: () => { lenis?.start(); if (location.hash === '#office') requestAnimationFrame(() => navigateRoom('office', {instant: true, focus: false})); },
});
if (document.querySelector('#workbench')?.dataset.portfolioReady) document.body.classList.add('portfolio-ready');

/* ---------- cards: masked headline reveal, staggered chips; hero drifts away on scroll ---------- */
for (const h of $$('.card h2, .hero-card h1 .line')) h.innerHTML = `<span class="rise">${h.innerHTML}</span>`;
for (const list of $$('.items')) $$('li', list).forEach((li, i) => li.style.setProperty('--i', i));
const sections = $$('[data-scene]');
const io = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) e.target.querySelector('.card')?.classList.add('in'); }, {threshold: 0.2});
sections.forEach(s => io.observe(s));
function setRail(id) { for (const a of $$('[data-rail]')) { const on = a.dataset.rail === id || (id === 'door' && a.dataset.rail === 'hero') || (id === 'stairs' && a.dataset.rail === 'classroom'); a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); } }
// Room links land at the camera's resting position, rather than the start of a tall section.
let lastRoomHash = location.hash;
function navigateRoom(id, {instant = false, focus = true, guided = false} = {}) {
  const section = sections.find(s => s.id === id); if (!section) return;
  const top = id === 'hero' ? 0 : Math.max(0, section.offsetTop + section.offsetHeight / 2 - innerHeight / 2);
  const heading = section.querySelector('h1,h2');
  const finish = () => { if (focus && heading) { heading.tabIndex = -1; heading.focus({preventScroll: true}); } };
  if (lenis) lenis.scrollTo(top, {immediate: instant || reduced, duration: guided ? 2.1 : 1.6, ...(guided && {easing: t => t*t*(3-2*t)}), onComplete: finish});
  else { scrollTo({top, behavior: instant || reduced ? 'instant' : 'smooth'}); finish(); }
  if (instant || reduced) {
    // A width change can arrive before the first frame after a gallery closes.
    scene3d.rememberStop?.(id);
    finish();
  }
}
for (const link of $$('a[href^="#"]')) {
  const id = link.getAttribute('href').slice(1); if (!sections.some(s => s.id === id)) continue;
  link.addEventListener('click', event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); event.stopPropagation();
    try { if (location.hash !== '#' + id) history.pushState({...history.state, tourRoom: id}, '', location.pathname + location.search + '#' + id); } catch {}
    lastRoomHash = location.hash; navigateRoom(id);
  });
}
function restoreRoom(force = false) {
  if (!force && location.hash === lastRoomHash) return;
  lastRoomHash = location.hash;
  const id = location.hash.slice(1); if (!sections.some(s => s.id === id) || document.querySelector('dialog[open]')) return;
  const href = location.href;
  setTimeout(() => { if (href === location.href && !document.querySelector('dialog[open]')) navigateRoom(id, {instant: true}); }, 0);
}
addEventListener('popstate', () => restoreRoom());
addEventListener('hashchange', () => restoreRoom());
if (document.readyState === 'complete') restoreRoom(true); else addEventListener('load', () => restoreRoom(true), {once: true});

const heroCard = $('.hero-card');
function heroDrift() { if (!heroCard || reduced) return; const k = clamp(scrollY / (innerHeight * 0.7)); heroCard.style.setProperty('--drift', k.toFixed(3)); }
addEventListener('scroll', heroDrift, {passive: true}); heroDrift();

// Retire saved HD preferences as well as the switch: returning visitors use the light scene.
try { localStorage.removeItem('mc:tour:quality'); } catch {}

/* ---------- WebGL boot ---------- */
const canvas = $('#stage');
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'}); } catch { document.body.classList.add('no-webgl'); }
const finishLoading = () => document.body.classList.remove('is-loading');
if (!renderer) finishLoading();
else boot().catch(err => { console.error(err); document.body.classList.add('no-webgl'); finishLoading(); }); // the story still works without the house

async function boot() {
  const touch = matchMedia('(pointer: coarse)').matches;
  const mobile = touch && Math.min(screen.width, screen.height) < 820;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // refreshed at a bounded rate while moving
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  let guide, guideBlend = 0;
  const camera = new THREE.PerspectiveCamera(45, 1, 0.3, 500); // near 0.3 m: more depth precision on phones (less z-flicker)

  scene.add(camera);

  /* sky dome: smooth gradient, no flat colour flips */
  const skyU = {top: {value: new THREE.Color()}, mid: {value: new THREE.Color()}, bottom: {value: new THREE.Color()}};
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ vec3 dir = normalize(vP); float h = dir.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.24, h)) : mix(mid, bottom, smoothstep(0.0, 0.2, -h)); float sun = max(dot(dir, normalize(vec3(0.08,0.24,-1.0))),0.0); c += mid.r * vec3(1.0,.82,.53) * (pow(sun,24.0)*.27 + pow(sun,360.0)*.72); gl_FragColor = vec4(c,1.0);\n#include <colorspace_fragment>\n}',
  }));
  scene.add(sky);
  const SKY = {
    day: [new THREE.Color('#50abe6'), new THREE.Color('#fff1d6'), new THREE.Color('#a2d8c4')],
    warm: [new THREE.Color('#d2e7e3'), new THREE.Color('#f5eddb'), new THREE.Color('#d5e3d6')],
    dusk: [new THREE.Color('#0f1733'), new THREE.Color('#40406a'), new THREE.Color('#2a3050')],
  };
  scene.fog = new THREE.Fog(new THREE.Color(), 50, 170);

  const STARS = 600, starGeo = new THREE.BufferGeometry(), starPos = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) { const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42; starPos.set([Math.cos(th) * Math.sin(ph) * 250, Math.cos(ph) * 250 + 10, Math.sin(th) * Math.sin(ph) * 250], i * 3); }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const starMat = new THREE.PointsMaterial({size: 1.8, map: dotTex, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false});
  scene.add(new THREE.Points(starGeo, starMat));

  const MOTES = mobile ? 160 : 320, moteGeo = new THREE.BufferGeometry(), motePos = new Float32Array(MOTES * 3), moteSeed = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) { motePos.set([(Math.random() - 0.5) * 46 - 1, Math.random() * 6, (Math.random() - 0.5) * 22 + 2], i * 3); moteSeed[i] = Math.random() * 100; }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({size: 0.1, map: dotTex, color: '#fff2c4', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending});
  scene.add(new THREE.Points(moteGeo, moteMat));

  const hemi = new THREE.HemisphereLight('#e8f6ff', '#6b8f5e', 1.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.4); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
  const sunDay = new THREE.Color('#fff1d6'), sunNight = new THREE.Color('#9fb4ff');
  const sunOffset = new THREE.Vector3(-16, 21, 12), lightDist = sunOffset.length();
  const lightDir = sunOffset.clone().normalize().negate(); // direction the light travels
  const lightRight = new THREE.Vector3().crossVectors(lightDir, new THREE.Vector3(0, 1, 0)).normalize();
  const lightUp = new THREE.Vector3().crossVectors(lightRight, lightDir).normalize(), snapCenter = new THREE.Vector3();

  /* ----- one light scene, with an adaptive pixel budget and no post-processing ----- */
  const gov = createGovernor(mobile);
  const maxRatio = () => pixelRatio({width: canvas.clientWidth || innerWidth, height: canvas.clientHeight || innerHeight, dpr: devicePixelRatio, mobile, level: gov.level});
  let house = null, tex = null;
  const bursts = [], loadedRooms = new Set();
  let pendingPictures = 0;
  async function build() {
    renderer.setPixelRatio(maxRatio());
    renderer.shadowMap.enabled = !mobile;
    sun.castShadow = renderer.shadowMap.enabled;
    sun.shadow.mapSize.set(1024, 1024);
    tex = makeTextures(renderer, false);
    house = buildHouse({renderer, hd: false, tex, found, mobile, opened, art, webDesk: Boolean(webDeskTrigger)});
    scene.add(house.root);
    const host = $('#house-guide');
    if (host && house.lucky) guide = initGuide({
      host, lucky:house.lucky, card:openLucky,
      jump(id) {
        loadRoomsNear(idx(id));
        try { history.pushState({...history.state, tourRoom:id}, '', '#'+id); } catch {}
        lastRoomHash = location.hash;
        navigateRoom(id, {guided:true, focus:false});
      },
      inspect(id) { openInspect(id); $('.inspect-close').focus({preventScroll:true}); },
    });
    porchY = house.porch.position.y;
    intro(3); await paint();
    loadRoomsNear(progress());
    shadowSpan = 0; sizeCanvas(true);
    renderer.shadowMap.needsUpdate = true;
    try { await renderer.compileAsync(scene, camera); } catch {}
    intro(4); await paint();
    // One look at the whole place from far off, still behind the loader: every buffer and texture reaches the GPU
    // now, so nothing has to be sent the first time it comes into view (on a phone the opening shot misses a lot).
    const overview = new THREE.PerspectiveCamera(60, camera.aspect, 1, 500); overview.position.set(1, 8, 70); overview.lookAt(1, 5, 0);
    // the shadow pass has shaders of its own (cut-out pictures), so for this one render the sun's map covers the whole house too
    sun.position.copy(sunOffset); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, {left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80}); sun.shadow.camera.updateProjectionMatrix();
    renderer.render(scene, overview);
    targetFor(progress(), camera.aspect < 1);
    camera.position.copy(wantPos); camera.lookAt(wantLook);
    renderer.render(scene, camera);
    renderer.shadowMap.needsUpdate = true;
  }
  function governor(rawDt) {
    if (updateGovernor(gov, rawDt)) sizeCanvas(true);
  }

  /* ----- camera: one continuous spline through every shot ----- */
  const SHOTS = {
    // phone: [distance scale, look-height shift] for portrait screens where the card sits below
    // phoneShot: absolute framing for portrait exteriors
    hero: webDeskTrigger
      ? {pos: [12, 10.7, 31.4], look: [-3.7, 6.1, 0], phoneShot: {pos: [8, 9, 35], look: [.4, 11, 0]}}
      : {pos: [1.0, 7.8, 31.5], look: [1.0, 8.3, 0], phoneShot: {pos: [-0.4, 5.6, 33], look: [-0.4, 10.6, 0]}},
    door: {pos: [-4.7, 2.2, 11.5], look: [-5.5, 1.6, 3.6], phone: [1.3, -0.8]},
    // rooms: eye level just under the ceiling, so the floor above stays out of frame
    living: {pos: [-2.6, 2.65, 7.4], look: [-4.1, 0.85, -1]},
    kitchen: {pos: [5.4, 2.65, 7.4], look: [3.9, 0.95, -1]},
    stairs: {pos: [7.6, 3.6, 9.2], look: [10.1, 2.3, -0.8], phone: [1.2, -0.6]},
    classroom: {pos: [5.4, F2 + 2.65, 7.4], look: [3.9, F2 + 1.05, -1]},
    office: {pos: [-2.2, F2 + 2.8, 10.3], look: [-4.0, F2 + 1.1, -0.5], phone: [2.3, -0.75]},
    finale: {pos: [8, 5.6, 28], look: [1.0, 3.4, 0], phoneShot: {pos: [3.2, 4.4, 37], look: [0.4, 3.4, 0]}},
  };
  const order = sections.map(s => s.dataset.scene).filter(id => SHOTS[id]);
  const idx = id => order.indexOf(id);
  let anchors = [];
  function measure() {
    const vh = innerHeight;
    anchors = sections.filter(s => SHOTS[s.dataset.scene]).map((s, i) => i === 0 ? 0 : s.offsetTop + s.offsetHeight / 2 - vh / 2);
  }
  function progress() {
    const y = scrollY;
    if (!anchors.length || y <= anchors[0]) return 0;
    for (let i = 0; i < anchors.length - 1; i++) if (y < anchors[i + 1]) return i + (y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
    return anchors.length - 1;
  }
  let pathPos = null, pathLook = null, pathPortrait = null;
  function buildPath(portrait) {
    const P = [], L = [];
    for (const id of order) {
      const s = SHOTS[id], p = new THREE.Vector3(...s.pos), l = new THREE.Vector3(...s.look);
      if (portrait && s.phoneShot) { p.set(...s.phoneShot.pos); l.set(...s.phoneShot.look); }
      else if (portrait) { const [k, dy] = s.phone || [1.18, -0.95]; p.sub(l).multiplyScalar(k).add(l); l.y += dy; }
      P.push(p); L.push(l);
    }
    pathPos = new THREE.CatmullRomCurve3(P, false, 'centripetal'); pathLook = new THREE.CatmullRomCurve3(L, false, 'centripetal'); pathPortrait = portrait;
  }
  const officeView = new THREE.Vector3(-2.46,F2+2.86,11.12);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  const velPos = new THREE.Vector3(), velLook = new THREE.Vector3();
  function targetFor(p, portrait) {
    if (pathPortrait !== portrait) buildPath(portrait);
    const n = order.length - 1, i = Math.min(Math.floor(p), n), u = p - i;
    const u1 = clamp((u - .065) / .87);
    const f = u1*u1*(3-2*u1); // hold at each room, glide in between
    const s = n ? Math.min(i + f, n) / n : 0;
    pathPos.getPoint(s, wantPos); pathLook.getPoint(s, wantLook);
    const j = Math.min(i + 1, n);
    if (portrait && guideBlend) {
      // In the free tour, leave room for the large portfolio card. Lucky's
      // small speech bubble gives us space for a closer view of the screens.
      const office = idx('office');
      const weight = guideBlend * (i === office ? 1-f : j === office ? f : 0);
      wantPos.lerp(officeView,weight);
      wantLook.y += .48 * weight;
    }
    if (i !== j && order[i] !== 'hero' && order[j] !== 'finale') wantPos.z += Math.sin(f * Math.PI) * 0.9; // gentle dolly-out between rooms
  }
  // critically damped spring (no overshoot, no lag spikes when a frame is slow)
  function smoothDamp(cur, target, vel, time, dt) {
    const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const k of ['x', 'y', 'z']) {
      const ch = cur[k] - target[k], tmp = (vel[k] + w * ch) * dt;
      vel[k] = (vel[k] - w * tmp) * e; cur[k] = target[k] + (ch + tmp) * e;
    }
  }

  /* ----- sizing: follow the canvas' CSS box (100lvh), ignore mobile toolbar jitter ----- */
  let viewShift = 0, viewLift = 0, lastW = 0, lastH = 0, shadowSpan = 0, lastProgress = null;
  scene3d.rememberStop = id => { lastProgress = idx(id); };
  function sizeCanvas(force) {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    if (!force && w === lastW && (Math.abs(h - lastH) < 1 || (touch && Math.abs(h - lastH) < 160))) { measure(); return; }
    // A rotation changes section heights. Keep the same point in the walk, including between rooms.
    const preserve = lastW && w !== lastW ? lastProgress : null;
    lastW = w; lastH = h;
    renderer.setPixelRatio(maxRatio());
    renderer.setSize(w, h, false); heldAt.redraw = true; // resizing empties the canvas: draw again even while the picture is held
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect >= 1 ? 45 : Math.min(80, 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(30)) / aspect) * 180 / Math.PI);
    viewShift = viewLift = NaN; camera.updateProjectionMatrix();
    measure();
    if (preserve !== null && anchors.length) {
      const i = Math.min(Math.floor(preserve), anchors.length - 1), j = Math.min(i + 1, anchors.length - 1);
      const top = lerp(anchors[i], anchors[j], preserve - i);
      if (lenis) { lenis.resize(); lenis.scrollTo(top, {immediate: true, force: true}); }
      else scrollTo({top, behavior: 'instant'});
    }
  }
  addEventListener('resize', () => sizeCanvas(false));
  new ResizeObserver(() => measure()).observe(document.body); // late fonts or images change section heights

  /* ----- pictures load room by room: the next room's images arrive while you look at this one ----- */
  function loadRoomsNear(p) {
    if (!house) return;
    const i = Math.round(p), want = new Set(['outside']);
    // With the guide docked low, a phone can see the desk upstairs above the sofa.
    if (guide?.guided && camera.aspect < 1 && i >= idx('living')) want.add('office');
    for (let k = i - 1; k <= i + 2; k++) { const id = order[k]; if (id === 'door' || id === 'hero') want.add('living'); if (id) want.add(id); }
    for (const id of want) if (!loadedRooms.has(id)) {
      loadedRooms.add(id);
      for (const load of house.lazy.get(id) || []) {
        const picture = load();
        if (picture?.then) {
          pendingPictures++;
          Promise.resolve(picture).then(() => pendingPictures--, () => pendingPictures--);
        }
      }
    }
  }

  /* ----- the rooms are drawn (and cast shadows) only while the house is open -----
     From the garden the closed facade and door hide every room, which is two thirds of everything in the scene.
     Once the door moves or the facade starts to sink they are all back: the open dollhouse shows a little of each
     neighbour. They stay a moment after it closes again, because the camera trails the scroll. */
  let roomsOpenAt = -9, roomsShown = true;
  function showRooms(open, t) {
    if (open) roomsOpenAt = t;
    const on = t - roomsOpenAt < 1.2;
    if (on !== roomsShown) { roomsShown = on; for (const parts of house.areas.values()) for (const part of parts) part.visible = on; }
  }

  /* ----- picking: the first thing the ray meets wins, so walls and furniture block what is behind them ----- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), mouse = {x: 0, y: 0, tx: 0, ty: 0};
  let hovered = null, downAt = null, currentScene = '';
  const glowing = new Set();
  const shown = o => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
  const visibleMeshes = [];
  const seeThrough = o => [].concat(o.material).every(m => m?.transparent && m.opacity < 0.5);
  function pick(x, y) {
    if (!house) return null;
    ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    // glowing beacons float above everything (drawn without depth), so they are checked first
    for (const h of house.hotspots) if (h.beacon?.visible && h.beacon.material.opacity > 0.05 && ray.intersectObject(h.beacon).length && inReach(h.id)) return {type: 'item', id: h.id};
    if (!house.pickList) { // every solid mesh, minus the big instanced crowds (meadow, books) that only cost time
      house.pickList = []; house.root.traverse(o => { if (o.isMesh && !o.userData.scenery && o !== house.hills && !(o.isInstancedMesh && o.count > 60)) house.pickList.push(o); });
    }
    visibleMeshes.length = 0;
    for (const mesh of house.pickList) if (shown(mesh)) visibleMeshes.push(mesh);
    for (const hit of ray.intersectObjects(visibleMeshes, false)) {
      const o = hit.object, u = o.userData;
      if (o.isSprite || o.isPoints || (u.item === 'lucky' && house.lucky?.airborne)) continue;
      if (u.collect) { if (house.collectibles.get(u.collect)?.userData.gone) continue; return currentScene === u.collect ? {type: 'clover', id: u.collect} : null; }
      if (u.item) return inReach(u.item) ? {type: 'item', id: u.item} : null;
      if (u.music) return {type: 'music'};
      if (seeThrough(o)) continue; // glass rails, steam, glow: look through them
      return null; // a wall, a table, a floor: nothing to pick behind it
    }
    return null;
  }
  // only what belongs to the room you are standing in (the big clover belongs to the outside views)
  const inReach = id => {
    if (id === 'lucky' && house.lucky?.airborne) return false;
    if (id === 'web-desk') return currentScene === 'hero';
    if (id === 'meet') return ['hero', 'door', 'finale'].includes(currentScene);
    return sceneOfItem(id) === currentScene;
  };
  const overUI = e => e.target !== canvas && e.target.closest?.('a,button,.card,dialog,nav,header,aside');
  const labelOf = id => id === 'web-desk' ? 'โต๊ะลองสร้างเว็บ' : (itemLink(id)?.textContent || '').replace('→', '').trim();
  let moveQueued = null;
  addEventListener('pointermove', e => {
    mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = e.clientY / innerHeight * 2 - 1;
    if (e.pointerType !== 'mouse' || !house) return;
    moveQueued = overUI(e) ? {ui: true} : {x: e.clientX, y: e.clientY}; // resolved once per frame
  }, {passive: true});
  function hoverFrame() {
    if (!moveQueued) return; const m = moveQueued; moveQueued = null;
    const hit = m.ui ? null : pick(m.x, m.y);
    hovered = hit; document.body.style.cursor = hit ? 'pointer' : '';
    if (hit?.type === 'item') showTip(`${labelOf(hit.id)} · คลิกเพื่อหยิบ`, m.x, m.y);
    else if (hit?.type === 'clover') showTip('เจอแล้ว! คลิกเพื่อเก็บ 🍀', m.x, m.y);
    else if (hit?.type === 'music') showTip(musicOn ? 'แตะเพื่อหยุดเพลง' : 'แตะเพื่อเปิดเพลงประจำบ้าน 🎵', m.x, m.y);
    else if (performance.now() > tipHoldUntil) hideTip();
  }
  addEventListener('pointerdown', e => { downAt = overUI(e) ? null : {x: e.clientX, y: e.clientY, t: e.timeStamp}; }, {passive: true});
  addEventListener('pointerup', e => {
    if (!downAt || !house) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = e.timeStamp - downAt.t < 500; downAt = null;
    if (moved > 8 || !quick) return;
    const hit = pick(e.clientX, e.clientY);
    if (!hit) return closeInspect();
    if (hit.type === 'clover') { collectFromScene(hit.id); showTip(`เก็บได้แล้ว ${found.size}/4 🍀`, e.clientX, e.clientY, 1600); }
    else if (hit.type === 'music') toggleMusic();
    else if (hit.id === 'web-desk') webDeskTrigger?.click();
    else openInspect(hit.id);
  });
  function collectFromScene(id) { collect(id, true); flyAway(id); }
  function flyAway(id) {
    const c = house?.collectibles.get(id); if (!c || !c.visible) return;
    burst(c.position.clone(), '#9dffc3', 70); c.userData.gone = 0.0001;
  }
  function burst(at, color, n = 60) {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) { pos.set([at.x, at.y, at.z], i * 3); vel.push(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3 + 0.5, (Math.random() - 0.5) * 3)); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({size: 0.16, map: dotTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}));
    scene.add(pts); bursts.push({pts, vel, life: 0});
  }
  const hotById = id => house?.hotspots.find(h => h.id === id);
  scene3d.collect = flyAway;
  scene3d.hint = id => { const c = house?.collectibles.get(id); if (c) c.userData.hint = 1; };
  scene3d.art = id => hotById(id)?.art;
  scene3d.pick = id => { if (id === 'lucky') house.lucky?.greet(); const h = hotById(id); if (h) h.picked = true; };
  scene3d.drop = id => { const h = hotById(id); if (h) h.picked = false; };
  scene3d.glow = (id, on) => { if (on) glowing.add(id); else glowing.delete(id); };
  scene3d.visit = (id, seen) => hotById(id)?.setOpened?.(seen);

  /* ----- render loop ----- */
  const clock = new THREE.Clock(), tmp = new THREE.Vector3(), camDir = new THREE.Vector3(), towardCam = new THREE.Vector3();
  let first = true, running = true, lastShadow = -Infinity, lastShadowProgress = -1, porchY = 0;
  const shadowAt = {inside: -1, door: -1, center: new THREE.Vector3()}, heldAt = {on: false, redraw: false, y: 0, time: 0};
  const frameStats = {calls: 0, triangles: 0};
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) { clock.getDelta(); requestAnimationFrame(frame); } });

  function frame() {
    if (!running) return;
    // While the loading intro opens onto the house, the picture behind it is held. The opening is drawn by the GPU
    // too, and on a large screen a moving 3D scene underneath made it stutter. Scrolling ends the hold at once.
    if (!first && window.__introOpening && !heldAt.redraw && scrollY === heldAt.y && performance.now() - heldAt.time < 2000) { heldAt.on = true; requestAnimationFrame(frame); return; }
    if (heldAt.on) { heldAt.on = false; clock.getDelta(); } // the pause is not a slow frame
    heldAt.redraw = false;
    const rawDt = clock.getDelta(), dt = Math.min(rawDt, 0.05), t = clock.elapsedTime, still = reduced;
    const p = progress(), fin = idx('finale'), portrait = camera.aspect < 1;
    if (lastW === canvas.clientWidth) lastProgress = p;

    const sceneId = order[Math.round(p)];
    if (sceneId !== currentScene) { currentScene = sceneId; setRail(sceneId); loadRoomsNear(p); if (inspecting && sceneOfItem(inspecting) !== sceneId) closeInspect(); }
    guide?.update(sceneId, Math.abs(p - Math.round(p)));
    hoverFrame();

    guideBlend = lerp(guideBlend, guide?.guided ? 1 : 0, still ? 1 : 1 - Math.exp(-dt*6));
    // camera: spline target, critically damped follow; a slow breath while resting in a room
    targetFor(p, portrait);
    if (first || still) { camPos.copy(wantPos); camLook.copy(wantLook); velPos.set(0, 0, 0); velLook.set(0, 0, 0); }
    else { const k = lenis ? 0.24 : 0.31; smoothDamp(camPos, wantPos, velPos, k, dt); smoothDamp(camLook, wantLook, velLook, k * 0.9, dt); }
    mouse.x = lerp(mouse.x, still ? 0 : mouse.tx, 1 - Math.exp(-dt * 2)); mouse.y = lerp(mouse.y, still ? 0 : mouse.ty, 1 - Math.exp(-dt * 2));
    camera.position.copy(camPos); camera.position.x += mouse.x * 0.3; camera.position.y -= mouse.y * 0.15;
    if (!still) { camera.position.x += Math.sin(t * 0.21) * 0.12; camera.position.y += Math.sin(t * 0.29) * 0.05; }
    camera.lookAt(camLook);

    // dollhouse: door swings, facade sinks, roof lifts; everything stays opaque
    const doorOpen = ease(clamp((p - 0.45) / 0.65));
    const inside = ease(clamp((p - 1.1) / 0.7)) * (1 - ease(clamp((p - (fin - 0.75)) / 0.6)));
    const dusk = ease(clamp((p - (fin - 0.9)) / 0.8));
    house.door.rotation.y = -doorOpen * 1.7 * (1 - dusk);
    // floor-1 front sinks into the ground; floor-2 front and the roofs lift away together
    house.facade.position.y = -inside * (H + 0.6); house.facade.visible = inside < 0.995;
    house.upper.position.y = house.roof.position.y = inside * 10; house.upper.visible = house.roof.visible = inside < 0.995;
    house.flowers.visible = inside < .5;
    // Continue the studio background below the cutaway instead of showing an
    // empty grass plain through the open facade on narrow displays.
    house.ground.visible = house.garden.visible = inside < .995;
    house.pathLight.opacity = .11 + dusk*.86;
    house.plants.dusk.value = dusk;
    if (!still && house.flowers.visible) house.plants.clock.value += dt;
    if (house.webDesk) house.webDesk.visible = p < 0.8 || p > fin - 0.4;
    const shift = camera.aspect > 1.15 ? -0.17 * inside : 0; // desktop: room sits beside the card
    const lift = portrait ? (0.15 - .14*guideBlend) * inside : 0; // phone: room sits above the card, not below an empty sky
    if (Number.isNaN(viewShift) || Math.abs(shift - viewShift) > 0.0005 || Math.abs(lift - viewLift) > 0.0005) {
      viewShift = shift; viewLift = lift;
      if (shift || lift) camera.setViewOffset(lastW, lastH, shift * lastW, lift * lastH, lastW, lastH); else camera.clearViewOffset();
    }

    house.lucky?.fly(camera, guide?.box, lastW, lastH, t, dt, still, mouse);
    // mood
    ['top', 'mid', 'bottom'].forEach((key, i) => skyU[key].value.copy(SKY.day[i]).lerp(SKY.warm[i], inside).lerp(SKY.dusk[i], dusk));
    scene.fog.color.copy(skyU.bottom.value);
    hemi.intensity = lerp(1.04 - .32*inside, .3, dusk); sun.intensity = lerp(2.14 - .82*inside, .2, dusk);
    sun.color.lerpColors(sunDay, sunNight, dusk);
    scene.environmentIntensity = lerp(.5 - .2*inside, .1, dusk);
    starMat.opacity = dusk * 0.9;
    const lampsOn = Math.max(inside * .95, dusk);
    for (const l of house.lights) l.intensity = lampsOn * l.userData.max;
    house.porch.position.y = porchY + house.facade.position.y; if (!house.facade.visible) house.porch.intensity = 0;
    if (!first) showRooms(inside > 0 || doorOpen * (1 - dusk) > 0.001, t);
    house.glassMat.emissiveIntensity = dusk * 1.48;
    house.cloverLight.intensity = (1 - inside) * (4 + dusk * 18);
    house.heroMat.emissiveIntensity = 0.35 + dusk * 0.9;
    renderer.toneMappingExposure = lerp(1.05, 1.2, dusk);
    document.body.classList.toggle('night', dusk > 0.5);
    const span = Math.round(lerp(26, 10, inside));
    if (span !== shadowSpan) { shadowSpan = span; Object.assign(sun.shadow.camera, {left: -span, right: span, top: span * 0.65, bottom: -span * 0.5, near: 1, far: 80}); sun.shadow.camera.updateProjectionMatrix(); }
    // follow the view in whole shadow-map texels (in light space), so shadow edges never shimmer
    snapCenter.set(camLook.x, camLook.y - 1, 0);
    const tx = 2 * span / sun.shadow.mapSize.x, ty = span * 1.15 / sun.shadow.mapSize.y;
    const r = Math.round(snapCenter.dot(lightRight) / tx) * tx, u = Math.round(snapCenter.dot(lightUp) / ty) * ty, f = snapCenter.dot(lightDir);
    snapCenter.copy(lightRight).multiplyScalar(r).addScaledVector(lightUp, u).addScaledVector(lightDir, f);
    sun.target.position.copy(snapCenter); sun.position.copy(snapCenter).addScaledVector(lightDir, -lightDist);

    // hero clover
    const hc = house.heroClover;
    const cloverAt = portrait ? HERO_CLOVER.tall : HERO_CLOVER.wide; // keep it inside a phone's narrow frame
    hc.rotation.y = still ? 0.3 : .18 + Math.sin(t*.73)*.48; hc.position.y = cloverAt[1] + (still ? 0 : Math.sin(t * 1.2) * 0.25);
    const porch = webDeskTrigger ? 1-ease(clamp(p)) : 0;
    hc.position.y += porch * (portrait ? .96 : 1.35);
    const heroSize = portrait ? lerp(1, lastH < 750 ? .7 : .87, porch) : 1;
    hc.scale.setScalar(2.1 * heroSize); house.halo.scale.setScalar(heroSize);
    hc.position.x = house.halo.position.x = house.cloverLight.position.x = lerp(cloverAt[0],portrait ? 6.2 : 9.7,porch);
    if (house.hills) {
      house.hills.visible = inside < .98;
      house.hills.material.color.setScalar(1-.94*dusk);
    }
    hc.visible = house.halo.visible = inside < 0.9; // outside views only: it would float into the upstairs rooms
    house.halo.position.y = hc.position.y; house.halo.lookAt(camera.position); house.halo.material.opacity = 0.45 * (1 - inside);

    // hotspots: hover lift, picked-up objects float toward you, beacons near the current view
    camera.getWorldDirection(camDir);
    for (const h of house.hotspots) {
      if (h.root === hc || h.root === house.webDesk) continue;
      const hov = (hovered?.type === 'item' && hovered.id === h.id) || glowing.has(h.id);
      tmp.copy(h.base);
      if (h.picked) { tmp.y += 0.22 + (still ? 0 : Math.sin(t * 2) * 0.03); tmp.addScaledVector(towardCam.copy(camDir).applyQuaternion(h.invParent), -0.25); }
      else if (hov) tmp.y += 0.06;
      h.root.position.lerp(tmp, still ? 1 : 1 - Math.exp(-dt * 10));
      h.root.rotation.y = h.rot.y + (h.picked && !still ? Math.sin(t * 1.5) * 0.18 : 0);
      if (h.beacon) {
        const here = inReach(h.id) ? 1 : 0;
        const want = h.picked ? 0 : inside * here; // all items in this room stay equally legible
        h.beacon.material.opacity = lerp(h.beacon.material.opacity, want, 1 - Math.exp(-dt * 6));
        // Keep the badge roughly 30–38 CSS pixels even on a phone or a distant shelf.
        const px = hov ? 38 : 30;
        const world = 2 * camera.position.distanceTo(h.beacon.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * px / innerHeight;
        h.beacon.scale.setScalar(world);
        h.beacon.visible = h.beacon.material.opacity > 0.01;
      }
    }
    if (house.music) house.music.userData.playing = lerp(house.music.userData.playing, musicOn ? 1 : 0, 1 - Math.exp(-dt * 3));

    // hidden clovers
    for (const c of house.collectibles.values()) {
      const u = c.userData; if (!c.visible) continue;
      if (u.gone > 0) { u.gone += dt * 1.6; c.position.y += dt * 3; c.rotation.y += dt * 12; c.scale.setScalar(0.17 * (1 - u.gone) + 0.001); if (u.gone >= 1) c.visible = false; continue; }
      u.hint = Math.max(0, u.hint - dt * 0.25);
      c.position.y = u.base.y + (still ? 0 : Math.sin(t * 2 + u.base.x) * 0.04);
      c.rotation.y = still ? 0.4 : t * 1.3 + u.base.x;
      const hov = hovered?.type === 'clover' && hovered.id === u.id;
      c.scale.setScalar(0.17 * (1 + (hov ? 0.35 : 0) + u.hint * (0.6 + Math.sin(t * 10) * 0.2)));
      c.children[0].material.emissiveIntensity = 0.5 + u.hint * 2 + (hov ? 0.8 : 0);
    }

    if (!still) {
      for (const s of house.steam) { const ph = (t * 0.35 + s.userData.phase) % 1; s.position.copy(s.userData.base); s.position.y += ph * 1.1; s.position.x += Math.sin(ph * 6 + t) * 0.08; s.scale.setScalar(0.6 + ph * 1.6); s.material.opacity = 0.4 * (1 - ph); }
      const arr = moteGeo.attributes.position.array;
      for (let i = 0; i < MOTES; i++) { const sd = moteSeed[i]; arr[i * 3 + 1] += dt * (0.06 + (sd % 1) * 0.08); arr[i * 3] += Math.sin(t * 0.3 + sd) * dt * 0.04; if (arr[i * 3 + 1] > 6.5) arr[i * 3 + 1] = 0; }
      moteGeo.attributes.position.needsUpdate = true;
      for (const fn of house.tickers) fn(t, dt);
    }
    for (const fn of house.live || []) fn(t, dt, still, sceneId); // the living-room TV: cycles by cuts with reduced motion
    moteMat.color.set(dusk > 0.5 ? '#c8ff8a' : '#fff2c4'); moteMat.size = lerp(0.1, 0.2, dusk); moteMat.opacity = 0.3 + dusk * 0.6;

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.life += dt; const arr = b.pts.geometry.attributes.position.array;
      b.vel.forEach((v, n) => { v.y -= dt * 3; arr[n * 3] += v.x * dt; arr[n * 3 + 1] += v.y * dt; arr[n * 3 + 2] += v.z * dt; });
      b.pts.geometry.attributes.position.needsUpdate = true; b.pts.material.opacity = Math.max(0, 1 - b.life / 1.4);
      if (b.life > 1.4) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
    }

    // The shadow map is a second drawing of the whole scene, so it is redrawn only when it would come out
    // different: at 24 Hz while something that casts a shadow moves (the facade and roof, the door, the big
    // clover, an object in hand), at once when the view nears the edge of what the map covers, and otherwise
    // a few times a second for the small things that turn. A camera gliding past still furniture needs none.
    const casting = inside !== shadowAt.inside || doorOpen !== shadowAt.door || bursts.length || inspecting || hovered || glowing.size;
    const wait = still ? (p !== lastShadowProgress || casting ? 1 / 24 : Infinity)
      : casting ? 1 / 24 : hc.visible ? 1 / 8 : snapCenter.distanceTo(shadowAt.center) > shadowSpan * 0.25 ? 0 : 1 / 4;
    if (renderer.shadowMap.enabled && (first || t - lastShadow >= wait)) {
      renderer.shadowMap.needsUpdate = true; lastShadow = t; lastShadowProgress = p;
      shadowAt.inside = inside; shadowAt.door = doorOpen; shadowAt.center.copy(snapCenter);
    }
    renderer.info.reset();
    renderer.render(scene, camera);
    frameStats.calls = renderer.info.render.calls; frameStats.triangles = renderer.info.render.triangles;
    if (first) { first = false; heldAt.y = scrollY; heldAt.time = performance.now(); finishLoading(); } else governor(rawDt);
    requestAnimationFrame(frame);
  }

  // purpose-made art (IMAGE-PROMPTS.md): slots listed here replace borrowed images; asked for while the fonts load
  const art = new Map();
  const artReady = (async () => {
    try {
      const r = await fetch('/tour/art/manifest.json', {cache: 'no-cache'});
      if (r.ok) for (const [slot, file] of Object.entries((await r.json()).slots || {})) if (/^[\w.-]+\.(webp|jpe?g|png)$/.test(file)) art.set(slot, file);
    } catch {}
  })();
  // canvas labels in the house use the page font: wait for it (briefly) before drawing them. The font
  // stylesheet no longer blocks the page, so its faces may not be known yet when this module starts.
  const fontCss = $('link[data-fonts]');
  const fontFaces = !fontCss || fontCss.sheet ? Promise.resolve() : new Promise(r => { fontCss.addEventListener('load', r, {once: true}); fontCss.addEventListener('error', r, {once: true}); });
  try { await Promise.race([fontFaces.then(() => Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 48px ${FONT.split(',')[0]}`, 'ยินดีต้อนรับ ครัวเอโกะ Resume')))), new Promise(r => setTimeout(r, 1500))]); } catch {}
  await artReady;
  intro(2); await paint();
  measure();
  await build();
  targetFor(progress(), camera.aspect < 1); camPos.copy(wantPos); camLook.copy(wantLook);
  requestAnimationFrame(frame);

  // read-only test hook: progress, scene order, quality, and where things sit on screen
  window.__tour = {
    progress, order, found, quality: () => 'sd', items: () => house.hotspots.map(h => h.id), inspecting: () => inspecting, pickAt: (x, y) => pick(x, y),
    level: () => gov.level, music: () => musicOn, roomsShown: () => roomsShown, picturesPending: () => pendingPictures,
    itemState: id => { const h = hotById(id); return h ? {opened: opened.has(id), badge: h.opened ? 'silver' : 'gold', opacity: h.beacon?.material.opacity} : null; },
    storeySeam: () => {
      const slab = new THREE.Box3().setFromObject(house.storey.slab), edge = new THREE.Box3().setFromObject(house.storey.edge);
      return {frontClearance: edge.max.z - slab.max.z, overlap: slab.max.z - edge.min.z};
    },
    stats: () => ({...frameStats, pixelRatio: renderer.getPixelRatio(), textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, programs: renderer.info.programs.length, batchedMeshes: house.batchedMeshes, ao: false, bloom: false, building: false}),
    screenOf(id) {
      const obj = id === 'music' ? house?.music : house?.collectibles.get(id) || hotById(id)?.root; if (!obj || !obj.visible) return null;
      const v = (house.collectibles.has(id) ? obj.getWorldPosition(new THREE.Vector3()) : new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3())).project(camera);
      return {x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight};
    },
  };
}
