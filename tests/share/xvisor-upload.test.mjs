// /api/xvisor-upload · หน้า /xvisor/send ส่งไฟล์คลิปและภาพเข้าแฟ้มของพี่ในไดรฟ์ (ทีละท่อนผ่าน server)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, sessionOk, validateStart, nextFrom, CHUNK } from '../../api/xvisor-upload.js';

const SESSION = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id&upload_id=ABC';
async function call(handler, { method = 'PUT', op, body, headers = {} }) {
  const res = { statusCode: 200, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b = '') { this.body = b; } };
  await handler({ method, url: '/api/xvisor-upload?op=' + op, body,
    headers: { host: 'www.myclover.com', origin: 'https://www.myclover.com', ...headers } }, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

test('ส่งต่อได้เฉพาะที่อัปโหลดของ Drive', () => {
  assert.equal(sessionOk(SESSION), true);
  assert.equal(sessionOk('https://evil.example/upload/drive/v3/files?uploadType=resumable&upload_id=A'), false);
  assert.equal(sessionOk('http://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=A'), false);
  assert.equal(sessionOk('https://www.googleapis.com/drive/v3/files?uploadType=resumable&upload_id=A'), false);
  assert.equal(sessionOk('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable'), false);
});

test('กรองข้อมูลขอที่อัปโหลด: CLOVERX ไม่รับ ขนาดต้องมี ชื่อไม่มี /', () => {
  const v = validateStart({ ref: ' m598e1 ', name: 'BF1_a/b.jpg', size: 10, mime: 'image/jpeg', job: 'คุณเอ' });
  assert.deepEqual(v, { ref: 'M598E1', name: 'BF1_a_b.jpg', size: 10, mime: 'image/jpeg', job: 'คุณเอ' });
  assert.equal(validateStart({ ref: 'CLOVERX', name: 'a', size: 1 }), null);
  assert.equal(validateStart({ ref: 'A1', name: 'a', size: 0 }), null);
  assert.equal(validateStart({ ref: 'A1', name: '', size: 5 }), null);
  assert.equal(validateStart({ ref: 'A1', name: 'a', size: 5, mime: 'bad mime' }).mime, 'application/octet-stream');
});

test('อ่านหัว Range ของ Drive', () => {
  assert.equal(nextFrom('bytes=0-4194303'), 4194304);
  assert.equal(nextFrom(null), 0);
});

test('start: ส่งต่อ action=start ไประบบรับไฟล์ และคืนที่อัปโหลด', async () => {
  const calls = [];
  const h = createHandler({ fetchImpl: async (url, opts) => { calls.push(Object.fromEntries(new URLSearchParams(opts.body))); return { json: async () => ({ ok: true, upload: SESSION }) }; } });
  const r = await call(h, { method: 'POST', op: 'start', body: JSON.stringify({ ref: 'M598E1', name: 'a.mp4', size: 99, mime: 'video/mp4' }) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, session: SESSION, chunk: CHUNK });
  assert.equal(calls[0].action, 'start');
  assert.equal(calls[0].ref, 'M598E1');
  assert.equal(calls[0].size, '99');
});

test('start: ยังไม่ยินยอม → 403 NEED_CONSENT · ไฟล์ซ้ำ → skip', async () => {
  let answer = { ok: false, error: 'NEED_CONSENT' };
  const h = createHandler({ fetchImpl: async () => ({ json: async () => answer }) });
  const body = JSON.stringify({ ref: 'M598E1', name: 'a.mp4', size: 99 });
  assert.equal((await call(h, { method: 'POST', op: 'start', body })).status, 403);
  answer = { ok: true, skip: true };
  assert.deepEqual((await call(h, { method: 'POST', op: 'start', body })).json, { ok: true, skip: true });
});

test('start: ที่อัปโหลดแปลก ๆ จากปลายทางไม่ส่งต่อ', async () => {
  const h = createHandler({ fetchImpl: async () => ({ json: async () => ({ ok: true, upload: 'https://evil.example/x' }) }) });
  const r = await call(h, { method: 'POST', op: 'start', body: JSON.stringify({ ref: 'M598E1', name: 'a', size: 1 }) });
  assert.equal(r.status, 502);
});

test('chunk: ใส่ Content-Range ถูก ท่อนกลางได้ 308 → next · ท่อนสุดท้าย → done', async () => {
  const seen = [];
  const total = CHUNK + 10;
  const h = createHandler({ fetchImpl: async (url, opts) => {
    seen.push({ url, range: opts.headers['Content-Range'], len: opts.body.length });
    return opts.body.length === CHUNK
      ? { status: 308, headers: new Headers({ range: `bytes=0-${CHUNK - 1}` }) }
      : { status: 200, headers: new Headers() };
  } });
  const hdr = start => ({ 'x-session': SESSION, 'x-total': String(total), 'x-start': String(start) });
  const a = await call(h, { op: 'chunk', body: Buffer.alloc(CHUNK), headers: hdr(0) });
  assert.deepEqual(a.json, { ok: true, done: false, next: CHUNK });
  const b = await call(h, { op: 'chunk', body: Buffer.alloc(10), headers: hdr(CHUNK) });
  assert.deepEqual(b.json, { ok: true, done: true, next: total });
  assert.equal(seen[0].url, SESSION);
  assert.equal(seen[0].range, `bytes 0-${CHUNK - 1}/${total}`);
  assert.equal(seen[1].range, `bytes ${CHUNK}-${total - 1}/${total}`);
});

test('chunk: ท่อนกลางต้องเป็นทวีคูณ 256 KB · เกินขนาดไฟล์ไม่รับ · session ปลอมไม่รับ', async () => {
  const h = createHandler({ fetchImpl: async () => { throw new Error('should not call'); } });
  const hdr = { 'x-session': SESSION, 'x-total': '9999999', 'x-start': '0' };
  assert.equal((await call(h, { op: 'chunk', body: Buffer.alloc(1000), headers: hdr })).status, 400);
  assert.equal((await call(h, { op: 'chunk', body: Buffer.alloc(20), headers: { ...hdr, 'x-total': '10' } })).status, 400);
  assert.equal((await call(h, { op: 'chunk', body: Buffer.alloc(10), headers: { ...hdr, 'x-total': '10', 'x-session': 'https://evil.example/' } })).status, 400);
});

test('status: ถาม Drive ด้วย bytes */total', async () => {
  let range = '';
  const h = createHandler({ fetchImpl: async (url, opts) => { range = opts.headers['Content-Range']; return { status: 308, headers: new Headers({ range: 'bytes=0-262143' }) }; } });
  const r = await call(h, { op: 'status', headers: { 'x-session': SESSION, 'x-total': '500000' } });
  assert.equal(range, 'bytes */500000');
  assert.deepEqual(r.json, { ok: true, done: false, next: 262144 });
});

test('ต้องมาจากหน้าเว็บเดียวกัน', async () => {
  const h = createHandler({ fetchImpl: async () => { throw new Error('no'); } });
  assert.equal((await call(h, { op: 'status', headers: { origin: 'https://evil.example', 'x-session': SESSION, 'x-total': '1' } })).status, 403);
  assert.equal((await call(h, { op: 'status', headers: { origin: undefined, 'x-session': SESSION, 'x-total': '1' } })).status, 403);
});
