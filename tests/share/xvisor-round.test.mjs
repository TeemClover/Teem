// รอบของทีม: ไฟติดเฉพาะวันที่ลงจริง · เพื่อนเห็นเฉพาะคลิปที่เจ้าของยอมให้เห็น · คอมมูเรียงตามความสม่ำเสมอ ไม่ใช่ยอดวิว
import test from 'node:test';
import assert from 'node:assert/strict';
import { bangkokDay, ownRef } from '../../api/_lib/xvisor-hub.js';
import { canCheer, commuRoom, dayAfter, dayNo, lights, streak, teamRound } from '../../api/_lib/xvisor-round.js';
import { createHandler } from '../../api/xvisor-hub.js';

test('ไฟของแต่ละวัน และวันต่อเนื่อง: วันนี้ยังไม่ลงไม่ตัดแถว', () => {
  assert.deepEqual([dayAfter('2026-12-30', 3), dayNo('2026-12-30', '2027-01-02')], ['2027-01-02', 4]);
  const row = lights({ start: '2026-12-20', days: 7, joined: '2026-12-21', today: '2026-12-24', posted: ['2026-12-21', '2026-12-21', '2026-12-23', '2026-12-19'] });
  assert.deepEqual(row, [-1, 1, 0, 1, 0, null, null]);
  assert.deepEqual([streak(row), streak([1, 1, 1, null]), streak([1, 0, 0]), streak([-1, 1, 1]), streak([])], [1, 3, 0, 2, 0]);
});

// a small world: three teams, one of them closed to the community
const NOW = Date.parse('2026-12-25T05:00:00Z'), at = (d, h = 5) => new Date(`2026-12-${d}T0${h}:00:00Z`).toISOString();
const P = (key, ref, when, views = 10) => ({ key, ref, url: `https://www.tiktok.com/@a/video/${key}`, platform: 'tiktok', title: key, reported_at: when, views });
function data() {
  const R = (id, team, open, more = {}) => ({ id, team_id: team, team, days: 7, open, start_day: '2026-12-23', ended_at: null, ...more });
  const M = (round_id, user_id, joined_at, goal = '', link = {}) => ({ round_id, user_id, goal, joined_at, id: 'm-' + user_id, display_name: user_id, ref: null, verified: null, ...link });
  return {
    rounds: [R('r1', 'A', false), R('r2', 'B', true), R('r3', 'C', true)],
    people: [M('r1', 'u1', at(23), 'พูดทุกวัน'), M('r1', 'u2', at(24), 'เป้าลับ', { ref: 'AAA111', verified: true }), M('r2', 'u3', at(23), 'เป้าของ u3'), M('r3', 'u4', at(23), '', { ref: 'BBB222', verified: false })],
    posts: [P('before', ownRef('u1'), at(20)), P('p1', ownRef('u1'), at(23)), P('early', 'AAA111', at(23)), P('p2', 'AAA111', at(24)), P('p3', ownRef('u3'), at(23)), P('p4', ownRef('u3'), at(24)), P('p5', ownRef('u3'), at(25, 1)), P('typed', 'BBB222', at(24), 90000), P('p6', ownRef('u4'), at(24), 90000)],
    cheers: [{ post_key: 'p2', user_id: 'u1' }],
  };
}
const fake = d => ({ async query(q, p = []) {
  if (/FROM mc_xvisor_rounds d JOIN/.test(q)) return /team_id=\$1/.test(q) ? d.rounds.filter(r => r.team_id === p[0]).slice(0, 1) : d.rounds.filter(r => r.open && !r.ended_at);
  if (/FROM mc_xvisor_round_members r JOIN/.test(q)) return d.people.filter(m => p[0].includes(m.round_id));
  if (/FROM mc_xvisor_posts/.test(q)) return d.posts.filter(x => p[0].includes(x.ref));
  if (/FROM mc_xvisor_cheers/.test(q)) return p[0].flatMap(k => { const all = d.cheers.filter(c => c.post_key === k); return all.length ? [{ post_key: k, n: all.length, mine: all.some(c => c.user_id === p[1]) }] : []; });
  return [];
} });

test('ในทีม: คลิปก่อนวันที่ร่วมรอบไม่โผล่ และไฟไม่ติดย้อนหลัง', async () => {
  const { round, feed } = await teamRound(fake(data()), 'A', 'u1', NOW);
  assert.deepEqual([round.day, round.end, round.over, round.open], [3, '2026-12-29', false, false]);
  assert.deepEqual(round.members.map(m => m.lights), [[1, 0, 0, null, null, null, null], [-1, 1, 0, null, null, null, null]]);
  assert.deepEqual(round.members.map(m => [m.you, m.goal, m.today]), [[true, 'พูดทุกวัน', false], [false, 'เป้าลับ', false]]);
  assert.deepEqual(feed.map(p => p.id), ['p2', 'p1']);
  assert.deepEqual([feed[0].cheers, feed[0].cheered, feed[0].mine], [1, true, false]);
  assert.doesNotMatch(JSON.stringify([round, feed]), /AAA111|"ref"|user_id/);
});

test('คอมมู: เห็นเฉพาะรอบที่เปิด ไม่เห็นเป้า และทีมที่ทำสม่ำเสมออยู่บนแม้ยอดวิวน้อยกว่า', async () => {
  const room = await commuRoom(fake(data()), 'u1', NOW), text = JSON.stringify(room);
  assert.deepEqual(room.teams.map(t => [t.team, t.full, t.today]), [['B', 100, 1], ['C', 33, 0]]);
  assert.doesNotMatch(text, /เป้า|BBB222|"p1"|"p2"|"typed"/); // a code nobody confirmed lends no clips
});

