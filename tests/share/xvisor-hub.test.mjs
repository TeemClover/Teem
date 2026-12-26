// โต๊ะทำงานของ X-VISOR: ยอดวิวต้องบอกที่มา ไม่เดา · ยอดกับงานตรวจเปิดเฉพาะคนที่ลัคกี้ยืนยัน · ทีมไม่เห็นข้ามทีม
import test from 'node:test';
import assert from 'node:assert/strict';
import { canRead, cleanCode, gained, isClip, keysFor, mergeSame, nameFor, newCode, ownRef, postKey, readViews, refreshViews, teamRoom, tiktokViews, youtubeId, youtubeViews } from '../../api/_lib/xvisor-hub.js';
import { createHandler } from '../../api/xvisor-hub.js';

const tiktok = (id, n) => `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: { id, stats: { playCount: n }, author: { uniqueId: 'someone' } } } } } })}</script>`;

test('ลิงก์เดียวกันนับครั้งเดียว ไม่ว่าคัดลอกมาแบบไหน และคนละคลิปต้องไม่ปนกัน', () => {
  assert.equal(postKey('https://www.tiktok.com/@a/video/7106594312292453675?is_from_webapp=1'), postKey('https://tiktok.com/@a/video/7106594312292453675/'));
  assert.equal(postKey('https://youtu.be/jNQXAC9IVRw?si=x'), postKey('https://www.youtube.com/shorts/jNQXAC9IVRw'));
  assert.notEqual(postKey('https://www.facebook.com/watch/?v=1'), postKey('https://www.facebook.com/watch/?v=2'));
  const one = (...urls) => assert.equal(new Set(urls.map(postKey)).size, 1, urls[0]);
  one('https://www.instagram.com/reel/DfuhSSShJ05/', 'https://www.instagram.com/someone/reel/DfuhSSShJ05/?igsh=x', 'https://instagram.com/reels/DfuhSSShJ05', 'https://www.instagram.com/p/DfuhSSShJ05/');
  one('https://www.tiktok.com/@a/video/7106594312292453675', 'https://m.tiktok.com/@b.c/video/7106594312292453675', 'https://www.tiktok.com/@a/photo/7106594312292453675');
  one('https://www.facebook.com/reel/1234567890', 'https://m.facebook.com/watch/?v=1234567890', 'https://www.facebook.com/someone/videos/1234567890/');
  one('https://www.threads.com/@a/post/DAbc123', 'https://www.threads.net/t/DAbc123');
  // คนละคลิป และลิงก์แชร์ที่ไม่บอกว่าเป็นคลิปไหน ห้ามรวมเอง
  const apart = ['https://www.instagram.com/reel/DfuhSSShJ05/', 'https://www.instagram.com/reel/DfuhSSShj05/', 'https://www.instagram.com/share/reel/DfuhSSShJ05/', 'https://www.instagram.com/reels/audio/123456/', 'https://www.instagram.com/reels/audio/123457/', 'https://vt.tiktok.com/ZSaaaaa/', 'https://vt.tiktok.com/ZSbbbbb/', 'https://www.facebook.com/share/r/1AbCdEf/', 'https://www.facebook.com/share/v/1AbCdEf/', 'https://www.facebook.com/permalink.php?story_fbid=1234567890&id=1'];
  assert.equal(new Set(apart.map(postKey)).size, apart.length);
  for (const bad of ['', 'http://tiktok.com/a', 'javascript:1', 'https://a:b@tiktok.com/x']) assert.equal(postKey(bad), '');
});

test('อ่านยอดเฉพาะ TikTok กับ YouTube และเลขต้องเป็นของคลิปนั้นจริง', () => {
  assert.equal(canRead('https://vt.tiktok.com/abc/'), true);
  for (const no of ['https://www.instagram.com/reel/x/', 'https://tiktok.com.evil.example/video/1', 'https://tiktok.com:8443/x', 'http://tiktok.com/x']) assert.equal(canRead(no), false, no);
  assert.equal(youtubeId('https://www.youtube.com/watch?v=jNQXAC9IVRw&t=1'), 'jNQXAC9IVRw');
  assert.deepEqual(tiktokViews(tiktok('71065943122', 99), '71065943122'), { views: 99, author: 'someone', title: '' });
  assert.equal(tiktokViews(tiktok('71065943122', 99), '11111111111'), null);
  assert.equal(tiktokViews('<html>', '71065943122'), null);
  assert.deepEqual(youtubeViews('x"videoDetails":{"videoId":"jNQXAC9IVRw","viewCount":"1234","author":"ช่อง"}', 'jNQXAC9IVRw'), { views: 1234, author: 'ช่อง', title: '' });
  assert.equal(youtubeViews('"videoDetails":{"videoId":"jNQXAC9IVRw","title":"รีวิว \\"ซอง\\" #habix #fyp","viewCount":"5"}', 'jNQXAC9IVRw').title, 'รีวิว "ซอง"');
  assert.equal(youtubeViews('"videoDetails":{"videoId":"AAAAAAAAAAA","viewCount":"1"}', 'jNQXAC9IVRw'), null);
});

