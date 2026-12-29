/* โต๊ะทำงานของ X-VISOR (หน้า /xvisor/me/): ยอดวิวของโพสต์ที่แจ้งไว้ กับทีมที่ชวนกันเอง
   โพสต์มาจากชีต X-Visor Content (ลัคกี้หรือหน้า /xvisor/send/ เป็นคนแจ้ง) ที่นี่จำไว้คู่กับยอดวิวรายวัน
   TikTok กับ YouTube อ่านยอดจากหน้าสาธารณะ ช่องอื่นเจ้าของโพสต์กรอกเอง ('self') ทุกหน้าบอกที่มาของตัวเลขเสมอ
   ทีม: คนหนึ่งอยู่ได้ทีมเดียว เข้าด้วยรหัสชวน เพื่อนในทีมเห็นชื่อ จำนวนคลิป โพสต์ ยอดวิว และบทที่เรียนจบ ไม่เห็นอีเมล */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { LESSONS } from './xvisor-training.js';

export const HUB_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS mc_xvisor_posts (
    key TEXT PRIMARY KEY, ref TEXT NOT NULL, url TEXT NOT NULL, platform TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
    reported_at TIMESTAMPTZ, views BIGINT, source TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '',
    views_at TIMESTAMPTZ, tried_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_posts_ref ON mc_xvisor_posts(ref)',
  // own: '' = the team has not looked yet, 'yes' = the person's own clip, 'no' = someone else's. review = its ticket in the team's queue
  "ALTER TABLE mc_xvisor_posts ADD COLUMN IF NOT EXISTS own TEXT NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS review TEXT NOT NULL DEFAULT ''",
  // rule: which version of postKey() made this row's key. key → same: a short link whose real clip is known
  'ALTER TABLE mc_xvisor_posts ADD COLUMN IF NOT EXISTS rule INTEGER NOT NULL DEFAULT 1',
  'CREATE TABLE IF NOT EXISTS mc_xvisor_post_keys (key TEXT PRIMARY KEY, same TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS mc_xvisor_post_views (
    key TEXT NOT NULL, day DATE NOT NULL, views BIGINT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (key, day))`,
  `CREATE TABLE IF NOT EXISTS mc_xvisor_stats (
    user_id TEXT PRIMARY KEY, clips INTEGER NOT NULL DEFAULT 0, posts INTEGER NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS mc_xvisor_teams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS mc_xvisor_team_members (
    user_id TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, team_id TEXT NOT NULL, joined_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_team_members_team ON mc_xvisor_team_members(team_id)',
  `CREATE TABLE IF NOT EXISTS mc_xvisor_team_work (
    id TEXT PRIMARY KEY, team_id TEXT NOT NULL, user_id TEXT NOT NULL, to_id TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, url TEXT NOT NULL DEFAULT '',
    done BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_team_work_team ON mc_xvisor_team_work(team_id, done, updated_at)',
  `CREATE TABLE IF NOT EXISTS mc_xvisor_team_replies (
    id TEXT PRIMARY KEY, work_id TEXT NOT NULL, user_id TEXT NOT NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_team_replies_work ON mc_xvisor_team_replies(work_id)',
  `CREATE TABLE IF NOT EXISTS mc_xvisor_cheers (
    post_key TEXT NOT NULL, user_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (post_key, user_id))`,
];
export async function ensureHub(sql) {
  for (const q of HUB_SCHEMA) await sql.query(q);
  // the pages must open even if this fails; what is left is tried again next time
  try { await mergeSame(sql); } catch (error) { console.error(JSON.stringify({ route: 'xvisor-hub', event: 'merge-same', message: String(error?.message || error).slice(0, 160) })); }
}

export const TEAM_MAX = 50, WORK_MAX = 200, REPLY_MAX = 100;
const iso = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : ''; };
const int = v => Math.max(0, Math.floor(Number(v) || 0));

/* ---------- โพสต์กับยอดวิว ---------- */
// the same post however it was copied: the site's own id of the clip when the link shows it, else the address without tracking, www and last slash.
// Links of the share button (vt.tiktok.com, facebook.com/share, fb.watch) hide that id: TikTok's is learned when the link is opened, see keysFor().
const KEY_RULE = 2;
const NAMED = [
  ['tiktok', /^tiktok\.com$/, u => /\/(?:video|photo)\/(\d{8,})/.exec(u.pathname)?.[1]],
  ['instagram', /^instagram\.com$/, u => /^\/(?:(?!share\/)[\w.]+\/)?(?:reels?|p|tv)\/(?!audio(?:\/|$))([\w-]{4,})/.exec(u.pathname)?.[1]],
  ['threads', /^threads\.(?:net|com)$/, u => /^\/(?:@[\w.]+\/post|t)\/([\w-]{4,})/.exec(u.pathname)?.[1]],
  ['facebook', /^(?:web\.|mbasic\.)?facebook\.com$/, u => /^\/(?:reel|[^/]+\/videos(?:\/[^/]+)?)\/(\d{5,})\/?$/.exec(u.pathname)?.[1] || (/^\/(?:watch\/?|video\.php)$/.test(u.pathname) && /^\d{5,}$/.exec(u.searchParams.get('v') || '')?.[0])],
];
export function postKey(url) {
  let u; try { u = new URL(url); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password) return '';
  const host = u.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
  const keep = ['v', 'story_fbid', 'fbid', 'id'].filter(k => u.searchParams.get(k)).map(k => `${k}=${u.searchParams.get(k)}`).join('&');
  const tube = youtubeId(url), site = NAMED.find(([, at]) => at.test(host)), id = site?.[2](u);
  const text = tube ? `youtube|${tube}` : id ? `${site[0]}|${id}` : `${host}${u.pathname.replace(/\/+$/, '')}${keep ? `?${keep}` : ''}`;
  return createHash('sha256').update(text).digest('hex').slice(0, 40);
}
export function youtubeId(url) {
  let u; try { u = new URL(url); } catch { return ''; }
  const host = u.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
  const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? (/^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)?.[1] ?? (u.pathname === '/watch' ? u.searchParams.get('v') : '')) : '';
  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
}
const TIKTOK = new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com']);
const isTiktok = url => { try { const u = new URL(url); return u.protocol === 'https:' && !u.port && TIKTOK.has(u.hostname.toLowerCase()); } catch { return false; } };
// one clip, not a channel page: each site names a clip in its own way, and the short links of the share button count too
const CLIP = [
  [/(^|\.)tiktok\.com$/, u => /\/(?:video|photo)\/\d{8,}/.test(u.pathname) || /^\/t\/\w+/.test(u.pathname) || (/^v[tm]\./.test(u.hostname) && u.pathname.length > 3)],
  [/(^|\.)instagram\.com$/, u => /\/(?:reels?|p|tv|share)\/[\w-]{4,}/.test(u.pathname)],
  [/(^|\.)threads\.(?:net|com)$/, u => /\/(?:post|t)\/[\w-]{4,}/.test(u.pathname)],
  [/^fb\.watch$/, u => u.pathname.length > 3],
  [/(^|\.)(?:facebook|fb)\.com$/, u => /\/(?:reel|videos|posts|share|permalink)\/(?:[rvp]\/)?[\w.-]{4,}/.test(u.pathname) || ['v', 'story_fbid', 'fbid'].some(k => u.searchParams.get(k))],
];
export function isClip(url) {
  if (youtubeId(url)) return true;
  let u; try { u = new URL(url); } catch { return false; }
  const rule = CLIP.find(([host]) => host.test(u.hostname.toLowerCase()));
  return Boolean(rule && rule[1](u));
}
export const canRead = url => Boolean(youtubeId(url)) || isTiktok(url);

