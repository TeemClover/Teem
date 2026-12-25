/* /api/lucky-feed · data for "Lucky Command Center" in Office (x.myclover.com/lucky)
   Private: only the Office server calls it, with header x-lucky-key = env LUCKY_FEED_KEY (the same key is set in the
   X-Visor Content Apps Script by setupLuckyFeedKey()). Never linked, never cached publicly.
   One answer with everything the command center needs:
   - players, clips, edits, posts, files, stuck events, machines, log   ← Apps Script ?action=dashboard (the X-VISOR Sheet)
   - share link views / clicks / buy per day and per ref               ← mc_share_events (this site's database)
   - GitHub clones and views per day of TeemClover/xvisor              ← GitHub traffic API (needs env GITHUB_TRAFFIC_TOKEN);
     GitHub only keeps 14 days, so every day seen is stored in mc_xvisor_traffic and the full history is returned
   - release download counts                                           ← public GitHub releases API
   - who watched what in the X-VISOR school (/xvisor/training/)         ← mc_training_watch (this site's database)
   - members, teams and view counts of reported posts                  ← mc_xvisor_links, _posts, _teams (this site's database);
     each call also reads up to 16 posts whose number is oldest, so the counts keep moving without a scheduled job
   - the kit version and its release history                           ← /xvisor/pack/history.json */
import { timingSafeEqual } from 'node:crypto';
import { database } from './_lib/core.js';
import { INBOX_URL } from './xvisor-send.js';
import { ensureTraining, everyone, LESSONS } from './_lib/xvisor-training.js';
import { LINK_SCHEMA } from './xvisor-me.js';
import { ensureVisits } from './_lib/member-visits.js';
import { fileAll, initReviews } from './_lib/lucky-reviews.js';
import { ensureHub, hubFeed, refreshViews, savePosts } from './_lib/xvisor-hub.js';

export const REPO = 'TeemClover/xvisor';
const SITE = 'https://www.myclover.com';
const DAYS = 180;

export function keyMatches(given, expected) {
  const a = Buffer.from(String(given || ''), 'utf8'), b = Buffer.from(String(expected || ''), 'utf8');
  return a.length > 0 && b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

const int = v => Math.max(0, Math.floor(Number(v) || 0));

export const TRAFFIC_SCHEMA = `CREATE TABLE IF NOT EXISTS mc_xvisor_traffic (
  day DATE NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('clones','views')),
  count INTEGER NOT NULL DEFAULT 0, uniques INTEGER NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, kind))`;

/* GitHub traffic for the last 14 days → stored per day (a later, bigger number for the same day wins) → whole history */
export async function githubTraffic({ sql, token, fetchImpl }) {
  let status = token ? 'ok' : 'no_token';
  if (sql) await sql.query(TRAFFIC_SCHEMA);
  if (token) {
    try {
      for (const kind of ['clones', 'views']) {
        const r = await fetchImpl(`https://api.github.com/repos/${REPO}/traffic/${kind}?per=day`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'myclover-lucky-feed' },
        });
        if (!r.ok) { status = r.status === 403 || r.status === 404 ? 'no_access' : 'error'; break; }
        const body = await r.json();
        const days = (Array.isArray(body[kind]) ? body[kind] : [])
          .map(d => ({ day: String(d.timestamp || '').slice(0, 10), count: int(d.count), uniques: int(d.uniques) }))
          .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d.day));
        // all 14 days in one statement (one round trip instead of one per day)
        if (sql && days.length) await sql.query(`INSERT INTO mc_xvisor_traffic(day,kind,count,uniques)
            SELECT d::date, $1, c, u FROM unnest($2::text[], $3::int[], $4::int[]) AS t(d, c, u)
            ON CONFLICT(day,kind) DO UPDATE SET count=GREATEST(mc_xvisor_traffic.count,EXCLUDED.count),
              uniques=GREATEST(mc_xvisor_traffic.uniques,EXCLUDED.uniques), updated_at=now()`,
          [kind, days.map(d => d.day), days.map(d => d.count), days.map(d => d.uniques)]);
      }
    } catch (error) { status = 'error'; console.error(JSON.stringify({ route: 'lucky-feed', event: 'github', message: String(error?.message || error).slice(0, 120) })); }
  }
  const rows = sql ? await sql.query(`SELECT to_char(day,'YYYY-MM-DD') date, kind, count, uniques FROM mc_xvisor_traffic ORDER BY day`) : [];
  const pick = kind => rows.filter(r => r.kind === kind).map(r => ({ date: r.date, count: int(r.count), uniques: int(r.uniques) }));
  return { status, clones: pick('clones'), views: pick('views') };
}

