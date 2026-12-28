/* /api/xvisor-training · โรงเรียน X-VISOR ใน myClover (หน้า /xvisor/training/)
   GET                                  ไม่ล็อกอิน: ชื่อบทกับเวลา · ล็อกอินแล้ว: วิดีโอ บทย่อย และดูไปถึงไหน
   POST {action:'open',lesson}          เปิดบท
   POST {action:'watch',lesson,seen,pos} ช่องที่เล่นผ่านแล้ว (ช่องละ 5 วินาที) ระบบรวมให้และตอบว่าดูจบหรือยัง
   POST {action:'tick',lesson,step,on}   ติ๊กขั้นที่ทำแล้ว ในบทแบบทำตาม ครบทุกขั้นคือเรียนจบ
   GET ?admin=1 + x-admin-key           ทีมดูว่าใครดูถึงไหน ใครดูจบ และสมาชิกเปิดหน้าไหน (รหัสเดียวกับ /xvisor/feedback/admin/ หรือรหัสของทะเบียนสมาชิก /members/)
   GET ?admin=1&who=<id>                ความเคลื่อนไหวของสมาชิกคนนั้น */
import { currentUser, database } from './_lib/core.js';
import { sameOrigin } from './_lib/share-stat.js';
import { configuredAdminKeyMatches, sharedCourseAdminDecision } from './_lib/course-admin-auth.js';
import { ensureVisits, visitReport } from './_lib/member-visits.js';
import { memberList, memberStory } from './_lib/member-activity.js';
import { ensureHub } from './_lib/xvisor-hub.js';
import { initReviews } from './_lib/lucky-reviews.js';
import { addWatch, COURSES, ensureTraining, everyone, LESSONS, lessonOf, lessonState, schoolSummary, tickStep, videoIds, watchRows } from './_lib/xvisor-training.js';
import { LINK_SCHEMA } from './xvisor-me.js';

function isAdmin(req, env) {
  const given = req.headers['x-admin-key'], shared = sharedCourseAdminDecision(given, env);
  // whoever may open the member registry (/members/) already sees more than this page shows
  if (configuredAdminKeyMatches(given, env.MEMBER_ADMIN_PASSWORD || env.STAT_PASSWORD)) return true;
  return shared === null ? configuredAdminKeyMatches(given, env.XTY_ADMIN_PASSWORD) : shared;
}

export function createHandler({ connect = database, userOf = currentUser, env = process.env, now = Date.now } = {}) {
  let ready, teamReady;
  const prepare = sql => (ready ||= (async () => { await ensureTraining(sql); await ensureVisits(sql); for (const q of LINK_SCHEMA) await sql.query(q); })().catch(e => { ready = null; throw e; }));
  const teaser = LESSONS.map(({ id, course, no, title, kind, lead, duration, coach, steps }) => ({ id, course, no, title, kind, lead, duration, coach, steps: steps.length }));

  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };
    if (req.method !== 'GET' && req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    const admin = req.method === 'GET' && /[?&]admin=1(&|$)/.test(String(req.url || ''));
    if (admin && !isAdmin(req, env)) return reply(401, { ok: false, error: 'BAD_KEY' });

    let body = {}, lesson = null;
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return reply(403, { ok: false, error: 'BAD_ORIGIN' });
      body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      lesson = lessonOf(body.lesson);
      if (!lesson || !(body.action === 'open' || body.action === (lesson.doing ? 'tick' : 'watch'))) return reply(400, { ok: false, error: 'INVALID_DATA' });
    }
    try {
      const sql = connect();
      if (admin) {
        await prepare(sql);
        await (teamReady ||= (async () => { await ensureHub(sql); await initReviews(sql); })().catch(e => { teamReady = null; throw e; }));
        const who = new URL(req.url, 'https://x').searchParams.get('who');
        if (who !== null) {
          const story = /^[\w-]{1,80}$/.test(who) ? await memberStory(sql, who) : null;
          return story ? reply(200, { ok: true, story }) : reply(404, { ok: false, error: 'NOT_FOUND' });
        }
        const [people, visits, all] = await Promise.all([everyone(sql), visitReport(sql), memberList(sql)]);
        return reply(200, { ok: true, generatedAt: new Date(now()).toISOString(), ...all, lessons: LESSONS.map(({ id, course, no, title, duration, steps }) => ({ id, course, no, title, duration, steps: steps.map(({ at, step, title: name }) => ({ at, step, title: name })) })), people, visits });
      }
      const user = await userOf(req, sql);
      if (!user) return req.method === 'GET' ? reply(200, { ok: true, user: null, courses: COURSES, lessons: teaser }) : reply(401, { ok: false, error: 'LOGIN_REQUIRED' });
      await prepare(sql);

      if (req.method === 'GET') {
        const rows = await watchRows(sql, user.id), videos = videoIds(env.XVISOR_TRAINING);
        return reply(200, { ok: true, user: { displayName: user.displayName, memberNo: user.memberNo }, summary: schoolSummary(rows), courses: COURSES,
          lessons: LESSONS.map(item => ({ ...item, video: videos[item.id] || '', ...lessonProgress(item, rows) })) });
      }
      if (body.action === 'open') {
        await sql.query(`INSERT INTO mc_training_watch(user_id,lesson) VALUES($1,$2)
          ON CONFLICT(user_id,lesson) DO UPDATE SET opens=mc_training_watch.opens+1,last_at=now()`, [user.id, lesson.id]);
        return reply(200, { ok: true });
      }
      const row = (await watchRows(sql, user.id)).find(r => r.lesson === lesson.id);
      if (!row) return reply(409, { ok: false, error: 'NOT_OPENED' });
      if (lesson.doing && !(Number.isInteger(body.step) && lesson.steps[body.step])) return reply(400, { ok: false, error: 'INVALID_DATA' });
      const next = lesson.doing ? tickStep(lesson, row.seen, body.step, body.on === true) : addWatch(lesson, row.seen, body.seen, (now() - new Date(row.last_at).getTime()) / 1000);
      const pos = Math.min(lesson.duration, Math.max(0, Math.floor(Number(body.pos) || 0)));
      const saved = (await sql.query(`UPDATE mc_training_watch SET seen=$3,pct=$4,pos=$5,last_at=now(),done_at=COALESCE(done_at,CASE WHEN $6 THEN now() END)
        WHERE user_id=$1 AND lesson=$2 RETURNING seen,pct,pos,done_at,last_at`, [user.id, lesson.id, next.seen, next.pct, pos, next.done]))[0];
      return reply(200, { ok: true, justDone: !row.done_at && Boolean(saved.done_at), progress: lessonState(lesson, saved), summary: schoolSummary(await watchRows(sql, user.id)) });
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-training', event: 'error', code: error?.code || 'UNAVAILABLE' }));
      return reply(503, { ok: false, error: 'UNAVAILABLE' });
    }
  };
}
const lessonProgress = (lesson, rows) => ({ progress: lessonState(lesson, rows.find(r => r.lesson === lesson.id)) });
export default createHandler();
