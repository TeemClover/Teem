// /api/xvisor-me · ผลงาน X-VISOR ผูกกับ myClover ID
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { clipLinks, createHandler, isCurrent, progress, workOf } from '../../api/xvisor-me.js';
import { ownRef } from '../../api/_lib/xvisor-hub.js';

const clip = (ref, n, kind = 'ตัดใหม่') => ({ at: `2026-12-${String(n).padStart(2, '0')}T05:00:00Z`, ref, clip: `คลิป ${n}`, skill: 'DK-103', secs: 30, file: `s${n}.mp4`, kind });
const inboxData = (mine = 7) => ({
  ok: true, generatedAt: '2026-12-24T00:00:00Z',
  players: [
    { ref: 'AAA111', name: 'สมศรี ใจดี', nickname: 'ศรี', clips: mine, edits: 1, posts: 1, points: 90, level: 'ต้นอ่อน', board: true, channels: 'TikTok: x', folderUrl: 'https://drive.google.com/private' },
    { ref: 'BBB222', name: 'คนอื่น', clips: 2, edits: 0, posts: 0, points: 20 }],
  machines: [{ id: 'm-aabbccdd', ref: 'AAA111' }, { id: 'm-11223344', ref: 'BBB222' }],
  clips: [...Array.from({ length: mine }, (_, i) => clip('AAA111', i + 1)), clip('AAA111', 9, 'แก้'), clip('BBB222', 1)],
  posts: [{ at: '2026-12-20T00:00:00Z', ref: 'AAA111', platform: 'TikTok', url: 'https://www.tiktok.com/@x/1', title: 'รีวิว' }, { ref: 'AAA111', url: 'javascript:alert(1)' }],
});

