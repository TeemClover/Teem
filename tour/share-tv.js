/**
 * The living-room TV plays the four cards of /share on its own: รูทีน → เซอเคิล → รวมรีวิว → สั่งซื้อ,
 * each held for a few seconds, then pushed aside by the next with a little parallax (the product moves
 * faster than the words, and grows into place).
 *
 * Performance: the canvas is drawn only while a card is moving (at most 30 times a second) and once when
 * it lands, so the GPU receives a new picture about twenty times per card instead of every frame. While a
 * card rests, the only motion is a light sweep across the glass, made by moving a texture offset (no
 * upload). The clock advances only while the living room is in view; tour.js stops calling it when the
 * tab is hidden. With reduced motion the cards change by a cut, without movement.
 *
 * Pure 2D drawing and scheduling: house.js owns the meshes, this file owns the picture.
 */
import {FONT} from './textures.js';

export const SHARE_TV_HREF = '/share/?ref=O5F3LN';
export const HOLD = 3.1, MOVE = 0.75, PERIOD = HOLD + MOVE, FPS = 30;
const DW = 1024, DH = 576; // design space; the canvas may be smaller on phones

export const SHARE_ASSETS = {
  cloverx: '/share/assets/cloverx-logo.png',
  routinexLogo: '/share/assets/routinex-logo.webp',
  box: '/share/assets/routinex-box.webp',
  xircleLogo: '/share/assets/xircle-logo.svg',
  band: '/share/assets/xircle-band.webp',
};

// The four tiles of /share (share/index.html, colours from share/share.css)
export const SHARE_SLIDES = [
  {key: 'routine', letter: 'A', name: 'รูทีน', sub: 'เปิดกล่องดูข้างใน', cta: 'เปิดกล่องดู', dark: false, bg: ['#ffffff', '#f7faff', '#dce9ff']},
  {key: 'xircle', letter: 'B', name: 'เซอเคิล', sub: 'Band · Scale · แอป', cta: 'ดู Xircle', dark: true, bg: ['#5d9bff', '#2f6fe8', '#1c46b0']},
  {key: 'review', letter: 'C', name: 'รวมรีวิว', sub: 'คลิปจากคนใช้จริง', cta: 'ดูรีวิว', dark: false, bg: ['#f4f8ff', '#dfeaff', '#c4d8ff']},
  {key: 'buy', letter: 'D', name: 'สั่งซื้อ', sub: 'ไปหน้าร้านเลย', cta: 'สั่งซื้อเลย', dark: true, bg: ['#8bb8ff', '#4388fd', '#2a62e0']},
];

const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const lerp = (a, b, k) => a + (b - a) * k;

/** Which cards are on screen at `clock` seconds: from → to, with eased progress u (0 = resting). */
export function slideAt(clock, still = false, count = SHARE_SLIDES.length) {
  const cycle = ((clock % (PERIOD * count)) + PERIOD * count) % (PERIOD * count);
  const i = Math.floor(cycle / PERIOD), local = cycle - i * PERIOD;
  if (local <= HOLD) return {from: i, to: i, u: 0, rest: local};
  const next = (i + 1) % count;
  if (still) return {from: next, to: next, u: 0, rest: 0};
  return {from: i, to: next, u: easeInOut((local - HOLD) / MOVE), rest: -1};
}

/**
 * The player. `redraw(fn)` repaints the canvas texture (textures.js canvasTex → userData.redraw);
 * `sheen` is the light-sweep texture or null. Returns {draw, update, setImages, frames}.
 */
export function shareTV({redraw, sheen = null, sheenMaterial = null}) {
  let images = {}, clock = 0, lastDraw = -1, shown = '', dirty = true, frames = 0;
  const paint = (from, to, u) => { if (!redraw) return; frames++; redraw((c, w, h) => drawTV(c, w, h, from, to, u, images)); };
  function update(dt, still, near) {
    if (!near) return; // nobody is looking: keep the picture and the clock where they are
    clock += Math.min(dt, 0.1);
    const s = slideAt(clock, still);
    if (s.from === s.to) {
      const key = 'rest' + s.to;
      if (key !== shown || dirty) { paint(s.to, s.to, 0); shown = key; dirty = false; }
    } else if (dirty || clock - lastDraw >= 1 / FPS - 1e-4) {
      paint(s.from, s.to, s.u); shown = ''; lastDraw = clock; dirty = false;
    }
    if (sheen && sheenMaterial) { // a light sweep over the glass soon after each card lands
      const k = still || s.rest < 0 ? -1 : (s.rest - 0.35) / 1.1;
      const on = k > 0 && k < 1;
      sheenMaterial.visible = on;
      if (on) sheen.offset.x = lerp(0.62, -0.12, easeInOut(k)); // texture band at u = 0.5, repeat 0.5: crosses left to right
    }
  }
  return {
    update,
    draw: () => paint(0, 0, 0),
    setImages(next) { images = next; dirty = true; },
    get frames() { return frames; },
  };
}

