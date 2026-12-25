/* Xcademy · รอบของทีม (หน้า /xvisor/team/): ตั้งเป้า ลงคลิปวันละคลิป เพื่อนเชียร์กัน
   รอบหนึ่งยาว 7 14 หรือ 28 วัน หัวหน้าทีมเป็นคนเริ่ม แต่ละคนกด "ร่วมรอบนี้" เองจึงมีชื่ออยู่ในรอบ
   ไฟของวันติดเมื่อแปะลิงก์คลิปในวันนั้น (เวลาไทย) แปะย้อนหลังไม่ได้ วันละกี่คลิปก็นับหนึ่งไฟ
   เพื่อนเห็นเฉพาะคลิปที่แปะตั้งแต่วันที่เจ้าของร่วมรอบ รอบที่เปิดในคอมมู คนมี myClover ID ทุกคนเห็น รอบปิดเห็นเฉพาะในทีม */
import { bangkokDay, nameFor, ownRef } from './xvisor-hub.js';

export const ROUND_DAYS = [7, 14, 28], GOAL_MAX = 120, FEED_MAX = 40;
export const ROUND_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS mc_xvisor_rounds (
    id TEXT PRIMARY KEY, team_id TEXT NOT NULL, days INTEGER NOT NULL, open BOOLEAN NOT NULL DEFAULT false,
    start_day DATE NOT NULL, ended_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_rounds_team ON mc_xvisor_rounds(team_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_mc_xvisor_rounds_one ON mc_xvisor_rounds(team_id) WHERE ended_at IS NULL',
  `CREATE TABLE IF NOT EXISTS mc_xvisor_round_members (
    round_id TEXT NOT NULL, user_id TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '', joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (round_id, user_id))`,
  'CREATE INDEX IF NOT EXISTS idx_mc_xvisor_round_members_user ON mc_xvisor_round_members(user_id)',
];
export async function ensureRounds(sql) { for (const q of ROUND_SCHEMA) await sql.query(q); }

const DAY = 86400000, int = v => Math.max(0, Math.floor(Number(v) || 0));
const at = day => Date.parse(`${day}T00:00:00Z`);
export const dayAfter = (day, n) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
export const dayNo = (start, day) => Math.round((at(day) - at(start)) / DAY) + 1;

/* one person's lights: 1 = posted that day, 0 = a day that passed, -1 = before joining, null = still to come */
export function lights({ start, days, joined, today, posted }) {
  const have = new Set(posted);
  return Array.from({ length: days }, (_, i) => { const d = dayAfter(start, i); return d > today ? null : d < joined ? -1 : have.has(d) ? 1 : 0; });
}
/* days in a row up to now; today does not break it until the day is over */
export function streak(list) {
  const past = list.filter(x => x !== null); if (past.at(-1) === 0) past.pop();
  let n = 0; while (past.length && past.pop() === 1) n++;
  return n;
}

// a clip belongs to a confirmed referral code or, before that, to the myClover ID itself
const refs = rows => rows.flatMap(m => [ownRef(m.user_id), ...(m.verified && m.ref ? [m.ref] : [])]);
const ownerOf = (rows, ref) => rows.find(m => ownRef(m.user_id) === ref || (m.verified && m.ref === ref));

const MEMBERS = `SELECT r.round_id,r.user_id,r.goal,r.joined_at,m.id,a.display_name,l.ref,l.verified
  FROM mc_xvisor_round_members r JOIN mc_xvisor_rounds d ON d.id=r.round_id JOIN mc_xvisor_team_members m ON m.user_id=r.user_id AND m.team_id=d.team_id
  JOIN mc_accounts a ON a.id=r.user_id LEFT JOIN mc_xvisor_links l ON l.user_id=r.user_id`;

/* rounds with the people in them, their lights, and the clips their owners agreed to show */
async function read(sql, rounds, userId, today) {
  if (!rounds.length) return { rounds: [], feed: [] };
  const people = await sql.query(`${MEMBERS} WHERE r.round_id=ANY($1::text[]) ORDER BY r.joined_at LIMIT 3000`, [rounds.map(r => r.id)]);
  const first = rounds.map(r => String(r.start_day)).sort()[0];
  const posts = people.length ? await sql.query(`SELECT key,ref,url,platform,title,reported_at,views FROM mc_xvisor_posts
    WHERE ref=ANY($1::text[]) AND own<>'no' AND reported_at >= ($2::date - interval '1 day') ORDER BY reported_at DESC LIMIT 5000`, [refs(people), first]) : [];
  const seen = [], byRound = new Map(rounds.map(r => [r.id, []]));
  for (const m of people) byRound.get(m.round_id)?.push(m);
  const out = rounds.map(r => {
    const start = String(r.start_day), end = dayAfter(start, r.days - 1), last = r.ended_at ? [bangkokDay(r.ended_at), end].sort()[0] : end, mates = byRound.get(r.id);
    const now = today < last ? today : last;
    const mine = p => { const m = ownerOf(mates, p.ref), day = bangkokDay(p.reported_at); return m && day >= bangkokDay(m.joined_at) && day >= start && day <= last ? { m, day } : null; };
    const shown = posts.map(p => ({ p, hit: mine(p) })).filter(x => x.hit);
    for (const { p, hit } of shown) seen.push({ key: p.key, url: p.url, platform: p.platform, title: p.title, at: new Date(p.reported_at).toISOString(), views: p.views === null || p.views === undefined ? null : int(p.views), by: nameFor(hit.m.display_name), mine: hit.m.user_id === userId, team: r.team });
    const members = mates.map(m => {
      const row = lights({ start, days: r.days, joined: bangkokDay(m.joined_at), today: now, posted: shown.filter(x => x.hit.m === m).map(x => x.hit.day) });
      return { id: m.id, name: nameFor(m.display_name), you: m.user_id === userId, goal: m.goal, lights: row, done: row.filter(x => x === 1).length, streak: streak(row), today: row[dayNo(start, now) - 1] === 1 };
    });
    return { id: r.id, team: r.team, days: r.days, open: r.open === true, start, end: last, day: Math.min(r.days, Math.max(1, dayNo(start, now))), over: Boolean(r.ended_at) || today > end, members };
  });
  // the same clip can be in one round only, since a person is in one team
  const feed = seen.sort((a, b) => b.at.localeCompare(a.at)).slice(0, FEED_MAX), keys = feed.map(p => p.key);
  const cheers = keys.length ? await sql.query('SELECT post_key,count(*)::int n,bool_or(user_id=$2) mine FROM mc_xvisor_cheers WHERE post_key=ANY($1::text[]) GROUP BY post_key', [keys, userId]) : [];
  const by = new Map(cheers.map(c => [c.post_key, c]));
  return { rounds: out, feed: feed.map(({ key, ...p }) => ({ id: key, ...p, cheers: int(by.get(key)?.n), cheered: by.get(key)?.mine === true })) };
}

const ROUND = `SELECT d.id,d.team_id,d.days,d.open,d.start_day::text start_day,d.ended_at,t.name team FROM mc_xvisor_rounds d JOIN mc_xvisor_teams t ON t.id=d.team_id`;
/* the team's latest round; it stays on the page after its last day, until the next one starts */
export async function teamRound(sql, teamId, userId, now = Date.now()) {
  const row = (await sql.query(`${ROUND} WHERE d.team_id=$1 ORDER BY d.created_at DESC LIMIT 1`, [teamId]))[0];
  if (!row) return { round: null, feed: [] };
  const { rounds, feed } = await read(sql, [row], userId, bangkokDay(now));
  return { round: rounds[0], feed };
}
/* the community: rounds that opened themselves and are running now. Teams stand in order of how full their days are, never by views. */
export async function commuRoom(sql, userId, now = Date.now()) {
  const today = bangkokDay(now);
  const rows = await sql.query(`${ROUND} WHERE d.open AND d.ended_at IS NULL AND d.start_day <= $1::date AND d.start_day + d.days > $1::date ORDER BY d.created_at DESC LIMIT 60`, [today]);
  const { rounds, feed } = await read(sql, rows, userId, today);
  const teams = rounds.filter(r => r.members.length).map(r => {
    const past = r.members.flatMap(m => m.lights.filter(x => x === 0 || x === 1));
    return { team: r.team, days: r.days, day: r.day, people: r.members.length, today: r.members.filter(m => m.today).length, full: past.length ? Math.round(past.filter(Boolean).length / past.length * 100) : 0 };
  }).sort((a, b) => b.full - a.full || b.people - a.people);
  return { teams, feed };
}
/* may this person cheer this clip? It has to be on a page they can open: their own team's round, or an open one */
export async function canCheer(sql, teamId, userId, key, now = Date.now()) {
  const inTeam = teamId ? (await teamRound(sql, teamId, userId, now)).feed : [];
  const p = inTeam.find(x => x.id === key) || (await commuRoom(sql, userId, now)).feed.find(x => x.id === key);
  return Boolean(p && !p.mine);
}
// out of the team = out of its rounds; the last one out takes the rounds along
export async function leaveRounds(sql, userId, teamId) {
  await sql.query('DELETE FROM mc_xvisor_round_members WHERE user_id=$1 AND round_id IN (SELECT id FROM mc_xvisor_rounds WHERE team_id=$2)', [userId, teamId]);
  await sql.query('DELETE FROM mc_xvisor_rounds d WHERE d.team_id=$1 AND NOT EXISTS (SELECT 1 FROM mc_xvisor_team_members m WHERE m.team_id=$1)', [teamId]);
}