test('ลิงก์สั้นตามได้เฉพาะใน TikTok ไม่ออกไปเว็บอื่นหรือเครื่องภายใน', async () => {
  const seen = [];
  const go = to => readViews('https://vt.tiktok.com/abc/', { fetchImpl: async (url, o) => { seen.push(url); assert.equal(o.redirect, 'manual'); return url.includes('vt.') ? new Response('', { status: 302, headers: { location: to } }) : new Response(tiktok('71065943122', 7)); } });
  assert.equal(await go('http://169.254.169.254/latest'), null);
  assert.equal(await go('https://evil.example/video/71065943122'), null);
  assert.equal(seen.length, 2);
  assert.deepEqual(await go('https://www.tiktok.com/@a/video/71065943122'), { views: 7, author: 'someone', title: '', key: postKey('https://www.tiktok.com/@a/video/71065943122') });
  // หน้าคลิปเปิดไม่ได้ แต่ TikTok บอกแล้วว่าลิงก์สั้นคือคลิปไหน
  const shut = await readViews('https://vt.tiktok.com/abc/', { fetchImpl: async url => url.includes('vt.') ? new Response('', { status: 302, headers: { location: 'https://www.tiktok.com/@a/video/71065943122' } }) : new Response('', { status: 403 }) });
  assert.deepEqual(shut, { views: null, author: '', title: '', key: postKey('https://www.tiktok.com/@a/video/71065943122') });
  assert.equal(await readViews('https://youtu.be/jNQXAC9IVRw', { fetchImpl: async () => { throw new Error('down'); } }), null);
});

test('ยอดที่เพิ่มใน 7 วัน: โพสต์เก่าที่เพิ่งวัดครั้งแรกไม่นับเป็นยอดใหม่', () => {
  const T = '2026-12-25';
  assert.equal(gained({ day: '2026-11-01' }, [{ day: T, views: 9000 }], T), 0);
  assert.equal(gained({ day: '2026-12-22' }, [{ day: T, views: 500 }], T), 500);
  assert.equal(gained({ day: '2026-11-01' }, [{ day: '2026-12-10', views: 100 }, { day: '2026-12-17', views: 300 }, { day: T, views: 450 }], T), 150);
  assert.equal(gained({ day: '2026-11-01' }, [{ day: '2026-12-20', views: 100 }, { day: T, views: 90 }], T), 0);
  assert.equal(gained({ day: '' }, [], T), 0);
});

test('โพสต์ที่อ่านไม่ได้ ไม่ถูกบันทึกเป็นศูนย์', async () => {
  const saved = [], sql = { async query(q, p) { if (/^UPDATE mc_xvisor_posts SET tried_at/.test(q)) return [{ key: 'a', url: 'https://www.tiktok.com/@a/video/71065943122' }, { key: 'b', url: 'https://youtu.be/jNQXAC9IVRw' }]; saved.push(p); return []; } };
  assert.deepEqual(await refreshViews(sql, { read: async url => url.includes('tiktok') ? null : { views: 5, author: '' } }), { looked: 2, saved: 1 });
  assert.deepEqual(saved, [['b', 5, 'auto', '']]);
  // หมดเวลา: อ่านแค่ชุดแรก ที่เหลือคืนคิวไว้อ่านรอบหน้า
  const back = [], many = { async query(q, p) { if (/SET tried_at=now\(\) WHERE key IN/.test(q)) return Array.from({ length: 9 }, (_, i) => ({ key: `k${i}`, url: 'https://youtu.be/jNQXAC9IVRw' })); if (/tried_at=NULL/.test(q)) back.push(...p[0]); return []; } };
  assert.deepEqual(await refreshViews(many, { budget: 0, read: async () => null }), { looked: 4, saved: 0 });
  assert.deepEqual(back, ['k4', 'k5', 'k6', 'k7', 'k8']);
});

