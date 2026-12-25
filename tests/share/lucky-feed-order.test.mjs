// A post reported today must be read in the same round: saved first, read after. (Read first = an empty room for six hours.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../api/lucky-feed.js';

const url = 'https://vt.tiktok.com/ZSabc1234/';
const json = body => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: new Map() });

test('โพสต์ที่เพิ่งแจ้ง ถูกบันทึกก่อน แล้วอ่านยอดในรอบเดียวกัน', async () => {
  const saved = [], views = [];
  const sql = { async query(q, params = []) {
    if (/INSERT INTO mc_xvisor_posts\(/.test(q)) saved.push(...JSON.parse(params[0]));
    else if (/UPDATE mc_xvisor_posts SET tried_at=now\(\)/.test(q)) return saved.map(p => ({ key: p.key, url: p.url }));
    else if (/SET views=\$2/.test(q)) views.push([params[0], params[1], params[2]]);
    return [];
  } };
  // the Sheet answers last, as it does on the real site
  const fetchImpl = async u => {
    if (!String(u).includes('action=dashboard')) return json([]);
    await new Promise(r => setTimeout(r, 40));
    return json({ ok: true, posts: [{ ref: 'AAA111', platform: 'tiktok', url, title: 'คลิปใหม่', at: '2026-12-25T01:00:00.000Z' }] });
  };
  const res = { statusCode: 0, setHeader() {}, writeHead(c) { this.statusCode = c; }, end(b) { this.body = b; } };
  await createHandler({ env: { LUCKY_FEED_KEY: 'k' }, connect: () => sql, fetchImpl, read: async u => (u === url ? { views: 321, author: 'x' } : null) })({ method: 'GET', url: '/api/lucky-feed', headers: { 'x-lucky-key': 'k' } }, res);
  const out = JSON.parse(res.body);
  assert.equal(out.sources.views, 'ok');
  assert.deepEqual(views, [[saved[0].key, 321, 'auto']]);
});
