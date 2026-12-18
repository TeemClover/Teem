/* /qr/<code>/ · เก็บสถิติหน้าที่ QR บนสินค้าชี้มา: เปิดกี่ครั้ง กี่เครื่องไม่ซ้ำ และกดไปหน้าไหนต่อ
   เก็บแค่เหตุการณ์ (ชนิด รหัส QR ปุ่ม ชนิดเครื่อง) ไม่เก็บ IP ไม่เก็บข้อมูลส่วนตัว
   รหัสเครื่องถูก hash ก่อนเก็บ ใช้นับเครื่องไม่ซ้ำเท่านั้น · แยกตารางจาก /share เพื่อไม่ให้ตัวเลขปนกัน */
import { createHash } from 'node:crypto';

/* ชนิดเหตุการณ์ (15 ธ.ค. 2569 เพิ่ม watch/reach/stay ตามที่ Teem ขอ "เก็บได้เอาให้หมด"):
   view = เปิดหน้า · click = แตะปุ่ม (target = ปุ่ม) · watch = ดูคลิปถึง (play = เริ่มเล่น, ตัวเลข = % ของคลิป)
   reach = เลื่อนถึงส่วนไหนของหน้า · stay = อยู่ในหน้านานเท่าไรก่อนออก/สลับแอป (target = วินาทีขั้นต่ำของช่วง) */
export const KINDS = ['view', 'click', 'watch', 'reach', 'stay'];
export const CODES = ['1216'];
/* เริ่มนับของแต่ละ QR: ก่อนเวลานี้ทีมทดลองสแกนกันเอง (16 ธ.ค. 2569 แจกของจริง 3 ทุ่ม Teem ให้นับตั้งแต่ 2 ทุ่ม)
   รายงานไม่นับเหตุการณ์ก่อนหน้านี้ แต่แถวเดิมยังอยู่ในตาราง ไม่ได้ลบ */
export const STARTS = { 1216: '2026-12-16T20:00:00+07:00' };
// open = แตะเปิดการ์ด · line = ปุ่มสั่งซื้อ LINE (Digital Card 15 ธ.ค. 2569) · video = ปุ่มคลิปเปิดกล่องของหน้าเดิม ยังรับไว้
export const TARGETS = ['', 'open', 'intro', 'routinex', 'line', 'video', 'instagram', 'tiktok', 'facebook'];
// ปุ่มที่พาออกไปหน้าอื่น (ใช้นับ "กดไปหน้าอื่นต่อ") ไม่รวม open/intro ที่อยู่ในหน้าเดิม
export const OUTBOUND = ['routinex', 'line', 'video', 'instagram', 'tiktok', 'facebook'];
export const WATCH = ['play', '10', '25', '50', '75', '90', '100'];
export const REACH = ['hero', 'video', 'product', 'order', 'social', 'end'];
export const STAY = ['0', '10', '30', '60', '180', '300'];
export const RANGES = [1, 7, 30, 90, 0];

const codes = new Set(CODES);
const ALLOWED = {
  view: new Set(['']),
  click: new Set(TARGETS.filter(Boolean)),
  watch: new Set(WATCH),
  reach: new Set(REACH),
  stay: new Set(STAY),
};
const OUT_SQL = OUTBOUND.map(t => `'${t}'`).join(',');
const schemas = new WeakMap();
const hash = value => createHash('sha256').update(value).digest('hex');

/* ชนิดเครื่อง: ระบบ + แอปที่เปิด (สแกนจากกล้องมักเปิดในเบราว์เซอร์ ส่วนแอปแชตเปิดในตัวแอป) */
export function deviceOf(userAgent) {
  const ua = String(userAgent || '');
  const os = /iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Android/i.test(ua) ? 'android' : /Mobi/i.test(ua) ? 'mobile' : 'desktop';
  const app = /\bLine\//i.test(ua) ? 'line'
    : /FBAN|FBAV|FB_IAB|Messenger/i.test(ua) ? 'facebook'
      : /Instagram/i.test(ua) ? 'instagram'
        : /TikTok|musical_ly|BytedanceWebview/i.test(ua) ? 'tiktok' : '';
  return app ? `${os}-${app}` : os;
}

