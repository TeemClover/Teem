// /api/lucky-feed · data feed for Lucky Command Center (Office), private by key
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownRef } from '../../api/_lib/xvisor-hub.js';
import { createHandler, keyMatches, githubTraffic } from '../../api/lucky-feed.js';

async function call(handler, { method = 'GET', key } = {}) {
  const res = { statusCode: 200, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b = '') { this.body = b; } };
  await handler({ method, url: '/api/lucky-feed', headers: key ? { 'x-lucky-key': key } : {} }, res);
  return { status: res.statusCode, headers: res.headers, json: JSON.parse(res.body) };
}

function fakeSql() {
  const traffic = new Map();
  const sql = {
    queries: [],
    async query(q, params = []) {
      sql.queries.push(q);
      if (/INSERT INTO mc_xvisor_traffic/.test(q)) {
        const [kind, days, counts, uniques] = params;
        days.forEach((day, i) => {
          const k = `${day}|${kind}`; const old = traffic.get(k) || { count: 0, uniques: 0 };
          traffic.set(k, { date: day, kind, count: Math.max(old.count, counts[i]), uniques: Math.max(old.uniques, uniques[i]) });
        });
        return [];
      }
      if (/FROM mc_xvisor_traffic/.test(q)) return [...traffic.values()].sort((a, b) => a.date.localeCompare(b.date));
      if (/GROUP BY date, ref/.test(q)) return [{ date: '2026-12-10', ref: 'AAA111', views: 4, visitors: 3, clicks: 1, buy: 0 }];
      if (/GROUP BY ref/.test(q)) return [{ ref: 'AAA111', views: 9, visitors: 7, clicks: 2, buy: 1, last_at: '2026-12-10T05:00:00Z' }];
      if (/GROUP BY date/.test(q)) return [{ date: '2026-12-10', views: 12, visitors: 9, clicks: 3, buy: 1 }];
      if (/min\(at\)/.test(q)) return [{ first: '2026-11-20' }];
      return [];
    },
  };
  return sql;
}

