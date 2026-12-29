// Finds where the person is actually speaking, on the device. An AI is often a few tenths of a second off,
// so every cut is moved to the nearest gap in the speech before anything is cut.
import { sampleReader, writeMp4 } from './mp4.js';

export const HOP = 0.01;

// The sound copied out as a small .m4a. It is not re-encoded. `from`/`to` are sample indexes.
export async function soundOnly(clip, from = 0, to = clip.audio.count) {
  const { audio } = clip, read = sampleReader(clip.file, audio, 2 << 20), samples = [];
  for (let i = from; i < to; i++) samples.push({ data: (await read(i)).slice(), duration: audio.delta, key: 1 });
  return writeMp4([{ kind: 'soun', timescale: audio.timescale, channels: audio.channels, config: audio.config, samples }]);
}

function decoder() {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  for (const rate of [16000, 44100]) { try { return new Ctx(1, 1, rate); } catch { /* older Safari only takes common rates */ } }
  throw Object.assign(new Error('no-audio-decoder'), { code: 'no-audio-decoder' });
}

// Loudness in dB for every 10 ms of the clip, decoded 30 s at a time so a long clip stays small in memory.
export async function loudness(clip, onProgress) {
  const { audio } = clip, step = audio.delta / audio.timescale, per = Math.round(30 / step);
  const level = new Float32Array(Math.ceil(clip.duration / HOP) + 1).fill(-90), ctx = decoder();
  for (let from = 0; from < audio.count; from += per) {
    const lead = Math.min(4, from), to = Math.min(audio.count, from + per); // a few frames of run-up for the AAC decoder
    const buffer = await ctx.decodeAudioData(await (await soundOnly(clip, from - lead, to)).arrayBuffer());
    const data = buffer.getChannelData(0), right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null, size = Math.round(buffer.sampleRate * HOP);
    const start = audio.time[from - lead], skip = lead * step;
    for (let at = 0; at + size <= data.length; at += size) {
      const t = at / buffer.sampleRate;
      if (t < skip) continue;
      let sum = 0;
      for (let k = at; k < at + size; k++) { const s = right ? (data[k] + right[k]) / 2 : data[k]; sum += s * s; }
      const i = Math.round((start + t) / HOP);
      if (i >= 0 && i < level.length) level[i] = 10 * Math.log10(sum / size + 1e-9);
    }
    onProgress?.(to / audio.count);
  }
  return level;
}

// Stretches of speech [start, end] in seconds. Gaps shorter than `gap` are inside a phrase and do not count.
export function speech(level, { gap = 0.16, blip = 0.08 } = {}) {
  const sorted = Float32Array.from(level).sort(), at = p => sorted[Math.floor((sorted.length - 1) * p)];
  const floor = Math.max(at(0.05), -75), loud = at(0.9);
  const bar = floor + Math.max(6, (loud - floor) * 0.35);
  const spans = [];
  for (let i = 0; i < level.length; i++) {
    if (level[i] < bar) continue;
    const last = spans[spans.length - 1];
    if (last && (i - last[1]) * HOP <= gap) last[1] = i + 1; else spans.push([i, i + 1]);
  }
  return spans.filter(([a, b]) => (b - a) * HOP >= blip).map(([a, b]) => [a * HOP, b * HOP]);
}

const nearest = (list, t, reach) => list.reduce((best, x) => Math.abs(x - t) <= reach && (best === null || Math.abs(x - t) < Math.abs(best - t)) ? x : best, null);

// Move each cut to the nearest start/end of speech. `reach` is how far off the AI may be.
export function snapCuts(cuts, spans, duration, { reach = 0.6, before = 0.08, after = 0.14 } = {}) {
  const starts = spans.map(s => s[0]), ends = spans.map(s => s[1]);
  return cuts.map(cut => {
    const s = nearest(starts, cut.start, reach);
    const e = nearest(ends.filter(x => x > (s ?? cut.start) + 0.2), cut.end, reach);
    // Never reach into the neighbouring phrase: stop halfway across the gap.
    const prevEnd = s === null ? null : ends.filter(x => x <= s).pop(), nextStart = e === null ? null : starts.find(x => x >= e);
    const start = s === null ? cut.start : Math.max(s - before, prevEnd == null ? 0 : (prevEnd + s) / 2);
    const end = e === null ? cut.end : Math.min(e + after, nextStart == null ? duration : (nextStart + e) / 2);
    return { ...cut, start: Math.max(0, start), end: Math.min(duration, end), asked: [cut.start, cut.end], snapped: [s !== null, e !== null] };
  });
}

// When each phrase of the subtitle appears: shared out by length, counting only the time someone is speaking.
export function phraseTimes(cut, spans, weigh) {
  const parts = spans.map(([a, b]) => [Math.max(a, cut.start), Math.min(b, cut.end)]).filter(([a, b]) => b > a);
  const voiced = parts.length ? parts : [[cut.start, cut.end]];
  const total = voiced.reduce((n, [a, b]) => n + b - a, 0), weights = cut.phrases.map(weigh), all = weights.reduce((a, b) => a + b, 0) || 1;
  const at = share => { let left = share * total; for (const [a, b] of voiced) { if (left <= b - a + 1e-6) return a + left; left -= b - a; } return cut.end; };
  let done = 0;
  const from = weights.map(w => { const t = at(done / all); done += w; return t; });
  return cut.phrases.map((text, i) => ({ text, start: i ? from[i] : cut.start, end: i + 1 < from.length ? from[i + 1] : cut.end }));
}