const said = v => String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/#[^\s#]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
export function tiktokViews(html, id) {
  const raw = /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  try {
    const item = JSON.parse(raw).__DEFAULT_SCOPE__['webapp.video-detail'].itemInfo.itemStruct;
    const views = Number(item.statsV2?.playCount ?? item.stats?.playCount);
    return String(item.id) === id && Number.isSafeInteger(views) && views >= 0 ? { views, author: String(item.author?.uniqueId || '').slice(0, 40), title: said(item.desc) } : null;
  } catch { return null; }
}
export function youtubeViews(html, id) {
  const at = html.indexOf(`"videoDetails":{"videoId":"${id}"`);
  if (at < 0) return null;
  const part = html.slice(at, at + 20000), views = Number(/"viewCount":"(\d+)"/.exec(part)?.[1] ?? NaN);
  const word = name => { try { return JSON.parse(`"${new RegExp(`"${name}":"((?:[^"\\\\]|\\\\.)*)"`).exec(part)?.[1] ?? ''}"`); } catch { return ''; } }; // the number is what matters
  return Number.isSafeInteger(views) ? { views, author: word('author').slice(0, 40), title: said(word('title')) } : null;
}

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.8' };
async function readText(res, max = 4_000_000) {
  if (!res.body?.getReader) return (await res.text()).slice(0, max);
  const reader = res.body.getReader(), parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length; if (size > max) { await reader.cancel(); break; } }
  return Buffer.concat(parts).toString('utf8');
}
const handleIn = url => /^\/@([\w.-]{2,40})\//.exec(new URL(url).pathname)?.[1] || '';
/* The public page's own number, or null. Only TikTok and YouTube are ever opened, on every hop of a short link.
   A TikTok clip can hide its number from people who are not signed in: then views is null and only the channel is known,
   and only when TikTok itself sent us to that address: a name typed into a link proves nothing.
   key: which clip a short link turned out to be, kept even when the page itself would not open. */
export async function readViews(url, { fetchImpl = globalThis.fetch, timeout = 5000 } = {}) {
  const signal = AbortSignal.timeout(timeout); let key = '';
  try {
    const tube = youtubeId(url);
    if (tube) {
      const res = await fetchImpl(`https://www.youtube.com/watch?v=${tube}`, { headers: BROWSER, signal, redirect: 'error' });
      return res.ok ? youtubeViews(await readText(res), tube) : null;
    }
    for (let hop = 0, next = url; hop < 4 && isTiktok(next); hop++) {
      const res = await fetchImpl(next, { headers: BROWSER, signal, redirect: 'manual' });
      if (res.status >= 300 && res.status < 400) { next = new URL(res.headers.get('location') || '', next).href; if (isTiktok(next) && /\/(?:video|photo)\/\d{8,}/.test(new URL(next).pathname)) key = postKey(next); continue; }
      const id = /\/(?:video|photo)\/(\d{8,})/.exec(new URL(next).pathname)?.[1];
      const got = res.ok && id ? tiktokViews(await readText(res), id) : null, author = hop ? handleIn(next) : '';
      if (got) return key ? { ...got, key } : got;
      if (res.ok && id && author) return { views: null, author, title: '', key };
      break;
    }
  } catch { /* closed, private, or the site did not answer */ }
  return key ? { views: null, author: '', title: '', key } : null;
}

