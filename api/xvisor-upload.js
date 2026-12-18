/* /api/xvisor-upload  ส่งไฟล์คลิปและภาพแทรกจากหน้า /xvisor/send/ เข้าแฟ้มของพี่ในไดรฟ์ X-Visor Content
   คนที่ใช้ ChatGPT หรือมือถือรันคำสั่ง send.sh ไม่ได้ หน้าเว็บจึงส่งไฟล์ผ่านที่นี่แทน
   - POST ?op=start   {ref, job, name, mime, size} → ขอที่อัปโหลดจากระบบรับไฟล์ (Apps Script action=start เดียวกับ send.sh)
   - PUT  ?op=chunk   ไฟล์ทีละท่อน ≤ 4 MB (หัว x-session, x-start, x-total) → ส่งต่อเข้า Drive แบบ resumable
   - PUT  ?op=status  (หัว x-session, x-total) → ถามว่า Drive ได้ถึงไบต์ไหนแล้ว ใช้ต่อหลังเน็ตหลุด
   เบราว์เซอร์อัปเข้า Drive ตรง ๆ ไม่ได้ เพราะ Drive ไม่ส่งหัว CORS กลับมา (ทดสอบ 10 ธ.ค. 2569) จึงต้องส่งผ่าน server */
import { seal, matches } from './_lib/lucky-reviews.js';
import { INBOX_URL } from './xvisor-send.js';
import { cleanRef, sameOrigin } from './_lib/share-stat.js';

export const CHUNK = 4 * 1024 * 1024; // ท่อนละ 4 MB (Vercel รับ body ได้ราว 4.5 MB · Drive ต้องเป็นทวีคูณของ 256 KB)
const MAX_BYTES = 5 * 1024 * 1024 * 1024;
const text = (value, max) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// ส่งต่อได้เฉพาะที่อัปโหลดของ Drive ที่ระบบรับไฟล์เปิดให้ ห้ามเป็นที่อื่น
export function sessionOk(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && u.hostname === 'www.googleapis.com' && u.pathname === '/upload/drive/v3/files'
      && u.searchParams.get('uploadType') === 'resumable' && !!u.searchParams.get('upload_id');
  } catch { return false; }
}

export function validateStart(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ref = cleanRef(raw.ref);
  if (!ref || ref === 'CLOVERX') return null;
  const name = text(raw.name, 150).replace(/[\\/]/g, '_');
  const size = Math.floor(Number(raw.size));
  if (!name || !(size > 0) || size > MAX_BYTES) return null;
  const mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(raw.mime || '')) ? String(raw.mime) : 'application/octet-stream';
  return { ref, name, size, mime, job: text(raw.job, 120).replace(/[\\/]/g, '_') };
}

// Range: bytes=0-4194303 → ไบต์ถัดไปที่ต้องส่ง
export function nextFrom(range) {
  const m = String(range || '').match(/bytes=0-(\d+)/);
  return m ? Number(m[1]) + 1 : 0;
}

async function readBody(req, limit) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body instanceof Uint8Array) return Buffer.from(req.body);
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  if (req.body !== undefined && req.body !== null) return Buffer.from(JSON.stringify(req.body));
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw Object.assign(new Error('BODY_TOO_LARGE'), { code: 413 });
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