test('แถวเก่าที่จำด้วยรหัสแบบเดิมย้ายครั้งเดียว ลิงก์สั้นที่เปิดแล้วใช้รหัสของคลิปจริง', async () => {
  const full = 'https://www.tiktok.com/@a/video/71065943122', short = 'https://vt.tiktok.com/abc/', reel = 'https://www.instagram.com/a/reel/DfuhSSShJ05/', asked = [];
  const sql = { async query(q, p) { asked.push([q, p]); if (/^SELECT key,same/.test(q)) return p[0].includes(postKey(short)) ? [{ key: postKey(short), same: postKey(full) }] : []; if (/WHERE rule</.test(q)) return [{ key: 'old', url: reel }, { key: postKey(full), url: short }]; return []; } };
  assert.deepEqual([...(await keysFor(sql, [short, full, 'x']))], [[short, postKey(full)], [full, postKey(full)], ['x', '']]);
  await mergeSame(sql);
  assert.deepEqual(asked.filter(([q]) => /^WITH f AS/.test(q)).map(([, p]) => p), [['old', postKey(reel)]]);
  assert.deepEqual(asked.at(-1)[1], [[postKey(full)], 2]);
});

test('แปะคลิปเดิมด้วยลิงก์อีกแบบ ไม่นับเพิ่มและไม่เข้าคิวซ้ำ', async () => {
  const full = 'https://www.tiktok.com/@me/video/71065943122';
  const w = world({ read: async url => url.includes('vt.') ? { views: 5, author: 'me', title: '', key: postKey(full) } : { views: 5, author: 'me', title: '' } });
  await w.call({ action: 'post', url: full });
  let r = await w.call({ action: 'post', url: 'https://vt.tiktok.com/abc/' }); assert.deepEqual([r.ok, r.views.posts.length, w.queue.length], [true, 1, 1]);
  await w.call({ action: 'post', url: 'https://www.instagram.com/reel/DfuhSSShJ05/' });
  r = await w.call({ action: 'post', url: 'https://www.instagram.com/me/reel/DfuhSSShJ05/' }); assert.deepEqual([r.ok, r.views.posts.length, w.queue.length], [true, 2, 2]);
  const other = world({ user: { id: 'u2', displayName: 'อื่น' }, read: async () => ({ views: 5, author: 'me', title: '', key: postKey(full) }) }); other.posts.push(...w.posts);
  assert.equal((await other.call({ action: 'post', url: 'https://vt.tiktok.com/zzz/' })).error, 'POST_TAKEN');
});

test('รหัสชวนทีมเดายาก และพิมพ์เล็กหรือเว้นวรรคก็เข้าได้', () => {
  const codes = new Set(Array.from({ length: 200 }, newCode));
  assert.equal(codes.size, 200); for (const c of codes) assert.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(cleanCode('zx5e 4x9h'), 'ZX5E4X9H'); assert.equal(cleanCode('SHORT'), '');
});

