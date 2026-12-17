// /qr/<code>/ · สถิติหน้าที่ QR บนสินค้าชี้มา
// รัน: node --test tests/qr/qr-stat.test.mjs (ส่วนที่ใช้ฐานข้อมูลจริงต้องมี @electric-sql/pglite ถ้าไม่มีจะข้าม)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const lib = await import(new URL('api/_lib/qr-stat.js', root));
const read = path => readFile(new URL(path, root), 'utf8');

test('รับเฉพาะเหตุการณ์ที่รู้จัก', () => {
  const { validateEvent } = lib;
  assert.deepEqual(Object.keys(validateEvent({ kind: 'view', code: '1216', vid: 'abcdef12-3456' })), ['kind', 'code', 'target', 'visitor']);
  assert.equal(validateEvent({ kind: 'view', code: '1216' }).visitor, '');
  assert.equal(validateEvent({ kind: 'view', code: '1216', vid: 'abcdef123' }).visitor.length, 32);
  assert.equal(validateEvent({ kind: 'click', code: '1216', target: 'routinex' }).target, 'routinex');
  assert.equal(validateEvent({ kind: 'click', code: '1216' }), null, 'กดต้องมีปลายทาง');
  assert.equal(validateEvent({ kind: 'view', code: '1216', target: 'video' }), null, 'เปิดหน้าไม่มีปลายทาง');
  assert.equal(validateEvent({ kind: 'view', code: '9999' }), null, 'รหัส QR ที่ไม่รู้จัก');
  assert.equal(validateEvent({ kind: 'click', code: '1216', target: 'evil' }), null);
  assert.equal(validateEvent({ kind: 'gen', code: '1216' }), null);
  assert.equal(validateEvent([]), null);
  assert.equal(validateEvent({ kind: 'view', code: '1216', vid: 'x' }).visitor, '', 'รหัสเครื่องรูปแบบผิดไม่นับ');
  // ดูคลิปถึงไหน / เลื่อนถึงไหน / อยู่นานแค่ไหน
  assert.equal(validateEvent({ kind: 'watch', code: '1216', target: 'play' }).target, 'play');
  assert.equal(validateEvent({ kind: 'watch', code: '1216', target: '50' }).target, '50');
  assert.equal(validateEvent({ kind: 'watch', code: '1216', target: '33' }), null);
  assert.equal(validateEvent({ kind: 'reach', code: '1216', target: 'product' }).kind, 'reach');
  assert.equal(validateEvent({ kind: 'reach', code: '1216', target: 'routinex' }), null, 'reach ใช้ชื่อส่วนของหน้า ไม่ใช่ปุ่ม');
  assert.equal(validateEvent({ kind: 'stay', code: '1216', target: '60' }).target, '60');
  assert.equal(validateEvent({ kind: 'stay', code: '1216' }), null);
  assert.equal(validateEvent({ kind: 'toString', code: '1216', target: '' }), null, 'ชื่อ kind แปลก ๆ ไม่ผ่าน');
});

test('แยกชนิดเครื่อง ระบบ + แอป', () => {
  const { deviceOf } = lib;
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'), 'ios');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36'), 'android');
  assert.equal(deviceOf('Mozilla/5.0 (iPhone) Line/14.0.0'), 'ios-line');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14) [FBAN/FB4A;FBAV/450]'), 'android-facebook');
  assert.equal(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605'), 'desktop');
});

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.end = body => { res.body = body; };
  return res;
}

