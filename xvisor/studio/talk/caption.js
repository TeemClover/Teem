// Subtitle look: Kanit 600, white with a soft dark edge, one stressed word in light blue, low enough to stay off the face.
import { fitText, FRAME, easeOut } from '../engine/layout.js';

const FAMILY = '"XS Kanit Sub","Kanit","Noto Sans Thai","Thonburi",sans-serif';
let ready = null;
export function loadCaptionFont() {
  return ready ||= Promise.all([
    ['/assets/fonts/site/kanit-thai-600.woff2', 'U+0E01-0E5B,U+200C-200D,U+25CC'],
    ['/assets/fonts/site/kanit-latin-600.woff2', 'U+0000-00FF,U+2000-206F,U+2122']
  ].map(([url, unicodeRange]) => { const f = new FontFace('XS Kanit Sub', `url(${url}) format("woff2")`, { weight: '600', unicodeRange }); document.fonts.add(f); return f.load(); }));
}

export function drawCaption(ctx, raw, age = 1) {
  const text = raw.replace(/\*/g, '').trim(), strong = (raw.match(/\*([^*]+)\*/) || [])[1]?.trim();
  if (!text) return;
  ctx.save();
  ctx.scale(ctx.canvas.width / FRAME.w, ctx.canvas.height / FRAME.h);
  const font = size => `600 ${size}px ${FAMILY}`;
  const fit = fitText(text, (s, size) => { ctx.font = font(size); return ctx.measureText(s).width; }, { maxSize: 78, minSize: 54, maxW: 860, maxLines: 2 });
  const step = fit.size * 1.36, mid = 1360, p = easeOut(age / 0.16);
  ctx.font = font(fit.size);
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.25 + 0.75 * p;
  fit.lines.forEach((line, i) => {
    const w = ctx.measureText(line).width, x = FRAME.w / 2 - w / 2, y = mid + (i - (fit.lines.length - 1) / 2) * step + fit.size * 0.35 + (1 - p) * 14;
    ctx.shadowColor = 'rgba(4,11,31,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
    ctx.strokeStyle = 'rgba(4,11,31,.82)'; ctx.lineWidth = 11;
    ctx.strokeText(line, x, y);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#fff';
    ctx.fillText(line, x, y);
    // The stressed word is the same line painted again in blue through a window, so Thai marks never shift.
    const at = strong ? line.indexOf(strong) : -1;
    if (at >= 0) {
      const a = ctx.measureText(line.slice(0, at)).width, b = ctx.measureText(line.slice(0, at + strong.length)).width;
      ctx.save();
      ctx.beginPath(); ctx.rect(x + a, y - fit.size * 1.5, b - a, fit.size * 2.2); ctx.clip();
      ctx.fillStyle = '#8fc6ff';
      ctx.fillText(line, x, y);
      ctx.restore();
    }
  });
  ctx.restore();
}
