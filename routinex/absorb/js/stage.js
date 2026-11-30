// The stage: one WebGL2 canvas that draws the whole journey, driven only by scroll-time T (chapters, in units).
// T = chapterIndex + progressInsideChapter. Same T → same frame (idle drift aside), forwards or backwards.
import { getGL, programStart, programFinish, noiseVolume, persp, lookAt, rng, hex, clamp, lerp, smooth, sstep } from './gl.js?v=smooth1';
import { SRC, TUN, TR, GULLET } from './shaders.js?v=tract4';

const STRIDE = 23; // H0(3) H1(3) H2(3) P(4) Q(4) C(3) DIR(3)
const cl = (z) => [TUN.A * Math.sin(z * 0.041), TUN.Y0 + TUN.B * Math.sin(z * 0.027 + 0.7), z];
const at = (z, ox = 0, oy = 0, oz = 0) => { const c = cl(z); return [c[0] + ox, c[1] + oy, c[2] + oz]; };
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// Wall radius at (z, angle): the same folds and flared lip as tubeR() in shaders.js.
const ridge = (z, th) => Math.pow(.5 + .5 * Math.sin(z * .58 + .45 * Math.sin(th * 2 + z * .07)), 4);
const tubeR = (z, th) => { const lip = 1 - sstep(TUN.END, TUN.END + 9, z); return 5.0 + .5 * Math.sin(z * .35) + .3 * Math.sin(z * .9 + th * 2) - .62 * ridge(z, th) + 2.2 * lip * lip; };
// The way in, by distance travelled s: centre, direction of travel, and the second cross-section axis.
// Same curve as tract() in shaders.js.
function tract(s) {
  if (s < TR.LA) return { c: [TR.X0, TR.YT - s, TR.ZV], t: [0, -1, 0], e2: [0, 0, 1] };
  if (s < TR.LA + TR.LB) { const a = (s - TR.LA) / TR.RB, sn = Math.sin(a), cs = Math.cos(a); return { c: [TR.X0, TR.YC - TR.RB * sn, TUN.ZS + TR.RB * cs], t: [0, -cs, -sn], e2: [0, -sn, cs] }; }
  return { c: cl(TUN.ZS - (s - TR.LA - TR.LB)), t: [0, 0, -1], e2: [0, -1, 0] };
}
// Story time → distance for the camera: T 2 starts just above the lips, T 3 is 1 unit inside the old
// tunnel (z = -1), where the keyed camera takes over. Quick through the gullet, slower in the gut.
const WAY = { BORN: 1.08, T0: 1.62, T1: 3.0, S0: -3, S1: TR.LA + TR.LB + TUN.ZS + 1 };
const sTab = (() => {
  const n = 100, a = [0];
  for (let i = 1; i <= n; i++) a.push(a[i - 1] + lerp(128, 62, sstep(2.28, 2.46, 2 + (i - .5) / n)));
  return a.map((v) => WAY.S0 + v * (WAY.S1 - WAY.S0) / a[n]);
})();
const sCam = (T) => {
  if (T >= 3) return WAY.S1 + (T - 3) * 47;
  const u = clamp(T - 2) * 100, i = Math.min(99, Math.floor(u));
  return lerp(sTab[i], sTab[i + 1], u - i);
};
// The food rides ahead of the camera; before T 2 it hovers above the mouth.
const sFood = (T) => sCam(T) + lerp(6.5, 10, sstep(2.05, 2.5, T));
const mix3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
function wayCam(T) {
  // look at the floating food from the side, swing over the mouth, then ride the way in
  const A = { pos: [TR.X0 - 6.5, TR.YT + 2.5, TR.ZV + 11], tgt: [TR.X0, TR.YT - 2.5, TR.ZV] };
  // while the beads are being born the camera is still drifting in, carrying on the film's own zoom
  const back = 0.5 * (1 - sstep(WAY.BORN, WAY.T0, T));
  A.pos = A.pos.map((v, i) => v + (v - A.tgt[i]) * back);
  const B = { pos: [TR.X0, TR.YT + 6, TR.ZV + 5.5], tgt: [TR.X0, TR.YT - 9, TR.ZV] };
  const u = sstep(WAY.T0, 1.97, T), v = sstep(1.95, 2.12, T);
  let pos = mix3(A.pos, B.pos, u), tgt = mix3(A.tgt, B.tgt, u), up = [0, 1, 0];
  if (v > 0) {
    const s = sCam(T), a = tract(s), b = tract(s + 15);
    pos = mix3(pos, a.c, v); tgt = mix3(tgt, b.c, v);
    // "up" turns with the path: away from the viewer while dropping, world-up once in the gut
    up = norm3(mix3([0, 1, 0], [0, a.t[2], -a.t[1]], sstep(1.8, 2.0, T)));
  }
  const f = tract(sFood(T)).c;
  return { pos, tgt, up, fov: lerp(34, 46, sstep(1.9, 2.3, T)), focus: Math.hypot(f[0] - pos[0], f[1] - pos[1], f[2] - pos[2]), aper: lerp(2.1, 0.9, v) };
}
// Story time at which the camera passes the tunnel mouth, and when the scene has settled on the glass.
export const EXIT = { see: 5.3, out: 6.1, settled: 6.3 };
export const SCENE_FROM = WAY.BORN;                 // the canvas takes over from the opening film here