/* ---------- คลิปเดียวกัน ลิงก์คนละแบบ = แถวเดียว ---------- */
// url → the key of its row; a short link that was opened before gives the key of the real clip
export async function keysFor(sql, urls) {
  const own = new Map([...new Set(urls)].map(url => [url, postKey(url)]));
  const keys = [...new Set(own.values())].filter(Boolean);
  const same = new Map((keys.length ? await sql.query('SELECT key,same FROM mc_xvisor_post_keys WHERE key=ANY($1::text[])', [keys]) : []).map(r => [r.key, r.same]));
  return new Map([...own].map(([url, key]) => [url, same.get(key) || key]));
}
const learn = (sql, key, same) => sql.query('INSERT INTO mc_xvisor_post_keys(key,same) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET same=EXCLUDED.same', [key, same]);
/* The row moves to the clip's real key. If that clip is already there the two become one, in one statement:
   the team's yes beats no answer, which beats no; then whoever reported it first keeps it. The best view count, the history and the cheers stay. */
const RANK = c => `CASE ${c}.own WHEN 'yes' THEN 2 WHEN '' THEN 1 ELSE 0 END`, SURE = c => `CASE WHEN ${c}.source IN ('auto','team') THEN 2 WHEN ${c}.source='self' THEN 1 ELSE 0 END`;
const WINS = `(${RANK('EXCLUDED')} > ${RANK('t')} OR (${RANK('EXCLUDED')} = ${RANK('t')} AND COALESCE(EXCLUDED.reported_at,EXCLUDED.created_at) < COALESCE(t.reported_at,t.created_at)))`;
const BETTER = `(EXCLUDED.views IS NOT NULL AND (t.views IS NULL OR (${SURE('EXCLUDED')},EXCLUDED.views) > (${SURE('t')},t.views)))`;
const pick = (rule, names) => names.map(n => `${n}=CASE WHEN ${rule} THEN EXCLUDED.${n} ELSE t.${n} END`).join(',');
const fill = n => `${n}=CASE WHEN ${WINS} THEN COALESCE(NULLIF(EXCLUDED.${n},''),t.${n}) ELSE COALESCE(NULLIF(t.${n},''),EXCLUDED.${n}) END`;
export async function movePost(sql, from, to) {
  const row = (await sql.query(`WITH f AS (DELETE FROM mc_xvisor_posts WHERE key=$1 RETURNING *),
    v AS (DELETE FROM mc_xvisor_post_views WHERE key=$1 RETURNING day,views,source),
    c AS (DELETE FROM mc_xvisor_cheers WHERE post_key=$1 RETURNING user_id,created_at),
    vi AS (INSERT INTO mc_xvisor_post_views(key,day,views,source) SELECT $2,day,views,source FROM v ON CONFLICT(key,day) DO UPDATE SET views=GREATEST(mc_xvisor_post_views.views,EXCLUDED.views)),
    ci AS (INSERT INTO mc_xvisor_cheers(post_key,user_id,created_at) SELECT $2,user_id,created_at FROM c ON CONFLICT DO NOTHING),
    k AS (INSERT INTO mc_xvisor_post_keys(key,same) SELECT $1,$2 FROM f ON CONFLICT(key) DO UPDATE SET same=EXCLUDED.same),
    p AS (INSERT INTO mc_xvisor_posts AS t(key,ref,url,platform,title,reported_at,views,source,author,views_at,tried_at,created_at,own,review,rule)
      SELECT $2,ref,url,platform,title,reported_at,views,source,author,views_at,tried_at,created_at,own,review,${KEY_RULE} FROM f
      ON CONFLICT(key) DO UPDATE SET ${pick(WINS, ['ref', 'url', 'platform', 'own', 'reported_at', 'created_at'])},${fill('title')},${fill('author')},
        review=CASE WHEN t.ref=EXCLUDED.ref THEN CASE WHEN ${WINS} THEN COALESCE(NULLIF(EXCLUDED.review,''),t.review) ELSE COALESCE(NULLIF(t.review,''),EXCLUDED.review) END WHEN ${WINS} THEN EXCLUDED.review ELSE t.review END,
        ${pick(BETTER, ['views', 'source', 'views_at'])},rule=${KEY_RULE})
    SELECT review AS moved,(SELECT review FROM mc_xvisor_posts WHERE key=$2) AS kept FROM f`, [from, to]))[0];
  const tickets = [...new Set([row?.moved, row?.kept])].filter(Boolean);
  // a ticket with nothing left to answer is finished; "N clips" in its name follows what is left
  if (row && row.kept !== null && row.kept !== undefined && tickets.length) await sql.query(`UPDATE mc_lucky_reviews r SET version=r.version+1,
      state=CASE WHEN n.open=0 AND r.state IN ('received','checking') THEN 'closed' ELSE r.state END,
      note=CASE WHEN n.open=0 AND r.state IN ('received','checking') THEN 'ลิงก์นี้เป็นคลิปเดียวกับที่แจ้งไว้แล้ว จึงนับครั้งเดียว' ELSE r.note END,
      updated_at=CASE WHEN n.open=0 AND r.state IN ('received','checking') THEN now() ELSE r.updated_at END,
      payload=CASE WHEN n.links>0 AND r.payload->>'job' LIKE 'ลิงก์ที่แจ้งไว้ %' THEN jsonb_set(r.payload,'{job}',to_jsonb('ลิงก์ที่แจ้งไว้ '||n.links||' คลิป')) ELSE r.payload END
    FROM (SELECT x.id,count(p.key)::int AS links,count(p.key) FILTER (WHERE p.own='')::int AS open FROM unnest($1::text[]) AS x(id) LEFT JOIN mc_xvisor_posts p ON p.review=x.id GROUP BY x.id) n
    WHERE r.id=n.id AND r.payload->>'kind'='clip'`, [tickets]);
}
// rows saved before the present postKey() get their new key once; two that were the same clip all along become one
export async function mergeSame(sql, limit = 300) {
  const rows = await sql.query('SELECT key,url FROM mc_xvisor_posts WHERE rule<$1 ORDER BY reported_at NULLS LAST,key LIMIT $2', [KEY_RULE, limit]);
  if (!rows.length) return;
  const keys = await keysFor(sql, rows.map(r => r.url)), fine = [];
  for (const r of rows) { const key = keys.get(r.url); if (!key || key === r.key) fine.push(r.key); else await movePost(sql, r.key, key); }
  if (fine.length) await sql.query('UPDATE mc_xvisor_posts SET rule=$2 WHERE key=ANY($1::text[])', [fine, KEY_RULE]);
}