function world({ user = { id: 'u1', displayName: 'ศรี', memberNo: 'MY-1' }, link = null, read = async () => null } = {}) {
  const w = { user, link, asked: [], sent: [], posts: [], queue: [] };
  // the same rule as COUNTS in api/_lib/xvisor-hub.js
  const counts = x => x.own === 'yes' || (!x.own && Boolean(x.author) && w.posts.some(y => y.ref === x.ref && y.own === 'yes' && y.platform === x.platform && y.author === x.author));
  const sql = { async query(q, p = []) {
    w.asked.push([q, p]);
    if (/mc_share_stat_limits/.test(q)) return [{ hits: 1 }];
    if (/^SELECT ref,verified FROM mc_xvisor_links/.test(q)) return w.link ? [w.link] : [];
    if (/^SELECT ref FROM mc_xvisor_posts WHERE key=\$1/.test(q)) return w.posts.filter(x => x.key === p[0]);
    if (/^SELECT key,url,source FROM mc_xvisor_posts WHERE key=\$1 AND ref=\$2/.test(q)) return w.posts.filter(x => x.key === p[0] && x.ref === p[1]);
    if (/^SELECT count\(\*\)::int n FROM mc_xvisor_posts WHERE ref=\$1/.test(q)) return [{ n: w.posts.filter(x => x.ref === p[0]).length }];
    if (/^SELECT p\.key,p\.url,p\.platform.* FROM mc_xvisor_posts p WHERE p\.ref=\$1/.test(q)) return w.posts.filter(x => x.ref === p[0]).map(x => ({ ...x, views: x.views ?? null, counts: counts(x) }));
    if (/^SELECT count\(\*\) FILTER/.test(q)) { const mine = w.posts.filter(x => x.ref === p[0]); return [{ counted: mine.filter(counts).length, waiting: mine.filter(x => !x.own && !counts(x)).length }]; }
    if (/^SELECT 1 FROM mc_xvisor_posts WHERE own='yes'/.test(q)) return w.posts.filter(x => x.own === 'yes' && x.ref !== p[0] && x.platform === p[1] && x.author === p[2]);
    if (/^SELECT key,url,title FROM mc_xvisor_posts WHERE ref=\$1 AND own=''/.test(q)) return w.posts.filter(x => x.ref === p[0] && !x.own && !x.review);
    if (/^INSERT INTO mc_lucky_reviews/.test(q)) { w.queue.push({ id: p[0], ref: p[1], ...JSON.parse(p[2]) }); return []; }
    if (/^UPDATE mc_xvisor_posts SET review=\$2 WHERE key=ANY/.test(q)) { for (const x of w.posts) if (p[0].includes(x.key)) x.review = p[1]; return []; }
    if (/^INSERT INTO mc_xvisor_posts/.test(q)) { for (const x of JSON.parse(p[0])) if (!w.posts.some(y => y.key === x.key)) w.posts.push({ ...x, reported_at: x.at, source: '' }); return []; }
    if (/^WITH p AS \(UPDATE mc_xvisor_posts SET views/.test(q)) { Object.assign(w.posts.find(x => x.key === p[0]), { views: p[1], source: p[2], author: p[3] }); return []; }
    if (/^DELETE FROM mc_xvisor_posts WHERE key=\$1 AND ref=\$2/.test(q)) { const gone = w.posts.filter(x => x.key === p[0] && x.ref === p[1]); w.posts = w.posts.filter(x => !gone.includes(x)); return gone; }
    return [];
  } };
  const handler = createHandler({ connect: () => sql, userOf: async () => w.user, ensure: async () => {}, read, fetchImpl: async (url, o) => { w.sent.push(o.body); return Response.json({ ok: true }); } });
  w.call = async (body, origin = 'https://www.myclover.com') => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    await handler({ method: body ? 'POST' : 'GET', url: '/api/xvisor-hub', body, headers: { host: 'www.myclover.com', ...(body ? { origin } : {}) } }, res);
    return { status: res.statusCode, headers: res.headers, ...JSON.parse(res.body) };
  };
  return w;
}

test('ไม่ล็อกอินไม่เห็นอะไร · คำสั่งจากเว็บอื่นหรือคำสั่งแปลกถูกปฏิเสธ', async () => {
  const w = world({ user: null });
  const r = await w.call(); assert.equal(r.user, null); assert.equal(w.asked.length, 0); assert.match(r.headers['Cache-Control'], /no-store/);
  assert.equal((await w.call({ action: 'team-leave' })).status, 401);
  const x = world();
  assert.equal((await x.call({ action: 'team-leave' }, 'https://evil.example')).status, 403);
  for (const action of ['nope', 'constructor', '__proto__', undefined]) assert.equal((await x.call({ action })).status, 400, String(action));
});

test('รหัสที่พิมพ์เองยังไม่ยืนยัน: ไม่เห็นโพสต์กับงานตรวจของรหัสนั้น และไม่ส่งอะไรเข้าชีตในชื่อรหัสนั้น', async () => {
  const w = world({ link: { ref: 'AAA111', verified: false } });
  w.posts.push({ key: postKey('https://www.tiktok.com/@a/video/99999999999'), ref: 'AAA111', url: 'https://www.tiktok.com/@a/video/99999999999', views: 5000 });
  const r = await w.call(); assert.deepEqual([r.linked, r.verified, r.views.posts.length, r.seven.clips], [true, false, 0, 0]);
  const review = w.asked.find(([q]) => /FROM mc_lucky_reviews/.test(q)); assert.deepEqual(review[1], ['u1', '']); assert.match(review[0], /\$2<>'' AND ref=\$2/);
  assert.equal((await w.call({ action: 'post', url: 'https://www.tiktok.com/@a/video/99999999999' })).error, 'NOT_VERIFIED');
  assert.equal((await w.call({ action: 'views-set', id: w.posts[0].key, views: 1 })).error, 'NOT_FOUND');
  assert.equal((await w.call({ action: 'post-delete', id: w.posts[0].key })).error, 'NOT_FOUND');
  assert.equal(w.sent.length, 0);
});

