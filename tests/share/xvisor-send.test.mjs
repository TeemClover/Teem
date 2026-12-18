// /api/xvisor-send · หน้า /xvisor/send ส่งต่อเข้าระบบรับไฟล์ X-Visor Content (สำหรับคนที่ใช้ AI แบบแชต)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, platformOf, validate } from '../../api/xvisor-send.js';

const sql = { query: async () => [{ hits: 1 }] };
function fakeInbox(answers = {}) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    const p = Object.fromEntries(new URLSearchParams(opts.body));
    calls.push(p);
    const a = answers[p.action] || { ok: true, name: 'ศรินธร ภคพงศ์พันธุ์' };
    return { json: async () => a };
  };
  return { calls, fetchImpl };
}
async function call(handler, body, headers = {}) {
  const res = { statusCode: 200, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b = '') { this.body = b; } };
  await handler({ method: 'POST', url: '/api/xvisor-send', body: JSON.stringify(body),
    headers: { host: 'www.myclover.com', origin: 'https://www.myclover.com', 'x-forwarded-for': '1.2.3.4', ...headers }, socket: {} }, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

test('ช่องทางของลิงก์โพสต์', () => {
  assert.equal(platformOf('https://www.tiktok.com/@fernomenap/video/1'), 'tiktok');
  assert.equal(platformOf('https://www.instagram.com/ferny/reel/Dfuh/'), 'instagram');
  assert.equal(platformOf('https://fb.watch/abc'), 'facebook');
  assert.equal(platformOf('https://youtu.be/x'), 'youtube');
  assert.equal(platformOf('https://example.com/x'), 'other');
  assert.equal(platformOf('not a url'), '');
});

test('กรองข้อมูล: รหัสตัวใหญ่ ลิงก์ https เท่านั้น ไม่ซ้ำ ไม่เกิน 10 · CLOVERX ไม่รับ', () => {
  const v = validate({ ref: ' 4b3kwh ', posts: ['https://www.tiktok.com/@a/video/1', 'https://www.tiktok.com/@a/video/1', 'http://x.com', 'javascript:alert(1)'], consent: true });
  assert.equal(v.ref, '4B3KWH');
  assert.deepEqual(v.posts, ['https://www.tiktok.com/@a/video/1']);
  assert.equal(v.consent, true);
  assert.equal(validate({ ref: 'cloverx' }), null);
  assert.equal(validate({ ref: '' }), null);
  assert.equal(validate({ ref: 'A1', posts: Array.from({ length: 20 }, (_, i) => `https://youtu.be/${i}`) }).posts.length, 10);
});

test('ส่งครบ: ลงทะเบียน → ยินยอม → โพสต์ทีละลิงก์', async () => {
  const inbox = fakeInbox();
  const h = createHandler({ connect: () => sql, ensure: async () => {}, fetchImpl: inbox.fetchImpl });
  const r = await call(h, { ref: '4B3KWH', nickname: 'เฟิร์น', posts: ['https://www.tiktok.com/@a/video/1', 'https://www.instagram.com/b/reel/C/'], consent: true, board: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, ref: '4B3KWH', name: 'ศรินธร ภคพงศ์พันธุ์', consent: true, board: true, posts: 2 });
  assert.equal(inbox.calls[0].board, 'yes');
  assert.equal(inbox.calls[0].nickname, 'เฟิร์น');
  assert.deepEqual(inbox.calls.map(c => c.action), ['report', 'consent', 'post', 'post']);
  assert.match(inbox.calls[0].note, /ลงทะเบียนผ่านหน้า \/xvisor\/send · ชื่อเล่น: เฟิร์น/);
  assert.equal(inbox.calls[0].link, 'https://www.myclover.com/share/?ref=4B3KWH');
  assert.deepEqual(inbox.calls.slice(2).map(c => c.platform), ['tiktok', 'instagram']);
});

test('ไม่ติ๊กยินยอม ไม่ส่ง consent · รหัสผิดได้ 404 · มาจากเว็บอื่นได้ 403', async () => {
  const inbox = fakeInbox();
  const h = createHandler({ connect: () => sql, ensure: async () => {}, fetchImpl: inbox.fetchImpl });
  await call(h, { ref: 'A1B2C3' });
  assert.deepEqual(inbox.calls.map(c => c.action), ['report']);
  assert.equal(inbox.calls[0].board, undefined);
  const bad = createHandler({ connect: () => sql, ensure: async () => {}, fetchImpl: fakeInbox({ report: { ok: false, error: 'REF_NOT_FOUND' } }).fetchImpl });
  assert.equal((await call(bad, { ref: 'ZZZZ99' })).status, 404);
  assert.equal((await call(h, { ref: 'A1B2C3' }, { origin: 'https://evil.example' })).status, 403);
});

test('ยิงเกิน 30 ครั้งต่อชั่วโมงได้ 429', async () => {
  const h = createHandler({ connect: () => ({ query: async () => [] }), ensure: async () => {}, fetchImpl: fakeInbox().fetchImpl });
  assert.equal((await call(h, { ref: 'A1B2C3' })).status, 429);
});