test('API: บันทึกต้องมาจากเว็บเดียวกัน อ่านต้องล็อกอินหลังบ้าน', async t => {
  let createHandler;
  try { ({ createHandler } = await import(new URL('api/qr-stat.js', root))); } catch (e) { t.skip(`โหลด api/qr-stat.js ไม่ได้ (${e.code || e.message})`); return; }
  const saved = [];
  const handler = createHandler({
    connect: () => ({}),
    ensure: async () => {},
    ensureAuth: async () => {},
    authenticate: async (_sql, req) => (String(req.headers.cookie).includes('ok') ? { id: 1 } : null),
    store: () => ({ accept: async (_req, ev) => { saved.push(ev); return true; }, report: async (days, code) => ({ days, code, summary: {} }) }),
  });
  const post = (headers, body) => ({ method: 'POST', url: '/api/qr-stat', headers: { host: 'www.myclover.com', 'user-agent': 'Mozilla/5.0 (iPhone)', ...headers }, body });

  let res = fakeRes();
  await handler(post({ origin: 'https://www.myclover.com' }, { kind: 'view', code: '1216', vid: 'abcdef123' }), res);
  assert.equal(res.statusCode, 202);
  assert.equal(saved.length, 1);

  res = fakeRes();
  await handler(post({ origin: 'https://evil.example' }, { kind: 'view', code: '1216' }), res);
  assert.equal(res.statusCode, 403);

  res = fakeRes();
  await handler(post({ origin: 'https://www.myclover.com' }, { kind: 'view', code: 'nope' }), res);
  assert.equal(res.statusCode, 400);

  res = fakeRes();
  await handler(post({ origin: 'https://www.myclover.com', 'user-agent': 'Googlebot' }, { kind: 'view', code: '1216' }), res);
  assert.equal(res.statusCode, 202);
  assert.equal(saved.length, 1, 'บอตไม่ถูกบันทึก');

  res = fakeRes();
  await handler({ method: 'GET', url: '/api/qr-stat?days=7', query: { days: '7' }, headers: { host: 'www.myclover.com' } }, res);
  assert.equal(res.statusCode, 401);

  res = fakeRes();
  await handler({ method: 'GET', url: '/api/qr-stat?days=30&code=1216', query: { days: '30', code: '1216' }, headers: { host: 'www.myclover.com', cookie: 'mc_backoffice_session=ok' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).days, 30);

  res = fakeRes();
  await handler({ method: 'GET', url: '/api/qr-stat?days=5', query: { days: '5' }, headers: { host: 'www.myclover.com', cookie: 'mc_backoffice_session=ok' } }, res);
  assert.equal(res.statusCode, 400);
});

test('ฐานข้อมูลจริง: นับเปิด เครื่องไม่ซ้ำ เครื่องใหม่ และปุ่มที่กดต่อ', async t => {
  let PGlite;
  try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { t.skip('ไม่มี @electric-sql/pglite'); return; }
  const db = new PGlite();
  const sql = { query: async (q, p) => (await db.query(q, p)).rows };
  await lib.ensureQrStatSchema(sql);
  const store = lib.createQrStatStore(sql, {});
  const req = ip => ({ headers: { 'x-forwarded-for': ip, 'user-agent': 'Mozilla/5.0 (iPhone)' } });
  const ev = (kind, vid, target = '') => lib.validateEvent({ kind, code: '1216', vid, target });

  // เครื่องเก่า: เคยเปิดเมื่อ 10 วันก่อน แล้วกลับมาเปิดวันนี้
  await store.accept(req('1.1.1.1'), ev('view', 'olddevice1'));
  await db.query("UPDATE mc_qr_events SET at = now() - interval '10 days'");
  await store.accept(req('1.1.1.1'), ev('view', 'olddevice1'));
  await store.accept(req('2.2.2.2'), ev('view', 'newdevice1'));
  await store.accept(req('2.2.2.2'), ev('view', 'newdevice1'));
  await store.accept(req('2.2.2.2'), ev('click', 'newdevice1', 'routinex'));
  await store.accept(req('3.3.3.3'), ev('view', 'newdevice2'));
  await store.accept(req('3.3.3.3'), ev('click', 'newdevice2', 'routinex'));
  await store.accept(req('3.3.3.3'), ev('click', 'newdevice2', 'instagram'));

  const week = await store.report(7, '1216');
  assert.equal(week.summary.views, 4);
  assert.equal(week.summary.visitors, 3);
  assert.equal(week.summary.fresh, 2, 'เครื่องเก่าไม่นับเป็นเครื่องใหม่');
  assert.equal(week.summary.clicks, 3);
  assert.equal(week.summary.clickers, 2);
  const routinex = week.targets.find(t => t.target === 'routinex');
  assert.deepEqual([routinex.clicks, routinex.visitors], [2, 2]);
  assert.equal(week.devices[0].device, 'ios');
  assert.equal(week.daily.length, 1);

  // เครื่อง newdevice2 เปิดจดหมาย ดูคลิปถึงครึ่ง เลื่อนถึงสินค้า อยู่ 1–3 นาที
  await store.accept(req('3.3.3.3'), ev('click', 'newdevice2', 'open'));
  await store.accept(req('3.3.3.3'), ev('watch', 'newdevice2', 'play'));
  await store.accept(req('3.3.3.3'), ev('watch', 'newdevice2', '25'));
  await store.accept(req('3.3.3.3'), ev('watch', 'newdevice2', '50'));
  await store.accept(req('3.3.3.3'), ev('reach', 'newdevice2', 'video'));
  await store.accept(req('3.3.3.3'), ev('reach', 'newdevice2', 'product'));
  await store.accept(req('3.3.3.3'), ev('stay', 'newdevice2', '60'));
  const more = await store.report(7, '1216');
  assert.equal(more.summary.clicks, 3, 'แตะเปิดจดหมายไม่นับเป็นกดไปหน้าอื่น');
  const step = (k, t) => more.steps.find(r => r.kind === k && r.target === t);
  assert.equal(step('click', 'open').visitors, 1);
  assert.equal(step('watch', '50').visitors, 1);
  assert.equal(step('stay', '60').events, 1);
  assert.ok(more.targets.find(t => t.target === 'open'), 'ตารางปุ่มยังเห็นการแตะเปิดจดหมาย');
  const p2 = more.people.find(r => r.went === 'instagram,routinex');
  assert.ok(p2, JSON.stringify(more.people));
  assert.deepEqual([p2.opened, p2.played, p2.watched, p2.stayed, p2.views, p2.days], [true, true, 50, 60, 1, 1]);
  assert.equal(p2.reached, 'product,video');
  assert.equal(p2.id.length, 6);

  const all = await store.report(0, '1216');
  const old = all.people.find(r => r.views === 2 && r.days === 2);
  assert.ok(old, 'เครื่องเก่าเข้า 2 วัน');
  assert.equal(old.day_list.split(',').length, 2);
  assert.equal(all.summary.returning, 1, 'เครื่องที่กลับมาวันอื่น');
  assert.deepEqual(all.repeat.map(r => [r.days, r.visitors]), [[1, 2], [2, 1]]);
  assert.equal(all.summary.views, 5);
  assert.equal(all.summary.visitors, 3);
  assert.equal(all.summary.fresh, 3);
  assert.equal(all.daily.length, 2);

  // ตัดช่วงทดลอง: ก่อนเวลาเริ่มไม่นับในทุกตัวเลข แต่แถวยังอยู่ในตาราง
  const rows = async () => (await db.query('SELECT count(*)::int n FROM mc_qr_events')).rows[0].n;
  const before = await rows();
  const cut = await lib.createQrStatStore(sql, { 1216: new Date(Date.now() - 86400000).toISOString() }).report(0, '1216');
  assert.deepEqual([cut.summary.views, cut.summary.visitors, cut.summary.fresh, cut.summary.returning], [4, 3, 3, 0]);
  assert.equal(cut.daily.length, 1);
  assert.ok(cut.people.every(r => r.days === 1));
  assert.notEqual(cut.coverage.first_at, all.coverage.first_at);
  assert.equal(await rows(), before, 'ไม่ได้ลบข้อมูลดิบ');
  assert.equal(Date.parse(lib.STARTS['1216']), Date.parse('2026-12-16T13:00:00Z'), '2 ทุ่มเวลาไทย 16 ธ.ค. 2569');
  await db.close();
});

test('หน้า /qr/1216/ (Digital Card) ส่งสถิติ และปุ่มทุกตัวมี data-go ที่ API รับ', async () => {
  const html = await read('qr/1216/index.html');
  const js = await read('qr/qr.js');
  assert.match(html, /data-qr="1216"/);
  assert.match(html, /<script src="\/qr\/qr\.js/);
  assert.match(js, /\/api\/qr-stat/);
  const goes = [...html.matchAll(/data-go="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(goes)].sort(), ['facebook', 'instagram', 'intro', 'line', 'open', 'routinex', 'tiktok']);
  for (const g of goes) assert.ok(lib.TARGETS.includes(g), g);
  assert.ok(lib.TARGETS.includes('video'), 'ยังรับปุ่มของหน้าเดิมไว้ดูย้อนหลัง');
  assert.match(html, /data-yt-id="[\w-]{11}"/, 'คลิปพี่นุ่นเป็น YouTube ที่เปลี่ยนรหัสได้ที่เดียว');
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.myclover\.com\/qr\/1216\/">/);
  const reach = [...html.matchAll(/data-reach="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(reach, lib.REACH, 'ทุกส่วนของหน้ามี data-reach ตามลำดับ');
  assert.match(js, /window\.qrTrack = track/);
  assert.match(html, /qrTrack\('watch'/, 'คลิปส่งสถิติดูถึงไหน');
  assert.match(html, /og:image" content="https:\/\/www\.myclover\.com\/qr\/1216\/assets\/og\.jpg/);
  for (const [, src] of html.matchAll(/src="(assets\/[^"?]+)/g)) {
    await readFile(new URL(`qr/1216/${src}`, root));   // ไฟล์ที่หน้าใช้ต้องมีอยู่จริง
  }
});