/* ---------------- drawing ---------------- */

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function img(c, im, x, y, w, h) { if (im && im.complete !== false && (im.naturalWidth || im.width)) c.drawImage(im, x, y, w, h); }

export function drawTV(c, w, h, from, to, u, images = {}) {
  c.save();
  c.setTransform(w / DW, 0, 0, h / DH, 0, 0);
  c.textAlign = 'left'; c.direction = 'ltr'; c.textBaseline = 'alphabetic'; // WebKit-safe Thai: never centre-aligned
  if (from === to || u <= 0) slide(c, SHARE_SLIDES[to], 0, 0, images);
  else {
    const ox = -u * DW;
    slide(c, SHARE_SLIDES[from], ox, 0, images);
    slide(c, SHARE_SLIDES[to], ox + DW, 1 - u, images);
  }
  dots(c, from, to, u);
  c.restore();
}

function slide(c, s, ox, enter, im) {
  if (ox <= -DW || ox >= DW) return;
  c.save();
  c.beginPath(); c.rect(ox, 0, DW, DH); c.clip();
  // background: the tile's radial gradient, plus two soft lights like the page's sky
  const g = c.createRadialGradient(ox + 700, 230, 20, ox + 640, 260, 760);
  g.addColorStop(0, s.bg[0]); g.addColorStop(0.5, s.bg[1]); g.addColorStop(1, s.bg[2]);
  c.fillStyle = g; c.fillRect(ox, 0, DW, DH);
  for (const [x, y, r, a] of [[180, -60, 360, s.dark ? 0.16 : 0.5], [930, 560, 420, s.dark ? 0.12 : 0.35]]) {
    const l = c.createRadialGradient(ox + x, y, 0, ox + x, y, r);
    l.addColorStop(0, s.dark ? `rgba(255,255,255,${a})` : `rgba(156,196,255,${a})`); l.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = l; c.fillRect(ox, 0, DW, DH);
  }
  // art first (it travels faster: parallax), words on top
  const ax = ox * 1.35 + 742, ay = 278, grow = 1 - 0.12 * enter;
  c.save(); c.translate(ax, ay); c.scale(grow, grow); art[s.key](c, im); c.restore();
  words(c, s, ox, im);
  c.restore();
}

function words(c, s, ox, im) {
  const ink = s.dark ? '#ffffff' : '#0e1b3d', soft = s.dark ? 'rgba(255,255,255,.82)' : '#55627f';
  const x = ox + 70;
  // header: Clover X on a white pill (the logo is dark), then the page address
  c.save(); c.shadowColor = 'rgba(30,79,196,.18)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
  c.fillStyle = '#ffffff'; roundRect(c, x - 14, 34, 214, 52, 26); c.fill(); c.restore();
  if (im.cloverx) img(c, im.cloverx, x + 6, 44, 172, 34.6);
  else { c.fillStyle = '#0e1b3d'; c.font = `800 30px ${FONT}`; c.fillText('CLOVER X', x + 8, 71); }
  c.font = `800 21px ${FONT}`;
  const tag = 'myclover.com/share', tw = c.measureText(tag).width;
  c.fillStyle = s.dark ? 'rgba(255,255,255,.2)' : 'rgba(67,136,253,.12)'; roundRect(c, ox + DW - 70 - tw - 32, 40, tw + 32, 40, 20); c.fill();
  c.fillStyle = s.dark ? '#ffffff' : '#2f6fe8'; c.fillText(tag, ox + DW - 70 - tw - 16, 67);
  // brand mark of the card
  if (s.key === 'routine' && im.routinexLogo) img(c, im.routinexLogo, x, 120, 252, 35);
  else if (s.key === 'xircle' && im.xircleLogo) img(c, im.xircleLogo, x, 122, 208, 32);
  else {
    c.font = `800 26px ${FONT}`; c.fillStyle = s.dark ? 'rgba(255,255,255,.9)' : '#2f6fe8';
    const label = {routine: 'ROUTINEX', xircle: 'XIRCLE', review: 'R E V I E W', buy: 'O R D E R'}[s.key];
    c.fillText(label, x, 150);
  }
  // name and line from the tile
  c.fillStyle = ink; c.font = `700 132px ${FONT}`;
  const nw = c.measureText(s.name).width, k = Math.min(1, 470 / nw);
  c.save(); c.translate(x - 4, 296); c.scale(k, 1); c.fillText(s.name, 0, 0); c.restore();
  c.fillStyle = soft; c.font = `600 38px ${FONT}`; c.fillText(s.sub, x, 384);
  // the button
  c.font = `700 32px ${FONT}`;
  const bw = c.measureText(s.cta).width + 118;
  c.save(); c.shadowColor = s.dark ? 'rgba(11,42,122,.35)' : 'rgba(67,136,253,.45)'; c.shadowBlur = 24; c.shadowOffsetY = 10;
  c.fillStyle = s.dark ? '#ffffff' : '#4388fd'; roundRect(c, x, 414, bw, 70, 35); c.fill(); c.restore();
  c.fillStyle = s.dark ? '#2f6fe8' : '#ffffff'; c.fillText(s.cta, x + 30, 460);
  const cx = x + bw - 38, cy = 449;
  c.fillStyle = s.dark ? '#4388fd' : '#ffffff'; c.beginPath(); c.arc(cx, cy, 22, 0, Math.PI * 2); c.fill();
  c.strokeStyle = s.dark ? '#ffffff' : '#4388fd'; c.lineWidth = 4.5; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(cx - 7, cy + 7); c.lineTo(cx + 7, cy - 7); c.moveTo(cx - 4, cy - 7); c.lineTo(cx + 7, cy - 7); c.lineTo(cx + 7, cy + 4); c.stroke();
}