function world({ user = { id: 'u1', displayName: 'ศรี', memberNo: 'MY-2026-0001', email: 'a@example.test' }, data = inboxData(), v10 = false, clips = '' } = {}) {
  const links = new Map(), hits = new Map(), sent = [], asked = [];
  const w = { user, data, links, sent, asked, names: {}, watched: {}, kept: [], pasted: {} };
  const sql = { async query(q, p = []) {
    if (/^(CREATE|ALTER)/.test(q)) return [];
    if (/mc_share_stat_limits/.test(q)) { const n = (hits.get(p[0]) || 0) + 1; if (n > p[1]) return []; hits.set(p[0], n); return [{ hits: n }]; }
    if (/^SELECT ref,verified/.test(q)) return links.has(p[0]) ? [links.get(p[0])] : [];
    if (/^SELECT 1 FROM mc_xvisor_links WHERE ref=\$1 AND verified AND user_id<>\$2/.test(q)) return [...links].filter(([id, r]) => r.ref === p[0] && r.verified && id !== p[1]);
    if (/^SELECT user_id FROM mc_xvisor_links WHERE ref=\$1 AND verified$/.test(q)) return [...links].filter(([, r]) => r.ref === p[0] && r.verified).map(([user_id]) => ({ user_id }));
    if (/FROM mc_training_watch WHERE user_id=\$1/.test(q)) return w.watched[p[0]] || [];
    if (/^INSERT INTO mc_xvisor_links/.test(q)) { links.set(p[0], { ref: p[1], verified: p[2] }); return []; }
    if (/^DELETE FROM mc_xvisor_links/.test(q)) { links.delete(p[0]); return []; }
    if (/^UPDATE mc_accounts SET display_name/.test(q)) { w.names[p[1]] = p[0]; return []; }
    if (/^INSERT INTO mc_xvisor_posts|^INSERT INTO mc_xvisor_stats|^DELETE FROM mc_xvisor_stats/.test(q)) { w.kept.push([q.slice(0, 30), p]); return []; }
    if (/FROM mc_xvisor_posts WHERE ref=\$1 AND own<>'no'\)::bigint views/.test(q)) return [{ views: '1200', uncounted: 1, asked: 2 }];
    if (/^SELECT count\(\*\) FILTER/.test(q)) { const mine = w.pasted[p[0]] || [], ok = mine.filter(x => x.own === 'yes').length; return [{ counted: ok, waiting: mine.length - ok }]; }
    if (/^SELECT key,url,title FROM mc_xvisor_posts WHERE ref=\$1 AND own=''/.test(q)) return []; // the queue is tested in xvisor-hub and lucky-reviews
    if (/^UPDATE mc_lucky_reviews SET ref=\$2 WHERE ref=\$1/.test(q)) { w.moved = p; return []; }
    if (/^UPDATE mc_xvisor_posts SET ref=\$2 WHERE ref=\$1/.test(q)) { const moved = w.pasted[p[0]] || []; delete w.pasted[p[0]]; w.pasted[p[1]] = [...(w.pasted[p[1]] || []), ...moved]; return moved; }
    if (/^SELECT key,url FROM mc_xvisor_posts WHERE rule<|^SELECT key,same FROM mc_xvisor_post_keys/.test(q)) return []; // tested in xvisor-hub
    throw new Error('unexpected query ' + q);
  } };
  const handler = createHandler({
    key: 'k', latest: () => '1.45.0', clips: () => clips, connect: () => sql, ensure: async () => {}, userOf: async () => w.user && { ...w.user },
    fetchImpl: async (url, opt = {}) => {
      if (opt.method === 'POST') { sent.push(Object.fromEntries(new URLSearchParams(opt.body))); return { json: async () => ({ ok: true }) }; }
      const q = Object.fromEntries(new URL(url).searchParams); asked.push(q);
      if (q.action !== 'me') return { json: async () => w.data };
      if (!v10) return { json: async () => ({ ok: true, service: 'x-visor-content', version: 9 }) };
      return { json: async () => ({ ok: true, person: w.data.players.find(p => p.ref === q.ref) || null, machineKnown: w.data.machines.some(m => m.id === q.machine && m.ref === q.ref), clips: w.data.clips.filter(c => c.ref === q.ref), posts: [] }) };
    },
  });
  w.call = async (body, { origin = 'https://www.myclover.com' } = {}) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    const headers = { host: 'www.myclover.com', 'x-forwarded-for': '192.0.2.1' };
    if (origin) headers.origin = origin;
    await handler({ method: body ? 'POST' : 'GET', headers, body }, res);
    return { status: res.statusCode, headers: res.headers, ...JSON.parse(res.body) };
  };
  return w;
}

test('ครบ 7 คลิปนับเฉพาะคลิปใหม่', () => {
  assert.deepEqual(progress(5), { clips: 5, goal: 7, need: 2, unlocked: false });
  assert.deepEqual(progress(7), { clips: 7, goal: 7, need: 0, unlocked: true });
  assert.equal(workOf({ ok: false }, 'AAA111', ''), null);
});

test('ยังไม่ล็อกอิน: อ่านได้ว่าไม่มีคน แต่ผูกหรือแก้อะไรไม่ได้', async () => {
  const w = world({ user: null });
  assert.equal((await w.call()).user, null);
  assert.equal((await w.call({ action: 'link', ref: 'AAA111' })).status, 401);
  assert.equal(w.asked.length, 0);
});

test('พิมพ์รหัสเอง: เห็นแค่จำนวนคลิป ไม่เห็นชื่อ ประวัติ และแก้ข้อมูลของรหัสนั้นไม่ได้', async () => {
  const w = world();
  const r = await w.call({ action: 'link', ref: ' aaa111 ' });
  assert.equal(r.status, 200); assert.equal(r.clips, 7); assert.equal(r.verified, false);
  for (const key of ['name', 'nickname', 'channels', 'clipList', 'postList', 'points']) assert.equal(key in r, false, key);
  await w.call({ action: 'save', displayName: 'ชื่อใหม่', nickname: 'แกล้ง', channels: 'https://evil.example' });
  assert.equal(w.names.u1, 'ชื่อใหม่');
  assert.equal(w.sent.length, 0);
});

