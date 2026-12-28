/* ความเคลื่อนไหวของสมาชิก สำหรับหน้าทีม /xvisor/training/admin/ · รวมจากของที่ระบบเก็บอยู่แล้ว ไม่เก็บอะไรเพิ่ม
   ไม่ส่งอีเมล ไม่ส่งข้อความในทีม · คลิปตรวจที่ Lucky Command Center ใน Office (x.myclover.com/lucky) */
import { nameFor, refOf } from './xvisor-hub.js';
import { LESSONS, lessonOf } from './xvisor-training.js';

const iso = v => (v ? new Date(v).toISOString() : ''), int = v => Math.max(0, Math.floor(Number(v) || 0));
const latest = (...list) => list.map(iso).filter(Boolean).sort().at(-1) || '';

// everyone with a myClover ID, the one seen last on top
export async function memberList(sql) {
  const [people, clips, waiting] = await Promise.all([
    sql.query(`SELECT a.id,a.display_name,a.member_no,a.created_at,l.ref,l.verified,t.name team,
        v.days,v.hits,v.last_at seen_at,w.stars,w.opened,w.last_at learnt_at,s.last_at login_at,
        COALESCE((SELECT string_agg(DISTINCT i.provider,',') FROM mc_auth_identities i WHERE i.user_id=a.id),'') providers
      FROM mc_accounts a LEFT JOIN mc_xvisor_links l ON l.user_id=a.id
      LEFT JOIN mc_xvisor_team_members m ON m.user_id=a.id LEFT JOIN mc_xvisor_teams t ON t.id=m.team_id
      LEFT JOIN (SELECT user_id,count(DISTINCT day)::int days,sum(hits)::int hits,max(last_at) last_at FROM mc_member_visits WHERE day > current_date - 30 GROUP BY user_id) v ON v.user_id=a.id
      LEFT JOIN (SELECT user_id,count(done_at)::int stars,count(*)::int opened,max(last_at) last_at FROM mc_training_watch WHERE lesson=ANY($1) GROUP BY user_id) w ON w.user_id=a.id
      LEFT JOIN (SELECT user_id,max(created_at) last_at FROM mc_sessions GROUP BY user_id) s ON s.user_id=a.id
      ORDER BY GREATEST(a.created_at,v.last_at,w.last_at,s.last_at) DESC LIMIT 5000`, [LESSONS.map(l => l.id)]),
    sql.query(`SELECT ref,count(*) FILTER (WHERE own<>'no')::int clips,count(*) FILTER (WHERE own='yes')::int yes,count(*) FILTER (WHERE own='' AND review<>'')::int waiting,
        COALESCE(sum(views) FILTER (WHERE own<>'no'),0)::bigint views,max(reported_at) last_at FROM mc_xvisor_posts GROUP BY ref`),
    sql.query("SELECT count(*)::int n FROM mc_lucky_reviews WHERE state='received'"),
  ]);
  const byRef = new Map(clips.map(c => [c.ref, c]));
  const members = people.map(p => {
    const c = byRef.get(refOf(p.id, p)) || {};
    return { id: p.id, name: nameFor(p.display_name), memberNo: p.member_no || '', ref: p.verified ? p.ref : '', team: p.team || '', providers: String(p.providers || '').split(',').filter(Boolean),
      joinedAt: iso(p.created_at), lastAt: latest(p.created_at, p.seen_at, p.learnt_at, p.login_at, c.last_at), days: int(p.days), hits: int(p.hits), stars: int(p.stars), opened: int(p.opened),
      clips: int(c.clips), confirmed: int(c.yes), waiting: int(c.waiting), views: int(c.views) };
  }).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return { members, stars: LESSONS.length, waiting: int(waiting[0]?.n) };
}

// one person's story, the newest first. null = no such member
export async function memberStory(sql, id, limit = 80) {
  const who = (await sql.query('SELECT a.id,a.created_at,l.ref,l.verified,l.linked_at FROM mc_accounts a LEFT JOIN mc_xvisor_links l ON l.user_id=a.id WHERE a.id=$1', [id]))[0];
  if (!who) return null;
  const [logins, watch, visits, clips, team] = await Promise.all([
    sql.query('SELECT created_at FROM mc_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [id]),
    sql.query('SELECT lesson,pct,started_at,last_at,done_at FROM mc_training_watch WHERE user_id=$1', [id]),
    sql.query('SELECT day::text AS day,path,hits,last_at FROM mc_member_visits WHERE user_id=$1 AND day > current_date - 30 ORDER BY last_at DESC LIMIT 400', [id]),
    sql.query('SELECT url,platform,own,review,views,reported_at,created_at FROM mc_xvisor_posts WHERE ref=$1 ORDER BY created_at DESC LIMIT 60', [refOf(id, who)]),
    sql.query('SELECT m.joined_at,t.name FROM mc_xvisor_team_members m JOIN mc_xvisor_teams t ON t.id=m.team_id WHERE m.user_id=$1', [id]),
  ]);
  const out = [{ at: iso(who.created_at), kind: 'join' }, ...logins.map(s => ({ at: iso(s.created_at), kind: 'login' }))];
  if (who.verified && who.linked_at) out.push({ at: iso(who.linked_at), kind: 'lucky' });
  for (const t of team) out.push({ at: iso(t.joined_at), kind: 'team', title: t.name });
  for (const w of watch) {
    const lesson = lessonOf(w.lesson); if (!lesson) continue;
    out.push({ at: iso(w.started_at), kind: 'open', title: lesson.title });
    if (w.done_at) out.push({ at: iso(w.done_at), kind: 'star', title: lesson.title });
    else if (int(w.pct)) out.push({ at: iso(w.last_at), kind: 'watch', title: lesson.title, pct: int(w.pct) });
  }
  const days = new Map();
  for (const v of visits) { if (!days.has(v.day)) days.set(v.day, { at: iso(v.last_at), kind: 'visit', pages: [] }); days.get(v.day).pages.push({ path: v.path, hits: int(v.hits) }); }
  out.push(...days.values());
  for (const c of clips) out.push({ at: iso(c.reported_at || c.created_at), kind: 'clip', url: /^https:\/\//.test(c.url) ? c.url : '', platform: c.platform, views: c.views == null ? null : int(c.views), state: c.own || (c.review ? 'waiting' : 'none') });
  return out.filter(e => e.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
