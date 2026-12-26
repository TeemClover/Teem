// ตัวเชื่อมคลิปกับแอป AI: กุญแจออกให้เฉพาะแอปที่รู้จัก ใช้ครั้งเดียว ต่ออายุได้ ถอดได้ และเห็นเฉพาะคลิปของตัวเอง
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createHandler, TOOLS } from '../../api/xvisor-mcp.js';
import { appOf } from '../../api/_lib/xvisor-link.js';
import { ownRef } from '../../api/_lib/xvisor-hub.js';

const BACK = 'https://chatgpt.com/connector_platform_oauth_redirect', CLIENT = 'https://chatgpt.com/oauth/client.json';
const verifier = 'v'.repeat(50), challenge = createHash('sha256').update(verifier).digest('base64url');
const ASK = { response_type: 'code', client_id: CLIENT, redirect_uri: BACK, state: 'st-1', code_challenge: challenge, code_challenge_method: 'S256', resource: 'https://www.myclover.com/mcp', scope: 'clips' };

function world(user = { id: 'u1', displayName: 'ศรี', memberNo: 'MY-1' }) {
  const w = { user, codes: [], links: [], posts: [], shift: 0 }, now = () => Date.now() + w.shift, names = { u1: 'ศรี', u2: 'อื่น' };
  const sql = { async query(q, p = []) {
    if (/^(CREATE|ALTER)/.test(q)) return [];
    if (/mc_share_stat_limits/.test(q)) return [{ hits: 1 }];
    if (/^DELETE FROM mc_ai_codes WHERE expires_at/.test(q)) return [];
    if (/^INSERT INTO mc_ai_codes/.test(q)) { w.codes.push({ code_hash: p[0], user_id: p[1], app: p[2], client_id: p[3], redirect_uri: p[4], challenge: p[5], expires_at: p[6] }); return []; }
    if (/^DELETE FROM mc_ai_codes WHERE code_hash/.test(q)) { const got = w.codes.filter(c => c.code_hash === p[0]); w.codes = w.codes.filter(c => c.code_hash !== p[0]); return got; }
    if (/^DELETE FROM mc_ai_links WHERE user_id=\$1 AND app/.test(q)) { w.links = w.links.filter(l => !(l.user_id === p[0] && l.app === p[1])); return []; }
    if (/^DELETE FROM mc_ai_links WHERE user_id=\$1 AND id/.test(q)) { const got = w.links.filter(l => l.user_id === p[0] && l.id === p[1]); w.links = w.links.filter(l => !got.includes(l)); return got; }
    if (/^INSERT INTO mc_ai_links/.test(q)) { w.links.push({ id: p[0], user_id: p[1], app: p[2], client_id: p[3], access_hash: p[4], access_until: p[5], refresh_hash: p[6], refresh_until: p[7], created_at: new Date().toISOString() }); return []; }
    if (/^UPDATE mc_ai_links SET access_hash/.test(q)) {
      const l = w.links.find(x => x.client_id === p[5] && x.refresh_until > p[4] && (x.refresh_hash === p[6] || (x.old_refresh_hash === p[6] && x.turned_at > p[7]))); if (!l) return [];
      Object.assign(l, { access_hash: p[0], access_until: p[1], old_refresh_hash: l.refresh_hash, refresh_hash: p[2], refresh_until: p[3], turned_at: p[4] }); return [{ id: l.id }];
    }
    if (/^UPDATE mc_ai_links k SET used_at/.test(q)) { const l = w.links.find(x => x.access_hash === p[0] && new Date(x.access_until) > now()); return l ? [{ id: l.user_id, display_name: names[l.user_id], app: l.app }] : []; }
    if (/^SELECT id,app,created_at,used_at FROM mc_ai_links/.test(q)) return w.links.filter(l => l.user_id === p[0]);
    if (/^SELECT ref,verified FROM mc_xvisor_links/.test(q)) return [];
    if (/^SELECT ref FROM mc_xvisor_posts WHERE key=\$1/.test(q)) return w.posts.filter(x => x.key === p[0]);
    if (/^SELECT key,url,source FROM mc_xvisor_posts/.test(q)) return w.posts.filter(x => x.key === p[0] && x.ref === p[1]);
    if (/^SELECT count\(\*\)::int n FROM mc_xvisor_posts/.test(q)) return [{ n: w.posts.filter(x => x.ref === p[0]).length }];
    if (/^SELECT count\(\*\) FILTER/.test(q)) { const mine = w.posts.filter(x => x.ref === p[0]); return [{ counted: mine.filter(x => x.own === 'yes').length, waiting: mine.filter(x => !x.own).length }]; }
    if (/^SELECT 1 FROM mc_xvisor_posts WHERE own='yes'|mc_lucky_reviews/.test(q)) return [];
    if (/^SELECT key,url,title FROM mc_xvisor_posts WHERE ref/.test(q)) return w.posts.filter(x => x.ref === p[0] && !x.own && !x.review);
    if (/^UPDATE mc_xvisor_posts SET review/.test(q)) { for (const x of w.posts) if (p[0].includes(x.key)) x.review = p[1]; return []; }
    if (/^SELECT p\.key,p\.url,p\.platform.* FROM mc_xvisor_posts p WHERE p\.ref=\$1/.test(q)) return w.posts.filter(x => x.ref === p[0]).map(x => ({ ...x, views: x.views ?? null, counts: x.own === 'yes' }));
    if (/^INSERT INTO mc_xvisor_posts/.test(q)) { for (const x of JSON.parse(p[0])) if (!w.posts.some(y => y.key === x.key)) w.posts.push({ ...x, reported_at: x.at, source: '' }); return []; }
    if (/^WITH p AS \(UPDATE mc_xvisor_posts SET views/.test(q)) { Object.assign(w.posts.find(x => x.key === p[0]), { views: p[1], source: p[2] }); return []; }
    if (/mc_xvisor_post_views|mc_xvisor_stats/.test(q)) return [];
    if (/^SELECT key,url FROM mc_xvisor_posts WHERE rule<|^SELECT key,same FROM mc_xvisor_post_keys/.test(q)) return []; // tested in xvisor-hub
    throw new Error('unexpected query ' + q);
  } };
  const handler = createHandler({ connect: () => sql, userOf: async () => w.user, ensure: async () => {}, read: async () => ({ views: 1234, author: 'me', title: 'คลิปแรก' }), fetchImpl: async () => { throw new Error('no network'); } });
  w.call = async (url, { body, headers = {}, method = body === undefined ? 'GET' : 'POST' } = {}) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } };
    await handler({ method, url, headers: { host: 'www.myclover.com', ...headers }, body }, res);
    return { status: res.statusCode, headers: res.headers, json: res.body ? JSON.parse(res.body) : null };
  };
  const site = { origin: 'https://www.myclover.com' };
  w.link = (body, headers = site) => w.call('/api/xvisor-mcp?p=link', { body, headers });
  w.connect = async (ask = ASK) => {
    const go = new URL((await w.link({ action: 'allow', ask })).json.go);
    const t = await w.call('/mcp/token', { body: { grant_type: 'authorization_code', code: go.searchParams.get('code'), client_id: ask.client_id, redirect_uri: ask.redirect_uri, code_verifier: verifier } });
    return { go, ...t.json };
  };
  w.rpc = (key, method, params, id = 1) => w.call('/mcp', { body: { jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params }, headers: key ? { authorization: 'Bearer ' + key } : {} });
  return w;
}

