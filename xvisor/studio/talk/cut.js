// Cuts the clip on the phone: decode only the pieces that are kept, draw them upright at 9:16 with subtitles, encode H.264.
// Sound is copied packet by packet, never re-encoded, so it works on phones that cannot encode AAC in the browser.
import { sampleReader, writeMp4 } from './mp4.js';
import { drawCaption } from './caption.js';

export const FPS = 30;
const SIZES = [[1080, 1920, 8_000_000], [720, 1280, 5_000_000]];
const PROFILES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42e01f'];

export async function canCut(clip) {
  if (!globalThis.VideoDecoder || !globalThis.VideoEncoder) return { ok: false, why: 'no-webcodecs' };
  const decode = { codec: clip.video.codec, description: clip.video.description, codedWidth: clip.video.width, codedHeight: clip.video.height };
  const read = await VideoDecoder.isConfigSupported(decode).catch(() => null);
  if (!read?.supported) return { ok: false, why: 'codec', codec: clip.video.codec };
  for (const [width, height, bitrate] of SIZES) for (const codec of PROFILES) {
    const encode = { codec, width, height, bitrate, framerate: FPS, avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(encode).catch(() => null))?.supported) return { ok: true, decode, encode };
  }
  return { ok: false, why: 'encoder' };
}

// Lay the pieces end to end. Lengths are whole output frames; sound picks the AAC packets closest to those times,
// carrying the remainder forward, so it can never drift more than half a packet (about 11 ms) from the picture.
export function layOut(cuts, audio) {
  const packet = audio ? audio.delta / audio.timescale : 0;
  let frame = 0, heard = 0;
  return cuts.map((cut, n) => {
    const frames = Math.max(1, Math.round((cut.end - cut.start) * FPS)), at = frame / FPS, until = (frame + frames) / FPS, packets = [];
    if (audio) {
      let i = Math.round((cut.start + heard - at - audio.time[0]) / packet);
      for (; heard < until - packet / 2; heard += packet, i++) packets.push(Math.max(0, Math.min(audio.count - 1, i)));
    }
    frame += frames;
    return { ...cut, n, frames, first: frame - frames, at, until, packets };
  });
}

function drawVideo(ctx, frame, rotation, zoom) {
  const { width: W, height: H } = ctx.canvas, w = frame.displayWidth, h = frame.displayHeight, turned = rotation % 180 !== 0;
  const scale = Math.max(W / (turned ? h : w), H / (turned ? w : h)) * zoom;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.drawImage(frame, -w * scale / 2, -h * scale / 2, w * scale, h * scale);
  ctx.restore();
}

const turn = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

// → { blob, duration, seconds (time spent), width, height, drawn }
export async function cutClip(clip, cuts, { support, onProgress, signal } = {}) {
  const began = performance.now(), { video, audio } = clip, pieces = layOut(cuts, audio);
  const total = pieces.reduce((n, p) => n + p.frames, 0), { width, height } = support.encode;
  const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { alpha: false });
  const out = [];
  let description = null, error = null, decoder = null, made = 0;
  const stop = e => { error ||= e; };
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      out.push({ data, key: chunk.type === 'key', frame: Math.round(chunk.timestamp * FPS / 1e6) });
      if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; description = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); }
    },
    error: stop
  });
  const check = () => { if (signal?.aborted) throw new DOMException('aborted', 'AbortError'); if (error) throw error; };
  try {
    encoder.configure(support.encode);
    const read = sampleReader(clip.file, video);
    for (const piece of pieces) {
      const zoom = piece.n % 2 ? 1.08 : 1; // a small step in size hides the jump between two pieces
      const want = k => piece.start + (k + 0.5) / FPS; // source time in the middle of output frame k
      let k = 0, held = null;
      const emit = () => {
        drawVideo(ctx, held, video.rotation, zoom);
        const t = piece.start + k / FPS, phrase = piece.captions?.find(p => t >= p.start && t < p.end) || null;
        if (phrase) drawCaption(ctx, phrase.text, t - phrase.start);
        const stamp = Math.round((piece.first + k) * 1e6 / FPS), frame = new VideoFrame(canvas, { timestamp: stamp, duration: Math.round(1e6 / FPS) });
        encoder.encode(frame, { keyFrame: (piece.first + k) % (FPS * 2) === 0 });
        frame.close();
        k++; made++;
        onProgress?.(made / total);
      };
      // Runs for each decoded picture in display order. The newest one at or before the wanted time is used,
      // which also evens out phones that record at a changing frame rate.
      decoder = new VideoDecoder({
        output(frame) {
          try {
            const t = frame.timestamp / 1e6;
            while (held && k < piece.frames && want(k) < t) emit();
            held?.close();
            held = null;
            if (k < piece.frames) held = frame; else frame.close();
          } catch (e) { frame.close(); stop(e); }
        },
        error: stop
      });
      decoder.configure(support.decode);

      let from = 0;
      for (let i = 0; i < video.count; i++) { if (video.key[i] && video.time[i] <= piece.start + 0.001) from = i; if (video.time[i] > piece.start + 2) break; }
      for (let i = from; i < video.count && k < piece.frames; i++) {
        check();
        // Pictures can be stored out of order; a little past the end is enough to have them all.
        if (video.time[i] > piece.start + piece.frames / FPS + 0.5) break;
        decoder.decode(new EncodedVideoChunk({ type: video.key[i] ? 'key' : 'delta', timestamp: Math.round(video.time[i] * 1e6), data: await read(i) }));
        while ((decoder.decodeQueueSize > 4 || encoder.encodeQueueSize > 4) && !error) { await turn(); check(); }
      }
      await decoder.flush();
      check();
      while (held && k < piece.frames) emit(); // the clip ended before the piece did
      held?.close();
      decoder.close();
      decoder = null;
      if (k < piece.frames) throw Object.assign(new Error('no-frames'), { code: 'no-frames' });
    }
    await encoder.flush();
    check();
  } finally {
    if (decoder && decoder.state !== 'closed') decoder.close();
    if (encoder.state !== 'closed') encoder.close();
  }

  const TICK = 512, reordered = Math.max(0, ...out.map((s, i) => i - s.frame));
  const tracks = [{ kind: 'vide', timescale: FPS * TICK, width, height, description, samples: out.map((s, i) => ({ data: s.data, key: s.key, duration: TICK, shift: (s.frame - i + reordered) * TICK })) }];
  if (audio) {
    const read = sampleReader(clip.file, audio, 2 << 20), samples = [];
    for (const piece of pieces) for (const i of piece.packets) samples.push({ data: (await read(i)).slice(), duration: audio.delta, key: 1 });
    tracks.push({ kind: 'soun', timescale: audio.timescale, channels: audio.channels, config: audio.config, samples });
  }
  return { blob: writeMp4(tracks), duration: total / FPS, seconds: (performance.now() - began) / 1000, width, height, frames: total };
}