// ── particle buffers ────────────────────────────────────────────────────────
class Buf {
  constructor() { this.a = []; }
  push(h0, h1, h2, p, q, c, d) { this.a.push(...h0, ...h1, ...h2, ...p, ...q, ...c, ...d); }
  get n() { return this.a.length / STRIDE; }
}
function shuffleBuf(buf, r) {
  const n = buf.n, idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const out = new Float32Array(buf.a.length);
  for (let i = 0; i < n; i++) out.set(buf.a.slice(idx[i] * STRIDE, idx[i] * STRIDE + STRIDE), i * STRIDE);
  return out;
}

function buildFood(r) {
  // Orbs: h0 = [place in the cross-section (x, y), how far ahead it rides], q.x = 1 for the small
  // beads that appear in the stomach. Rods: three gold fibres, each a chain of short capsules.
  const rods = new Buf(), orbs = new Buf();
  const cols = [
    [.50, .78, .32], [.66, .86, .40], [.80, .90, .56], [.98, .62, .22], [.96, .46, .20],
    [.99, .82, .36], [.98, .93, .80], [.86, .36, .44], [.58, .80, .62], [.93, .74, .50],
  ];
  const beads = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.283, d = Math.sqrt(.06 + .94 * r());
    const b = { x: Math.cos(a) * d, y: Math.sin(a) * d, lag: (r() - .5) * 9, size: i < 4 ? .46 + .2 * r() : .17 + .27 * r(), col: cols[i % cols.length] };
    beads.push(b);
    orbs.push([b.x, b.y, b.lag], [0, 0, 0], [0, 0, 0], [b.size, 0, r(), r()], [0, 0, 0, 0], b.col, [1, 0, 0]);
  }
  for (let i = 0; i < 44; i++) {
    const b = beads[i % beads.length], a = r() * 6.283, d = .1 + .16 * r();
    orbs.push([b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, b.lag + (r() - .5) * 1.6], [0, 0, 0], [0, 0, 0], [.07 + .1 * r(), 0, r(), r()], [1, 0, 0, 0], b.col.map((v) => Math.min(1, v * 1.06)), [1, 0, 0]);
  }
  const N = 72;
  for (let k = 0; k < 3; k++) {
    const ph = r(), tint = .94 + .1 * r();
    for (let i = 0; i < N; i++) rods.push([(i + .5) / N, k, 0], [0, 0, 0], [0, 0, 0], [10 / N * 2.4, .06, r(), ph], [5, 1, 0, 0], [.99 * tint, .82 * tint, .27 * tint], [1, 0, 0]);
  }
  return { rods: new Float32Array(rods.a), orbs: new Float32Array(orbs.a), nr: rods.n, no: orbs.n, plateR: 9.6 };
}

function buildWall(r) {
  const b = new Buf();
  const cols = [[.93, .56, .5], [.87, .46, .43], [.96, .68, .56], [.74, .38, .38], [.9, .6, .52]];
  // 180 along the old tunnel, then 110 longer ones in the small intestine, where they do the absorbing
  for (let i = 0; i < 290; i++) {
    const gut = i >= 180;
    const z = gut ? 1.5 + r() * (TUN.ZS - 3) : -3 - r() * (-TUN.END - 6), th = r() * 6.283;
    const R = tubeR(z, th);
    const c = cl(z), cx = Math.cos(th), sy = Math.sin(th);
    const base = [c[0] + cx * R, c[1] + sy * R * 0.92, z];
    const d = norm3([-cx + (r() - .5) * .4, -sy + (r() - .5) * .4, -0.35 * r() - .1]);
    const col = cols[Math.floor(r() * cols.length)];
    const k = 0.85 + 0.3 * r();
    b.push(base, [0, 0, 0], [0, 0, 0], [(0.4 + 0.5 * r()) * (gut ? 1.5 : 1), (0.06 + 0.05 * r()) * (gut ? 1.25 : 1), r(), r()], [0, 0, 0, 0], [col[0] * k, col[1] * k, col[2] * k], d);
  }
  const F = STRIDE * 180;
  return { data: new Float32Array(b.a.slice(0, F)), n: 180, gut: new Float32Array(b.a.slice(F)), ng: b.n - 180 };
}