// posts as the Sheet has them → remembered here; the first person who reported a link keeps it, as in the Sheet. key = the real clip, when a short link was just opened
export async function savePosts(sql, posts) {
  const rows = new Map(), known = await keysFor(sql, posts.map(p => p.url));
  for (const p of posts) {
    const key = p.key || known.get(p.url), ref = String(p.ref || '').toUpperCase();
    if (p.key && p.key !== known.get(p.url)) await learn(sql, postKey(p.url), p.key);
    if (key && ref && ref !== 'CLOVERX' && !rows.has(key)) rows.set(key, { key, ref, url: String(p.url).slice(0, 500), platform: String(p.platform || '').toLowerCase().slice(0, 20), title: String(p.title || '').slice(0, 200), at: iso(p.at) || null });
  }
  if (!rows.size) return;
  await sql.query(`INSERT INTO mc_xvisor_posts(key,ref,url,platform,title,reported_at,rule)
    SELECT key,ref,url,platform,title,at::timestamptz,${KEY_RULE} FROM jsonb_to_recordset($1::jsonb) AS t(key text,ref text,url text,platform text,title text,at text)
    ON CONFLICT(key) DO UPDATE SET title=EXCLUDED.title WHERE mc_xvisor_posts.title='' AND EXCLUDED.title<>'' AND mc_xvisor_posts.ref=EXCLUDED.ref`, [JSON.stringify([...rows.values()])]);
}
/* A clip belongs to a referral code once Lucky has confirmed it. Until then it belongs to the myClover ID itself, so someone who
   only signed up can paste links at once. 'U-…' never leaves this database: it is not a referral code and never goes to the Sheet. */
