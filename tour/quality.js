// One light renderer: adapt resolution only, without rebuilding the house or adding effects.
// Everyone starts at level 2, about as light as a phone or an old laptop needs. A device that keeps full speed is
// given a sharper picture within seconds; one that slows down after a step up goes back and stays there.
export const PIXEL_LEVELS = [2, 1.5, 1.1, 0.75];
const PHONE_LEVELS = [2, 1.6, 1.1, .75];
// Most pixels drawn per frame at each level. Large screens should not overwhelm the GPU, whatever their DPR.
const BUDGET = [5_200_000, 3_000_000, 1_800_000, 1_000_000];
const PHONE_BUDGET = [1_400_000, 1_000_000, 700_000, 500_000];

export function createGovernor(mobile = false) {
  return {level: 2, ema: 1 / 60, slow: 0, fast: 0, cooldown: 2, best: 0, wait: 2.5};
}

export function updateGovernor(g, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return false;
  // Slow devices can take >250 ms per frame; those samples must not be discarded.
  const dt = Math.min(seconds, 0.5);
  g.ema += (dt - g.ema) * 0.12;
  g.cooldown = Math.max(0, g.cooldown - dt);
  // One long hitch (a room arriving) is not a slow device: only frames that are slow themselves count.
  g.slow = g.ema > 1 / 48 ? g.slow + (dt > 1 / 48 ? dt : 0) : 0;
  g.fast = g.ema < 1 / 59 ? g.fast + dt : 0;
  if (g.slow >= 0.65 && g.level < PIXEL_LEVELS.length - 1) {
    // too much for this device: do not try that level again, and be slow to try any other
    if (g.level < 2) g.best = g.level + 1;
    g.level++; g.slow = g.fast = 0; g.cooldown = 15; g.wait = 10; return true;
  }
  if (!g.cooldown && g.fast >= g.wait && g.level > g.best) {
    g.level--; g.slow = g.fast = 0; g.cooldown = g.wait > 5 ? 15 : 2; return true;
  }
  return false;
}

export function pixelRatio({width, height, dpr, mobile, level = 2}) {
  const cap = (mobile ? PHONE_LEVELS : PIXEL_LEVELS)[level], budget = (mobile ? PHONE_BUDGET : BUDGET)[level];
  return Math.min(dpr || 1, cap, Math.sqrt(budget / Math.max(1, width * height)));
}
