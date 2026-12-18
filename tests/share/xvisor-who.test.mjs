// /api/xvisor-who · ชื่อเจ้าของรหัสแนะนำ สำหรับคู่หู X-VISOR และระบบรับไฟล์
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../api/xvisor-who.js';

function fakeSql({ hits = 1 } = {}) {
  return { query: async (text) => (/mc_share_stat_limits/.test(text) ? (hits > 120 ? [] : [{ hits }]) : []) };
}

async function call(handler, url, method = 'GET') {
  const res = { headers: {}, statusCode: 200, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
  await handler({ method, url, headers: { 'x-forwarded-for': '1.2.3.4' }, socket: {} }, res);
  return { status: res.statusCode, headers: res.headers, json: res.body ? JSON.parse(res.body) : null };
}

const storeWith = map => () => ({ names: async codes => Object.fromEntries(codes.map(c => [c, map[c] || { status: 'pending', name: '', role: '' }])) });

test('รหัสที่มีชื่อ ได้ชื่อเต็มและระดับ รหัสถูกทำเป็นตัวพิมพ์ใหญ่', async () => {
  const h = createHandler({ connect: () => fakeSql(), ensure: async () => {}, store: storeWith({ O5F3LN: { status: 'valid', name: 'สมศรี ใจดี', role: 'X_GEN' } }) });
  const r = await call(h, '/api/xvisor-who?ref=o5f3ln');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, ref: 'O5F3LN', status: 'valid', name: 'สมศรี ใจดี', role: 'X_GEN' });
  assert.equal(r.headers['access-control-allow-origin'], '*');
});

test('รหัสผิดไม่มีชื่อ ถามไม่ทันถือว่า error ให้ลองใหม่', async () => {
  const h = createHandler({ connect: () => fakeSql(), ensure: async () => {}, store: storeWith({ BAD111: { status: 'not_found', name: '', role: '' } }) });
  assert.equal((await call(h, '/api/xvisor-who?ref=BAD111')).json.status, 'not_found');
  assert.equal((await call(h, '/api/xvisor-who?ref=NEW222')).json.status, 'error');
});

test('CLOVERX เป็นรหัสกลางของบริษัท ไม่ต้องถาม · ไม่มีรหัสหรือไม่ใช่ GET ปฏิเสธ', async () => {
  const h = createHandler({ connect: () => { throw new Error('ไม่ควรต่อฐานข้อมูล'); } });
  assert.equal((await call(h, '/api/xvisor-who?ref=cloverx')).json.status, 'company');
  assert.equal((await call(h, '/api/xvisor-who?ref=%26%23')).status, 400);
  assert.equal((await call(h, '/api/xvisor-who?ref=A1', 'POST')).status, 405);
});

test('ยิงเกิน 120 ครั้งต่อชั่วโมงต่อ IP ได้ 429', async () => {
  const h = createHandler({ connect: () => fakeSql({ hits: 121 }), ensure: async () => {}, store: storeWith({}) });
  assert.equal((await call(h, '/api/xvisor-who?ref=O5F3LN')).status, 429);
});