test('ลิงก์จากลัคกี้มีรหัสเครื่องที่ถูก: เห็นผลงานย้อนหลังครบ ใหม่สุดก่อน ไม่มีของคนอื่น', async () => {
  for (const v10 of [false, true]) {
    const w = world({ v10 });
    const r = await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
    assert.equal(r.verified, true); assert.equal(r.unlocked, true); assert.equal(r.nickname, 'ศรี');
    assert.equal(r.clipList.length, 8); assert.equal(r.clipList[0].edit, true); assert.equal(r.clipList[1].clip, 'คลิป 7');
    if (!v10) assert.deepEqual(r.postList.map(p => p.url), ['https://www.tiktok.com/@x/1']);
    assert.ok(!JSON.stringify(r).includes('drive.google.com')); assert.ok(!JSON.stringify(r).includes('example.test'));
    assert.match(w.sent[0].note, /MY-2026-0001/);
    assert.equal((await w.call()).verified, true);
    assert.match(r.headers['Cache-Control'], /no-store/);
  }
});

test('รหัสเครื่องของคนอื่นใช้ยืนยันไม่ได้ และบัญชีที่สองแย่งรหัสที่ยืนยันแล้วไม่ได้', async () => {
  const w = world();
  assert.equal((await w.call({ action: 'link', ref: 'AAA111', machine: 'm-11223344' })).verified, false);
  assert.equal((await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' })).verified, true);
  assert.equal((await w.call({ action: 'link', ref: 'BBB222', machine: 'm-11223344' })).error, 'ALREADY_LINKED');
  w.user = { id: 'u2', displayName: 'อีกคน', memberNo: 'MY-2026-0002' };
  assert.equal((await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' })).error, 'TAKEN');
  assert.equal((await w.call({ action: 'link', ref: 'ZZZ999' })).error, 'NOT_REGISTERED');
  assert.equal((await w.call({ action: 'link', ref: 'CLOVERX' })).error, 'BAD_REF');
});

test('ข้อมูลเก่าถูกเก็บไว้ 6 ชั่วโมง: เครื่องที่เพิ่งส่งครั้งแรก ระบบขอข้อมูลสดเอง', async () => {
  const w = world(); const old = inboxData(); old.machines = []; let first = true;
  Object.defineProperty(w, 'data', { get() { if (first) { first = false; return old; } return inboxData(); } });
  assert.equal((await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' })).verified, true);
  assert.equal(w.asked.at(-1).fresh, '1');
});

test('แก้ข้อมูลแล้วส่งเข้าระบบเดียวกับลัคกี้ และเลิกเชื่อมได้', async () => {
  const w = world(); await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
  const r = await w.call({ action: 'save', displayName: 'ศรี <b>', nickname: 'พี่ศรี', channels: 'IG: a\n\nTikTok: b', board: false });
  assert.equal(r.nickname, 'พี่ศรี'); assert.equal(r.board, false); assert.equal(r.user.displayName, 'ศรี b');
  assert.deepEqual([w.sent.at(-1).channels, w.sent.at(-1).board, w.sent.at(-1).ref], ['IG: a\nTikTok: b', 'no', 'AAA111']);
  assert.equal((await w.call({ action: 'unlink' })).linked, false); assert.equal(w.links.size, 0);
});

test('คำสั่งจากเว็บอื่นถูกปฏิเสธ · ลัคกี้เช็กได้เมื่อรหัสเครื่องถูก และต้องมีทั้ง ID กับ 7 คลิป', async () => {
  const w = world(), ask = { action: 'check', ref: 'AAA111', machine: 'm-aabbccdd' };
  assert.equal((await w.call({ action: 'link', ref: 'AAA111' }, { origin: 'https://evil.example' })).status, 403);
  let r = await w.call(ask, { origin: '' });
  assert.deepEqual([r.linked, r.clips, r.unlocked, r.training], [false, 7, false, null]);
  await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
  r = await w.call(ask, { origin: '' });
  assert.deepEqual(Object.keys(r).filter(k => k !== 'headers').sort(), ['clips', 'desk', 'goal', 'linked', 'need', 'ok', 'ref', 'status', 'training', 'unlocked', 'waiting']);
  assert.equal(r.unlocked, true);
  assert.deepEqual([r.training.done, r.training.next.id], [0, 'online']);
  assert.deepEqual(r.desk, { url: 'https://www.myclover.com/xvisor/me/', views: 1200, uncounted: 1, asked: 2 });
  w.watched.u1 = [{ lesson: 'online', seen: '1'.repeat(151), pct: 100, pos: 0, done_at: '2026-12-26T00:00:00Z' }];
  r = await w.call(ask, { origin: '' });
  assert.deepEqual([r.training.done, r.training.next.id, r.training.next.url], [1, 'offline', 'https://www.myclover.com/xvisor/training/#offline']);
  assert.equal((await w.call({ ...ask, machine: 'm-11223344' }, { origin: '' })).status, 403);
  assert.equal((await w.call({ ...ask, machine: 'x' }, { origin: '' })).status, 400);
});

test('คลิปสินค้า: ได้ลิงก์เมื่อผูก myClover ID แล้วและใช้รุ่นล่าสุดเท่านั้น', async () => {
  const id = 'A1b2C3d4E5f6G7h8I9', clips = JSON.stringify({ folder: `${id}F`, files: { RX01: id, bad: id, XB02: 'x"y' } });
  const w = world({ clips }), ask = { action: 'product-clips', ref: 'AAA111', machine: 'm-aabbccdd', version: '1.45.0' };
  let r = await w.call(ask, { origin: '' });
  assert.deepEqual([r.open, r.why], [false, 'NEED_ID']); assert.ok(!JSON.stringify(r).includes(id));
  await w.call({ action: 'link', ref: 'AAA111' }); // typed by hand: not proven yet
  assert.equal((await w.call(ask, { origin: '' })).why, 'NEED_ID');
  await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
  for (const version of ['1.44.9', '', undefined, 'latest', '1.45']) {
    r = await w.call({ ...ask, version }, { origin: '' });
    assert.deepEqual([r.open, r.why, r.latest], [false, 'NEED_UPDATE', '1.45.0']); assert.ok(!JSON.stringify(r).includes(id));
  }
  r = await w.call(ask, { origin: '' });
  assert.equal(r.open, true); assert.deepEqual(Object.keys(r.files), ['RX01']); assert.match(r.files.RX01.download, new RegExp(id));
  assert.match(r.headers['Cache-Control'], /no-store/);
  assert.equal((await w.call({ ...ask, machine: 'm-11223344' }, { origin: '' })).status, 403);
  const empty = world(); await empty.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
  assert.equal((await empty.call(ask, { origin: '' })).error, 'CLIPS_NOT_READY');
  assert.ok(isCurrent('1.46.0', '1.45.9') && isCurrent('2.0.0', '1.99.99') && !isCurrent('1.9.0', '1.45.0'));
  assert.equal(clipLinks('{'), null);
});

test('ถามถี่เกินไปถูกพัก · ระบบล่มบอก 503 ไม่บอกว่า 0 คลิป', async () => {
  const w = world(); let last; for (let i = 0; i < 61; i++) last = await w.call({ action: 'check', ref: 'AAA111', machine: 'm-aabbccdd' }, { origin: '' });
  assert.equal(last.status, 429);
  const d = world(); await d.call({ action: 'link', ref: 'AAA111' }); d.data = { ok: false, error: 'BAD_KEY' };
  const r = await d.call(); assert.equal(r.status, 503); assert.equal('clips' in r, false);
});

test('Apps Script: me ตอบเฉพาะคนที่ถาม ใช้เลขนับชุดเดียวกับ dashboard และวันที่ย้อนหลังใช้ได้จริง', async () => {
  const src = await readFile(new URL('../../xvisor/_src/server/content-inbox.gs', import.meta.url), 'utf8');
  const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'secret' }) }, Utilities: { formatDate: d => d.toISOString().slice(0, 10), computeDigest: (a, s) => [...Buffer.from(String(s))], DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 } }, console };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const R = ref => ({ 'รหัสแนะนำ': ref });
  const rows = { people: [{ ...R('AAA111'), 'ชื่อ': 'ก' }, { ...R('BBB222'), 'ชื่อ': 'ข' }], clips: [{ ...R('AAA111'), 'คลิป': 'หนึ่ง', 'ชนิด': 'ตัดใหม่' }, { ...R('AAA111'), 'คลิป': 'หนึ่ง', 'ชนิด': 'แก้' }, { ...R('BBB222'), 'คลิป': 'ของคนอื่น' }], posts: [], files: [], machines: [{ ...R('AAA111'), 'รหัสเครื่อง': 'm-aabbccdd' }] };
  ctx.readByName_ = kind => rows[kind];
  assert.equal(ctx.me_('wrong', 'AAA111', '').ok, false);
  const r = ctx.me_('secret', 'AAA111', 'm-aabbccdd');
  assert.deepEqual([r.person.clips, r.person.edits, r.clips.length, r.machineKnown], [1, 1, 2, true]);
  assert.equal(ctx.me_('secret', 'BBB222', 'm-aabbccdd').machineKnown, false);
  assert.equal(ctx.me_('secret', 'NOPE', '').person, null);
  const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), of = v => ctx.madeAt_(v).toISOString().slice(0, 10);
  assert.equal(of(ago(40)), ago(40));
  for (const bad of [ago(-3), ago(800), 'เมื่อวาน', '2026-13-45', '']) assert.equal(of(bad), ago(0));
});

