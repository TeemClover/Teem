// /api/xvisor-board · ตารางอันดับใบโคลเวอร์
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, shape } from '../../api/xvisor-board.js';

async function call(handler, method = 'GET') {
  const res = { statusCode: 200, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b = '') { this.body = b; } };
  await handler({ method, url: '/api/xvisor-board', headers: {} }, res);
  return { status: res.statusCode, headers: res.headers, json: JSON.parse(res.body) };
}

test('ส่งกลับเฉพาะชื่อเล่น แต้ม ระดับ ตัวแทน และกรองค่าแปลก', () => {
  const out = shape({ ok: true, updated: '2026-12-04T10:00:00Z', registered: 3, agents: 5, board: [{ nickname: '<b>เฟิร์น</b>', points: 17.8, level: 'ต้นอ่อน', agents: 2, ref: '4B3KWH', name: 'ศรินธร' }] });
  assert.deepEqual(out.board, [{ nickname: 'bเฟิร์น/b', points: 17, level: 'ต้นอ่อน', agents: 2 }]);
  assert.equal(out.registered, 3);
  assert.equal(shape({ ok: false }), null);
});

test('GET อ่านจากระบบรับไฟล์ แคช 5 นาที · ระบบล่ม 502 · ไม่ใช่ GET 405', async () => {
  let asked = '';
  const h = createHandler({ fetchImpl: async u => { asked = u; return { json: async () => ({ ok: true, registered: 1, agents: 0, board: [] }) }; } });
  const r = await call(h);
  assert.equal(r.status, 200);
  assert.match(asked, /\?action=board$/);
  assert.match(r.headers['Cache-Control'], /s-maxage=300/);
  const down = createHandler({ fetchImpl: async () => { throw new Error('down'); } });
  assert.equal((await call(down)).status, 502);
  assert.equal((await call(h, 'POST')).status, 405);
});
