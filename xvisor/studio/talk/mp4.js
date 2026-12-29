// Reads the MP4/MOV files phones record and writes the finished clip. No library, nothing leaves the device.
// Only the index (moov) and the byte ranges that are needed are read, so a long 4K file is never loaded whole.

const tag = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const u64 = (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4);
const i64 = (v, o) => v.getInt32(o) * 4294967296 + v.getUint32(o + 4);
const hex = n => n.toString(16).padStart(2, '0');
const fail = (code, detail = '') => Object.assign(new Error(code), { code, detail });

function boxes(view, start, end) {
  const out = [];
  for (let at = start; at + 8 <= end;) {
    let size = view.getUint32(at), head = 8;
    if (size === 1) { size = u64(view, at + 8); head = 16; } else if (size === 0) size = end - at;
    if (size < head || at + size > end) break;
    out.push({ type: tag(view, at + 4), at, start: at + head, end: at + size });
    at += size;
  }
  return out;
}
const child = (view, box, type) => box && boxes(view, box.start, box.end).find(b => b.type === type);

async function findMoov(file) {
  let at = 0, seen = false;
  while (at + 8 <= file.size) {
    const v = new DataView(await file.slice(at, at + 16).arrayBuffer());
    let size = v.getUint32(0);
    const type = tag(v, 4);
    if (size === 1 && v.byteLength >= 16) size = u64(v, 8); else if (size === 0) size = file.size - at;
    if (type === 'ftyp' || type === 'mdat' || type === 'wide' || type === 'moov') seen = true;
    if (type === 'moof') throw fail('fragmented');
    if (type === 'moov') return new DataView(await file.slice(at, at + size).arrayBuffer());
    if (size < 8) break;
    at += size;
  }
  throw fail(seen ? 'no-index' : 'not-mp4');
}

function hevcCodec(view, box) {
  const o = box.start, b1 = view.getUint8(o + 1);
  let compat = view.getUint32(o + 2), rev = 0;
  for (let i = 0; i < 32; i++) { rev = (rev << 1) | (compat & 1); compat >>>= 1; }
  const constraints = [];
  for (let i = 0; i < 6; i++) constraints.push(view.getUint8(o + 6 + i));
  while (constraints.length && !constraints[constraints.length - 1]) constraints.pop();
  const parts = [`${['', 'A', 'B', 'C'][b1 >> 6]}${b1 & 31}`, (rev >>> 0).toString(16), `${b1 & 32 ? 'H' : 'L'}${view.getUint8(o + 12)}`, ...constraints.map(c => c.toString(16))];
  return `hvc1.${parts.join('.')}`;
}

function findDeep(view, start, end, type) {
  for (const b of boxes(view, start, end)) {
    if (b.type === type) return b;
    if (b.type === 'wave') { const inner = findDeep(view, b.start, b.end, type); if (inner) return inner; }
  }
  return null;
}

// AudioSpecificConfig out of an esds box.
function audioConfig(view, box) {
  let at = box.start + 4;
  const len = () => { let n = 0, b; do { b = view.getUint8(at++); n = (n << 7) | (b & 127); } while (b & 128); return n; };
  while (at < box.end) {
    const t = view.getUint8(at++), size = len();
    if (t === 3) { const flags = view.getUint8(at + 2); at += 3 + (flags & 128 ? 2 : 0) + (flags & 64 ? view.getUint8(at + 3) + 1 : 0) + (flags & 32 ? 2 : 0); }
    else if (t === 4) at += 13;
    else if (t === 5) return new Uint8Array(view.buffer.slice(view.byteOffset + at, view.byteOffset + at + size));
    else at += size;
  }
  return null;
}