const inbox = { ok: true, players: [{ ref: 'AAA111', name: 'ทดสอบ', points: 12 }], clips: [{ ref: 'AAA111', kind: 'ตัดใหม่' }], posts: [], files: [], events: [], log: [], machines: [] };
function fakeFetch(calls = []) {
  return async (url, opts = {}) => {
    calls.push({ url, opts });
    const json = body => ({ ok: true, status: 200, json: async () => body });
    if (url.includes('script.google.com')) return json(inbox);
    if (url.includes('/traffic/clones')) return json({ clones: [{ timestamp: '2026-12-09T00:00:00Z', count: 5, uniques: 3 }] });
    if (url.includes('/traffic/views')) return json({ views: [{ timestamp: '2026-12-09T00:00:00Z', count: 9, uniques: 4 }] });
    if (url.includes('/releases')) return json([{ tag_name: 'fx46-v1', created_at: '2026-12-10', assets: [{ name: 'a.zip', download_count: 2 }, { name: 'a.zip.sha256', download_count: 2 }] }]);
    if (url.includes('history.json')) return json([{ version: '1.28.0', updated: '2026-12-11' }]);
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

test('key must match exactly, compared safely', () => {
  assert.equal(keyMatches('abc', 'abc'), true);
  assert.equal(keyMatches('abd', 'abc'), false);
  assert.equal(keyMatches('', ''), false);
  assert.equal(keyMatches('abcd', 'abc'), false);
});

test('no key configured → 503 · wrong key → 401 · not GET → 405, never cached', async () => {
  const off = createHandler({ env: {}, connect: fakeSql, fetchImpl: fakeFetch() });
  assert.equal((await call(off, { key: 'x' })).status, 503);
  const h = createHandler({ env: { LUCKY_FEED_KEY: 'secret-key' }, connect: fakeSql, fetchImpl: fakeFetch() });
  const bad = await call(h, { key: 'nope' });
  assert.equal(bad.status, 401);
  assert.match(bad.headers['Cache-Control'], /no-store/);
  assert.equal((await call(h, { method: 'POST', key: 'secret-key' })).status, 405);
});

test('right key → players from the inbox, share per day and per ref, kit, releases without .sha256; key goes to the inbox only', async () => {
  const calls = [];
  const sql = fakeSql();
  const h = createHandler({ env: { LUCKY_FEED_KEY: 'secret-key' }, connect: () => sql, fetchImpl: fakeFetch(calls) });
  const r = await call(h, { key: 'secret-key' });
  assert.equal(r.status, 200);
  assert.equal(r.json.players[0].ref, 'AAA111');
  assert.equal(r.json.share.byRef[0].views, 9);
  assert.equal(r.json.share.byRefDay[0].clicks, 1);
  assert.equal(r.json.kit.version, '1.28.0');
  assert.deepEqual(r.json.github.releases.map(x => x.asset), ['a.zip']);
  assert.equal(r.json.sources.github, 'no_token');
  assert.equal(r.json.sources.inbox, 'ok');
  const inboxCall = calls.find(c => c.url.includes('script.google.com'));
  assert.match(inboxCall.url, /action=dashboard&key=secret-key/);
  assert.ok(calls.filter(c => !c.url.includes('script.google.com')).every(c => !c.url.includes('secret-key')));
});

test('inbox down → still 200 with empty players and inbox: error', async () => {
  const base = fakeFetch();
  const h = createHandler({ env: { LUCKY_FEED_KEY: 'k' }, connect: fakeSql, fetchImpl: async (u, o) => (u.includes('script.google.com') ? { json: async () => ({ ok: false, error: 'BAD_KEY' }) } : base(u, o)) });
  const r = await call(h, { key: 'k' });
  assert.equal(r.status, 200);
  assert.equal(r.json.sources.inbox, 'error');
  assert.deepEqual(r.json.players, []);
});

test('GitHub traffic with a token is stored per day and the stored history is returned (bigger number wins)', async () => {
  const sql = fakeSql();
  const g = await githubTraffic({ sql, token: 'gh', fetchImpl: fakeFetch() });
  assert.equal(g.status, 'ok');
  assert.deepEqual(g.clones, [{ date: '2026-12-09', count: 5, uniques: 3 }]);
  const again = await githubTraffic({ sql, token: '', fetchImpl: fakeFetch() });
  assert.equal(again.status, 'no_token');
  assert.equal(again.views[0].count, 9);
});

test('?fresh=1 (Office รีเฟรช button) asks the Sheet to skip its 6-hour cache; a normal call does not', async () => {
  const calls = [];
  const h = createHandler({ env: { LUCKY_FEED_KEY: 'k' }, connect: fakeSql, fetchImpl: fakeFetch(calls) });
  const res = () => ({ statusCode: 200, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b = '') { this.body = b; } });
  await h({ method: 'GET', url: '/api/lucky-feed', headers: { 'x-lucky-key': 'k' } }, res());
  await h({ method: 'GET', url: '/api/lucky-feed?fresh=1', headers: { 'x-lucky-key': 'k' } }, res());
  const inbox = calls.filter(c => c.url.includes('script.google.com')).map(c => c.url);
  assert.ok(!inbox[0].includes('fresh=1'));
  assert.ok(inbox[1].endsWith('&fresh=1'));
});

test('hub: สมาชิก ทีม และยอดวิวไปถึง Office โดยไม่มีอีเมลหรือข้อความในทีม · อ่านยอดไม่ได้ก็ไม่ล้มทั้งหน้า', async () => {
  const sql = fakeSql(), base = sql.query;
  sql.query = async (q, p) => {
    if (/^UPDATE mc_xvisor_posts SET tried_at/.test(q)) return [{ key: 'k', url: 'https://youtu.be/jNQXAC9IVRw' }];
    if (/^SELECT ref,count/.test(q)) return [{ ref: ownRef('u1'), posts: 3, views: '40' }];
    if (/^SELECT a\.id,a\.display_name,a\.member_no/.test(q)) { assert.doesNotMatch(q, /email|mc_xvisor_team_work|team_replies/); return [{ id: 'u1', display_name: 'ศรี', member_no: 'MY-1', ref: 'AAA111', verified: true, linked_at: '2026-12-20T00:00:00Z', team: 'ทีม ก', days: 2, hits: 5, last_at: '2026-12-25T00:00:00Z' }]; }
    if (/^SELECT ref,url,platform,title,reported_at,views/.test(q)) return [{ ref: 'AAA111', url: 'https://youtu.be/jNQXAC9IVRw', platform: 'youtube', title: 'ก', reported_at: '2026-12-20T00:00:00Z', views: '900', source: 'auto', author: 'x', views_at: '2026-12-25T00:00:00Z' }];
    return base(q, p);
  };
  let r = (await call(createHandler({ env: { LUCKY_FEED_KEY: 'k' }, connect: () => sql, fetchImpl: fakeFetch(), read: async () => ({ views: 900, author: 'x' }) }), { key: 'k' })).json;
  assert.equal(r.hub.refreshed, 1); assert.equal(r.hub.posts[0].views, 900);
  assert.deepEqual([r.hub.members[0].team, r.hub.members[0].visits, r.hub.members[0].verified], ['ทีม ก', 5, true]);
  assert.deepEqual([r.hub.members[0].pasted, r.hub.members[0].pastedViews, 'id' in r.hub.members[0]], [3, 40, false]);
  sql.query = async (q, p) => { if (/mc_xvisor_posts/.test(q)) throw new Error('down'); return base(q, p); };
  r = (await call(createHandler({ env: { LUCKY_FEED_KEY: 'k' }, connect: () => sql, fetchImpl: fakeFetch(), read: async () => null }), { key: 'k' })).json;
  assert.equal(r.sources.hub !== 'ok' && r.sources.inbox === 'ok', true); assert.deepEqual(r.hub.members, []);
});
