/* /api/xvisor-me · ผลงานของ X-VISOR ผูกกับ myClover ID
   บัญชี myClover (mc_accounts) 1 บัญชี ↔ รหัสแนะนำ 1 รหัส ผลงานอยู่ในชีต X-Visor Content เหมือนเดิม ที่นี่เก็บแค่การผูก
   รหัสแนะนำเป็นของสาธารณะ (อยู่ในลิงก์แชร์) จึงไม่พอให้ถือว่าเป็นเจ้าของ:
   - พิมพ์รหัสเอง           → ผูกแบบรอยืนยัน เห็นแค่จำนวนคลิป
   - เปิดจากลิงก์ของลัคกี้   → มีรหัสเครื่องที่เคยส่งงานของรหัสนี้ → ยืนยันแล้ว เห็นประวัติและแก้ข้อมูลได้
   GET                              ของคนที่ล็อกอินอยู่
   POST {action:'link',ref,machine} ผูก · {action:'save',…} แก้ข้อมูล · {action:'unlink'} เลิกผูก   (จากหน้าเว็บของเราเท่านั้น)
   POST {action:'check',ref,machine} ลัคกี้บนคอมถามว่าผูกแล้วหรือยัง ครบ 7 คลิปหรือยัง เรียนในโรงเรียน X-VISOR ถึงบทไหน (ต้องมีรหัสเครื่องที่ถูกต้อง)
   POST {action:'product-clips',ref,machine,version} ลัคกี้ขอลิงก์คลิปสินค้าบน Drive: ให้เมื่อผูก myClover ID แล้ว และใช้รุ่นล่าสุด
     repo นี้เปิดสาธารณะ ลิงก์จึงอยู่ใน env XVISOR_CLIPS = {"folder":"<id>","files":{"RX01":"<id>",…}} ห้ามใส่ไว้ในโค้ด */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { currentUser, database } from './_lib/core.js';
import { cleanRef, ensureShareStatSchema, sameOrigin } from './_lib/share-stat.js';
import { INBOX_URL } from './xvisor-send.js';
import { ensureTraining, schoolSummary, watchRows } from './_lib/xvisor-training.js';
import { filePosts, initReviews } from './_lib/lucky-reviews.js';
import { claimPosts, clipCount, ensureHub, refOf, savePosts } from './_lib/xvisor-hub.js';

export const GOAL = 7;
const HOURLY_LIMIT = 60;
const LIST_MAX = 200;
export const LINK_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS mc_xvisor_links (
    user_id TEXT PRIMARY KEY, ref TEXT NOT NULL, verified BOOLEAN NOT NULL DEFAULT FALSE,
    linked_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_mc_xvisor_links_ref ON mc_xvisor_links(ref) WHERE verified',
];

const hash = value => createHash('sha256').update(value).digest('hex');
const int = v => Math.max(0, Math.floor(Number(v) || 0));
const line = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const lines = (v, max) => String(v == null ? '' : v).replace(/\r/g, '').split('\n').map(l => line(l, 300)).filter(Boolean).join('\n').slice(0, max);
export const cleanMachine = v => { const s = String(v == null ? '' : v).trim(); return /^m-[a-f0-9]{8,32}$/.test(s) ? s : ''; };
const link = v => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href.slice(0, 500) : ''; } catch { return ''; } };

// the version of Lucky this site gives out, the one an X-VISOR must have before the product clips open
const latestVersion = () => JSON.parse(readFileSync(new URL('../xvisor/pack/manifest.json', import.meta.url), 'utf8')).version;
const parts = v => { const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(v == null ? '' : v).trim()); return m ? m.slice(1).map(Number) : null; };
export function isCurrent(version, latest) {
  const a = parts(version), b = parts(latest);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i < 0 || a[i] > b[i]; // GitHub may be a few minutes ahead of the site
}
// → { folder, files: { RX01: { view, download } } } or null when the setting is missing or broken
export function clipLinks(raw) {
  const id = v => (/^[A-Za-z0-9_-]{15,80}$/.test(String(v)) ? String(v) : '');
  try {
    const d = JSON.parse(raw), folder = id(d.folder);
    const files = Object.fromEntries(Object.entries(d.files || {}).filter(([k, v]) => /^[A-Z]{2}\d{2}$/.test(k) && id(v))
      .map(([k, v]) => [k, { view: `https://drive.google.com/file/d/${v}/view`, download: `https://drive.usercontent.google.com/download?id=${v}&export=download&confirm=t` }]));
    return folder && Object.keys(files).length ? { folder: `https://drive.google.com/drive/folders/${folder}`, files } : null;
  } catch { return null; }
}