function sampleEntry(view, stsd, kind) {
  const entry = boxes(view, stsd.start + 8, stsd.end)[0];
  if (!entry) return null;
  const o = entry.start;
  if (kind === 'vide') {
    const kids = boxes(view, o + 78, entry.end);
    const avc = kids.find(b => b.type === 'avcC'), hevc = kids.find(b => b.type === 'hvcC'), box = avc || hevc;
    const colr = kids.find(b => b.type === 'colr');
    const transfer = colr && /^ncl/.test(tag(view, colr.start)) ? view.getUint16(colr.start + 6) : 1;
    return {
      format: entry.type, width: view.getUint16(o + 24), height: view.getUint16(o + 26),
      codec: avc ? `avc1.${hex(view.getUint8(avc.start + 1))}${hex(view.getUint8(avc.start + 2))}${hex(view.getUint8(avc.start + 3))}` : hevc ? hevcCodec(view, hevc) : null,
      description: box && new Uint8Array(view.buffer.slice(box.start, box.end)),
      hdr: transfer === 18 ? 'hlg' : transfer === 16 ? 'pq' : ''
    };
  }
  const version = view.getUint16(o + 8);
  const esds = findDeep(view, o + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0), entry.end, 'esds');
  return { format: entry.type, channels: view.getUint16(o + 16), config: esds && audioConfig(view, esds) };
}

function readTrack(view, trak, movieScale) {
  const mdia = child(view, trak, 'mdia'), mdhd = child(view, mdia, 'mdhd'), hdlr = child(view, mdia, 'hdlr');
  const stbl = child(view, child(view, mdia, 'minf'), 'stbl'), tkhd = child(view, trak, 'tkhd');
  if (!mdhd || !hdlr || !stbl || !tkhd) return null;
  const kind = tag(view, hdlr.start + 8);
  if (kind !== 'vide' && kind !== 'soun') return null;
  const table = Object.fromEntries(boxes(view, stbl.start, stbl.end).map(b => [b.type, b]));
  if (!table.stsd || !table.stts || !table.stsc || !table.stsz || !(table.stco || table.co64)) return null;
  const timescale = view.getUint32(mdhd.start + (view.getUint8(mdhd.start) ? 20 : 12));

  const count = view.getUint32(table.stsz.start + 8), same = view.getUint32(table.stsz.start + 4);
  const size = new Uint32Array(count), offset = new Float64Array(count), time = new Float64Array(count), key = new Uint8Array(count);
  for (let i = 0; i < count; i++) size[i] = same || view.getUint32(table.stsz.start + 12 + i * 4);

  let delta = 0;
  for (let e = 0, i = 0, t = 0, n = view.getUint32(table.stts.start + 4); e < n; e++) {
    const c = view.getUint32(table.stts.start + 8 + e * 8), d = view.getUint32(table.stts.start + 12 + e * 8);
    if (!e) delta = d;
    for (let k = 0; k < c && i < count; k++, i++, t += d) time[i] = t;
  }
  if (table.ctts) for (let e = 0, i = 0, n = view.getUint32(table.ctts.start + 4); e < n; e++) {
    const c = view.getUint32(table.ctts.start + 8 + e * 8), d = view.getInt32(table.ctts.start + 12 + e * 8);
    for (let k = 0; k < c && i < count; k++, i++) time[i] += d;
  }
  if (table.stss) for (let e = 0, n = view.getUint32(table.stss.start + 4); e < n; e++) key[view.getUint32(table.stss.start + 8 + e * 4) - 1] = 1;
  else key.fill(1);

  const wide = !!table.co64, co = table.co64 || table.stco, chunks = view.getUint32(co.start + 4), runs = view.getUint32(table.stsc.start + 4);
  for (let c = 0, run = 0, i = 0; c < chunks && i < count; c++) {
    while (run + 1 < runs && view.getUint32(table.stsc.start + 8 + (run + 1) * 12) <= c + 1) run++;
    let at = wide ? u64(view, co.start + 8 + c * 8) : view.getUint32(co.start + 8 + c * 4);
    for (let k = view.getUint32(table.stsc.start + 12 + run * 12); k > 0 && i < count; k--, i++) { offset[i] = at; at += size[i]; }
  }

  // Edit list: where the media really starts on the shared timeline (camera files offset sound and picture this way).
  let shift = 0;
  const elst = child(view, child(view, trak, 'edts'), 'elst');
  if (elst) {
    const v1 = view.getUint8(elst.start), step = v1 ? 20 : 12;
    let empty = 0;
    for (let e = 0, n = view.getUint32(elst.start + 4); e < n; e++) {
      const o = elst.start + 8 + e * step, dur = v1 ? u64(view, o) : view.getUint32(o), media = v1 ? i64(view, o + 8) : view.getInt32(o + 4);
      if (media < 0) empty += dur / movieScale; else { shift = empty - media / timescale; break; }
    }
  }
  for (let i = 0; i < count; i++) time[i] = time[i] / timescale + shift; // seconds on the shared timeline

  const m = tkhd.start + (view.getUint8(tkhd.start) ? 52 : 40);
  const a = view.getInt32(m) / 65536, b = view.getInt32(m + 4) / 65536;
  const rotation = ((Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90) + 360) % 360;
  return { kind, timescale, delta, count, size, offset, time, key, rotation, enabled: !!(view.getUint8(tkhd.start + 3) & 1), ...sampleEntry(view, table.stsd, kind) };
}