const art = {
  routine(c, im) {
    const halo = c.createRadialGradient(0, 0, 0, 0, 0, 215);
    halo.addColorStop(0, 'rgba(67,136,253,.32)'); halo.addColorStop(1, 'rgba(67,136,253,0)');
    c.fillStyle = halo; c.beginPath(); c.arc(0, 0, 215, 0, Math.PI * 2); c.fill();
    c.save(); c.rotate(-0.045); c.shadowColor = 'rgba(14,27,61,.3)'; c.shadowBlur = 34; c.shadowOffsetY = 24;
    if (im.box) img(c, im.box, -175, -182, 350, 361);
    else { c.fillStyle = '#2f6fe8'; roundRect(c, -130, -140, 260, 280, 24); c.fill(); }
    c.restore();
  },
  xircle(c, im) {
    c.strokeStyle = '#ffffff';
    for (const [r, a, lw] of [[118, 0.55, 3], [178, 0.32, 2.5], [240, 0.16, 2]]) { c.globalAlpha = a; c.lineWidth = lw; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    c.globalAlpha = 1;
    c.save(); c.rotate(-0.12); c.shadowColor = 'rgba(11,42,122,.6)'; c.shadowBlur = 34; c.shadowOffsetY = 20;
    if (im.band) img(c, im.band, -142, -190, 285, 380);
    else { c.fillStyle = '#e8eef7'; roundRect(c, -60, -170, 120, 340, 60); c.fill(); }
    c.restore();
  },
  review(c) {
    const clip = (x, rot, sc, stops, front) => {
      c.save(); c.translate(x, 18); c.rotate(rot); c.scale(sc, sc);
      c.shadowColor = 'rgba(30,79,196,.4)'; c.shadowBlur = 26; c.shadowOffsetY = 14;
      const g = c.createLinearGradient(-60, -150, 80, 150); stops.forEach((col, k) => g.addColorStop(k / (stops.length - 1), col));
      c.fillStyle = g; roundRect(c, -92, -152, 184, 304, 26); c.fill();
      c.shadowColor = 'transparent';
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 3; c.stroke();
      c.fillStyle = front ? '#ffffff' : '#4388fd'; c.beginPath(); c.arc(0, -30, 32, 0, Math.PI * 2); c.fill();
      c.fillStyle = front ? '#2f6fe8' : '#ffffff'; c.beginPath(); c.moveTo(-9, -46); c.lineTo(17, -30); c.lineTo(-9, -14); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,.9)'; roundRect(c, -70, 82, 114, 9, 5); c.fill();
      c.fillStyle = 'rgba(255,255,255,.6)'; roundRect(c, -70, 104, 74, 9, 5); c.fill();
      if (front) { // the heart in the corner
        c.fillStyle = '#ff5d8f'; c.save(); c.translate(54, -122); c.scale(1.9, 1.9);
        c.beginPath(); c.moveTo(7.5, 14); c.bezierCurveTo(3, 10.4, 0, 7.9, 0, 4.6); c.bezierCurveTo(0, 2, 2, 0, 4.3, 0); c.bezierCurveTo(5.6, 0, 6.8, 0.7, 7.5, 1.8);
        c.bezierCurveTo(8.2, 0.7, 9.4, 0, 10.7, 0); c.bezierCurveTo(13, 0, 15, 2, 15, 4.6); c.bezierCurveTo(15, 7.9, 12, 10.4, 7.5, 14); c.fill(); c.restore();
      }
      c.restore();
    };
    clip(-128, -0.21, 0.82, ['#e4eeff', '#9fc2ff'], false);
    clip(128, 0.21, 0.82, ['#dce9ff', '#8db6ff'], false);
    clip(0, 0.02, 1, ['#7fb0ff', '#4388fd', '#2f6fe8'], true);
  },
  buy(c) {
    const star = (x, y, r) => { c.save(); c.translate(x, y); c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? r * 0.3 : r; c.lineTo(Math.sin(a) * rr, -Math.cos(a) * rr); } c.closePath(); c.fill(); c.restore(); };
    c.fillStyle = 'rgba(255,255,255,.95)'; star(-170, -150, 22); star(178, -92, 15); star(150, 150, 12); star(-150, 120, 9);
    const ring = c.createRadialGradient(0, 10, 0, 0, 10, 230); ring.addColorStop(0, 'rgba(255,255,255,.28)'); ring.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = ring; c.beginPath(); c.arc(0, 10, 230, 0, Math.PI * 2); c.fill();
    c.save(); c.scale(3.1, 3.1); c.translate(-60, -62); // the bag from share/index.html (120×120)
    c.shadowColor = 'rgba(11,42,122,.4)'; c.shadowBlur = 8; c.shadowOffsetY = 5;
    c.strokeStyle = '#ffffff'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(42, 46); c.lineTo(42, 36); c.arc(60, 36, 18, Math.PI, 0); c.lineTo(78, 46); c.stroke();
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(24, 44); c.lineTo(96, 44); c.lineTo(103, 100); c.quadraticCurveTo(104, 110, 94, 110); c.lineTo(26, 110); c.quadraticCurveTo(16, 110, 17, 100); c.closePath(); c.fill();
    c.shadowColor = 'transparent';
    c.fillStyle = 'rgba(30,79,196,.12)'; c.beginPath(); c.moveTo(24, 44); c.lineTo(96, 44); c.lineTo(98, 60); c.lineTo(22, 60); c.closePath(); c.fill();
    c.strokeStyle = '#4388fd'; c.lineWidth = 8; c.beginPath(); c.moveTo(46, 78); c.lineTo(56, 88); c.lineTo(75, 67); c.stroke();
    c.restore();
  },
};