test('แปะลิงก์ไว้ก่อนลัคกี้ยืนยัน: นับเมื่อทีมดูแล้ว และย้ายตามรหัสพร้อมใบตรวจ', async () => {
  const w = world({ data: inboxData(2) }), mine = ownRef('u1');
  w.pasted[mine] = Array.from({ length: 7 }, (_, i) => ({ url: `https://youtu.be/aaaaaaaaaa${i}`, platform: 'youtube', title: `ก ${i}` }));
  const early = await w.call({ action: 'link', ref: 'AAA111' }); assert.deepEqual([early.clips, early.waiting, early.unlocked], [2, 7, false]);
  for (const x of w.pasted[mine]) x.own = 'yes';
  const typed = await w.call({ action: 'link', ref: 'AAA111' });
  assert.deepEqual([typed.verified, typed.clips, typed.unlocked], [false, 7, true]);
  assert.equal(w.pasted[mine].length, 7); assert.equal(w.sent.length, 0); // ยังไม่รู้ว่าเป็นเจ้าของรหัส ห้ามส่งเข้าชีตในชื่อรหัสนั้น
  const sure = await w.call({ action: 'link', ref: 'AAA111', machine: 'm-aabbccdd' });
  assert.deepEqual([sure.verified, sure.clips, sure.made], [true, 7, 2]);
  assert.equal(w.pasted.AAA111.length, 7); assert.deepEqual(w.moved, [mine, 'AAA111']);
  const told = w.sent.filter(x => x.action === 'post'); assert.equal(told.length, 7); assert.ok(told.every(x => x.ref === 'AAA111'));
  const lucky = await w.call({ action: 'check', ref: 'AAA111', machine: 'm-aabbccdd' }, { origin: '' });
  assert.equal(lucky.unlocked, true);
});
