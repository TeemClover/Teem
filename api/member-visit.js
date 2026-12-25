/* POST /api/member-visit {path} · middleware.js calls this after a signed-in member opens a page (api/_lib/member-visits.js).
   It can only add to the caller's own record, so the session cookie is all it needs. */
import { cookieValue, currentUser, database, sha256 } from './_lib/core.js';
import { dropOldVisits, ensureVisits, saveVisit, toldAboutVisits, visitPath } from './_lib/member-visits.js';

export function createHandler({ connect = database, userOf = currentUser, ensure = ensureVisits, chance = Math.random, env = process.env } = {}) {
  let ready;
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const reply = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    // the middleware sends no Origin; a page, ours or not, always does
    if (req.headers.origin) return reply(403, { ok: false, error: 'BAD_ORIGIN' });
    const path = visitPath(typeof req.body?.path === 'string' ? req.body.path : '');
    if (!path) return reply(400, { ok: false, error: 'INVALID_DATA' });
    try {
      const sql = connect(), user = await userOf(req, sql);
      const hash = await sha256(cookieValue(req, 'mc_session') || '');
      if (!user || !await toldAboutVisits(sql, hash, env.MEMBER_VISITS_FROM)) return reply(202, { ok: true, ignored: true });
      await (ready ||= ensure(sql).catch(e => { ready = null; throw e; }));
      await saveVisit(sql, user.id, path);
      if (chance() < 0.005) await dropOldVisits(sql);
      return reply(202, { ok: true });
    } catch (error) {
      console.error(JSON.stringify({ route: 'member-visit', event: 'error', code: error?.code || 'UNAVAILABLE' }));
      return reply(503, { ok: false, error: 'UNAVAILABLE' });
    }
  };
}
export default createHandler();