// A frosted bar of four chips; the current card's chip widens and shows its name.
function dots(c, from, to, u) {
  const x0 = DW - 70, y = 500, hgt = 44, small = 44, big = 168;
  const width = i => i === to && i === from ? big : i === to ? lerp(small, big, u) : i === from ? lerp(big, small, u) : small;
  const total = SHARE_SLIDES.reduce((sum, _, i) => sum + width(i), 0) + 8 * 3;
  let x = x0 - total;
  c.save();
  c.shadowColor = 'rgba(14,27,61,.18)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
  c.fillStyle = 'rgba(255,255,255,.9)'; roundRect(c, x - 8, y - 8, total + 16, hgt + 16, (hgt + 16) / 2); c.fill();
  c.restore();
  SHARE_SLIDES.forEach((s, i) => {
    const wv = width(i), on = (wv - small) / (big - small);
    c.fillStyle = on > 0.02 ? `rgba(67,136,253,${0.15 + on * 0.85})` : 'rgba(14,27,61,.07)';
    roundRect(c, x, y, wv, hgt, hgt / 2); c.fill();
    c.font = `800 22px ${FONT}`;
    c.fillStyle = on > 0.5 ? '#ffffff' : '#2f6fe8';
    c.fillText(s.letter, x + 15, y + 30);
    if (on > 0.05) {
      c.save(); c.beginPath(); c.rect(x, y, wv - 8, hgt); c.clip();
      c.globalAlpha = on; c.font = `700 22px ${FONT}`; c.fillText(s.name, x + 42, y + 30);
      c.restore();
    }
    x += wv + 8;
  });
}