export const ownRef = userId => 'U-' + createHash('sha256').update(`xvisor-own|${userId}`).digest('hex').slice(0, 20).toUpperCase();
export const refOf = (userId, link) => (link?.verified ? link.ref : ownRef(userId));
/* What counts toward the 7 clips: a clip the team said is the person's own, and every later clip from that same channel.
   Everything else waits in the team's queue, so someone else's clip never opens Lucky Ultra. */
export const COUNTS = `(p.own='yes' OR (p.own='' AND p.author<>'' AND EXISTS (SELECT 1 FROM mc_xvisor_posts q WHERE q.ref=p.ref AND q.own='yes' AND q.platform=p.platform AND q.author=p.author)))`;
export async function clipCount(sql, ref) {
  const row = (await sql.query(`SELECT count(*) FILTER (WHERE ${COUNTS})::int counted,count(*) FILTER (WHERE p.own='' AND NOT ${COUNTS})::int waiting FROM mc_xvisor_posts p WHERE p.ref=$1`, [ref]))[0];
  return { counted: int(row?.counted), waiting: int(row?.waiting) };
}
// this channel was already confirmed as another person's
export const otherOwner = async (sql, ref, platform, author) => Boolean(author) && (await sql.query("SELECT 1 FROM mc_xvisor_posts WHERE own='yes' AND ref<>$1 AND platform=$2 AND author=$3 LIMIT 1", [ref, platform, author])).length > 0;
export const saveAuthor = (sql, key, author) => sql.query("UPDATE mc_xvisor_posts SET author=$2 WHERE key=$1 AND author=''", [key, String(author).slice(0, 40)]);
export const postCount = async (sql, ref) => int((await sql.query('SELECT count(*)::int n FROM mc_xvisor_posts WHERE ref=$1', [ref]))[0]?.n);
// the code was confirmed: what was pasted before moves to it. → the moved posts, for the Sheet
export async function claimPosts(sql, userId, ref) {
  await sql.query('UPDATE mc_lucky_reviews SET ref=$2 WHERE ref=$1', [ownRef(userId), ref]);
  return sql.query('UPDATE mc_xvisor_posts SET ref=$2 WHERE ref=$1 RETURNING url,platform,title', [ownRef(userId), ref]);
}

export async function saveViews(sql, key, views, source, author = '') {
  await sql.query(`WITH p AS (UPDATE mc_xvisor_posts SET views=$2,source=$3,author=CASE WHEN $4='' THEN author ELSE $4 END,views_at=now(),tried_at=now() WHERE key=$1 RETURNING key)
    INSERT INTO mc_xvisor_post_views(key,day,views,source) SELECT key,(now() AT TIME ZONE 'Asia/Bangkok')::date,$2,$3 FROM p
    ON CONFLICT(key,day) DO UPDATE SET views=EXCLUDED.views,source=EXCLUDED.source`, [key, views, source, author]);
}
/* Read the numbers that are oldest. ref '' = everyone's. A post is looked at once per `every` hours, also when it could not be read.
   The row is claimed first, so two people opening the page together do not read the same post twice. */