export async function releases({ fetchImpl }) {
  const r = await fetchImpl(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'myclover-lucky-feed' } });
  if (!r.ok) throw new Error(`releases ${r.status}`);
  const list = await r.json();
  return (Array.isArray(list) ? list : []).flatMap(rel => (rel.assets || []).filter(a => !/\.sha256$/.test(a.name || ''))
    .map(a => ({ tag: String(rel.tag_name || ''), asset: String(a.name || ''), downloads: int(a.download_count), createdAt: String(rel.created_at || '') })));
}

/* share link activity (same definitions as /share/stat): views = opening /share, clicks = buttons on /share, buy = order clicks */
export async function shareStats(sql) {
  const since = `at >= now() - interval '${DAYS} days'`;
  const view = "kind='view' AND page='share'";
  const [days, byRef, byRefDay, first, rooms] = await Promise.all([
    sql.query(`SELECT to_char(at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') date,
        count(*) FILTER(WHERE ${view})::int views, count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors,
        count(*) FILTER(WHERE kind='click' AND page='share')::int clicks, count(*) FILTER(WHERE kind='click' AND target='buy')::int buy
      FROM mc_share_events WHERE kind<>'room' AND ${since} GROUP BY date ORDER BY date`),
    sql.query(`SELECT ref, count(*) FILTER(WHERE ${view})::int views, count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors,
        count(*) FILTER(WHERE kind='click' AND page='share')::int clicks, count(*) FILTER(WHERE kind='click' AND target='buy')::int buy,
        max(at) last_at
      FROM mc_share_events WHERE ref<>'' AND kind<>'gen' GROUP BY ref ORDER BY views DESC LIMIT 5000`),
    sql.query(`SELECT to_char(at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') date, ref,
        count(*) FILTER(WHERE ${view})::int views, count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors,
        count(*) FILTER(WHERE kind='click' AND page='share')::int clicks, count(*) FILTER(WHERE kind='click' AND target='buy')::int buy
      FROM mc_share_events WHERE ref<>'' AND kind<>'gen' AND ${since} GROUP BY date, ref ORDER BY date LIMIT 50000`),
    sql.query(`SELECT to_char(min(at) AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') first FROM mc_share_events WHERE kind<>'room'`),
    sql.query(`SELECT to_char(at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') date, page, target, count(*)::int hits
      FROM mc_share_events WHERE ${since} AND (kind='room' OR (kind='click' AND target='buy'))
        AND page IN ('routinex','xircle') GROUP BY date,page,target ORDER BY date`),
  ]);
  const num = r => ({ views: int(r.views), visitors: int(r.visitors), clicks: int(r.clicks), buy: int(r.buy) });
  return {
    since: first[0]?.first || '',
    rooms: rooms.map(({ date, page, target, hits }) => ({ date, page, target, hits: int(hits) })),
    days: days.map(r => ({ date: r.date, ...num(r) })),
    byRef: byRef.map(r => ({ ref: String(r.ref), ...num(r), lastAt: r.last_at ? new Date(r.last_at).toISOString() : '' })),
    byRefDay: byRefDay.map(r => ({ date: r.date, ref: String(r.ref), ...num(r) })),
  };
}

const EMPTY_INBOX = { players: [], clips: [], posts: [], files: [], events: [], log: [], machines: [] };