export function createHandler({ key = process.env.LUCKY_FEED_KEY?.trim(), fetchImpl = globalThis.fetch } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    if (!sameOrigin(req) || !req.headers.origin) return reply(403, { ok: false, error: 'BAD_ORIGIN' });
    const op = new URL(req.url || '/', 'https://x').searchParams.get('op');

    if (op === 'start') {
      if (req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
      let data, tracked;
      try { const raw = JSON.parse((await readBody(req,4000)).toString('utf8')); data=validateStart(raw); tracked=raw.tracked===true; } catch { data = null; }
      if (!data) return reply(400, { ok: false, error: 'INVALID_DATA' });
      try {
        const r = await fetchImpl(INBOX_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ action: 'start', ...data, size: String(data.size) }).toString(),
          redirect: 'follow',
        });
        const out = await r.json();
        if (!out.ok) {
          const code = out.error === 'NEED_CONSENT' ? 403 : out.error === 'REF_NOT_FOUND' ? 404 : out.error === 'TOO_MANY' ? 429 : 502;
          return reply(code, { ok: false, error: out.error || 'INBOX_ERROR' });
        }
        const proof = tracked && key ? seal(key,'file',data.ref,data.job,data.name,data.size) : '';
        if (out.skip) return reply(200, { ok: true, skip: true, ...(proof?{proof}:{}) });
        if (!sessionOk(out.upload)) return reply(502, { ok: false, error: 'NO_UPLOAD_URL' });
        return reply(200, { ok: true, session: out.upload, chunk: CHUNK, ...(proof?{ticket:seal(key,"upload",out.upload,proof)}:{}) });
      } catch (error) {
        console.error(JSON.stringify({ route: 'xvisor-upload', event: 'start-error', message: String(error?.message || error).slice(0, 120) }));
        return reply(502, { ok: false, error: 'INBOX_UNAVAILABLE' });
      }
    }

    if (op === 'chunk' || op === 'status') {
      if (req.method !== 'PUT') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
      const session = String(req.headers['x-session'] || '');
      const total = Math.floor(Number(req.headers['x-total']));
      if (!sessionOk(session) || !(total > 0) || total > MAX_BYTES) return reply(400, { ok: false, error: 'INVALID_DATA' });
      let range;
      let body;
      if (op === 'chunk') {
        const start = Math.floor(Number(req.headers['x-start']));
        try { body = await readBody(req, CHUNK); } catch { return reply(413, { ok: false, error: 'BODY_TOO_LARGE' }); }
        const end = start + body.length - 1;
        const last = end + 1 === total;
        if (!(start >= 0) || !body.length || end >= total || (!last && (body.length % (256 * 1024)))) return reply(400, { ok: false, error: 'BAD_RANGE' });
        range = `bytes ${start}-${end}/${total}`;
      } else {
        range = `bytes */${total}`;
        body = Buffer.alloc(0);
      }
      try {
        const r = await fetchImpl(session, { method: 'PUT', headers: { 'Content-Range': range }, body, redirect: 'manual' });
        if (r.status === 200 || r.status === 201) {
          let proof;
          if (key && req.headers['x-ticket']) {
            const info=validateStart({ref:req.headers['x-ref'],job:decodeURIComponent(req.headers['x-job']||''),name:decodeURIComponent(req.headers['x-name']||''),size:total});
            if (!info) return reply(400,{ok:false,error:'INVALID_DATA'});
            proof=seal(key,'file',info.ref,info.job,info.name,total);
            if (!matches(req.headers['x-ticket'],seal(key,'upload',session,proof))) return reply(400,{ok:false,error:'INVALID_TICKET'});
          }
          return reply(200, { ok: true, done: true, next: total, ...(proof?{proof}:{}) });
        }
        if (r.status === 308) return reply(200, { ok: true, done: false, next: nextFrom(r.headers.get('range')) });
        if (r.status === 404 || r.status === 410) return reply(410, { ok: false, error: 'SESSION_EXPIRED' });
        console.error(JSON.stringify({ route: 'xvisor-upload', event: 'drive-status', status: r.status }));
        return reply(502, { ok: false, error: 'DRIVE_' + r.status });
      } catch (error) {
        console.error(JSON.stringify({ route: 'xvisor-upload', event: 'chunk-error', message: String(error?.message || error).slice(0, 120) }));
        return reply(502, { ok: false, error: 'DRIVE_UNAVAILABLE' });
      }
    }

    return reply(400, { ok: false, error: 'BAD_OP' });
  };
}

export default createHandler();