test('ส่งกุญแจกลับได้เฉพาะที่อยู่จริงของแอปที่รู้จัก', () => {
  assert.equal(appOf(BACK), 'ChatGPT'); assert.equal(appOf('https://chatgpt.com/connector/oauth/abc_123'), 'ChatGPT'); assert.equal(appOf('https://claude.ai/api/mcp/auth_callback'), 'Claude');
  for (const no of ['https://chatgpt.com.evil.example/connector_platform_oauth_redirect', 'http://chatgpt.com/connector_platform_oauth_redirect', `${BACK}?x=1`, 'https://chatgpt.com/connector/oauth/a/../b', 'https://evil.example/', 'http://localhost:3000/cb', '', undefined]) assert.equal(appOf(no), '', String(no));
});

test('บัตรบอกทางครบตามที่ ChatGPT ต้องใช้ และเรียกโดยไม่มีกุญแจได้คำตอบ 401 พร้อมทางไป', async () => {
  const w = world(), card = (await w.call('/.well-known/oauth-authorization-server')).json, res = (await w.call('/.well-known/oauth-protected-resource/mcp')).json;
  assert.equal(res.resource, 'https://www.myclover.com/mcp'); assert.deepEqual(res.authorization_servers, [card.issuer]);
  assert.deepEqual([card.code_challenge_methods_supported, card.token_endpoint_auth_methods_supported, card.client_id_metadata_document_supported, card.authorization_response_iss_parameter_supported], [['S256'], ['none'], true, true]);
  const no = await w.rpc('', 'tools/list'); assert.equal(no.status, 401); assert.match(no.headers['www-authenticate'], /resource_metadata="https:\/\/www\.myclover\.com\/\.well-known\/oauth-protected-resource\/mcp"/);
  assert.equal((await w.rpc('x'.repeat(43), 'tools/list')).status, 401);
  // ที่อยู่ชนะ ?p= เสมอ
  assert.equal((await w.call('/mcp?p=server', { body: { id: 1, method: 'ping' } })).status, 401);
});