export function createHandler({ env = process.env, connect = database, fetchImpl = globalThis.fetch, read } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    const key = String(env.LUCKY_FEED_KEY || '').trim();
    if (!key) return reply(503, { ok: false, error: 'NOT_CONFIGURED' });
    if (!keyMatches(req.headers['x-lucky-key'], key)) return reply(401, { ok: false, error: 'BAD_KEY' });
    // Office's รีเฟรช button: skip the Sheet's 6-hour cache (Office allows it at most every 10 minutes)
    const fresh = /[?&]fresh=1(&|$)/.test(String(req.url || ''));

    const sources = {};
    const attempt = async (name, fn, fallback) => {
      try { const v = await fn(); sources[name] = sources[name] || 'ok'; return v; }
      catch (error) {
        sources[name] = 'error';
        console.error(JSON.stringify({ route: 'lucky-feed', event: name, message: String(error?.message || error).slice(0, 160) }));
        return fallback;
      }
    };
    let sql = null;
    try { sql = connect(); } catch { sql = null; }

    const began = Date.now();
    const reading = attempt('inbox', async () => {
      const r = await fetchImpl(`${INBOX_URL}?action=dashboard&key=${encodeURIComponent(key)}${fresh ? '&fresh=1' : ''}`, { redirect: 'follow' });
      const d = await r.json();
      if (!d || d.ok !== true) throw new Error(d?.error || 'INBOX_ERROR');
      return d;
    }, EMPTY_INBOX);
    const [inbox, share, github, rels, history, training, counted] = await Promise.all([
      reading,
      attempt('share', async () => { if (!sql) throw new Error('NO_DATABASE'); return shareStats(sql); }, { since: '', days: [], byRef: [], byRefDay: [] }),
      attempt('github', async () => {
        const g = await githubTraffic({ sql, token: String(env.GITHUB_TRAFFIC_TOKEN || '').trim(), fetchImpl });
        sources.github = g.status;
        return g;
      }, { status: 'error', clones: [], views: [] }),
      attempt('releases', () => releases({ fetchImpl }), []),
      attempt('kit', async () => {
        const r = await fetchImpl(`${SITE}/xvisor/pack/history.json`);
        const list = await r.json();
        return (Array.isArray(list) ? list : []).map(h => ({ version: String(h.version || ''), updated: String(h.updated || '') }));
      }, []),
      attempt('training', async () => {
        if (!sql) throw new Error('NO_DATABASE');
        await ensureTraining(sql); for (const q of LINK_SCHEMA) await sql.query(q);
        // a name, a member number and the numbers: the account's own id stays here
        return (await everyone(sql)).map(({ userId, ...person }) => person);
      }, []),
      // the Sheet's posts are saved first, so a post reported today is read today. Office waits 25 s for all of this: reading stops 14 s in.
      attempt('views', async () => {
        if (!sql) throw new Error('NO_DATABASE');
        const { posts } = await reading;
        await ensureHub(sql); await savePosts(sql, posts || []);
        return refreshViews(sql, { limit: 16, budget: Math.max(0, 14000 - (Date.now() - began)), ...(read ? { read } : {}) });
      }, null),
    ]);
    const hub = await attempt('hub', async () => {
      if (!sql) throw new Error('NO_DATABASE');
      await ensureHub(sql); await ensureVisits(sql); await ensureTraining(sql); await initReviews(sql);
      await fileAll(sql).catch(() => null);      // new links go into the review queue; the numbers must still come if this fails
      return hubFeed(sql);
    }, { members: [], posts: [], week: [], reviews: [] });

    return reply(200, {
      ok: true,
      generatedAt: new Date().toISOString(),
      timezone: 'Asia/Bangkok',
      sources,
      kit: { version: history[0]?.version || '', history },
      players: inbox.players || [], clips: inbox.clips || [], posts: inbox.posts || [], files: inbox.files || [],
      events: inbox.events || [], log: inbox.log || [], machines: inbox.machines || [],
      share,
      training: { lessons: LESSONS.map(({ id, no, title, duration }) => ({ id, no, title, duration })), people: training },
      hub: { ...hub, refreshed: counted?.saved || 0 },
      github: { repo: REPO, clones: github.clones, views: github.views, releases: rels, zipDownloads: null },
    });
  };
}

export default createHandler();
