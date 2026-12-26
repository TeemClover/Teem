// โรงเรียน X-VISOR: นับเฉพาะที่ดูจริง ต้องล็อกอินก่อน และการนับหน้าที่สมาชิกเปิด
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { addWatch, askedCells, cells, COURSES, LESSONS, lessonState, schoolSummary, stepShares, tickStep, videoIds } from '../../api/_lib/xvisor-training.js';
import { createHandler } from '../../api/xvisor-training.js';
import { toldAboutVisits, visitOf, visitPath } from '../../api/_lib/member-visits.js';
import { createHandler as visitHandler } from '../../api/member-visit.js';

const IDS = { online: 'TEST_online', offline: 'TESToffline' }, ON = LESSONS.find(l => l.id === 'online'), N = cells(ON);
const NOW = Date.parse('2026-12-26T05:00:00Z');

function world({ user = { id: 'u1', displayName: 'ศรี', memberNo: 'MY-2026-0001' }, env = {} } = {}) {
  const rows = new Map(), w = { user, rows, now: NOW };
  const at = () => new Date(w.now).toISOString();
  const sql = { async query(q, p = []) {
    if (/^CREATE/.test(q)) return [];
    if (/^SELECT lesson,seen/.test(q)) return [...rows.values()].filter(r => r.user_id === p[0]).map(r => ({ ...r }));
    if (/^INSERT INTO mc_training_watch/.test(q)) { const k = p.join('|'), r = rows.get(k); if (r) { r.opens++; r.last_at = at(); } else rows.set(k, { user_id: p[0], lesson: p[1], seen: '', pct: 0, pos: 0, opens: 1, started_at: at(), last_at: at(), done_at: null }); return []; }
    if (/^UPDATE mc_training_watch/.test(q)) { const r = rows.get(`${p[0]}|${p[1]}`); Object.assign(r, { seen: p[2], pct: p[3], pos: p[4], last_at: at(), done_at: r.done_at || (p[5] ? at() : null) }); return [{ ...r }]; }
    if (/FROM mc_training_watch w JOIN/.test(q)) return [...rows.values()].map(r => ({ ...r, display_name: 'ศรี', member_no: 'MY-2026-0001', ref: 'AAA111', verified: true, providers: 'line' }));
    if (/FROM mc_member_visits v JOIN/.test(q)) return [];
    throw new Error('unexpected query ' + q);
  } };
  const handler = createHandler({ connect: () => sql, userOf: async () => w.user, now: () => w.now, env: { XVISOR_TRAINING: JSON.stringify(IDS), COURSE_REVIEW_ADMIN_KEY: 'team-key', ...env } });
  w.call = async (body, { url = '/api/xvisor-training', key, origin = 'https://www.myclover.com' } = {}) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    await handler({ method: body ? 'POST' : 'GET', url, body, headers: { host: 'www.myclover.com', ...(body && origin ? { origin } : {}), ...(key ? { 'x-admin-key': key } : {}) } }, res);
    return { status: res.statusCode, headers: res.headers, text: res.body, ...JSON.parse(res.body) };
  };
  return w;
}

test('บทเรียน: เวลาแต่ละช่วงเรียงกัน อยู่ในคลิป และไม่มีคำที่รับปากผล', () => {
  for (const l of LESSONS) {
    assert.ok(COURSES.some(c => c.id === l.course)); assert.match(l.id, /^[a-z]+$/); // the LINE sign-in only brings back a plain #id
    if (l.course === 'ja') assert.equal(l.steps.filter(s => s.step).length, 8);
    if (!l.doing) l.steps.forEach((s, i) => assert.ok(s.at < l.duration && (!i || s.at > l.steps[i - 1].at), `${l.id} ${i}`));
    assert.doesNotMatch(JSON.stringify(l), /ไม่ต่างจาก|รับรองผล|หายขาด|การันตี/);
  }
});

test('ลากข้ามไม่นับ เล่นเร็วสุด 2 เท่า และดูครบ 90% ถึงนับว่าจบ', () => {
  let r = addWatch(ON, '', [[N - 2, N - 1]], 20);           // jumped to the end
  assert.equal(r.done, false); assert.ok(r.pct <= 2);
  r = addWatch(ON, '', [[0, N - 1]], 30);                    // claims the whole clip after 30 seconds
  assert.equal(r.seen.split('1').length - 1, 15); assert.equal(r.done, false);
  let seen = '', left = 60;
  while (!addWatch(ON, seen, [[0, N - 1]], 30).done && left--) seen = addWatch(ON, seen, [[0, N - 1]], 30).seen;
  assert.ok(left > 0, 'the same cells sent again are taken in the end');
  const almost = '1'.repeat(Math.ceil(N * 0.9) - 1);
  assert.equal(addWatch(ON, almost, [], 60).done, false);
  assert.equal(addWatch(ON, almost, [[N - 1, N - 1]], 60).done, true);
});