test('อนุญาตแล้วใช้ได้: รหัสใช้ครั้งเดียว ต้องมีกุญแจคู่ถูก และในฐานข้อมูลไม่มีกุญแจจริง', async () => {
  const w = world(), c = await w.connect();
  assert.deepEqual([c.go.origin + c.go.pathname, c.go.searchParams.get('state'), c.go.searchParams.get('iss')], [BACK, 'st-1', 'https://www.myclover.com']);
  assert.equal(c.token_type, 'Bearer'); assert.ok(!JSON.stringify(w.links).includes(c.access_token) && !JSON.stringify(w.links).includes(c.refresh_token));
  const again = { grant_type: 'authorization_code', code: c.go.searchParams.get('code'), client_id: CLIENT, redirect_uri: BACK, code_verifier: verifier };
  assert.deepEqual((await w.call('/mcp/token', { body: again })).json.error, 'invalid_grant');
  for (const wrong of [{ code_verifier: 'w'.repeat(50) }, { client_id: 'x' }, { redirect_uri: 'https://chatgpt.com/connector/oauth/other' }]) {
    const go = new URL((await w.link({ action: 'allow', ask: ASK })).json.go);
    assert.equal((await w.call('/mcp/token', { body: { ...again, code: go.searchParams.get('code'), ...wrong } })).status, 400);
  }
  assert.equal((await w.rpc(c.access_token, 'tools/list')).json.result.tools.length, TOOLS.length);
  w.shift = 2 * 3600000; assert.equal((await w.rpc(c.access_token, 'tools/list')).status, 401);
});

test('ต่ออายุได้กุญแจใหม่ทุกครั้ง · ถอดออกแล้วใช้ต่อไม่ได้ · ต่อซ้ำแทนที่อันเดิม', async () => {
  const w = world(), a = await w.connect(), turn = (t, client_id = CLIENT) => w.call('/mcp/token', { body: { grant_type: 'refresh_token', refresh_token: t, client_id } });
  assert.equal((await turn(a.refresh_token, 'other')).status, 400);
  const b = (await turn(a.refresh_token)).json; assert.notEqual(b.access_token, a.access_token);
  assert.equal((await w.rpc(a.access_token, 'ping')).status, 401); assert.equal((await w.rpc(b.access_token, 'ping')).status, 200);
  w.links[0].turned_at = new Date(Date.now() - 120000).toISOString(); assert.equal((await turn(a.refresh_token)).status, 400);
  await w.connect(); assert.equal(w.links.length, 1);
  const { links } = (await w.call('/api/xvisor-mcp?p=link')).json; assert.equal(links[0].app, 'ChatGPT');
  w.user = { id: 'u2' }; await w.link({ action: 'cut', id: links[0].id }); assert.equal(w.links.length, 1); // ถอดของคนอื่นไม่ได้
  w.user = { id: 'u1' }; assert.deepEqual((await w.link({ action: 'cut', id: links[0].id })).json.links, []);
  assert.equal((await turn(b.refresh_token)).status, 400);
});