test('มีแค่ myClover ID: แปะลิงก์แล้วเห็นยอดทันทีและเข้าคิวทีม ทีมยืนยันแล้วจึงนับ คลิปต่อไปในช่องเดิมนับเอง', async () => {
  const w = world({ read: async () => ({ views: 1234, author: 'me', title: 'คลิปแรก' }) });
  let r = await w.call({ action: 'post', url: 'https://youtu.be/aaaaaaaaaa0' });
  assert.deepEqual([r.ok, r.seven.clips, r.seven.waiting, r.views.total, r.views.posts[0].title, r.views.posts[0].check], [true, 0, 1, 1234, 'คลิปแรก', 'wait']);
  assert.deepEqual(w.queue.map(q => [q.kind, q.by, q.posts, q.rights]), [['clip', 'ศรี', ['https://youtu.be/aaaaaaaaaa0'], false]]);
  r = await w.call({ action: 'post', url: 'https://www.youtube.com/shorts/aaaaaaaaaa0' }); assert.deepEqual([r.seven.waiting, w.queue.length], [1, 1]);
  w.posts[0].own = 'yes'; r = await w.call(); assert.deepEqual([r.seven.clips, r.seven.waiting, r.views.posts[0].check], [1, 0, 'ok']);
  for (let i = 1; i < 7; i++) r = await w.call({ action: 'post', url: `https://youtu.be/aaaaaaaaaa${i}` });
  assert.deepEqual([r.seven.clips, r.seven.unlocked, w.queue.length], [7, true, 7]);
  assert.ok(w.posts.every(p => p.ref === ownRef('u1'))); assert.equal(w.sent.length, 0);
  w.posts[6].own = 'no'; r = await w.call(); assert.deepEqual([r.seven.clips, r.views.total, r.views.posts[6].check], [6, 1234 * 6, 'no']);
  r = await w.call({ action: 'post-delete', id: w.posts[5].key }); assert.equal(r.seven.clips, 5);
  const other = world({ user: { id: 'u2', displayName: 'อื่น' } }); other.posts.push(...w.posts);
  assert.equal((await other.call({ action: 'post', url: 'https://youtu.be/aaaaaaaaaa3' })).error, 'POST_TAKEN');
  const same = world({ user: { id: 'u3', displayName: 'ลอง' }, read: async () => ({ views: 9, author: 'me' }) }); same.posts.push(...w.posts);
  assert.equal((await same.call({ action: 'post', url: 'https://youtu.be/ccccccccccc' })).error, 'NOT_YOURS');
  assert.equal((await other.call()).views.posts.length, 0);
});

test('ลิงก์หน้าช่องไม่นับเป็นคลิป ลิงก์จากปุ่มแชร์นับ', () => {
  for (const yes of ['https://vt.tiktok.com/ZSabc/', 'https://www.tiktok.com/@a/video/71065943122?x=1', 'https://youtube.com/shorts/jNQXAC9IVRw', 'https://www.instagram.com/reel/DAbcd12/', 'https://www.facebook.com/share/r/1AbCdEf/', 'https://www.facebook.com/watch/?v=12345', 'https://fb.watch/abcd/', 'https://www.threads.com/@a/post/DAbc123']) assert.equal(isClip(yes), true, yes);
  for (const no of ['https://www.tiktok.com/@a', 'https://www.youtube.com/@a', 'https://www.instagram.com/a/', 'https://www.facebook.com/a', 'https://www.threads.com/@a', 'https://example.com/video/71065943122', 'x']) assert.equal(isClip(no), false, no);
});

