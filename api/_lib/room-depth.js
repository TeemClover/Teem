import { createHash } from 'node:crypto';
import { pages, limit } from '../../share/room-map.js';

const schemas = new WeakMap();
export function validateView(raw) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).some(k=>!['page','visit','depth','trail'].includes(k))) return null;
  const { page,visit,depth,trail } = raw;
  if (typeof page !== 'string' || !Object.hasOwn(pages,page) ||
      typeof visit !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(visit) ||
      !Number.isInteger(depth) || depth < 0 || depth > 100 || !Array.isArray(trail) || trail.length > limit) return null;
  const seen = new Set();
  for (const item of trail) {
    if (typeof item !== 'string' || !/^[a-z0-9_]+:(0|[1-9]\d?|100)$/.test(item)) return null;
    const [code,at] = item.split(':');
    if (+at > depth) return null;
    if (code.startsWith('s_')) {
      if (seen.has(code) || !Object.hasOwn(pages[page].sections,code.slice(2))) return null;
      seen.add(code);
    } else if (!Object.hasOwn(pages[page].actions,code)) return null;
  }
  return {page,visit,depth,trail,clicked:trail.length > seen.size};
}

async function ensureViews(sql) {
  if (!schemas.has(sql)) schemas.set(sql,(async () => {
    await sql.query(`CREATE TABLE IF NOT EXISTS mc_room_views (
      visit UUID PRIMARY KEY, page TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(),
      depth SMALLINT NOT NULL, clicked BOOLEAN NOT NULL, trail TEXT[] NOT NULL)`);
    await sql.query('CREATE INDEX IF NOT EXISTS mc_room_views_at ON mc_room_views(at DESC)');
  })());
  try { await schemas.get(sql); } catch (err) { schemas.delete(sql); throw err; }
}

export function createViewStore(sql) {
  return {
    async accept(req, {page,visit,depth,trail,clicked}) {
      await ensureViews(sql);
      const hour = new Date().toISOString().slice(0,13);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const bucket = createHash('sha256').update('depth|'+hour+'|'+ip).digest('hex');
      const limits = await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at)
        VALUES($1,1,now()+interval '2 hours') ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1
        WHERE mc_share_stat_limits.hits<2400 RETURNING hits`,[bucket]);
      if (!limits.length) return false;
      // Cumulative snapshots can be delivered repeatedly or out of order on navigation.
      await sql.query(`INSERT INTO mc_room_views AS v(visit,page,depth,clicked,trail)
        VALUES($1,$2,$3,$4,$5::text[]) ON CONFLICT(visit) DO UPDATE
        SET depth=greatest(v.depth,excluded.depth), clicked=v.clicked OR excluded.clicked,
          trail=CASE WHEN cardinality(v.trail)<cardinality(excluded.trail) THEN excluded.trail ELSE v.trail END
        WHERE v.page=excluded.page AND (v.depth<excluded.depth OR cardinality(v.trail)<cardinality(excluded.trail))`,
        [visit,page,depth,clicked,trail]);
      if (Number(limits[0].hits) === 1) {
        await sql.query("DELETE FROM mc_room_views WHERE at<now()-interval '90 days'");
        await sql.query('DELETE FROM mc_share_stat_limits WHERE expires_at<now()');
      }
      return true;
    },

    async report(days) {
      await ensureViews(sql);
      const range = `at >= (date_trunc('day',now() AT TIME ZONE 'Asia/Bangkok') - ($1::int-1)*interval '1 day') AT TIME ZONE 'Asia/Bangkok'`;
      const [depths,events,recent] = await Promise.all([
        sql.query(`SELECT page,depth,count(*)::int views,count(*) FILTER (WHERE clicked)::int clicks
          FROM mc_room_views WHERE ${range} GROUP BY page,depth`,[days]),
        sql.query(`SELECT page,split_part(entry,':',1) code,count(*)::int hits,count(DISTINCT visit)::int views
          FROM mc_room_views CROSS JOIN LATERAL unnest(trail) AS items(entry)
          WHERE ${range} GROUP BY page,split_part(entry,':',1)`,[days]),
        sql.query(`SELECT page,to_char(at AT TIME ZONE 'Asia/Bangkok','DD/MM HH24:MI') stamp,depth,trail FROM
          (SELECT page,at,depth,trail,row_number() OVER(PARTITION BY page ORDER BY at DESC) AS rn
           FROM mc_room_views WHERE ${range}) ranked WHERE rn<=20 ORDER BY at DESC`,[days])
      ]);
      return {days,depths,events,recent,generatedAt:new Date().toISOString()};
    }
  };
}