// made = new clips Lucky sent in for this person · counted = pasted links the team confirmed · waiting = pasted links the team has not looked at
export const tally = (made, { counted, waiting }) => ({ ...progress(Math.max(made, counted)), waiting });
export function progress(clips) {
  const n = int(clips);
  return { clips: n, goal: GOAL, need: Math.max(0, GOAL - n), unlocked: n >= GOAL };
}

// one person's work, from the inbox's own answer (version 10) or picked out of the whole dashboard (version 9)
export function workOf(data, ref, machine) {
  if (!data || data.ok !== true) return null;
  const mine = rows => (Array.isArray(rows) ? rows : []).filter(r => String(r.ref) === ref);
  const player = data.person || mine(data.players)[0];
  if (!player && !Array.isArray(data.players) && !('person' in data)) return null;
  const p = player || {};
  const newest = rows => rows.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, LIST_MAX);
  return {
    known: !!player,
    machineKnown: 'machineKnown' in data ? data.machineKnown === true : !!machine && mine(data.machines).some(m => String(m.id) === machine),
    name: line(p.name, 120), nickname: line(p.nickname, 60), channels: lines(p.channels, 1000), board: p.board === true,
    points: int(p.points), level: line(p.level, 20), clips: int(p.clips), edits: int(p.edits), posts: int(p.posts),
    updated: line(data.generatedAt, 40),
    clipList: newest(mine(data.clips)).map(c => ({ at: line(c.at, 40), clip: line(c.clip, 200) || line(c.file, 200), skill: line(c.skill, 40), secs: Math.max(0, Number(c.secs) || 0), edit: c.kind === 'แก้' })),
    postList: newest(mine(data.posts)).map(x => ({ at: line(x.at, 40), platform: line(x.platform, 20), title: line(x.title, 200), url: link(x.url) })).filter(x => x.url),
  };
}

