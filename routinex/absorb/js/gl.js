// Minimal WebGL2 helpers + tiny mat4/vec3 kit. Column-major, right-handed, like GL.

export function getGL(canvas) {
  try {
    return canvas.getContext('webgl2', {
      // alpha: the glass film sits behind the canvas and shows through the tunnel mouth
      alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
      powerPreference: matchMedia('(max-width: 820px), (pointer: coarse)').matches ? 'low-power' : 'default', preserveDrawingBuffer: false,
    });
  } catch (e) { return null; }
}

// Programs are built in two steps so the page never waits on the shader compiler:
// programStart() hands the sources to the driver and returns at once; programFinish() is called
// once the driver reports it is done (KHR_parallel_shader_compile) and only then reads the result.
function shader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

export function programStart(gl, vs, fs) {
  const p = gl.createProgram();
  const sv = shader(gl, gl.VERTEX_SHADER, vs), sf = shader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, sv);
  gl.attachShader(p, sf);
  gl.bindAttribLocation(p, 0, 'aQuad');
  gl.bindAttribLocation(p, 1, 'aH0');
  gl.bindAttribLocation(p, 2, 'aH1');
  gl.bindAttribLocation(p, 3, 'aH2');
  gl.bindAttribLocation(p, 4, 'aP');
  gl.bindAttribLocation(p, 5, 'aQ');
  gl.bindAttribLocation(p, 6, 'aC');
  gl.bindAttribLocation(p, 7, 'aDir');
  gl.linkProgram(p);
  return { p, sv, sf };
}

export function programFinish(gl, { p, sv, sf }) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(p) + '\n' + (gl.getShaderInfoLog(sv) || '') + '\n' + (gl.getShaderInfoLog(sf) || ''));
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

// Smooth noise baked once into a small repeating volume: value in A, slope in RGB.
// The wall shader reads it with a couple of texture fetches instead of computing noise per pixel,
// which is what keeps the gut scene light on slow GPUs.
export function noiseVolume(gl, N = 48) {
  const r = rng(90210);
  const lattice = (c) => { const a = new Float32Array(c * c * c); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const octs = [[6, .66, lattice(6)], [12, .34, lattice(12)]];
  const v = new Float32Array(N * N * N);
  for (const [c, amp, L] of octs) {
    const i0 = new Int32Array(N), i1 = new Int32Array(N), w = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = i * c / N, f = x - Math.floor(x); i0[i] = Math.floor(x) % c; i1[i] = (i0[i] + 1) % c; w[i] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let z = 0, o = 0; z < N; z++) {
      const z0 = i0[z] * c * c, z1 = i1[z] * c * c, wz = w[z];
      for (let y = 0; y < N; y++) {
        const y0 = i0[y] * c, y1 = i1[y] * c, wy = w[y];
        for (let x = 0; x < N; x++, o++) {
          const x0 = i0[x], x1 = i1[x], wx = w[x];
          const a = L[z0 + y0 + x0] + (L[z0 + y0 + x1] - L[z0 + y0 + x0]) * wx, b = L[z0 + y1 + x0] + (L[z0 + y1 + x1] - L[z0 + y1 + x0]) * wx;
          const d = L[z1 + y0 + x0] + (L[z1 + y0 + x1] - L[z1 + y0 + x0]) * wx, e = L[z1 + y1 + x0] + (L[z1 + y1 + x1] - L[z1 + y1 + x0]) * wx;
          const p = a + (b - a) * wy, q = d + (e - d) * wy;
          v[o] += amp * (p + (q - p) * wz);
        }
      }
    }
  }
  const px = new Uint8Array(N * N * N * 4), NN = N * N, G = 2.4; // G: slope scale, undone in the shader
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    const xm = (x + N - 1) % N, xp = (x + 1) % N, ym = (y + N - 1) % N, yp = (y + 1) % N, zm = (z + N - 1) % N, zp = (z + 1) % N;
    const gx = v[z * NN + y * N + xp] - v[z * NN + y * N + xm], gy = v[z * NN + yp * N + x] - v[z * NN + ym * N + x], gz = v[zp * NN + y * N + x] - v[zm * NN + y * N + x];
    px[o * 4] = clamp(gx * G + .5) * 255; px[o * 4 + 1] = clamp(gy * G + .5) * 255; px[o * 4 + 2] = clamp(gz * G + .5) * 255; px[o * 4 + 3] = clamp(v[o]) * 255;
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.generateMipmap(gl.TEXTURE_3D);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  return t;
}

// ---- math -------------------------------------------------------------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => x * x * (3 - 2 * x);
export const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a)));

export function persp(out, fovy, aspect, near, far, sx = 0, sy = 0) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect; out[5] = f;
  out[8] = -sx; out[9] = -sy;
  out[10] = (far + near) * nf; out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function lookAt(out, e, t, up) {
  let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
  out[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
  out[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
  out[15] = 1;
  return out;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hex(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