export async function refreshViews(sql, { ref = '', limit = 12, every = 6, budget = 12000, read = readViews } = {}) {
  const rows = await sql.query(`UPDATE mc_xvisor_posts SET tried_at=now() WHERE key IN (
      SELECT key FROM mc_xvisor_posts WHERE ($1='' OR ref=$1) AND url ~ '^https://([a-z]+\\.)?(tiktok\\.com|youtube\\.com|youtu\\.be)/'
        AND (tried_at IS NULL OR tried_at < now() - $3::int * interval '1 hour') ORDER BY tried_at NULLS FIRST, reported_at DESC NULLS LAST LIMIT $2)
    RETURNING key,url`, [ref, limit, every]);
  const queue = rows.filter(r => canRead(r.url)), end = Date.now() + budget; let saved = 0;
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let row = queue.shift(); row; row = Date.now() < end ? queue.shift() : null) {
      const got = await read(row.url);
      const key = got?.key || row.key;
      if (key !== row.key) await movePost(sql, row.key, key);
      if (got && got.views !== null) { await saveViews(sql, key, got.views, 'auto', got.author); saved++; }
      else if (got?.author) await saveAuthor(sql, key, got.author);
    }
  }));
  // out of time: whoever was not reached is first in line next time
  if (queue.length) await sql.query('UPDATE mc_xvisor_posts SET tried_at=NULL WHERE key=ANY($1::text[])', [queue.map(r => r.key)]);
  return { looked: rows.length - queue.length, saved };
}

const DAY = 86400000;
/* What was added in the last `days` days. A post first measured inside that time counts from zero only if it was also
   reported inside it; an older post counts from its first number, so an old total never looks like new views. */
export function gained(post, history, today, days = 7) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
  const rows = history.slice().sort((a, b) => a.day.localeCompare(b.day));
  if (!rows.length) return 0;
  const before = rows.filter(r => r.day <= from).at(-1);
  const base = before ? before.views : post.day && post.day > from ? 0 : rows[0].views;
  return Math.max(0, rows.at(-1).views - base);
}
export const bangkokDay = v => { const t = iso(v); return t ? new Date(Date.parse(t) + 7 * 3600000).toISOString().slice(0, 10) : ''; };

export async function viewRoom(sql, ref, now = Date.now()) {
  const [posts, history] = await Promise.all([
    sql.query(`SELECT p.key,p.url,p.platform,p.title,p.reported_at,p.views,p.source,p.author,p.views_at,p.own,p.review,${COUNTS} AS counts FROM mc_xvisor_posts p WHERE p.ref=$1 ORDER BY p.reported_at DESC NULLS LAST LIMIT 300`, [ref]),
    sql.query(`SELECT v.key,v.day::text AS day,v.views FROM mc_xvisor_post_views v JOIN mc_xvisor_posts p ON p.key=v.key WHERE p.ref=$1 AND v.day > current_date - 60 ORDER BY v.day`, [ref]),
  ]);
  const today = bangkokDay(now), byKey = new Map();
  for (const h of history) { if (!byKey.has(h.key)) byKey.set(h.key, []); byKey.get(h.key).push({ day: h.day, views: int(h.views) }); }
  const list = posts.map(p => {
    const known = p.views !== null && p.views !== undefined, day = bangkokDay(p.reported_at);
    return { id: p.key, url: p.url, platform: p.platform, title: p.title, at: iso(p.reported_at), views: known ? int(p.views) : null, source: p.source, viewsAt: iso(p.views_at), auto: canRead(p.url), check: p.own === 'no' ? 'no' : p.counts ? 'ok' : p.review ? 'wait' : 'send', week: gained({ day }, byKey.get(p.key) || [], today) };
  });
  const counted = list.filter(p => p.views !== null && p.check !== 'no');
  return { total: counted.reduce((n, p) => n + p.views, 0), week: counted.reduce((n, p) => n + p.week, 0), counted: counted.length, posts: list };
}

/* ---------- ทีม ---------- */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const cleanCode = v => { const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 8 ? s : ''; };
export const newId = () => randomUUID().replace(/-/g, '');

export const memberOf = async (sql, userId) => (await sql.query(`SELECT m.id,m.team_id,t.name,t.code,t.owner_id FROM mc_xvisor_team_members m JOIN mc_xvisor_teams t ON t.id=m.team_id WHERE m.user_id=$1`, [userId]))[0] || null;