export function createHandler({ key = process.env.LUCKY_FEED_KEY?.trim(), connect = database, ensure = ensureShareStatSchema, userOf = currentUser, fetchImpl = globalThis.fetch, latest = latestVersion, clips = () => process.env.XVISOR_CLIPS } = {}) {
  let ready;
  const prepare = sql => (ready ||= (async () => { await ensure(sql); for (const q of LINK_SCHEMA) await sql.query(q); await ensureTraining(sql); await ensureHub(sql); await initReviews(sql); })().catch(e => { ready = null; throw e; }));

  async function work(ref, machine) {
    if (!key) throw Object.assign(new Error('NOT_CONFIGURED'), { code: 'NOT_CONFIGURED' });
    const ask = async q => (await fetchImpl(`${INBOX_URL}?${new URLSearchParams({ ...q, key })}`, { redirect: 'follow' })).json();
    let data = await ask({ action: 'me', ref, machine });
    if (data?.ok && !('person' in data)) data = await ask({ action: 'dashboard' }); // the inbox before version 10
    let out = workOf(data, ref, machine);
    // that dashboard is kept for 6 hours: a computer or a person seen since then needs a fresh one
    if (out && Array.isArray(data.players) && (!out.known || (machine && !out.machineKnown))) out = workOf(await ask({ action: 'dashboard', fresh: '1' }), ref, machine);
    if (!out) throw Object.assign(new Error(data?.error || 'INBOX_ERROR'), { code: 'INBOX_ERROR' });
    return out;
  }
  async function report(ref, fields) {
    const r = await fetchImpl(INBOX_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ action: 'report', ref, ...fields }).toString(), redirect: 'follow' });
    return r.json();
  }
  async function tellSheet(ref, posts) {
    const queue = posts.slice();
    await Promise.all([1, 2, 3, 4, 5].map(async () => {
      for (let p = queue.shift(); p; p = queue.shift()) await fetchImpl(INBOX_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ action: 'post', ref, url: p.url, platform: p.platform, title: p.title }).toString(), redirect: 'follow' }).catch(() => null);
    }));
  }
  // clips Lucky was told about and links the person pasted are often the same clips, so the larger number counts, never the sum
  const seven = async (sql, ref, w) => {
    if (!ref.startsWith('U-')) await filePosts(sql, { ref });
    return tally(int(w.clips), await clipCount(sql, ref));
  };
  // the desk (/api/xvisor-hub) reads posts and counts from our database, so it opens at once and teammates never wait for the Sheet
  async function keep(sql, user, row, w) {
    if (!row?.verified) return;
    try {
      await savePosts(sql, w.postList.map(p => ({ ...p, ref: row.ref })));
      await sql.query(`INSERT INTO mc_xvisor_stats(user_id,clips,posts) VALUES($1,$2,$3)
        ON CONFLICT(user_id) DO UPDATE SET clips=EXCLUDED.clips,posts=EXCLUDED.posts,updated_at=now()`, [user.id, w.clips, w.posts]);
    } catch (error) { console.error(JSON.stringify({ route: 'xvisor-me', event: 'keep', code: error?.code || 'UNAVAILABLE' })); }
  }
  const view = (user, row, w, p) => {
    const base = { ok: true, user: { displayName: user.displayName, memberNo: user.memberNo }, linked: !!row };
    if (!row) return base;
    const seen = { ...base, ref: row.ref, verified: row.verified, ...p, made: int(w.clips), updated: w.updated };
    if (!row.verified) return seen;
    const { name, nickname, channels, board, points, level, edits, posts, clipList, postList } = w;
    return { ...seen, name, nickname, channels, board, points, level, edits, posts, clipList, postList };
  };

  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };
    if (req.method !== 'GET' && req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });

    let body = {};
    if (req.method === 'POST') {
      try {
        const raw = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? String(req.body) : JSON.stringify(req.body || null);
        if (Buffer.byteLength(raw) > 8000) return reply(413, { ok: false, error: 'BODY_TOO_LARGE' });
        body = JSON.parse(raw);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('shape');
      } catch { return reply(400, { ok: false, error: 'INVALID_DATA' }); }
      const fromLucky = body.action === 'check' || body.action === 'product-clips';
      if (!fromLucky && !sameOrigin(req)) return reply(403, { ok: false, error: 'BAD_ORIGIN' });
    }
    try {
      const sql = connect();
      await prepare(sql);
      const limited = async who => !(await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at) VALUES($1,1,now()+interval '2 hours')
        ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1 WHERE mc_share_stat_limits.hits<$2 RETURNING hits`,
      [hash(`me-limit|${new Date().toISOString().slice(0, 13)}|${who}`), HOURLY_LIMIT])).length;

      if (body.action === 'check' || body.action === 'product-clips') {
        const ref = cleanRef(body.ref), machine = cleanMachine(body.machine);
        if (!ref || ref === 'CLOVERX' || !machine) return reply(400, { ok: false, error: 'BAD_REF' });
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
        if (await limited(`ip|${ip}`)) return reply(429, { ok: false, error: 'TOO_MANY' });
        const w = await work(ref, machine);
        if (!w.machineKnown) return reply(403, { ok: false, error: 'UNKNOWN_MACHINE' });
        const rows = await sql.query('SELECT user_id FROM mc_xvisor_links WHERE ref=$1 AND verified', [ref]);
        if (body.action === 'product-clips') {
          const base = { ok: true, ref, linked: rows.length > 0, open: false };
          if (!base.linked) return reply(200, { ...base, why: 'NEED_ID' });
          const newest = latest();
          if (!isCurrent(body.version, newest)) return reply(200, { ...base, why: 'NEED_UPDATE', latest: newest });
          const links = clipLinks(clips());
          if (!links) return reply(503, { ok: false, error: 'CLIPS_NOT_READY' });
          return reply(200, { ...base, open: true, latest: newest, ...links });
        }
        const p = await seven(sql, ref, w);
        // the X-VISOR school (/xvisor/training/): what this person finished watching, so Lucky can carry on from there
        const training = rows.length ? schoolSummary(await watchRows(sql, rows[0].user_id)) : null;
        // what waits on the person's desk (/xvisor/me/): clips the team sent back, teammates asking, and the views counted so far
        const desk = rows.length ? (await sql.query(`SELECT
            (SELECT COALESCE(sum(views),0) FROM mc_xvisor_posts WHERE ref=$1 AND own<>'no')::bigint views,
            (SELECT count(*) FROM mc_xvisor_posts WHERE ref=$1 AND views IS NULL AND own<>'no')::int uncounted,
            (SELECT count(*) FROM mc_xvisor_team_work w JOIN mc_xvisor_team_members m ON m.team_id=w.team_id WHERE m.user_id=$2 AND w.to_id=m.id AND NOT w.done)::int asked`, [ref, rows[0].user_id]))[0] : null;
        return reply(200, { ok: true, ref, linked: rows.length > 0, ...p, unlocked: rows.length > 0 && p.unlocked, training,
          desk: desk && { url: 'https://www.myclover.com/xvisor/me/', views: int(desk.views), uncounted: int(desk.uncounted), asked: int(desk.asked) } });
      }

      const user = await userOf(req, sql);
      if (!user) return req.method === 'GET' ? reply(200, { ok: true, user: null, linked: false }) : reply(401, { ok: false, error: 'LOGIN_REQUIRED' });
      const own = async () => (await sql.query('SELECT ref,verified FROM mc_xvisor_links WHERE user_id=$1', [user.id]))[0] || null;
      let row = await own();
      if (req.method === 'GET' && !row) return reply(200, view(user, null));
      if (await limited(`user|${user.id}`)) return reply(429, { ok: false, error: 'TOO_MANY' });
      if (req.method === 'GET') { const w = await work(row.ref, ''); await keep(sql, user, row, w); return reply(200, view(user, row, w, await seven(sql, refOf(user.id, row), w))); }

      if (body.action === 'unlink') {
        await sql.query('DELETE FROM mc_xvisor_links WHERE user_id=$1', [user.id]);
        await sql.query('DELETE FROM mc_xvisor_stats WHERE user_id=$1', [user.id]);
        return reply(200, view(user, null));
      }
      if (body.action === 'link') {
        const ref = cleanRef(body.ref), machine = cleanMachine(body.machine);
        if (!ref || ref === 'CLOVERX') return reply(400, { ok: false, error: 'BAD_REF' });
        if (row?.verified && row.ref !== ref) return reply(409, { ok: false, error: 'ALREADY_LINKED', ref: row.ref });
        const w = await work(ref, machine);
        if (!w.known) return reply(404, { ok: false, error: 'NOT_REGISTERED' });
        const verified = w.machineKnown || (row?.verified === true && row.ref === ref);
        const taken = await sql.query('SELECT 1 FROM mc_xvisor_links WHERE ref=$1 AND verified AND user_id<>$2', [ref, user.id]);
        if (taken.length) return reply(409, { ok: false, error: 'TAKEN' });
        try {
          await sql.query(`INSERT INTO mc_xvisor_links(user_id,ref,verified) VALUES($1,$2,$3)
            ON CONFLICT(user_id) DO UPDATE SET ref=EXCLUDED.ref, verified=EXCLUDED.verified, updated_at=now()`, [user.id, ref, verified]);
        } catch (error) {
          if (error?.code === '23505') return reply(409, { ok: false, error: 'TAKEN' }); // someone else finished first
          throw error;
        }
        // the team sees every new link in the log tab, so a wrong one can be found
        if (verified && !row?.verified) await report(ref, { note: `เชื่อม myClover ID ${user.memberNo || ''}`.trim() }).catch(() => null);
        await keep(sql, user, { ref, verified }, w);
        // links pasted before the code was confirmed now belong to it; the team's Sheet hears about them too
        if (verified) await tellSheet(ref, await claimPosts(sql, user.id, ref));
        return reply(200, view(user, { ref, verified }, w, await seven(sql, refOf(user.id, { ref, verified }), w)));
      }
      if (body.action === 'save') {
        const displayName = line(body.displayName, 80);
        if (displayName && displayName !== user.displayName) {
          await sql.query('UPDATE mc_accounts SET display_name=$1,updated_at=now() WHERE id=$2', [displayName, user.id]);
          user.displayName = displayName;
        }
        if (!row) return reply(200, view(user, null));
        const w = await work(row.ref, '');
        if (row.verified) {
          const next = { nickname: line(body.nickname, 60), channels: lines(body.channels, 1000), board: body.board === true };
          const saved = await report(row.ref, { ...(next.nickname ? { nickname: next.nickname } : {}), ...(next.channels ? { channels: next.channels } : {}), board: next.board ? 'yes' : 'no', note: 'แก้ข้อมูลจากหน้า /xvisor/me' });
          if (!saved?.ok) return reply(502, { ok: false, error: 'SAVE_FAILED' });
          Object.assign(w, { nickname: next.nickname || w.nickname, channels: next.channels || w.channels, board: next.board });
        }
        return reply(200, view(user, row, w, await seven(sql, refOf(user.id, row), w)));
      }
      return reply(400, { ok: false, error: 'INVALID_DATA' });
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-me', event: 'error', code: error?.code || 'UNAVAILABLE' }));
      return reply(503, { ok: false, error: error?.code === 'INBOX_ERROR' ? 'INBOX_UNAVAILABLE' : 'UNAVAILABLE' });
    }
  };
}

export default createHandler();