function buildMicro(r) {
  // Fewer, more distinct organisms per scene zone.
  // g=0: SI wall boundary — cool blue-teal, elongated rods
  // g=1: fermentation — warm amber, rounder
  // g=2: colon colony — diverse hues, varied size
  // g=3: SCFA context — minimal rose+gold
  const rods = new Buf(), orbs = new Buf();
  const groupTints = [
    [[.62,.82,.95],[.50,.72,.88],[.72,.88,.96]],
    [[.95,.72,.42],[.88,.58,.32],[.98,.82,.48]],
    [[.50,.80,.68],[.62,.60,.92],[.68,.78,.92],[.92,.62,.72]],
    [[.95,.52,.55],[.98,.78,.36]],
  ];
  const counts = [[14, 10], [12, 16], [20, 14], [8, 6]];
  const zr = [[-46, -14], [-80, -44], [-140, -82], [-150, -8]];
  const add = (buf, n, g, sizeF) => {
    const tints = groupTints[g];
    for (let i = 0; i < n; i++) {
      const [za, zb] = zr[g];
      const z = za + (zb - za) * r();
      const a = r() * 6.283, rr = 1.5 + Math.sqrt(r()) * 2.9;
      const c = at(z, Math.cos(a) * rr, Math.sin(a) * rr * .85);
      let off;
      if (g === 0) off = [(r() - .5) * 7, (r() - .5) * 3, (r() - .5) * 3];
      else if (g === 1) { const q = r() * 6.283, w = 1 + r() * 2.4; off = [Math.cos(q) * w, Math.sin(q) * w * .8, (r() - .5) * 6]; }
      else if (g === 2) { const q = r() * 6.283, w = 1.5 + r() * 1.4; off = [Math.cos(q) * w, Math.sin(q) * w * .8, (r() - .5) * 46]; }
      else off = [0, 0, 0];
      const col = tints[Math.floor(r() * tints.length)], k = .9 + .2 * r();
      const d = norm3([r() - .5, r() - .5, r() - .5]);
      buf.push(c, off, [0, 0, 0], sizeF(), [0, 0, g, 0], [col[0] * k, col[1] * k, col[2] * k], d);
    }
  };
  for (let g = 0; g < 4; g++) {
    const [nr, no] = counts[g];
    const rs = g === 0 ? () => [.80 + .50 * r(), .10 + .04 * r(), r(), r()]
             : g === 1 ? () => [.45 + .35 * r(), .13 + .05 * r(), r(), r()]
             : g === 2 ? () => [.55 + .50 * r(), .11 + .06 * r(), r(), r()]
                       : () => [.35 + .25 * r(), .09 + .03 * r(), r(), r()];
    const os = g === 1 ? () => [.22 + .18 * r(), 0, r(), r()] : () => [.14 + .12 * r(), 0, r(), r()];
    add(rods, nr, g, rs);
    add(orbs, no, g, os);
  }
  return { rods: shuffleBuf(rods, r), orbs: shuffleBuf(orbs, r), nr: rods.n, no: orbs.n };
}

function buildStrand(r) {
  const b = new Buf();
  const gold = [1, .78, .25], grey = [.62, .63, .68], rose = [.95, .55, .56], rose2 = [1, .7, .68];
  const leaf = [.62, .84, .34], amber = [.96, .58, .24];
  for (let i = 0; i < 150; i++) b.push([0, 0, 0], [0, 0, 0], [0, 0, 0], [0.3, 0.1, i / 150, r()], [0, 0, 0, 0], gold, [1, 0, 0]);
  for (let i = 0; i < 130; i++) b.push([0, 0, 0], [0, 0, 0], [0, 0, 0], [0.3, 0.095, i / 130, r()], [1, 0, 0, 0], grey, [1, 0, 0]);
  b.push([0, 0, 0], [0, 0, 0], [0, 0, 0], [2.6, 0.62, 0.5, 0], [2, 0, 0, 0], rose, [1, 0, 0]);
  for (let i = 0; i < 64; i++) {
    const side = i % 2 ? 1 : -1;
    b.push([0, 0, 0], [0, 0, 0], [0, 0, 0], [0.42 + 0.34 * r(), 0.032, (Math.floor(i / 2) + r() * .4) / 32, r()], [3, side, 0, 0], rose2, [1, 0, 0]);
  }
  const cs = [gold, leaf, amber];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 260; i++) {
    b.push([0, 0, 0], [0, 0, 0], [0, 0, 0], [0.24 + 0.08 * r(), 0.085, (i + r()) / 260, r()], [4 + k, 0, 0, 0], cs[k].map((v) => v * (.92 + .16 * r())), [1, 0, 0]);
  }
  return { data: new Float32Array(b.a), n: b.n };
}

function buildScfa(r) {
  const b = new Buf();
  const cols = [[1, .78, .3], [1, .55, .42], [1, .86, .25]];
  const A1 = at(-60);
  for (let i = 0; i < 40; i++) {
    const a = r() * 6.283, rr = 1.4 + r() * 3.4;
    const p = [A1[0] + Math.cos(a) * rr * .8, A1[1] + Math.sin(a) * rr * .7, A1[2] + (r() - .5) * 16];
    const d = norm3([Math.cos(a) + (r() - .5) * .5, Math.sin(a) + (r() - .5) * .5, (r() - .5) * .3]);
    const c = cols[i % 3];
    b.push(p, d, [0, 0, 0], [0.11 + 0.11 * r(), 0, r(), r()], [i % 3, 0, 0, 0], c, [1, 0, 0]);
  }
  return { data: new Float32Array(b.a), n: b.n };
}

