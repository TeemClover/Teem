/* /api/xvisor-hub · โต๊ะทำงานของ X-VISOR ในหน้า /xvisor/me/ (ต้องล็อกอิน myClover ID)
   GET                                          ยอดวิวของโพสต์ที่แจ้งไว้ · งานที่ส่งให้ทีมตรวจ · ทีมของพี่ · เรียนถึงไหน
   POST {action:'views'}                        อ่านยอดใหม่จาก TikTok กับ YouTube (โพสต์ละไม่เกินชั่วโมงละครั้ง)
   POST {action:'views-set',id,views}           กรอกยอดเองสำหรับช่องที่อ่านให้ไม่ได้ (เฉพาะโพสต์ของตัวเอง)
   POST {action:'post',url,title}               แปะลิงก์คลิป เห็นยอดทันที และเข้าคิวตรวจของทีม (/lucky ใน Office) ทีมยืนยันว่าเป็นคลิปของเจ้าตัวแล้วจึงนับเข้า 7 คลิปของ Lucky Ultra · {action:'post-delete',id} เอาออก (เฉพาะก่อนยืนยันรหัส)
   POST {action:'team-new',name} · 'team-look'/'team-join',code · 'team-leave' · 'team-code' · 'team-remove',id
   GET ?room=team  (POST ใส่ room:'team')         เพิ่มรอบของทีม คลิปของเพื่อน และคอมมู สำหรับหน้า /xvisor/team/
   POST {action:'round-new',days,open,goal} · 'round-end' (หัวหน้าทีม) · 'round-join',goal · 'round-out' · 'cheer',id
   POST {action:'work-new',text,url,to} · 'work-reply',id,text · 'work-done',id,done · 'work-delete',id
   มีแค่ myClover ID ก็แปะลิงก์และดูยอดของตัวเองได้ พอลัคกี้ยืนยันรหัสแนะนำแล้ว ลิงก์พวกนั้นย้ายไปอยู่กับรหัสและเข้าชีตของทีม
   โพสต์และงานตรวจที่อยู่กับรหัสแนะนำ เปิดเฉพาะรหัสที่ลัคกี้ยืนยันแล้ว เพราะรหัสที่พิมพ์เองยังไม่รู้ว่าเป็นของใคร */
import { createHash } from 'node:crypto';
import { currentUser, database } from './_lib/core.js';
import { ensureShareStatSchema, sameOrigin } from './_lib/share-stat.js';
import { filePosts, initReviews } from './_lib/lucky-reviews.js';
import { ensureTraining, schoolSummary, watchRows } from './_lib/xvisor-training.js';
import { bangkokDay, canRead, cleanCode, clipCount, ensureHub, isClip, keysFor, leaveTeam, memberOf, nameFor, newCode, newId, otherOwner, postCount, readViews, refOf, refreshViews, REPLY_MAX, saveAuthor, savePosts, saveViews, TEAM_MAX, teamRoom, viewRoom, WORK_MAX } from './_lib/xvisor-hub.js';
import { canCheer, commuRoom, ensureRounds, GOAL_MAX, leaveRounds, ROUND_DAYS, teamRound } from './_lib/xvisor-round.js';
import { INBOX_URL, platformOf } from './xvisor-send.js';
import { LINK_SCHEMA, tally } from './xvisor-me.js';

const HOURLY_LIMIT = 200, OWN_MAX = 100;
const hash = value => createHash('sha256').update(value).digest('hex');
const text = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const link = v => { try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 500 ? u.href : ''; } catch { return ''; } };
export class Problem extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }

/* แปะลิงก์ อ่านยอด กรอกยอด: หน้าเว็บกับตัวเชื่อม AI (/api/xvisor-mcp) ใช้กติกาชุดเดียวกัน */
export function clipActions({ fetchImpl = globalThis.fetch, read = url => readViews(url, { fetchImpl }) } = {}) {
  return {
    async views(sql, user, body, ref) {
      await refreshViews(sql, { ref, limit: 16, every: 1, read });
    },
    async 'views-set'(sql, user, body, ref) {
      const views = Number(body.views);
      if (!Number.isSafeInteger(views) || views < 0 || views > 2e9) throw new Problem(400, 'BAD_VIEWS');
      const row = (await sql.query('SELECT key,url,source FROM mc_xvisor_posts WHERE key=$1 AND ref=$2', [String(body.id || ''), ref]))[0];
      if (!row) throw new Problem(404, 'NOT_FOUND');
      if (row.source === 'team' || (canRead(row.url) && row.source === 'auto')) throw new Problem(409, 'AUTO'); // the page's own number, or the one the team checked, is better
      await saveViews(sql, row.key, views, 'self');
    },
    async post(sql, user, body, ref, me, own) {
      const url = link(body.url), title = text(body.title, 200), platform = platformOf(url);
      if (!url || !['tiktok', 'instagram', 'facebook', 'youtube', 'threads'].includes(platform)) throw new Problem(400, 'BAD_URL');
      if (!isClip(url)) throw new Problem(400, 'NOT_A_CLIP');
      let key = (await keysFor(sql, [url])).get(url);
      const mineAlready = async () => {
        const taken = (await sql.query('SELECT ref FROM mc_xvisor_posts WHERE key=$1', [key]))[0];
        if (taken && taken.ref !== ref) throw new Problem(409, own && !own.verified && taken.ref === own.ref ? 'NOT_VERIFIED' : 'POST_TAKEN');
        return Boolean(taken);
      };
      if (await mineAlready()) return;
      if (!own?.verified && await postCount(sql, ref) >= OWN_MAX) throw new Problem(409, 'TOO_MANY_POSTS');
      const got = canRead(url) ? await read(url) : null, name = title || got?.title || '';
      if (got?.key && got.key !== key) { key = got.key; if (await mineAlready()) return; } // a short link of a clip that is here already
      if (await otherOwner(sql, ref, platform, got?.author)) throw new Problem(409, 'NOT_YOURS');
      if (own?.verified) { // the team's Sheet knows people by referral code
        const res = await fetchImpl(INBOX_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ action: 'post', ref, url, platform, title: name }).toString() });
        const said = await res.json().catch(() => null);
        if (!said?.ok) throw new Problem(502, 'SAVE_FAILED');
        if (said.skip) throw new Problem(409, 'POST_KNOWN'); // the Sheet has it already; whose it is shows after the next sync
      }
      await savePosts(sql, [{ ref, url, platform, title: name, key, at: new Date().toISOString() }]);
      if (got && got.views !== null) await saveViews(sql, key, got.views, 'auto', got.author);
      else if (got?.author) await saveAuthor(sql, key, got.author);
      await filePosts(sql, { ref, owner: user.id, name: user.displayName });
    },
    async 'check-send'(sql, user, body, ref) { await filePosts(sql, { ref, owner: user.id, name: user.displayName }); },
    // only what was pasted before Lucky confirmed the code; later ones are in the team's Sheet too
    async 'post-delete'(sql, user, body) {
      const gone = await sql.query('DELETE FROM mc_xvisor_posts WHERE key=$1 AND ref=$2 RETURNING key,review', [String(body.id || ''), refOf(user.id, null)]);
      if (!gone.length) throw new Problem(404, 'NOT_FOUND');
      await sql.query('DELETE FROM mc_xvisor_post_views WHERE key=$1', [gone[0].key]);
      await sql.query('DELETE FROM mc_xvisor_cheers WHERE post_key=$1', [gone[0].key]);
      if (gone[0].review) await sql.query("UPDATE mc_lucky_reviews SET state='closed',note='เจ้าของเอาลิงก์ออกแล้ว',version=version+1,updated_at=now() WHERE id=$1 AND state IN ('received','checking') AND jsonb_array_length(payload->'posts')=1", [gone[0].review]);
    },
  };
}