test('หน้าอนุญาต: ต้องล็อกอิน ต้องมาจากเว็บเรา ที่อยู่แปลกไม่ได้ลิงก์กลับ', async () => {
  const w = world();
  assert.equal((await w.link({ action: 'allow', ask: ASK }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await w.link({ action: 'allow', ask: ASK }, {})).status, 403);
  assert.equal((await w.link({ action: 'allow', ask: { ...ASK, redirect_uri: 'https://evil.example/cb' } })).json.error, 'BAD_APP');
  for (const bad of [{ code_challenge_method: 'plain' }, { code_challenge: 'x' }, { response_type: 'token' }, { resource: 'https://evil.example/mcp' }]) assert.equal((await w.link({ action: 'allow', ask: { ...ASK, ...bad } })).json.error, 'BAD_ASK');
  const no = new URL((await w.link({ action: 'refuse', ask: ASK })).json.go); assert.deepEqual([no.searchParams.get('error'), no.searchParams.get('iss'), no.searchParams.get('code')], ['access_denied', 'https://www.myclover.com', null]);
  w.user = null; assert.equal((await w.link({ action: 'allow', ask: ASK })).status, 401); assert.equal(w.codes.length, 0);
  assert.equal((await w.call('/api/xvisor-mcp?p=link&' + new URLSearchParams(ASK))).json.app, 'ChatGPT');
});

test('คุยเรื่องคลิปในแชต: เพิ่มลิงก์ เห็นยอดกับจำนวนที่เหลือ กรอกยอด และไม่เห็นของคนอื่น', async () => {
  const w = world(), { access_token: key } = await w.connect(), use = async (name, args) => (await w.rpc(key, 'tools/call', { name, arguments: args })).json.result;
  w.posts.push({ key: 'k-other', ref: ownRef('u2'), url: 'https://youtu.be/bbbbbbbbbbb', views: 9 });
  const hi = (await w.rpc(key, 'initialize', { protocolVersion: '2025-06-18' })).json.result; assert.equal(hi.protocolVersion, '2025-06-18');
  assert.equal((await w.rpc(key, 'notifications/initialized', {}, null)).status, 202);
  let r = await use('add_clip', { url: 'https://youtu.be/aaaaaaaaaa0' });
  assert.deepEqual([r.structuredContent.clips, r.structuredContent.waiting, r.structuredContent.totalViews, r.structuredContent.posts[0].check], [0, 1, 1234, 'wait']);
  w.posts.find(p => p.ref === ownRef('u1')).own = 'yes'; r = await use('my_clips', {}); assert.deepEqual([r.structuredContent.clips, r.structuredContent.need, r.structuredContent.waiting], [1, 6, 0]);
  r = await use('add_clip', { url: 'https://youtu.be/aaaaaaaaaa0' });
  assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent);
  r = await use('add_clip', { url: 'https://www.instagram.com/reel/DAbcd12/' }); const ig = r.structuredContent.posts.find(p => p.platform === 'instagram'); assert.equal(typeof ig.id, 'string');
  r = await use('add_clip', { url: 'https://www.tiktok.com/@a' }); assert.equal(r.isError, true); assert.match(r.content[0].text, /หน้าช่อง/);
  assert.equal((await use('set_views', { id: 'k-other', views: 1 })).isError, true); assert.equal((await use('set_views', { id: ig.id, views: '12 พัน' })).isError, true);
  assert.equal((await use('set_views', { id: ig.id, views: 500 })).isError, undefined); assert.equal(w.posts.find(p => p.key === ig.id).views, 500);
  assert.equal((await w.rpc(key, 'tools/call', { name: 'delete_all' })).json.error.code, -32602); assert.equal((await w.rpc(key, 'resources/list')).json.error.code, -32601);
});

test('ที่อยู่ในเว็บตรงกับตัวเชื่อม และไม่ถูกเติม / จนกุญแจหาย', async () => {
  const conf = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8')), guard = await readFile(new URL('../../middleware.js', import.meta.url), 'utf8');
  for (const source of ['/mcp', '/mcp/token', '/mcp/register', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server']) assert.match(conf.rewrites.find(r => r.source === source)?.destination || '', /^\/api\/xvisor-mcp\?p=/, source);
  assert.match(guard, /\^\\\/mcp\(\?:\\\/\(\?:token\|register\)\)\?\$/);
  assert.ok(conf.headers.find(h => h.source === '/xvisor/connect/').headers.some(h => /frame-ancestors 'none'/.test(h.value)));
});