function buildDust(r) {
  const b = new Buf();
  const cols = [[1, .82, .62], [1, .7, .55], [.95, .9, .75], [.85, .95, .7]];
  for (let i = 0; i < 50; i++) {
    const big = r() < .12;
    b.push([r() * 28, r() * 20, r() * 28], [0, 0, 0], [0, 0, 0], [big ? 0.28 + r() * .4 : 0.05 + r() * .16, 0, r(), r()], [r(), 0, 0, 0], cols[i % 4], [1, 0, 0]);
  }
  return { data: new Float32Array(b.a), n: b.n };
}

// ── palette / camera keys ───────────────────────────────────────────────────
const PAL = [
  // T, top, bottom, glow colour, glow x, y, strength, fog colour, fogD, vignette
  [0.0, '#faf4ea', '#f0dfc8', '#ffd3a8', .62, .5, .55, '#f6ead9', .004, .12],
  [1.05, '#faf4ea', '#f0dfc8', '#ffd3a8', .62, .5, .55, '#f6ead9', .004, .12],
  [1.2, '#f3f3dc', '#e4e6c2', '#cfe6a0', .5, .46, .7, '#eef0d8', .004, .12], // a breath of green as the vegetable opens up
  [1.55, '#faf3e8', '#efdcc3', '#ffd0a2', .6, .5, .5, '#f4e6d1', .004, .12],
  [1.9, '#faf3e8', '#efdcc3', '#ffd0a2', .6, .5, .5, '#f4e6d1', .004, .12],
  [2.2, '#e8d0ba', '#c19a84', '#ffc79a', .5, .5, .35, '#d9b9a0', .01, .18],
  [2.45, '#3f262d', '#1f1217', '#ff9a72', .5, .45, .28, '#2c1318', .02, .3],
  [2.65, '#2f1a21', '#150b0f', '#ff9a72', .5, .45, .25, '#26101a', .022, .3],
  [3.05, '#2a161c', '#0e070a', '#ff9d6e', .6, .5, .34, '#0d0709', .042, .35],
  [4.5, '#2b1a17', '#0e0808', '#ffb075', .55, .5, .38, '#0c0707', .04, .35],
  [5.4, '#2d1c12', '#0d0806', '#ffd067', .5, .5, .42, '#0b0705', .034, .35],
  [5.78, '#33200f', '#150d07', '#ffc45a', .5, .5, .4, '#100a05', .03, .3],
  [5.98, '#3a2110', '#190e08', '#ffc45a', .5, .5, .4, '#150b06', .026, .3],
  [6.1, '#b9906d', '#d2b28f', '#ffd9b0', .62, .5, .3, '#c9a684', .003, .1],
  [6.9, '#c39b76', '#dcc09d', '#ffdcb6', .62, .5, .28, '#d2b391', .003, .1],
  [7.7, '#f2e3cf', '#ecd0b2', '#ffe1c2', .5, .5, .3, '#f0ddc6', .003, .1],
  [8.6, '#fbe9d7', '#f5c9a5', '#ffd8b4', .5, .55, .45, '#f8dcc0', .003, .1],
  [9.6, '#f6ede0', '#efdcc6', '#ffe3c6', .5, .55, .35, '#f3e4d0', .003, .1],
  [10, '#f6ede0', '#efdcc6', '#ffe3c6', .5, .55, .35, '#f3e4d0', .003, .1],
].map((k) => ({ t: k[0], top: hex(k[1]), bot: hex(k[2]), gc: hex(k[3]), gp: [k[4], k[5], k[6]], fog: hex(k[7]), fogD: k[8], vig: k[9] }));

const CAM = [
  // T, pos, target, fov(deg), focus, aperture
  [0.00, [0, 36, 11], [0, 0, 0.5], 34, 36, 1.5],
  [0.55, [1, 24, 8.5], [0.5, 0, 0], 33, 24, 2.2],
  [1.00, [2.5, 17, 8], [1, 0, -0.5], 32, 17, 3],
  [1.50, [-3, 14, 9], [0, 0, 0], 32, 14, 3],
  [1.95, [-7, 9.5, 13], [0, 2.5, 0], 34, 16, 3.2],
  [2.80, tract(sCam(2.8)).c, tract(sCam(2.8) + 15).c, 46, 12, 1.5], // on the way in (wayCam drives T < 3)
  [2.90, tract(sCam(2.9)).c, tract(sCam(2.9) + 15).c, 46, 12, 1.5],
  [3.00, [...at(-1, 0, .3)], [...at(-20)], 46, 14, 1.6],
  [3.30, [...at(-15, 0, .4)], [...at(-28, 0, 0)], 42, 12, 3.5], // tight: absorption focus
  [3.95, [...at(-18, .1, .3)], [...at(-28, 0, 0)], 48, 10, 4.0], // wide peek before transition
  [4.05, [...at(-30, 0, .2)], [...at(-46)], 44, 16, 2.5], // deep focus: gold fibre path
  [4.40, [...at(-44, .3, .2)], [...at(-60)], 46, 16, 3.2],
  [4.72, [...at(-52, 0, .4)], [...at(-62)], 50, 10, 5.5], // wide+shallow: fermentation cloud
  [5.00, [...at(-72, 0, .2)], [...at(-95)], 44, 20, 2.0], // deep: SCFA distinct beat
  [5.30, [...at(-94, 0, .3)], [...at(-116)], 46, 16, 3],
  [5.62, [...at(-104, .3, .3)], [...at(-124)], 46, 12, 3.5],
  [5.90, [...at(-121)], [...at(-147)], 46, 20, 2.4],
  [6.02, [...at(-141)], [...at(-167)], 47, 22, 2.0], // gathering speed towards the light
  [6.10, [...at(-162.2)], [...at(-190)], 48, 24, 1.5], // through the mouth (TUN.END)
  [6.30, [...at(-172, 0, .5)], [...at(-200)], 46, 20, 1.5],
  [7.00, [...at(-176, 0, .5)], [...at(-206)], 46, 20, 1.5],
  [10.0, [...at(-180, 0, .5)], [...at(-212)], 46, 20, 1.5],
];

