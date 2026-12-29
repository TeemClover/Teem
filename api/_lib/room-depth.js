import { createHash } from 'node:crypto';
import { goals, kindOf, limit, pages, sources } from '../../share/room-map.js';

const schemas = new WeakMap();
const keys = new Set(['page','visit','depth','secs','from','trail']);
export function validateView(raw) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).some(k=>!keys.has(k))) return null;
  // secs และ from เพิ่ม 29 ธ.ค. 2569 หน้าที่เปิดค้างจากรุ่นก่อนยังไม่ส่งมา จึงว่างได้
  const { page,visit,depth,trail,secs=0,from='' } = raw;
  if (typeof page !== 'string' || !Object.hasOwn(pages,page) ||
      typeof visit !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(visit) ||
      !Number.isInteger(depth) || depth < 0 || depth > 100 || !Number.isInteger(secs) || secs < 0 || secs > 3600 ||
      typeof from !== 'string' || (from && !Object.hasOwn(sources,from)) || !Array.isArray(trail) || trail.length > limit) return null;
  const once = new Set();
  let clicked = false;
  for (const item of trail) {
    if (typeof item !== 'string' || !/^[a-z0-9_]+:(0|[1-9]\d?|100)$/.test(item)) return null;
    const [code,at] = item.split(':');
    if (+at > depth) return null;
    const kind = kindOf(page,code);
    if (!kind) return null;
    if (kind === 'a') clicked = true;
    else if (once.has(code)) return null;
    else once.add(code);
  }
  return {page,visit,depth,secs,from,trail,clicked};
}

async function ensureViews(sql) {
  if (!schemas.has(sql)) schemas.set(sql,(async () => {
    await sql.query(`CREATE TABLE IF NOT EXISTS mc_room_views (
      visit UUID PRIMARY KEY, page TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(),
      depth SMALLINT NOT NULL, clicked BOOLEAN NOT NULL, trail TEXT[] NOT NULL)`);
    await sql.query('CREATE INDEX IF NOT EXISTS mc_room_views_at ON mc_room_views(at DESC)');
    // เวลาอ่านจริงกับช่องทางที่มา แถวเดิมได้ 0 และค่าว่าง รายงานจึงไม่เอาแถวเดิมมาคิดสองเรื่องนี้
    // ถามก่อนว่ามีคอลัมน์หรือยัง จะได้ไม่ล็อกตารางทุกครั้งที่ฟังก์ชันตื่น
    await sql.query(`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM information_schema.columns
      WHERE table_schema=current_schema() AND table_name='mc_room_views' AND column_name='source') THEN
      ALTER TABLE mc_room_views ADD COLUMN IF NOT EXISTS secs SMALLINT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT '';
      END IF; END $$`);
  })());
  try { await schemas.get(sql); } catch (err) { schemas.delete(sql); throw err; }
}

// เวลาเริ่มและเลิกใช้ของแต่ละหน้า มาจากค่าคงที่ใน room-map.js หน้าที่ไม่ได้กำหนดไว้นับทั้งหมด
const edge = key => {
  const times = Object.entries(pages).filter(([,p])=>p[key]).map(([page,p])=>[page,new Date(p[key]).toISOString()]);
  return `coalesce(('${JSON.stringify(Object.fromEntries(times))}'::jsonb->>page)::timestamptz,'-infinity')`;
};