test('ข้อมูลเสียหรือเกินคลิปถูกทิ้ง', () => {
  assert.equal(askedCells([['x', 1], null, [3, 1], [-5, 0], [N - 1, N + 999], [NaN, NaN]], N).size, 2);
  assert.equal(askedCells('no', N).size, 0);
  assert.deepEqual(videoIds('{'), {}); assert.deepEqual(videoIds(undefined), {});
  assert.deepEqual(videoIds('{"online":"bad id","other":"TEST_online","offline":"TESToffline"}'), { offline: 'TESToffline' });
});

test('รายช่วงและสรุปให้ลัคกี้ตรงกับที่ดู', () => {
  assert.deepEqual(stepShares(ON, '1'.repeat(9)).slice(0, 2), [100, 0]);
  assert.equal(lessonState(ON, { pct: 91, done_at: '2026-12-26', seen: '' }).pct, 100);
  const s = schoolSummary([{ lesson: 'online', done_at: '2026-12-26', pct: 95 }]);
  assert.deepEqual([s.done, s.stars, s.total, s.next.id], [1, 1, 7, 'offline']); assert.deepEqual(s.courses.map(c => [c.id, c.stars, c.total, c.done]), [['lucky', 0, 5, false], ['ja', 1, 2, false]]);
  assert.equal(schoolSummary([]).next.id, 'meet');
  assert.equal(schoolSummary(LESSONS.map(l => ({ lesson: l.id, done_at: '2026-12-26' }))).next, null);
});

test('ไม่ล็อกอิน: เห็นแค่ชื่อบท ไม่มีรหัสคลิป และส่งการดูไม่ได้', async () => {
  const w = world({ user: null }), r = await w.call();
  assert.equal(r.user, null); assert.equal(r.lessons.length, 7); assert.equal(r.courses.length, 2);
  assert.ok(!r.text.includes(IDS.online) && !r.text.includes(IDS.offline)); assert.match(r.headers['Cache-Control'], /no-store/);
  assert.equal((await w.call({ action: 'open', lesson: 'online' })).status, 401);
});

test('ล็อกอินแล้ว: ได้คลิป ดูจนจบ แล้วบอกว่าจบครั้งเดียว', async () => {
  const w = world();
  assert.equal((await w.call()).lessons.find(l => l.id === 'online').video, IDS.online);
  assert.equal((await w.call({ action: 'watch', lesson: 'online', seen: [[0, 3]] })).status, 409);
  await w.call({ action: 'open', lesson: 'online' });
  w.now += 400_000;
  let r = await w.call({ action: 'watch', lesson: 'online', seen: [[0, 80]], pos: 400 });
  assert.equal(r.justDone, false); assert.equal(r.progress.pos, 400);
  w.now += 400_000;
  r = await w.call({ action: 'watch', lesson: 'online', seen: [[0, N - 1]], pos: 99999 });
  assert.equal(r.justDone, true); assert.equal(r.progress.pct, 100); assert.equal(r.progress.pos, ON.duration);
  assert.equal((await w.call({ action: 'watch', lesson: 'online', seen: [[0, N - 1]] })).justDone, false);
  assert.deepEqual((await w.call()).summary.done, 1);
});

test('บทแบบทำตาม: ติ๊กครบทุกขั้นได้ดาว เอาติ๊กออกแล้วดาวไม่หาย และใช้คำสั่งดูคลิปแทนไม่ได้', async () => {
  const START = LESSONS.find(l => l.id === 'start'); assert.deepEqual([START.doing, tickStep(START, '', 0, true).pct], [true, 25]);
  const w = world(); assert.equal((await w.call({ action: 'tick', lesson: 'start', step: 0, on: true })).status, 409);
  await w.call({ action: 'open', lesson: 'start' });
  for (const step of [-1, 4, '0x', null, 'length']) assert.equal((await w.call({ action: 'tick', lesson: 'start', step, on: true })).status, 400, String(step));
  assert.equal((await w.call({ action: 'watch', lesson: 'start', seen: [[0, 9]] })).status, 400); assert.equal((await w.call({ action: 'tick', lesson: 'online', step: 0, on: true })).status, 400);
  let r; for (const step of [0, 1, 2, 3]) r = await w.call({ action: 'tick', lesson: 'start', step, on: true });
  assert.deepEqual([r.justDone, r.progress.done, r.summary.stars], [true, true, 1]);
  r = await w.call({ action: 'tick', lesson: 'start', step: 1, on: false }); assert.deepEqual([r.justDone, r.progress.done, r.progress.steps, r.summary.stars], [false, true, [100, 0, 100, 100], 1]);
});