function cr(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}
function camAt(T) {
  let i = 0;
  while (i < CAM.length - 2 && T >= CAM[i + 1][0]) i++;
  const k0 = CAM[Math.max(i - 1, 0)], k1 = CAM[i], k2 = CAM[Math.min(i + 1, CAM.length - 1)], k3 = CAM[Math.min(i + 2, CAM.length - 1)];
  const u = clamp((T - k1[0]) / Math.max(k2[0] - k1[0], 1e-4));
  const v = (j) => Array.isArray(k1[j]) ? k1[j].map((_, a) => cr(k0[j][a], k1[j][a], k2[j][a], k3[j][a], smooth(u) * .35 + u * .65)) : cr(k0[j], k1[j], k2[j], k3[j], smooth(u) * .35 + u * .65);
  return { pos: v(1), tgt: v(2), fov: v(3), focus: v(4), aper: v(5) };
}
function palAt(T) {
  let i = 0;
  while (i < PAL.length - 2 && T >= PAL[i + 1].t) i++;
  const a = PAL[i], b = PAL[i + 1], u = smooth(clamp((T - a.t) / Math.max(b.t - a.t, 1e-4)));
  const m = (x, y) => x.map((v, j) => lerp(v, y[j], u));
  return { top: m(a.top, b.top), bot: m(a.bot, b.bot), gc: m(a.gc, b.gc), gp: m(a.gp, b.gp), fog: m(a.fog, b.fog), fogD: lerp(a.fogD, b.fogD, u), vig: lerp(a.vig, b.vig, u) };
}
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ── stage factory ───────────────────────────────────────────────────────────
export function createStage(canvas) {
  const gl = getGL(canvas);
  if (!gl) return null;
  // Shaders compile in the background; poll() turns true when every program is ready to draw.
  const P = {}, pending = {};
  for (const k in SRC) pending[k] = programStart(gl, SRC[k][0], SRC[k][1]);
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const status = { ready: false, failed: false };
  function poll() {
    if (status.ready || status.failed) return status.ready;
    if (par) for (const k in pending) if (!gl.getProgramParameter(pending[k].p, par.COMPLETION_STATUS_KHR)) return false;
    try { for (const k in pending) P[k] = programFinish(gl, pending[k]); }
    catch (e) { console.error(e); status.failed = true; return false; }
    for (const k of ['tube', 'gullet', 'glow']) { gl.useProgram(P[k].p); gl.uniform1i(P[k].u.uN, 0); }
    status.ready = true;
    return true;
  }

  // one texture for the whole stage, left bound on unit 0
  gl.activeTexture(gl.TEXTURE0); noiseVolume(gl);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  function group(data, n) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const F = 4, S = STRIDE * F, layout = [[1, 3, 0], [2, 3, 3], [3, 3, 6], [4, 4, 9], [5, 4, 13], [6, 3, 17], [7, 3, 20]];
    for (const [loc, size, off] of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, off * F); gl.vertexAttribDivisor(loc, 1); }
    gl.bindVertexArray(null);
    return { vao, n };
  }

  const rr = rng(20260930);
  const food = buildFood(rr), wall = buildWall(rr), micro = buildMicro(rr), strand = buildStrand(rr), scfa = buildScfa(rr), dust = buildDust(rr);
  const G = {
    foodRod: group(food.rods, food.nr), foodOrb: group(food.orbs, food.no),
    wall: group(wall.data, wall.n), villi: group(wall.gut, wall.ng), microRod: group(micro.rods, micro.nr), microOrb: group(micro.orbs, micro.no),
    strand: group(strand.data, strand.n), scfa: group(scfa.data, scfa.n), dust: group(dust.data, dust.n),
  };
  const quadVAO = gl.createVertexArray();
  gl.bindVertexArray(quadVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const emptyVAO = gl.createVertexArray();
  const TUBE = { ring: 114, seg: TUN.SEG, gullet: GULLET.N };
  const END = cl(TUN.END);

  const V = new Float32Array(16), Pm = new Float32Array(16);
  let W = 1, H = 1;
  const S = { q: 1, dpr: 1 };
  const state = { tone: 0, bg: [1, 1, 1], portal: null, passed: false, blank: false };

  function resize(w, h, dpr) {
    const nextW = Math.max(2, Math.floor(w * dpr)), nextH = Math.max(2, Math.floor(h * dpr));
    if (nextW === W && nextH === H && S.dpr === dpr) return;
    W = nextW; H = nextH;
    canvas.width = W; canvas.height = H; S.dpr = dpr;
    gl.viewport(0, 0, W, H);
  }

  const u1 = (p, n, v) => { const l = P[p].u[n]; if (l != null) gl.uniform1f(l, v); };
  const u3 = (p, n, v) => { const l = P[p].u[n]; if (l != null) gl.uniform3f(l, v[0], v[1], v[2]); };
  const u4 = (p, n, v) => { const l = P[p].u[n]; if (l != null) gl.uniform4f(l, v[0], v[1], v[2], v[3]); };
  const u2 = (p, n, a, b) => { const l = P[p].u[n]; if (l != null) gl.uniform2f(l, a, b); };

  function common(name, c, T, time, vis) {
    gl.useProgram(P[name].p);
    const u = P[name].u;
    gl.uniformMatrix4fv(u.uV, false, V); gl.uniformMatrix4fv(u.uP, false, Pm);
    u2(name, 'uRes', W, H); u1(name, 'uT', time); u1(name, 'uFocus', c.focus); u1(name, 'uAper', c.aper * S.dpr / 1.5 * 1.0);
    u3(name, 'uCam', c.pos); u1(name, 'uVis', vis); u1(name, 'uFogD', c.fogD);
    u3(name, 'uFog', c.fog); u1(name, 'uRim', name.startsWith('micro') || name === 'wall' ? 0.28 : name === 'strand' ? 0.6 : 1); u3(name, 'uLight', [-.35, .65, .7]); u1(name, 'uGlow', c.glow); u1(name, 'uExpo', c.expo);
  }
  const draw = (g, frac) => { gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.max(0, Math.floor(g.n * frac))); };

  function frame(s) {
    const { T, time, sideAt, layout, lens, pointer } = s;
    // Out of the tunnel and settled on the glass: nothing of ours is on screen any more.
    // Clear once and leave the GPU to the film.
    if (T > EXIT.settled + .02) {
      if (!state.blank) { gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); state.blank = true; }
      const pl = palAt(T); state.portal = null; state.passed = true; state.tone = lum([(pl.top[0] + pl.bot[0]) / 2, (pl.top[1] + pl.bot[1]) / 2, (pl.top[2] + pl.bot[2]) / 2]);
      return state;
    }
    state.blank = false;
    const q = S.q;
    const way = T < WAY.T1;                          // from the plate to the gut the camera rides the way in
    const cam = way ? wayCam(T) : camAt(T);
    const pal = palAt(T);
    const asp = W / H;
    // subject placement: text side → shift the subject the other way
    const side = sideAt(T);            // -1 text left, +1 text right, 0 centred
    const stack = layout === 'stack';
    const sx = stack ? 0 : -side * 0.3 * (1 + 0.0);
    // On a phone the tunnel sits in the upper half above the text; on the way out it drifts to the
    // middle, so the opening swallows the whole screen evenly.
    const sy = stack ? 0.34 * (1 - sstep(5.86, 6.08, T)) : 0;
    const px = (pointer[0] || 0) * 0.012, py = (pointer[1] || 0) * 0.008;
    persp(Pm, cam.fov * Math.PI / 180 * (stack ? (1.18 + .52 * sstep(2.85, 3.05, T) * (1 - sstep(3.95, 4.15, T))) : 1), asp, 0.25, 420, sx + px, sy + py);
    const pos = cam.pos.slice();
    pos[0] += (pointer[0] || 0) * 0.35; pos[1] += (pointer[1] || 0) * 0.2;
    lookAt(V, pos, cam.tgt, cam.up || [0, 1, 0]);
    // near-vertical look direction: use z-up hint to avoid degenerate basis
    const dl = norm3([cam.tgt[0] - pos[0], cam.tgt[1] - pos[1], cam.tgt[2] - pos[2]]);
    if (!cam.up && Math.abs(dl[1]) > 0.985) lookAt(V, pos, cam.tgt, [0, 0, -1]);

    // Project the real tunnel mouth through this frame's camera: [x, y] from the top-left (0..1),
    // radius as a share of the canvas height, and distance. null once it is behind the camera.
    state.passed = pos[2] < TUN.END + .4;
    state.portal = null;
    if (T > EXIT.see - .1 && !state.passed) {
      const x = V[0]*END[0] + V[4]*END[1] + V[8]*END[2] + V[12];
      const y = V[1]*END[0] + V[5]*END[1] + V[9]*END[2] + V[13];
      const z = V[2]*END[0] + V[6]*END[1] + V[10]*END[2] + V[14];
      if (z < -.3) state.portal = [(1 + (Pm[0]*x + Pm[8]*z)/-z)/2, (1 - (Pm[5]*y + Pm[9]*z)/-z)/2, 7.0 * Pm[5] / (2 * -z), -z];
    }

    const L = lum([(pal.top[0] + pal.bot[0]) / 2, (pal.top[1] + pal.bot[1]) / 2, (pal.top[2] + pal.bot[2]) / 2]);
    state.tone = L; state.bg = [(pal.top[0] + pal.bot[0]) / 2, (pal.top[1] + pal.bot[1]) / 2, (pal.top[2] + pal.bot[2]) / 2];

    const dark = 1 - sstep(.3, .5, L);
    const c = { pos, tgt: cam.tgt, focus: cam.focus, aper: cam.aper, fog: pal.fog, fogD: pal.fogD, glow: dark * .22 + .06, expo: 1 };

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    // From EXIT.see on the background is a window: the film behind the canvas shows through the mouth.
    const hole = sstep(EXIT.see, EXIT.see + .2, T);
    if (T > 2.12) {
      // Once past the lips the wall covers everything but the far opening, so a full-screen
      // background pass would be painted over: a plain clear does the same job for free.
      const a = 1 - hole;
      gl.clearColor(pal.fog[0] * a, pal.fog[1] * a, pal.fog[2] * a, a); gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      gl.useProgram(P.bg.p);
      u3('bg', 'uTop', pal.top); u3('bg', 'uBot', pal.bot); u3('bg', 'uGlowC', pal.gc); u3('bg', 'uGlowP', pal.gp); u1('bg', 'uAsp', asp); u1('bg', 'uVig', pal.vig); u1('bg', 'uHole', hole);
      gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const w = sstep;
    // weights
    // Food appears after video fades out (~T=1.7); mix drives bead→gut trajectory.
    const foodVis = (1 - w(2.95, 3.15, T));
    const plateVis = 0; // Opening plate is the authored meal illustration.
    // The wall stays solid until the camera is out: its own edge is the frame around the film.
    const wallVis = state.passed ? 0 : w(1.9, 2.04, T);   // the mouth opens under the food
    const exitLight = w(5.2, 5.8, T);
    const microStage = w(2.8, 3.3, T), microVis = w(2.75, 3.05, T) * (1 - w(5.92, 6.08, T));
    const hero = w(3.0, 3.2, T) * (1 - w(3.95, 4.1, T));
    const grey = w(3.55, 3.75, T) * (1 - w(3.95, 4.1, T));
    const s0 = w(3.45, 3.75, T) * (1 - w(4.0, 4.25, T));
    const s1 = w(4.10, 4.24, T) * (1 - w(4.45, 4.65, T));
    const s2 = w(5.05, 5.4, T) * (1 - w(5.9, 6.1, T));
    const inCh5 = T >= 5.0;
    const strVis = inCh5 ? w(5.0, 5.15, T) * (1 - w(5.8, 5.95, T)) : w(4.05, 4.20, T) * (1 - w(4.40, 4.60, T));
    const scfaVis = w(4.28, 4.40, T) * (1 - w(4.95, 5.1, T));
    const kiwiVis = w(5.28, 5.4, T) * (1 - w(5.75, 5.9, T));
    const dustVis = 0.9 * (1 - w(6.0, 6.1, T)); // nothing floats in front of the film once we are out
    const dustCol = dark > .5 ? [1, .72, .5] : [1, .78, .58];

    // plate disc
    if (plateVis > 0.01) {
      gl.useProgram(P.disc.p);
      gl.uniformMatrix4fv(P.disc.u.uV, false, V); gl.uniformMatrix4fv(P.disc.u.uP, false, Pm);
      u1('disc', 'uR', food.plateR * 1.32); u1('disc', 'uVis', plateVis);
      gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // tunnel membrane + villi
    if (wallVis > 0.01) {
      // daylight falls in through the mouth; the small intestine keeps a soft glow of its own until the old tunnel
      const amb = Math.max(L * (1 - w(2.2, 2.6, T)), .2 * (1 - w(2.95, 3.3, T)));
      // far part first. From the gullet the tube cannot be seen until the stomach; by 2.8 the gullet is behind us.
      for (const nm of T < 2.16 ? ['gullet'] : T < 2.8 ? ['tube', 'gullet'] : ['tube']) {
        gl.useProgram(P[nm].p);
        gl.uniformMatrix4fv(P[nm].u.uV, false, V); gl.uniformMatrix4fv(P[nm].u.uP, false, Pm);
        u1(nm, 'uWall', wallVis); u3(nm, 'uCam', pos); u3(nm, 'uFog', pal.fog); u1(nm, 'uFogD', pal.fogD); u1(nm, 'uT', time);
        u3(nm, 'uEnd', END); u1(nm, 'uExit', exitLight); u1(nm, 'uAmb', amb);
        gl.bindVertexArray(emptyVAO); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, TUBE.ring, nm === 'tube' ? TUBE.seg : TUBE.gullet);
      }
    }
    if (wallVis > 0.01) {
      common('wall', c, T, time, 1);
      // nothing hides them behind the wall, so each set only shows once the camera is in its stretch
      u1('wall', 'uWall', wallVis * w(2.6, 2.9, T));
      draw(G.wall, q * 0.7);
      if (T > 2.3 && T < 3.4) { u1('wall', 'uWall', wallVis * w(2.3, 2.44, T)); draw(G.villi, 1); }
    }
    // microbes
    if (microVis > 0.01) {
      const heroAnchor = at(-28);
      const A0 = [heroAnchor[0] + 2.4, heroAnchor[1] + .5, heroAnchor[2]], A1 = at(-60), A2 = at(-126);
      for (const nm of ['microOrb', 'microRod']) {
        common(nm, c, T, time, microVis);
        u1(nm, 'uDimM', lerp(1, 0.4, hero) * lerp(1, 0.55, Math.max(s1, s2))); u3(nm, 'uAS', [s0, s1, s2]); u3(nm, 'uA0', A0); u3(nm, 'uA1', A1); u3(nm, 'uA2', A2); u1(nm, 'uMicro', microStage);
        draw(G[nm], q * 0.62);
      }
    }
    // hero + streams
    if (hero > 0.01 || strVis > 0.01) {
      common('strand', c, T, time, 1);
      u3('strand', 'uHero', at(-28)); u4('strand', 'uRope', [hero, grey, hero, 0]);
      u1('strand', 'uPulse', s0);
      if (inCh5) { u3('strand', 'uSVis', [strVis, 0, 0]); u3('strand', 'uSpd', [1.0, 0.42, 0.2]); u2('strand', 'uStream', pos[2] - 11, 60); u1('strand', 'uDiff', 1); }
      else { u3('strand', 'uSVis', [strVis, 0, 0]); u3('strand', 'uSpd', [.5, .5, .5]); u2('strand', 'uStream', pos[2] - 11, 44); u1('strand', 'uDiff', 0); }
      draw(G.strand, 1);
    }
    if (scfaVis > 0.01) {
      common('scfa', c, T, time, 1); u1('scfa', 'uScfa', scfaVis);
      draw(G.scfa, q);
    }
    // food
    if (foodVis > 0.01) {
      for (const nm of ['foodOrb', 'foodRod']) {
        common(nm, c, T, time, foodVis);
        u1(nm, 'uS', sFood(T)); u1(nm, 'uDig', w(2.17, 2.31, T)); u1(nm, 'uAbs', w(2.4, 2.72, T)); u1(nm, 'uChain', 1); u1(nm, 'uBorn', w(WAY.BORN + .02, 1.42, T));
        draw(G[nm], 1);
      }
    }
    // kiwi
    if (kiwiVis > 0.01) {
      gl.useProgram(P.kiwi.p);
      gl.uniformMatrix4fv(P.kiwi.u.uV, false, V); gl.uniformMatrix4fv(P.kiwi.u.uP, false, Pm);
      u3('kiwi', 'uFog', pal.fog); u1('kiwi', 'uFogK', 0.12);
      const base = at(-113);
      const kk = [[[-3.4, .9, 0], [.98, .87, .34], [.88, .7, .16], .2], [[2.4, -.5, -2.2], [.72, .86, .38], [.4, .62, .17], -.15]];
      gl.bindVertexArray(quadVAO);
      kk.forEach((k, i) => {
        const bob = Math.sin(time * .5 + i * 2) * .12;
        u3('kiwi', 'uPos', [base[0] + k[0][0], base[1] + k[0][1] + bob, base[2] + k[0][2]]);
        u1('kiwi', 'uS', 2.0 - i * .1); u3('kiwi', 'uA', k[1]); u3('kiwi', 'uB', k[2]); u1('kiwi', 'uVis', kiwiVis); u1('kiwi', 'uRot', k[3] + time * .05 * (i ? -1 : 1));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
    // dust (bokeh)
    if (dustVis > .01) { common('dust', c, T, time, 1); u1('dust', 'uDust', dustVis); u3('dust', 'uDustCol', dustCol); draw(G.dust, q); }
    // light pouring in from the mouth, then a breath of over-exposure as the camera comes out
    const pr = state.portal;
    const glowK = hole * (pr ? sstep(.6, 5, pr[3]) : 0);
    const flash = w(5.98, 6.09, T) * (1 - w(6.1, 6.3, T)) * .13;
    if (glowK > .004 || flash > .004) {
      gl.useProgram(P.glow.p);
      u3('glow', 'uMouth', pr ? [pr[0], 1 - pr[1], pr[2]] : [.5, .5, 9]); u1('glow', 'uAsp', asp);
      u1('glow', 'uK', glowK); u1('glow', 'uIn', pr ? lerp(.45, 1, sstep(.04, .3, pr[2])) : 1);
      u1('glow', 'uFlash', flash); u1('glow', 'uT', time);
      // while the opening is still far, its light only reaches a small part of the screen
      const box = pr && flash <= .004 && pr[2] < .12;
      if (box) {
        const rad = pr[2] * H * 9;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(pr[0] * W - rad), Math.floor((1 - pr[1]) * H - rad), Math.ceil(rad * 2), Math.ceil(rad * 2));
      }
      gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (box) gl.disable(gl.SCISSOR_TEST);
    }

    gl.bindVertexArray(null);
    return state;
  }

  return { frame, resize, poll, status, S, gl };
}