export function validateEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind = String(raw.kind || '');
  const code = String(raw.code || '');
  const target = String(raw.target || '');
  if (!Object.hasOwn(ALLOWED, kind) || !codes.has(code) || !ALLOWED[kind].has(target)) return null;
  const vid = typeof raw.vid === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(raw.vid) ? raw.vid : '';
  return { kind, code, target, visitor: vid ? hash(`qr-v1|${vid}`).slice(0, 32) : '' };
}

export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (req.headers.origin) return req.headers.origin === `${proto}://${host}`;
  return req.method === 'GET';
}

export async function ensureQrStatSchema(sql) {
  if (!schemas.has(sql)) schemas.set(sql, (async () => {
    await sql.query(`CREATE TABLE IF NOT EXISTS mc_qr_events (
      id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(),
      code TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL DEFAULT '',
      visitor TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT ''
    )`);
    await sql.query('CREATE INDEX IF NOT EXISTS mc_qr_events_code_at ON mc_qr_events(code, at)');
    await sql.query('CREATE TABLE IF NOT EXISTS mc_qr_stat_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL DEFAULT 1, expires_at TIMESTAMPTZ NOT NULL)');
  })().catch(error => { schemas.delete(sql); throw error; }));
  return schemas.get(sql);
}

export function createQrStatStore(sql, starts = STARTS) {
  return {
    async accept(req, event) {
      // ถังกันยิงรัว หมุนทุกชั่วโมง เก็บแค่ hash ของ IP ไว้ 2 ชั่วโมง ไม่อยู่ในตารางสถิติ
      // 1 คนเปิดหน้าส่งราว 15–25 เหตุการณ์ และเน็ตมือถือหลายคนใช้ IP เดียวกัน จึงเผื่อไว้ 1500 ต่อชั่วโมง
      const hour = new Date().toISOString().slice(0, 13);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const limits = await sql.query(`INSERT INTO mc_qr_stat_limits(bucket,hits,expires_at) VALUES($1,1,now()+interval '2 hours')
        ON CONFLICT(bucket) DO UPDATE SET hits=mc_qr_stat_limits.hits+1 WHERE mc_qr_stat_limits.hits<1500 RETURNING hits`,
      [hash(`qr-limit|${hour}|${ip}`)]);
      if (!limits.length) return false;
      await sql.query('INSERT INTO mc_qr_events(code,kind,target,visitor,device) VALUES($1,$2,$3,$4,$5)',
        [event.code, event.kind, event.target, event.visitor, deviceOf(req.headers['user-agent'])]);
      if (Number(limits[0].hits) === 1) {
        await sql.query('DELETE FROM mc_qr_stat_limits WHERE expires_at<now()');
        await sql.query("DELETE FROM mc_qr_events WHERE at<now()-interval '730 days'");
      }
      return true;
    },

    async report(days, code) {
      const since = starts[code] || '2026-01-01T00:00:00+07:00';
      const range = `($1::int=0 OR at >= (date_trunc('day',now() AT TIME ZONE 'Asia/Bangkok') - ($1::int-1)*interval '1 day') AT TIME ZONE 'Asia/Bangkok')`;
      const where = `code=$2 AND at >= $3::timestamptz AND ${range}`;
      const view = "kind='view'";
      const click = `kind='click' AND target IN (${OUT_SQL})`;
      const day = "to_char(at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD')";
      const queries = {
        summary: `SELECT
            count(*) FILTER(WHERE ${view})::int views,
            count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors,
            count(*) FILTER(WHERE ${click})::int clicks,
            count(DISTINCT visitor) FILTER(WHERE ${click} AND visitor<>'')::int clickers,
            to_char(max(at) FILTER(WHERE ${view}) AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD HH24:MI') last_at
          FROM mc_qr_events WHERE ${where}`,
        // เครื่องที่เปิดครั้งแรกในช่วงนี้ (ไม่เคยเปิดก่อนช่วงนี้) = คนใหม่
        fresh: `SELECT count(*)::int fresh FROM (
            SELECT visitor FROM mc_qr_events WHERE code=$2 AND at >= $3::timestamptz AND ${view} AND visitor<>'' GROUP BY visitor
            HAVING ($1::int=0 OR min(at) >= (date_trunc('day',now() AT TIME ZONE 'Asia/Bangkok') - ($1::int-1)*interval '1 day') AT TIME ZONE 'Asia/Bangkok')
          ) f`,
        targets: `SELECT target,count(*)::int clicks,count(DISTINCT visitor) FILTER(WHERE visitor<>'')::int visitors
          FROM mc_qr_events WHERE kind='click' AND ${where} GROUP BY target ORDER BY clicks DESC`,
        devices: `SELECT device,count(*)::int views,count(DISTINCT visitor) FILTER(WHERE visitor<>'')::int visitors
          FROM mc_qr_events WHERE ${view} AND ${where} GROUP BY device ORDER BY visitors DESC, views DESC`,
        daily: `SELECT to_char(at AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD') AS day,
            count(*) FILTER(WHERE ${view})::int views,
            count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors,
            count(*) FILTER(WHERE ${click})::int clicks
          FROM mc_qr_events WHERE ${where} GROUP BY day ORDER BY day DESC LIMIT 400`,
        hourly: `SELECT extract(hour FROM at AT TIME ZONE 'Asia/Bangkok')::int AS hour,
            count(*) FILTER(WHERE ${view})::int views,
            count(DISTINCT visitor) FILTER(WHERE ${view} AND visitor<>'')::int visitors
          FROM mc_qr_events WHERE ${where} GROUP BY hour ORDER BY hour`,
        // ทุกขั้นในหน้า: เปิดจดหมาย ดูคลิปถึงไหน เลื่อนถึงไหน อยู่นานแค่ไหน (เครื่องไม่ซ้ำ + จำนวนครั้ง)
        steps: `SELECT kind,target,count(*)::int events,count(DISTINCT visitor) FILTER(WHERE visitor<>'')::int visitors
          FROM mc_qr_events WHERE ${where} AND kind<>'view' GROUP BY kind,target`,
        // เครื่องเดิมกลับมากี่วัน
        repeat: `SELECT days,count(*)::int visitors FROM (
            SELECT visitor,count(DISTINCT ${day})::int days FROM mc_qr_events
            WHERE ${view} AND ${where} AND visitor<>'' GROUP BY visitor
          ) v GROUP BY days ORDER BY days`,
        // รายเครื่อง (ล่าสุดก่อน 500 เครื่อง): เข้ากี่ครั้ง วันไหน เปิดจดหมายไหม คลิปถึงไหน กดอะไร อยู่นานสุดเท่าไร
        people: `SELECT left(visitor,6) AS id, max(device) AS device,
            count(*) FILTER(WHERE ${view})::int views,
            count(DISTINCT ${day}) FILTER(WHERE ${view})::int days,
            string_agg(DISTINCT ${day},',') FILTER(WHERE ${view}) AS day_list,
            to_char(min(at) AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD HH24:MI') first_at,
            to_char(max(at) AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD HH24:MI') last_at,
            bool_or(kind='click' AND target='open') opened,
            bool_or(kind='watch') played,
            max(CASE WHEN kind='watch' AND target<>'play' THEN target::int END) watched,
            max(CASE WHEN kind='stay' THEN target::int END) stayed,
            string_agg(DISTINCT CASE WHEN kind='reach' THEN target END,',') AS reached,
            string_agg(DISTINCT CASE WHEN ${click} THEN target END,',') AS went
          FROM mc_qr_events WHERE ${where} AND visitor<>'' GROUP BY visitor ORDER BY max(at) DESC LIMIT 500`,
        coverage: `SELECT to_char(min(at) AT TIME ZONE 'Asia/Bangkok','YYYY-MM-DD HH24:MI') first_at FROM mc_qr_events WHERE code=$2 AND at >= $3::timestamptz AND $1::int>=0`,
      };
      const entries = await Promise.all(Object.entries(queries).map(async ([key, query]) => [key, await sql.query(query, [days, code, since])]));
      const r = Object.fromEntries(entries);
      return {
        code, days, since, timezone: 'Asia/Bangkok', generatedAt: new Date().toISOString(),
        summary: { ...r.summary[0], fresh: r.fresh[0]?.fresh || 0, returning: r.repeat.reduce((sum, row) => sum + (row.days > 1 ? row.visitors : 0), 0) },
        targets: r.targets, devices: r.devices, daily: r.daily, hourly: r.hourly, coverage: r.coverage[0],
        steps: r.steps, repeat: r.repeat, people: r.people,
      };
    },
  };
}
