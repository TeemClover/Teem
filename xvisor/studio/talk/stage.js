// Draws one output picture: the video upright and filling 9:16, then the subtitle on top.
// WebGL, because Safari spends about 30 ms a picture handing a 2D canvas to the encoder and about 5 ms this way.
import { FRAME, easeOut } from '../engine/layout.js';
import { drawCaption, BAND } from './caption.js';

const VERTEX = `#version 300 es
uniform vec2 half_, size, move; uniform vec3 view; uniform vec4 band; uniform bool words; out vec2 uv;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  if (words) { uv = vec2(q.x + 1., 1. - q.y) / 2.; gl_Position = vec4(q.x, mix(band.x, band.y, (q.y + 1.) / 2.) + move.y, 0, 1); return; }
  vec2 p = vec2(q.x, -q.y) * half_ / view.z;
  uv = vec2(p.x * view.x + p.y * view.y, p.y * view.x - p.x * view.y) / size + .5;
  gl_Position = vec4(q, 0, 1);
}`;
const FRAGMENT = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D image; uniform float show; out vec4 color;
void main() { color = texture(image, uv) * show; }`;

export function createStage(width, height) {
  const make = (w, h) => globalThis.OffscreenCanvas ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const canvas = make(width, height), gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw Object.assign(new Error('no-webgl'), { code: 'encoder' });
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Object.assign(new Error(gl.getProgramInfoLog(program) || 'shader'), { code: 'encoder' });
  gl.useProgram(program);
  gl.viewport(0, 0, width, height);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = Object.fromEntries(['half_', 'size', 'move', 'view', 'band', 'words', 'show'].map(n => [n, gl.getUniformLocation(program, n)]));
  const texture = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const picture = texture(), words = texture();
  const scale = width / FRAME.w, sheet = make(width, Math.round((BAND.bottom - BAND.top) * scale)), pen = sheet.getContext('2d');
  gl.uniform2f(at.half_, width / 2, height / 2);
  gl.uniform4f(at.band, 1 - 2 * BAND.bottom / FRAME.h, 1 - 2 * BAND.top / FRAME.h, 0, 0);
  let written = null;

  return {
    canvas,
    draw(frame, rotation, zoom, phrase, age) {
      const w = frame.displayWidth, h = frame.displayHeight, turned = rotation % 180 !== 0, angle = rotation * Math.PI / 180;
      const fill = Math.max(width / (turned ? h : w), height / (turned ? w : h)) * zoom;
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.uniform1i(at.words, 0);
      gl.uniform2f(at.size, w, h);
      gl.uniform3f(at.view, Math.cos(angle), Math.sin(angle), fill);
      gl.uniform1f(at.show, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!phrase) return;
      gl.bindTexture(gl.TEXTURE_2D, words);
      if (written !== phrase) {
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, sheet.width, sheet.height);
        pen.setTransform(scale, 0, 0, scale, 0, -BAND.top * scale);
        drawCaption(pen, phrase);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
        written = phrase;
      }
      const p = easeOut(age / 0.16);
      gl.enable(gl.BLEND);
      gl.uniform1i(at.words, 1);
      gl.uniform2f(at.move, 0, -(1 - p) * 28 / FRAME.h);
      gl.uniform1f(at.show, 0.25 + 0.75 * p);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    lost: () => gl.isContextLost(),
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  };
}