export function createHandler({ connect = database, userOf = currentUser, ensure = ensureShareStatSchema, fetchImpl = globalThis.fetch, read = url => readViews(url, { fetchImpl }) } = {}) {
  let ready;
  const prepare = sql => (ready ||= (async () => {
    await ensure(sql); for (const q of LINK_SCHEMA) await sql.query(q);
    await ensureTraining(sql); await ensureHub(sql); await ensureRounds(sql); await initReviews(sql);
  })().catch(e => { ready = null; throw e; }));

  const running = async (sql, me) => (await sql.query('SELECT id,open FROM mc_xvisor_rounds WHERE team_id=$1 AND ended_at IS NULL AND start_day + days > $2::date', [me.team_id, bangkokDay(Date.now())]))[0];
  const joinRound = (sql, user, id, body) => sql.query('INSERT INTO mc_xvisor_round_members(round_id,user_id,goal) VALUES($1,$2,$3) ON CONFLICT(round_id,user_id) DO UPDATE SET goal=EXCLUDED.goal', [id, user.id, text(body.goal, GOAL_MAX)]);

  async function desk(sql, user, room = '') {
    const own = (await sql.query('SELECT ref,verified FROM mc_xvisor_links WHERE user_id=$1', [user.id]))[0], ref = own?.verified ? own.ref : '', mine = refOf(user.id, own);
    if (ref) await filePosts(sql, { ref, owner: user.id, name: user.displayName }); // without a confirmed code, only when they press send
    const [views, reviews, watched] = await Promise.all([
      viewRoom(sql, mine),
      sql.query(`SELECT id,state,revision,note,link,updated_at,payload->>'job' AS job,payload->>'kind' AS kind,payload->'posts' posts FROM mc_lucky_reviews WHERE owner_id=$1 OR ($2<>'' AND ref=$2) ORDER BY updated_at DESC LIMIT 40`, [user.id, ref]),
      watchRows(sql, user.id),
    ]);
    const made = ref ? Number((await sql.query('SELECT clips FROM mc_xvisor_stats WHERE user_id=$1', [user.id]))[0]?.clips) || 0 : 0;
    const school = schoolSummary(watched), team = await teamRoom(sql, user.id, school.total);
    const me = room === 'team' ? await memberOf(sql, user.id) : null;
    const [mates, commu] = room === 'team' ? await Promise.all([me ? teamRound(sql, me.team_id, user.id) : null, commuRoom(sql, user.id)]) : [null, null];
    return {
      ...(room === 'team' ? { today: bangkokDay(Date.now()), round: mates?.round || null, feed: mates?.feed || [], commu } : {}),
      ok: true, user: { displayName: user.displayName, memberNo: user.memberNo }, linked: Boolean(own), verified: Boolean(ref), ref: own?.ref || '', seven: tally(made, await clipCount(sql, mine)), views, school, team,
      reviews: reviews.map(r => ({ id: String(r.id).slice(0, 8), state: r.state, revision: Number(r.revision) || 1, note: r.note || '', link: r.link || '', at: new Date(r.updated_at).toISOString(), job: r.job || '', kind: r.kind || '', posts: Array.isArray(r.posts) ? r.posts : [] })),
    };
  }

  const actions = {
    ...clipActions({ fetchImpl, read }),

    async 'team-new'(sql, user, body) {
      const name = text(body.name, 40);
      if (!name) throw new Problem(400, 'BAD_NAME');
      if (await memberOf(sql, user.id)) throw new Problem(409, 'IN_TEAM');
      const id = newId();
      const made = await sql.query(`WITH m AS (INSERT INTO mc_xvisor_team_members(user_id,id,team_id) VALUES($1,$2,$3) ON CONFLICT(user_id) DO NOTHING RETURNING team_id)
        INSERT INTO mc_xvisor_teams(id,name,code,owner_id) SELECT team_id,$4,$5,$1 FROM m RETURNING id`, [user.id, newId(), id, name, newCode()]);
      if (!made.length) throw new Problem(409, 'IN_TEAM');
    },
    async 'team-look'(sql, user, body) {
      const t = (await sql.query(`SELECT t.name,a.display_name owner,(SELECT count(*) FROM mc_xvisor_team_members WHERE team_id=t.id)::int size FROM mc_xvisor_teams t LEFT JOIN mc_accounts a ON a.id=t.owner_id WHERE t.code=$1`, [cleanCode(body.code)]))[0];
      if (!t) throw new Problem(404, 'BAD_CODE');
      return { ok: true, look: { name: t.name, owner: nameFor(t.owner), size: Number(t.size) } };
    },
    async 'team-join'(sql, user, body) {
      if (await memberOf(sql, user.id)) throw new Problem(409, 'IN_TEAM');
      const t = (await sql.query('SELECT t.id,(SELECT count(*) FROM mc_xvisor_team_members WHERE team_id=t.id)::int size FROM mc_xvisor_teams t WHERE t.code=$1', [cleanCode(body.code)]))[0];
      if (!t) throw new Problem(404, 'BAD_CODE');
      if (Number(t.size) >= TEAM_MAX) throw new Problem(409, 'TEAM_FULL');
      await sql.query('INSERT INTO mc_xvisor_team_members(user_id,id,team_id) VALUES($1,$2,$3) ON CONFLICT(user_id) DO NOTHING', [user.id, newId(), t.id]);
    },
    async 'team-leave'(sql, user, body, ref, me) { await leaveTeam(sql, user.id); if (me) await leaveRounds(sql, user.id, me.team_id); },
    async 'team-code'(sql, user) {
      if (!(await sql.query('UPDATE mc_xvisor_teams SET code=$2 WHERE owner_id=$1 RETURNING id', [user.id, newCode()])).length) throw new Problem(403, 'OWNER_ONLY');
    },
    async 'team-remove'(sql, user, body, ref, me) {
      if (!me || me.owner_id !== user.id) throw new Problem(403, 'OWNER_ONLY');
      const gone = (await sql.query('SELECT user_id FROM mc_xvisor_team_members WHERE id=$1 AND team_id=$2 AND user_id<>$3', [String(body.id || ''), me.team_id, user.id]))[0];
      if (!gone) throw new Problem(404, 'NOT_FOUND');
      await leaveTeam(sql, gone.user_id); await leaveRounds(sql, gone.user_id, me.team_id);
      await sql.query('UPDATE mc_xvisor_teams SET code=$2 WHERE id=$1', [me.team_id, newCode()]); // the old invite would let them straight back in
    },

    // one clip a day, together: the owner opens a round, everyone walks in on their own
    async 'round-new'(sql, user, body, ref, me) {
      if (!me || me.owner_id !== user.id) throw new Problem(403, 'OWNER_ONLY');
      if (!ROUND_DAYS.includes(body.days)) throw new Problem(400, 'BAD_DAYS');
      if (await running(sql, me)) throw new Problem(409, 'ROUND_ON');
      const today = bangkokDay(Date.now()), id = newId();
      await sql.query("UPDATE mc_xvisor_rounds SET ended_at=((start_day + days)::timestamp AT TIME ZONE 'Asia/Bangkok') - interval '1 second' WHERE team_id=$1 AND ended_at IS NULL", [me.team_id]); // its days were over
      const made = await sql.query('INSERT INTO mc_xvisor_rounds(id,team_id,days,open,start_day) VALUES($1,$2,$3,$4,$5::date) ON CONFLICT DO NOTHING RETURNING id', [id, me.team_id, body.days, body.open === true, today]);
      if (!made.length) throw new Problem(409, 'ROUND_ON');
      await joinRound(sql, user, id, body);
    },
    async 'round-end'(sql, user, body, ref, me) {
      if (!me || me.owner_id !== user.id) throw new Problem(403, 'OWNER_ONLY');
      await sql.query('UPDATE mc_xvisor_rounds SET ended_at=now() WHERE team_id=$1 AND ended_at IS NULL', [me.team_id]);
    },
    async 'round-join'(sql, user, body, ref, me) {
      const on = me && await running(sql, me);
      if (!on) throw new Problem(404, 'NO_ROUND');
      if (body.open !== (on.open === true)) throw new Problem(409, 'ROUND_CHANGED'); // they agreed to something else than what is running now
      await joinRound(sql, user, on.id, body);
    },
    async 'round-out'(sql, user, body, ref, me) {
      if (!me) throw new Problem(403, 'NO_TEAM');
      await sql.query('DELETE FROM mc_xvisor_round_members WHERE user_id=$1 AND round_id IN (SELECT id FROM mc_xvisor_rounds WHERE team_id=$2)', [user.id, me.team_id]);
    },
    async cheer(sql, user, body, ref, me) {
      const id = String(body.id || '');
      if (!await canCheer(sql, me?.team_id, user.id, id)) throw new Problem(404, 'NOT_FOUND');
      if (body.on === false) await sql.query('DELETE FROM mc_xvisor_cheers WHERE post_key=$1 AND user_id=$2', [id, user.id]);
      else await sql.query('INSERT INTO mc_xvisor_cheers(post_key,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, user.id]);
    },

    async 'work-new'(sql, user, body, ref, me) {
      const said = text(body.text, 300), url = body.url ? link(body.url) : '';
      if (!me) throw new Problem(403, 'NO_TEAM');
      if (!said) throw new Problem(400, 'BAD_TEXT');
      if (body.url && !url) throw new Problem(400, 'BAD_URL');
      const to = body.to ? (await sql.query('SELECT id FROM mc_xvisor_team_members WHERE id=$1 AND team_id=$2', [String(body.to), me.team_id]))[0]?.id : '';
      if (body.to && !to) throw new Problem(404, 'NOT_FOUND');
      const made = await sql.query(`INSERT INTO mc_xvisor_team_work(id,team_id,user_id,to_id,text,url) SELECT $1,$2,$3,$4,$5,$6
        WHERE (SELECT count(*) FROM mc_xvisor_team_work WHERE team_id=$2 AND NOT done) < ${WORK_MAX} RETURNING id`, [newId(), me.team_id, user.id, to, said, url]);
      if (!made.length) throw new Problem(409, 'TOO_MUCH_WORK');
    },
    async 'work-reply'(sql, user, body, ref, me) {
      const said = text(body.text, 500);
      if (!me) throw new Problem(403, 'NO_TEAM');
      if (!said) throw new Problem(400, 'BAD_TEXT');
      const made = await sql.query(`INSERT INTO mc_xvisor_team_replies(id,work_id,user_id,text) SELECT $1,w.id,$3,$4 FROM mc_xvisor_team_work w
        WHERE w.id=$2 AND w.team_id=$5 AND (SELECT count(*) FROM mc_xvisor_team_replies WHERE work_id=w.id) < ${REPLY_MAX} RETURNING work_id`, [newId(), String(body.id || ''), user.id, said, me.team_id]);
      if (!made.length) throw new Problem(404, 'NOT_FOUND');
      await sql.query('UPDATE mc_xvisor_team_work SET updated_at=now() WHERE id=$1', [made[0].work_id]);
    },
    async 'work-done'(sql, user, body, ref, me) {
      if (!me) throw new Problem(403, 'NO_TEAM');
      if (!(await sql.query('UPDATE mc_xvisor_team_work SET done=$3,updated_at=now() WHERE id=$1 AND team_id=$2 RETURNING id', [String(body.id || ''), me.team_id, body.done === true])).length) throw new Problem(404, 'NOT_FOUND');
    },
    async 'work-delete'(sql, user, body, ref, me) {
      if (!me) throw new Problem(403, 'NO_TEAM');
      const gone = await sql.query('DELETE FROM mc_xvisor_team_work WHERE id=$1 AND team_id=$2 AND (user_id=$3 OR $4) RETURNING id', [String(body.id || ''), me.team_id, user.id, me.owner_id === user.id]);
      if (!gone.length) throw new Problem(404, 'NOT_FOUND');
      await sql.query('DELETE FROM mc_xvisor_team_replies WHERE work_id=$1', [gone[0].id]);
    },
  };

  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };
    if (req.method !== 'GET' && req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    let body = {};
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return reply(403, { ok: false, error: 'BAD_ORIGIN' });
      body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      if (!Object.hasOwn(actions, body.action) || JSON.stringify(body).length > 4000) return reply(400, { ok: false, error: 'INVALID_DATA' });
    }
    try {
      const sql = connect(), user = await userOf(req, sql);
      if (!user) return req.method === 'GET' ? reply(200, { ok: true, user: null }) : reply(401, { ok: false, error: 'LOGIN_REQUIRED' });
      await prepare(sql);
      if (req.method === 'POST') {
        const ok = await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at) VALUES($1,1,now()+interval '2 hours')
          ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1 WHERE mc_share_stat_limits.hits<$2 RETURNING hits`, [hash(`hub-limit|${new Date().toISOString().slice(0, 13)}|${user.id}`), HOURLY_LIMIT]);
        if (!ok.length) return reply(429, { ok: false, error: 'TOO_MANY' });
        const own = (await sql.query('SELECT ref,verified FROM mc_xvisor_links WHERE user_id=$1', [user.id]))[0];
        const said = await actions[body.action](sql, user, body, refOf(user.id, own), /^(?:work-|round-|cheer$|team-(?:remove|leave)$)/.test(body.action) ? await memberOf(sql, user.id) : null, own);
        if (said) return reply(200, said);
      }
      const room = (req.method === 'POST' ? body.room : new URL(req.url, 'https://x').searchParams.get('room')) === 'team' ? 'team' : '';
      return reply(200, await desk(sql, user, room));
    } catch (error) {
      if (error instanceof Problem) return reply(error.status, { ok: false, error: error.code });
      console.error(JSON.stringify({ route: 'xvisor-hub', event: 'error', code: error?.code || 'UNAVAILABLE' }));
      return reply(503, { ok: false, error: 'UNAVAILABLE' });
    }
  };
}
export default createHandler();