export async function openClip(file) {
  const view = await findMoov(file);
  const moov = boxes(view, 0, view.byteLength)[0];
  const mvhd = child(view, moov, 'mvhd');
  const movieScale = view.getUint32(mvhd.start + (view.getUint8(mvhd.start) ? 20 : 12));
  const tracks = boxes(view, moov.start, moov.end).filter(b => b.type === 'trak').map(b => readTrack(view, b, movieScale)).filter(t => t && t.count);
  const video = tracks.find(t => t.kind === 'vide' && t.codec);
  // New iPhones also store a spatial track; the plain AAC one is what we use.
  const audio = tracks.find(t => t.kind === 'soun' && t.format === 'mp4a' && t.config) || null;
  if (!video) throw fail('no-video', tracks.filter(t => t.kind === 'vide').map(t => t.format).join());
  let last = 0;
  for (let i = 0; i < video.count; i++) if (video.time[i] > last) last = video.time[i];
  const turned = video.rotation % 180 !== 0;
  return { file, video, audio, duration: last + video.delta / video.timescale, width: turned ? video.height : video.width, height: turned ? video.width : video.height };
}

// Reads samples through one sliding window, so neighbouring samples do not each cost a file read.
export function sampleReader(file, track, windowBytes = 6 << 20) {
  let from = 0, data = new Uint8Array(0);
  return async i => {
    const at = track.offset[i], end = at + track.size[i];
    if (at < from || end > from + data.length) {
      from = at;
      data = new Uint8Array(await file.slice(at, Math.max(end, Math.min(file.size, at + windowBytes))).arrayBuffer());
      if (data.length < track.size[i]) throw fail('truncated');
    }
    return data.subarray(at - from, end - from);
  };
}

// ---------- writing ----------
const bytes = (...parts) => {
  const arrays = parts.map(p => typeof p === 'string' ? Uint8Array.from(p, c => c.charCodeAt(0)) : p instanceof Uint8Array ? p : Uint8Array.from(p));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
};
const n16 = (...v) => v.flatMap(n => [n >> 8 & 255, n & 255]);
const n32 = (...v) => v.flatMap(n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]);
const box = (type, ...parts) => { const body = bytes(...parts); return bytes(n32(body.length + 8), type, body); };
const MATRIX = n32(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);
const table32 = (type, head, rows) => {
  const out = new Uint8Array(head.length + rows.length * 4), v = new DataView(out.buffer);
  out.set(head);
  rows.forEach((n, i) => v.setInt32(head.length + i * 4, n));
  return box(type, out);
};
const runs = values => { const out = []; for (const v of values) { if (out.length && out[out.length - 1] === v) out[out.length - 2]++; else out.push(1, v); } return out; };

function esds(config) {
  const dsi = bytes([5, config.length], config);
  const dcd = bytes([4, 13 + dsi.length, 64, 21, 0, 0, 0], n32(256000, 128000), dsi);
  const es = bytes([3, 3 + dcd.length + 3, 0, 1, 0], dcd, [6, 1, 2]);
  return box('esds', n32(0), es);
}