// some people typed their whole e-mail as their name; nobody else may see it
export const nameFor = v => { const name = String(v || '').trim(); return !name || name.includes('@') ? 'สมาชิก' : name; };

export async function teamRoom(sql, userId, lessons) {
  const me = await memberOf(sql, userId);
  if (!me) return null;
  const [members, work, replies] = await Promise.all([
    sql.query(`SELECT m.id,m.user_id,m.joined_at,a.display_name,COALESCE(s.clips,0) clips,COALESCE(s.posts,0) posts,
        COALESCE((SELECT sum(p.views) FROM mc_xvisor_links l JOIN mc_xvisor_posts p ON p.ref=l.ref AND p.own<>'no' WHERE l.user_id=m.user_id AND l.verified),0)::bigint views,
        (SELECT count(*) FROM mc_training_watch w WHERE w.user_id=m.user_id AND w.done_at IS NOT NULL AND w.lesson=ANY($2))::int lessons
      FROM mc_xvisor_team_members m JOIN mc_accounts a ON a.id=m.user_id LEFT JOIN mc_xvisor_stats s ON s.user_id=m.user_id
      WHERE m.team_id=$1 ORDER BY m.joined_at LIMIT ${TEAM_MAX}`, [me.team_id, LESSONS.map(l => l.id)]),
    sql.query(`SELECT w.id,w.user_id,w.to_id,w.text,w.url,w.done,w.created_at,w.updated_at,a.display_name FROM mc_xvisor_team_work w LEFT JOIN mc_accounts a ON a.id=w.user_id
      WHERE w.team_id=$1 ORDER BY w.done, w.updated_at DESC LIMIT 60`, [me.team_id]),
    sql.query(`SELECT r.work_id,r.user_id,r.text,r.created_at,a.display_name FROM mc_xvisor_team_replies r JOIN mc_xvisor_team_work w ON w.id=r.work_id LEFT JOIN mc_accounts a ON a.id=r.user_id
      WHERE w.team_id=$1 AND w.id IN (SELECT id FROM mc_xvisor_team_work WHERE team_id=$1 ORDER BY done, updated_at DESC LIMIT 60) ORDER BY r.created_at LIMIT 1500`, [me.team_id]),
  ]);
  const owner = me.owner_id === userId, name = row => nameFor(row.display_name), who = members.map(m => ownRef(m.user_id));
  // links a member pasted before Lucky confirmed their code count in the team's numbers too
  const pasted = new Map((await sql.query('SELECT ref,count(*)::int posts,COALESCE(sum(views),0)::bigint views FROM mc_xvisor_posts WHERE ref=ANY($1) AND own<>$2 GROUP BY ref', [who, 'no'])).map(o => [o.ref, o]));
  const more = (m, key) => int(m[key]) + int(pasted.get(ownRef(m.user_id))?.[key]), toOf = id => { const m = members.find(x => x.id === id); return m ? name(m) : ''; };
  return {
    name: me.name, code: me.code, owner, me: me.id, lessons,
    members: members.map(m => ({ id: m.id, name: name(m), you: m.user_id === userId, owner: m.user_id === me.owner_id, clips: int(m.clips), posts: more(m, 'posts'), views: more(m, 'views'), lessons: int(m.lessons) })),
    work: work.map(w => ({ id: w.id, by: name(w), mine: w.user_id === userId, canDelete: owner || w.user_id === userId, forYou: w.to_id === me.id,
      to: toOf(w.to_id), text: w.text, url: w.url, done: w.done === true, at: iso(w.created_at),
      replies: replies.filter(r => r.work_id === w.id).map(r => ({ by: name(r), mine: r.user_id === userId, text: r.text, at: iso(r.created_at) })) })),
  };
}
export async function leaveTeam(sql, userId) {
  const me = await memberOf(sql, userId);
  if (!me) return;
  await sql.query('DELETE FROM mc_xvisor_team_members WHERE user_id=$1', [userId]);
  await sql.query("UPDATE mc_xvisor_team_work SET to_id='' WHERE team_id=$1 AND to_id=$2", [me.team_id, me.id]);
  if (me.owner_id !== userId) return;
  const next = (await sql.query('SELECT user_id FROM mc_xvisor_team_members WHERE team_id=$1 ORDER BY joined_at LIMIT 1', [me.team_id]))[0];
  if (next) { await sql.query('UPDATE mc_xvisor_teams SET owner_id=$2 WHERE id=$1', [me.team_id, next.user_id]); return; }
  // the last one out: nobody is left who could read it
  await sql.query('DELETE FROM mc_xvisor_team_replies WHERE work_id IN (SELECT id FROM mc_xvisor_team_work WHERE team_id=$1)', [me.team_id]);
  await sql.query('DELETE FROM mc_xvisor_team_work WHERE team_id=$1', [me.team_id]);
  await sql.query('DELETE FROM mc_xvisor_teams WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM mc_xvisor_team_members WHERE team_id=$1)', [me.team_id]);
}