test('คำสั่งจากเว็บอื่นและข้อมูลผิดถูกปฏิเสธ', async () => {
  const w = world();
  assert.equal((await w.call({ action: 'open', lesson: 'online' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await w.call({ action: 'open', lesson: 'nope' })).status, 400);
  assert.equal((await w.call({ action: 'delete', lesson: 'online' })).status, 400);
});

test('หน้าของทีมต้องใช้รหัส และเห็นว่าใครดูจบ', async () => {
  const w = world(), url = '/api/xvisor-training?admin=1';
  assert.equal((await w.call(null, { url })).status, 401);
  assert.equal((await w.call(null, { url, key: 'wrong' })).status, 401);
  await w.call({ action: 'open', lesson: 'online' });
  const r = await w.call(null, { url, key: 'team-key' });
  assert.equal(r.people[0].lessons.online.opens, 1); assert.deepEqual(r.people[0].providers, ['line']);
  assert.ok(!r.text.includes(IDS.online));
});

test('ชื่อหน้า: สั้น ไม่เอารหัสห้อง ไม่เอาหน้าของทีมหรือของคนอื่น', () => {
  assert.equal(visitPath('/'), '/'); assert.equal(visitPath('/index.html'), '/');
  assert.equal(visitPath('/xvisor/training/'), '/xvisor/training/');
  assert.equal(visitPath('/a/b/c/d/'), '/a/b/c/'); assert.equal(visitPath('/quiz/K7PQ2X/'), '/quiz/'); assert.equal(visitPath('/card/110045/'), '/card/');
  for (const p of ['/api/x', '/mediral/', '/candidate/', '/xvisor/training/admin/', '/members/', '/a.png', 'x', '']) assert.equal(visitPath(p), '', p);
});

test('นับเฉพาะคนที่ล็อกอินเปิดหน้าจริง และเคารพ Do Not Track', () => {
  const ask = (h = {}, url = 'https://www.myclover.com/xvisor/', method = 'GET') => visitOf(new Request(url, { method, headers: { 'sec-fetch-dest': 'document', cookie: 'a=1; mc_session=tok; b=2', ...h } }));
  assert.deepEqual(ask(), { path: '/xvisor/', cookie: 'mc_session=tok' });
  assert.equal(ask({ cookie: 'a=1' }), null); assert.equal(ask({ dnt: '1' }), null); assert.equal(ask({ 'sec-gpc': '1' }), null);
  assert.equal(ask({ 'sec-fetch-dest': 'image' }), null); assert.equal(ask({ 'sec-purpose': 'prefetch' }), null);
  assert.equal(ask({}, 'https://www.myclover.com/xvisor'), null); assert.equal(ask({}, undefined, 'POST'), null);
});

test('หน้าที่เปิดนับเฉพาะคนที่เข้าสู่ระบบหลังวันที่แจ้ง · ไม่ตั้งวัน = ปิด', async () => {
  const saved = [], sql = { async query(q, p = []) {
    if (/^SELECT 1 FROM mc_sessions/.test(q)) return '2026-12-27T00:00:00Z' >= p[1] ? [{}] : [];
    if (/^INSERT INTO mc_member_visits/.test(q)) saved.push(p);
    return [];
  } };
  assert.equal(await toldAboutVisits(sql, 'h', undefined), false); assert.equal(await toldAboutVisits(sql, 'h', 'soon'), false);
  const call = async (env, headers = {}) => {
    const res = { setHeader() {}, end(b) { this.body = b; } };
    await visitHandler({ connect: () => sql, userOf: async () => ({ id: 'u1' }), chance: () => 1, env })({ method: 'POST', headers: { cookie: 'mc_session=tok', ...headers }, body: { path: '/xvisor/' } }, res);
    return res.statusCode;
  };
  await call({}); await call({ MEMBER_VISITS_FROM: '2026-12-28T00:00:00Z' }); assert.equal(saved.length, 0);
  assert.equal(await call({ MEMBER_VISITS_FROM: '2026-12-26T00:00:00Z' }), 202); assert.deepEqual(saved, [['u1', '/xvisor/']]);
  assert.equal(await call({ MEMBER_VISITS_FROM: '2026-12-26T00:00:00Z' }, { origin: 'https://www.myclover.com' }), 403);
});

test('หน้าเรียนไม่มีรหัสคลิปอยู่ในไฟล์ และมีทางเข้าครบ', async () => {
  const page = await readFile(new URL('../../xvisor/training/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /youtu\.be\/|watch\?v=|embed\/[A-Za-z0-9_-]{11}/);
  assert.match(page, /oauth\/line\/start/); assert.match(page, /data-account-open="signup"/); assert.match(page, /data-account-open="login"/);
  assert.match(page, /strict-origin-when-cross-origin/); assert.match(page, /noindex/); assert.match(page, /ผลลัพธ์แตกต่างกันในแต่ละบุคคล/);
});