test('ยืนยันแล้ว: แจ้งโพสต์เข้าชีตด้วยรหัสของตัวเองเสมอ และกรอกยอดได้เฉพาะโพสต์ที่เป็นของตัวเอง', async () => {
  const w = world({ link: { ref: 'AAA111', verified: true } });
  assert.equal((await w.call({ action: 'post', ref: 'ZZZ999', url: 'https://www.tiktok.com/@a/video/71065943122', title: 'คลิป' })).ok, true);
  assert.equal(new URLSearchParams(w.sent[0]).get('ref'), 'AAA111');
  assert.equal((await w.call({ action: 'post', url: 'https://example.com/a' })).error, 'BAD_URL');
  assert.equal((await w.call({ action: 'views-set', id: 'x', views: 10 })).error, 'NOT_FOUND');
  for (const views of [-1, 1.5, 'abc', 3e9]) assert.equal((await w.call({ action: 'views-set', id: 'x', views })).error, 'BAD_VIEWS');
  assert.equal((await w.call({ action: 'work-new', text: 'ช่วยดู' })).error, 'NO_TEAM');
  assert.equal((await w.call({ action: 'team-remove', id: 'x' })).error, 'OWNER_ONLY');
});

test('คนที่ตั้งชื่อเป็นอีเมล เพื่อนในทีมไม่เห็นอีเมล และลิงก์ที่แปะก่อนยืนยันนับในยอดทีม', async () => {
  assert.deepEqual([nameFor('a@example.test'), nameFor(''), nameFor(' ศรี ')], ['สมาชิก', 'สมาชิก', 'ศรี']);
  const mail = 'someone@example.test', sql = { async query(q, p) {
    if (/^SELECT m\.id,m\.user_id,m\.joined_at/.test(q)) return [{ id: 'm1', user_id: 'u1', display_name: 'ศรี', clips: 0, posts: 2, views: '10', lessons: 0 }, { id: 'm2', user_id: 'u2', display_name: mail, clips: 0, posts: 0, views: '0', lessons: 0 }];
    if (/^SELECT w\.id/.test(q)) return [{ id: 'w1', user_id: 'u2', to_id: 'm2', text: 'ก', url: '', display_name: mail }];
    if (/^SELECT r\.work_id/.test(q)) return [{ work_id: 'w1', user_id: 'u2', text: 'ข', display_name: mail }];
    if (/WHERE ref=ANY\(\$1\) AND own<>\$2 GROUP BY ref/.test(q)) { assert.deepEqual(p, [[ownRef('u1'), ownRef('u2')], 'no']); return [{ ref: ownRef('u2'), posts: 3, views: '700' }]; }
    return [{ id: 'm1', team_id: 't1', owner_id: 'u1', name: 'ทีม', code: 'ABCD2345' }];
  } };
  const room = await teamRoom(sql, 'u1', 12); assert.doesNotMatch(JSON.stringify(room), /@/);
  assert.deepEqual([room.members[0].views, room.members[1].posts, room.members[1].views, room.work[0].to], [10, 3, 700, 'สมาชิก']);
});

test('TikTok ที่ไม่เปิดยอดให้อ่าน: เก็บลิงก์ รอทีมดู แล้วให้เจ้าของกรอกเอง', async () => {
  const w = world(); let r = await w.call({ action: 'post', url: 'https://www.tiktok.com/@a/video/71065943122' });
  assert.deepEqual([r.ok, r.seven.clips, r.seven.waiting, r.views.posts[0].views], [true, 0, 1, null]);
  r = await w.call({ action: 'views-set', id: r.views.posts[0].id, views: 4200 }); assert.deepEqual([r.views.posts[0].views, r.views.posts[0].source], [4200, 'self']);
});

test('ชื่อช่องของคลิปที่ซ่อนยอด: เชื่อเฉพาะตอนที่ TikTok พาไปเอง พิมพ์ชื่อช่องลงในลิงก์เองไม่ได้', async () => {
  const hidden = async url => url.includes('vt.') ? new Response('', { status: 302, headers: { location: 'https://www.tiktok.com/@mine/video/71065943122' } }) : new Response('<html>');
  assert.deepEqual(await readViews('https://vt.tiktok.com/abc/', { fetchImpl: hidden }), { views: null, author: 'mine', title: '', key: postKey('https://www.tiktok.com/@mine/video/71065943122') });
  assert.equal(await readViews('https://www.tiktok.com/@mine/video/71065943122', { fetchImpl: hidden }), null);
});