/* ---------- สำหรับ Lucky Command Center ใน Office ---------- */
// everyone with a myClover ID who linked Lucky, went to school, joined a team or was seen since the notice. No e-mail, no team messages.
export async function hubFeed(sql) {
  const [members, posts, days, reviews, own] = await Promise.all([
    sql.query(`SELECT a.id,a.display_name,a.member_no,l.ref,l.verified,l.linked_at,t.name team,v.days,v.hits,v.last_at
      FROM mc_accounts a LEFT JOIN mc_xvisor_links l ON l.user_id=a.id
      LEFT JOIN mc_xvisor_team_members m ON m.user_id=a.id LEFT JOIN mc_xvisor_teams t ON t.id=m.team_id
      LEFT JOIN (SELECT user_id,count(DISTINCT day)::int days,sum(hits)::int hits,max(last_at) last_at FROM mc_member_visits WHERE day > current_date - 30 AND path LIKE '/xvisor/%' GROUP BY user_id) v ON v.user_id=a.id
      WHERE l.user_id IS NOT NULL OR m.user_id IS NOT NULL OR v.user_id IS NOT NULL OR EXISTS (SELECT 1 FROM mc_training_watch w WHERE w.user_id=a.id) LIMIT 5000`),
    sql.query("SELECT ref,url,platform,title,reported_at,views,source,author,views_at FROM mc_xvisor_posts WHERE views IS NOT NULL AND own<>'no' AND ref NOT LIKE 'U-%' ORDER BY views DESC LIMIT 5000"),
    sql.query(`SELECT p.ref,p.key,p.reported_at,v.day::text AS day,v.views FROM mc_xvisor_post_views v JOIN mc_xvisor_posts p ON p.key=v.key WHERE v.day > current_date - 60 AND p.own<>'no' AND p.ref NOT LIKE 'U-%' ORDER BY v.day LIMIT 50000`),
    sql.query("SELECT ref,state,revision,note,payload->>'job' AS job,created_at,updated_at FROM mc_lucky_reviews WHERE ref NOT LIKE 'U-%' ORDER BY updated_at DESC LIMIT 1000"),
    sql.query("SELECT ref,count(*)::int posts,COALESCE(sum(views),0)::bigint views FROM mc_xvisor_posts WHERE ref LIKE 'U-%' AND own<>'no' GROUP BY ref"), // pasted by people Lucky has not confirmed yet
  ]);
  const today = bangkokDay(Date.now()), byKey = new Map();
  for (const d of days) { if (!byKey.has(d.key)) byKey.set(d.key, { ref: d.ref, day: bangkokDay(d.reported_at), rows: [] }); byKey.get(d.key).rows.push({ day: d.day, views: int(d.views) }); }
  const week = {}, pasted = new Map(own.map(o => [o.ref, o]));
  for (const p of byKey.values()) week[p.ref] = (week[p.ref] || 0) + gained(p, p.rows, today);
  return {
    members: members.map(m => ({ name: nameFor(m.display_name), memberNo: m.member_no || '', ref: m.ref || '', verified: m.verified === true, linkedAt: iso(m.linked_at), team: m.team || '', pasted: int(pasted.get(ownRef(m.id))?.posts), pastedViews: int(pasted.get(ownRef(m.id))?.views), visitDays: int(m.days), visits: int(m.hits), lastVisit: iso(m.last_at) })),
    posts: posts.map(p => ({ ref: p.ref, url: p.url, platform: p.platform, title: p.title, at: iso(p.reported_at), views: int(p.views), source: p.source, author: p.author, viewsAt: iso(p.views_at) })),
    reviews: reviews.map(r => ({ ref: r.ref, job: r.job || '', state: r.state, revision: int(r.revision) || 1, note: r.note || '', sentAt: iso(r.created_at), at: iso(r.updated_at) })),
    week: Object.entries(week).map(([ref, views]) => ({ ref, views })),
  };
}
