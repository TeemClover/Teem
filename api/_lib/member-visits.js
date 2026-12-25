/* สมาชิก myClover ที่ล็อกอินอยู่เปิดหน้าไหนบ้าง ทั้งเว็บ (นับจาก middleware.js ไม่ต้องใส่สคริปต์ในแต่ละหน้า)
   เก็บแค่ บัญชี · วัน · ชื่อหน้า · จำนวนครั้ง ไม่เก็บสิ่งที่อยู่หลัง ? หรือ # ไม่เก็บ IP และไม่เก็บคนที่ไม่ได้ล็อกอิน
   เริ่มนับเฉพาะคนที่เข้าสู่ระบบหลังวันใน env MEMBER_VISITS_FROM (เช่น 2026-12-26T09:00:00+07:00) = วันที่หน้าล็อกอินเริ่มบอกเรื่องนี้
   ไม่ตั้ง env = ไม่นับใครเลย ใช้เป็นสวิตช์ปิดได้ทันที
   คนที่เปิด Do Not Track หรือ Global Privacy Control ไม่ถูกนับ เก็บไว้ 1 ปี */
export const KEEP_DAYS = 365;
export const VISIT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS mc_member_visits (
    user_id TEXT NOT NULL, day DATE NOT NULL, path TEXT NOT NULL,
    hits INTEGER NOT NULL DEFAULT 1, last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day, path))`,
  'CREATE INDEX IF NOT EXISTS idx_mc_member_visits_day ON mc_member_visits(day)',
];

// other people's projects, job applicants and staff pages are not member activity
const SKIP = /^\/(?:api|_next|_vercel|mediral|candidate|backoffice|members|stat|command)(?:\/|$)|\/(?:admin|control)(?:\/|$)/i;

/* The page's name, at most three folders deep. A folder that looks like a room number or a private code ends the name. */
export function visitPath(pathname) {
  const path = String(pathname || '').replace(/\/index\.html$/i, '/');
  if (!path.startsWith('/') || path.length > 300 || SKIP.test(path)) return '';
  const parts = path.split('/').filter(Boolean);
  if (parts.length && parts.at(-1).includes('.')) { if (!/\.html$/i.test(parts.at(-1))) return ''; parts.pop(); }
  const name = [];
  for (const part of parts.slice(0, 3)) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(part) || /\d{5}/.test(part)) break;
    name.push(part);
  }
  if (parts.length && !name.length) return '';
  return name.length ? `/${name.join('/')}/` : '/';
}

/* Is this request a signed-in person opening a page? Only then does middleware.js report it. */
export function visitOf(request) {
  if (request.method !== 'GET') return null;
  const get = name => request.headers.get(name) || '';
  if (get('sec-fetch-dest') !== 'document' || /prefetch|prerender/i.test(get('sec-purpose') + get('purpose'))) return null;
  if (get('dnt') === '1' || get('sec-gpc') === '1') return null;
  const session = /(?:^|;\s*)mc_session=([^;]+)/.exec(get('cookie'))?.[1];
  const { pathname } = new URL(request.url);
  if (!/(?:\/|\.html)$/i.test(pathname)) return null; // this one is about to be redirected to the page itself
  const path = session && visitPath(pathname);
  return path ? { path, cookie: `mc_session=${session}` } : null;
}

export async function ensureVisits(sql) { for (const q of VISIT_SCHEMA) await sql.query(q); }
export async function saveVisit(sql, userId, path) {
  await sql.query(`INSERT INTO mc_member_visits(user_id,day,path) VALUES($1,(now() AT TIME ZONE 'Asia/Bangkok')::date,$2)
    ON CONFLICT(user_id,day,path) DO UPDATE SET hits=mc_member_visits.hits+1,last_at=now()`, [userId, path]);
}
// did this person sign in after the sign-in page began to say that page visits are kept?
export async function toldAboutVisits(sql, tokenHash, from) {
  const start = new Date(from || NaN);
  if (Number.isNaN(start.getTime())) return false;
  return (await sql.query('SELECT 1 FROM mc_sessions WHERE token_hash=$1 AND created_at>=$2', [tokenHash, start.toISOString()])).length > 0;
}
export const dropOldVisits = sql => sql.query(`DELETE FROM mc_member_visits WHERE day < current_date - ${KEEP_DAYS}`);

// the last 30 days, one row a member, with the pages they open most
export async function visitReport(sql, days = 30) {
  const rows = await sql.query(`SELECT v.user_id,a.display_name,a.member_no,l.ref,v.path,sum(v.hits)::int hits,max(v.last_at) last_at,array_agg(DISTINCT v.day::text) days
    FROM mc_member_visits v JOIN mc_accounts a ON a.id=v.user_id LEFT JOIN mc_xvisor_links l ON l.user_id=v.user_id
    WHERE v.day > current_date - $1::int GROUP BY v.user_id,a.display_name,a.member_no,l.ref,v.path LIMIT 20000`, [days]);
  const people = new Map();
  for (const r of rows) {
    if (!people.has(r.user_id)) people.set(r.user_id, { userId: r.user_id, name: r.display_name || '', memberNo: r.member_no || '', ref: r.ref || '', hits: 0, days: new Set(), lastAt: '', pages: [] });
    const p = people.get(r.user_id), at = new Date(r.last_at).toISOString();
    p.hits += Number(r.hits); (r.days || []).forEach(d => p.days.add(d)); if (at > p.lastAt) p.lastAt = at;
    p.pages.push({ path: r.path, hits: Number(r.hits), lastAt: at });
  }
  return [...people.values()].map(p => ({ ...p, days: p.days.size, pages: p.pages.sort((a, b) => b.hits - a.hits).slice(0, 8) })).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