test('รอบที่จบแล้ว หยุดนับที่วันสุดท้าย', async () => {
  const d = data(); d.rounds[0].ended_at = at(24);
  const { round } = await teamRound(fake(d), 'A', 'u1', NOW);
  assert.deepEqual([round.over, round.end, round.members[0].lights], [true, '2026-12-24', [1, 0, null, null, null, null, null]]);
  const old = data(); old.rounds[0].start_day = '2026-12-10';
  assert.equal((await teamRound(fake(old), 'A', 'u1', NOW)).round.over, true);
  assert.deepEqual(await teamRound(fake(data()), 'nobody', 'u1', NOW), { round: null, feed: [] });
});

test('เชียร์ได้เฉพาะคลิปที่ตัวเองเปิดเห็น และไม่ใช่ของตัวเอง', async () => {
  const sql = fake(data()), ok = (team, user, key) => canCheer(sql, team, user, key, NOW);
  assert.deepEqual([await ok('A', 'u1', 'p2'), await ok('A', 'u1', 'p1'), await ok('A', 'u1', 'early'), await ok('A', 'u1', 'p3'), await ok('B', 'u3', 'p2'), await ok(undefined, 'u9', 'p6')], [true, false, false, true, false, true]);
});

function server({ owner = 'u1', running = null } = {}) {
  const w = { ran: [], running };
  const sql = { async query(q, p = []) {
    if (/mc_share_stat_limits/.test(q)) return [{ hits: 1 }];
    if (/^(?:INSERT|UPDATE|DELETE)/.test(q) && /mc_xvisor_(?:round|cheer)/.test(q)) w.ran.push([q, p]);
    if (/^SELECT id,open FROM mc_xvisor_rounds/.test(q)) return w.running ? [w.running] : [];
    if (/^INSERT INTO mc_xvisor_rounds/.test(q)) return [{ id: p[0] }];
    if (/FROM mc_xvisor_team_members m JOIN mc_xvisor_teams/.test(q) && owner) return [{ user_id: 'u1', id: 'm1', team_id: 'A', owner_id: owner, name: 'A', code: 'AAAAAAAA' }];
    return [];
  } };
  const handler = createHandler({ connect: () => sql, userOf: async () => ({ id: 'u1', displayName: 'ศรี', memberNo: 'MY-1' }), ensure: async () => {} });
  w.call = async body => {
    const res = { setHeader() {}, end(b) { this.body = b; } };
    await handler({ method: body ? 'POST' : 'GET', url: '/api/xvisor-hub' + (body ? '' : '?room=team'), body, headers: { host: 'www.myclover.com', origin: 'https://www.myclover.com' } }, res);
    return JSON.parse(res.body);
  };
  return w;
}

test('เริ่มและจบรอบได้เฉพาะหัวหน้าทีม จำนวนวันมีสามแบบ และมีทีละรอบ', async () => {
  const w = server(), r = await w.call({ action: 'round-new', days: 7, goal: '  พูด<b>ทุกวัน ' + 'ก'.repeat(200), room: 'team' });
  assert.equal(r.ok, true); assert.ok('commu' in r && 'round' in r);
  const made = w.ran.find(([q]) => /^INSERT INTO mc_xvisor_rounds/.test(q)); assert.deepEqual(made[1].slice(1), ['A', 7, false, bangkokDay(Date.now())]);
  const goal = w.ran.find(([q]) => /^INSERT INTO mc_xvisor_round_members/.test(q))[1][2]; assert.equal(goal.length, 120); assert.match(goal, /^พูด/);
  for (const days of [0, 8, '7', null]) assert.equal((await w.call({ action: 'round-new', days })).error, 'BAD_DAYS');
  assert.equal((await server({ running: { id: 'r1', open: false } }).call({ action: 'round-new', days: 7 })).error, 'ROUND_ON');
  for (const action of ['round-new', 'round-end']) assert.equal((await server({ owner: 'u2' }).call({ action, days: 7 })).error, 'OWNER_ONLY');
  assert.equal((await server({ owner: '' }).call({ action: 'round-out' })).error, 'NO_TEAM');
});

test('ร่วมรอบต้องรู้ก่อนว่ารอบโชว์ในคอมมูหรือไม่', async () => {
  const w = server({ owner: 'u2', running: { id: 'r1', open: true } });
  assert.equal((await w.call({ action: 'round-join', goal: 'x', open: false })).error, 'ROUND_CHANGED');
  assert.equal((await w.call({ action: 'round-join', goal: 'x' })).error, 'ROUND_CHANGED');
  assert.equal(w.ran.length, 0);
  assert.equal((await w.call({ action: 'round-join', goal: 'x', open: true })).ok, true); assert.deepEqual(w.ran[0][1], ['r1', 'u1', 'x']);
  assert.equal((await server({ owner: 'u2' }).call({ action: 'round-join', goal: 'x', open: false })).error, 'NO_ROUND');
});

test('ออกจากทีมแล้ว ชื่อกับเป้าออกจากรอบด้วย · เชียร์คลิปที่ไม่เห็นไม่ได้', async () => {
  const w = server({ owner: 'u2' }); await w.call({ action: 'team-leave' });
  assert.ok(w.ran.some(([q, p]) => /^DELETE FROM mc_xvisor_round_members/.test(q) && p[0] === 'u1'));
  const c = server(); assert.equal((await c.call({ action: 'cheer', id: 'p9' })).error, 'NOT_FOUND'); assert.equal(c.ran.length, 0);
});