// track: { kind, timescale, samples: [{ data, duration, key, shift }], width, height, description | config, channels }
// Durations are in the track's timescale. Resolves to a Blob with the index first, so it starts playing at once.
export function writeMp4(tracks) {
  const MOVIE = 1000;
  const plans = tracks.map(track => {
    const chunks = [];
    let t = 0, chunk = null;
    track.samples.forEach(s => {
      const now = t / track.timescale;
      if (!chunk || now - chunk.time >= 0.5) chunks.push(chunk = { time: now, samples: [], size: 0, at: 0 });
      chunk.samples.push(s.data);
      chunk.size += s.data.byteLength;
      t += s.duration;
    });
    return { track, chunks, ticks: t };
  });
  const order = plans.flatMap(p => p.chunks).sort((a, b) => a.time - b.time);
  const seconds = Math.max(...plans.map(p => p.ticks / p.track.timescale));

  const moov = () => box('moov',
    box('mvhd', n32(0, 0, 0, MOVIE, Math.round(seconds * MOVIE), 65536), n16(256, 0), n32(0, 0), MATRIX, n32(0, 0, 0, 0, 0, 0, tracks.length + 1)),
    ...plans.map(({ track, chunks, ticks }, i) => {
      const video = track.kind === 'vide', s = track.samples;
      const entry = video
        ? box('avc1', n32(0), n16(0, 1, 0, 0), n32(0, 0, 0), n16(track.width, track.height), n32(4718592, 4718592, 0), n16(1), new Uint8Array(32), n16(24, 65535), box('avcC', track.description), box('colr', 'nclx', n16(1, 1, 1), [0]))
        : box('mp4a', n32(0), n16(0, 1), n32(0, 0), n16(track.channels || 2, 16, 0, 0), n32(Math.min(65535, track.timescale) * 65536), esds(track.config));
      const shifts = s.map(x => x.shift || 0);
      return box('trak',
        box('tkhd', n32(3, 0, 0, i + 1, 0, Math.round(ticks / track.timescale * MOVIE), 0, 0), n16(0, 0, video ? 0 : 256, 0), MATRIX, n32((track.width || 0) * 65536, (track.height || 0) * 65536)),
        box('mdia',
          box('mdhd', n32(0, 0, 0, track.timescale, ticks), n16(21956, 0)),
          box('hdlr', n32(0, 0), track.kind, n32(0, 0, 0), video ? 'Video\0' : 'Sound\0'),
          box('minf',
            video ? box('vmhd', n32(1, 0, 0)) : box('smhd', n32(0, 0)),
            box('dinf', box('dref', n32(0, 1), box('url ', n32(1)))),
            box('stbl',
              box('stsd', n32(0, 1), entry),
              (r => table32('stts', n32(0, r.length / 2), r))(runs(s.map(x => x.duration))),
              ...(shifts.some(Boolean) ? [(r => table32('ctts', n32(16777216, r.length / 2), r))(runs(shifts))] : []),
              ...(video ? [(r => table32('stss', n32(0, r.length), r))(s.flatMap((x, k) => x.key ? [k + 1] : []))] : []),
              table32('stsc', n32(0, chunks.length), chunks.flatMap((c, k) => [k + 1, c.samples.length, 1])),
              table32('stsz', n32(0, 0, s.length), s.map(x => x.data.byteLength)),
              table32('stco', n32(0, chunks.length), chunks.map(c => c.at))))));
    }));

  const ftyp = box('ftyp', 'isom', n32(512), 'isomiso2avc1mp41');
  let at = ftyp.length + moov().length + 8;
  for (const c of order) { c.at = at; at += c.size; }
  const head = moov();
  const type = tracks.some(t => t.kind === 'vide') ? 'video/mp4' : 'audio/mp4';
  return new Blob([ftyp, head, bytes(n32(at - ftyp.length - head.length), 'mdat'), ...order.flatMap(c => c.samples)], { type });
}