export function createViewStore(sql) {
  return {
    async accept(req, {page,visit,depth,secs,from,trail,clicked}) {
      await ensureViews(sql);
      const hour = new Date().toISOString().slice(0,13);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const bucket = createHash('sha256').update('depth|'+hour+'|'+ip).digest('hex');
      const limits = await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at)
        VALUES($1,1,now()+interval '2 hours') ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1
        WHERE mc_share_stat_limits.hits<2400 RETURNING hits`,[bucket]);
      if (!limits.length) return false;
      // Cumulative snapshots can be delivered repeatedly or out of order on navigation.
      await sql.query(`INSERT INTO mc_room_views AS v(visit,page,depth,clicked,secs,source,trail)
        VALUES($1,$2,$3,$4,$5,$6,$7::text[]) ON CONFLICT(visit) DO UPDATE
        SET depth=greatest(v.depth,excluded.depth), clicked=v.clicked OR excluded.clicked, secs=greatest(v.secs,excluded.secs),
          trail=CASE WHEN cardinality(v.trail)<cardinality(excluded.trail) THEN excluded.trail ELSE v.trail END
        WHERE v.page=excluded.page AND (v.depth<excluded.depth OR v.secs<excluded.secs OR cardinality(v.trail)<cardinality(excluded.trail))`,
        [visit,page,depth,clicked,secs,from,trail]);
      if (Number(limits[0].hits) === 1) {
        await sql.query("DELETE FROM mc_room_views WHERE at<now()-interval '90 days'");
        await sql.query('DELETE FROM mc_share_stat_limits WHERE expires_at<now()');
      }
      return true;
    },

    /** old = ดูหน้ารุ่นก่อน (ก่อน until) ปกติดูเฉพาะหน้ารุ่นนี้ (ตั้งแต่ since) สองรุ่นไม่ปนกัน */
    async report(days, old = false) {
      await ensureViews(sql);
      const since = n => `(date_trunc('day',now() AT TIME ZONE 'Asia/Bangkok') - ($1::int*${n}-1)*interval '1 day') AT TIME ZONE 'Asia/Bangkok'`;
      const range = `at >= ${since(1)} AND ${old ? `at < ${edge('until')}` : `at >= ${edge('since')}`}`;
      const has = n => `EXISTS(SELECT 1 FROM unnest(trail) AS item(entry) WHERE split_part(entry,':',1)=ANY($${n}::text[]))`;
      const [depths,events,recent,totals,origins] = await Promise.all([
        sql.query(`SELECT page,depth,count(*)::int views,count(*) FILTER (WHERE clicked)::int clicks
          FROM mc_room_views WHERE ${range} GROUP BY page,depth`,[days]),
        sql.query(`SELECT page,split_part(entry,':',1) code,count(*)::int hits,count(DISTINCT visit)::int views
          FROM mc_room_views CROSS JOIN LATERAL unnest(trail) AS items(entry)
          WHERE ${range} GROUP BY page,split_part(entry,':',1)`,[days]),
        sql.query(`SELECT page,to_char(at AT TIME ZONE 'Asia/Bangkok','DD/MM HH24:MI') stamp,depth,secs,source,trail FROM
          (SELECT page,at,depth,secs,source,trail,row_number() OVER(PARTITION BY page ORDER BY at DESC) AS rn
           FROM mc_room_views WHERE ${range}) ranked WHERE rn<=20 ORDER BY at DESC`,[days]),
        // now = ช่วงที่เลือก · old = หน้ารุ่นก่อนทั้งหมด · before = ช่วงก่อนหน้าที่ยาวเท่ากัน มีเมื่อเป็นหน้ารุ่นนี้ทั้งช่วง
        sql.query(`SELECT page,part,count(*)::int views,count(*) FILTER (WHERE depth=100)::int bottom,
          count(*) FILTER (WHERE buy)::int buy,count(*) FILTER (WHERE ask)::int ask,count(*) FILTER (WHERE buy OR ask)::int goal,
          (percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) FILTER (WHERE secs>0))::int secs
          FROM (SELECT page,depth,secs,${has(2)} AS buy,${has(3)} AS ask,
            CASE WHEN ${range} THEN 'now' WHEN at < ${edge('until')} THEN 'old'
              WHEN at < ${since(1)} AND at >= ${since(2)} AND ${edge('since')} <= ${since(2)} THEN 'before' END AS part FROM mc_room_views) AS seen
          WHERE part IS NOT NULL GROUP BY page,part`,[days,goals.buy,goals.ask]),
        sql.query(`SELECT page,source,count(*)::int views,count(*) FILTER (WHERE goal)::int goal
          FROM (SELECT page,source,(${has(2)} OR ${has(3)}) AS goal FROM mc_room_views WHERE ${range} AND source<>'') AS seen
          GROUP BY page,source`,[days,goals.buy,goals.ask])
      ]);
      return {days,old,depths,events,recent,totals,origins,generatedAt:new Date().toISOString()};
    }
  };
}
