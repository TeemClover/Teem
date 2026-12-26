import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { COUNTS, ensureHub, keysFor, nameFor, saveViews } from './xvisor-hub.js';

// Receipts grant access to one job only. Never use a public referral code as authentication.
export const digest = s => createHash('sha256').update(s).digest('hex');
const validKey = k => typeof k === 'string' && /^[a-f0-9]{64}$/.test(k);
export function seal(key, ...values) {
  if (!key) throw new Error('unconfigured');
  return createHmac('sha256',key).update(JSON.stringify(['lucky-review-v1',...values])).digest('hex');
}
export function matches(a,b) {
  return validKey(a) && validKey(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
export const transitions = {
  received:['checking','changes','approved','closed'], checking:['changes','approved','closed'],
  changes:['closed'], approved:['published','changes','closed'], published:[], closed:[]
};
export function validLink(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && value.length<=500; }
  catch { return false; }
}
const initialized = new WeakMap();
export async function initReviews(sql) {
  if (!initialized.has(sql)) initialized.set(sql,sql.query(`CREATE TABLE IF NOT EXISTS mc_lucky_reviews (
    id text PRIMARY KEY, owner_id text, ref text NOT NULL, payload jsonb NOT NULL,
    state text NOT NULL DEFAULT 'received', revision integer NOT NULL DEFAULT 1, version integer NOT NULL DEFAULT 1,
    note text NOT NULL DEFAULT '', link text NOT NULL DEFAULT '', reviewer text NOT NULL DEFAULT '',
    history jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`));
  try { await initialized.get(sql); } catch (e) { initialized.delete(sql); throw e; }
}
const fields = 'id,state,revision,version,note,link,updated_at';
export async function myReviews(sql, owner, keys) {
  const ids = (Array.isArray(keys)?keys:[]).slice(0,30).filter(validKey).map(digest);
  if (!owner && !ids.length) return [];
  await initReviews(sql);
  return sql.query(`SELECT ${fields},payload->'marks' AS marks FROM mc_lucky_reviews WHERE (owner_id=$1 OR id=ANY($2::text[])) AND COALESCE(payload->>'kind','')<>'clip' ORDER BY updated_at DESC LIMIT 40`,[owner,ids]);
}
export function validateReview(key,raw,ref,posts,consent) {
  const {receipt,files=[],job='',rights,previous=0}=raw;
  if(!validKey(receipt)||!Number.isSafeInteger(previous)||previous<0||!Array.isArray(files)||files.length>30||
     typeof job!=='string'||job.length>120||(!posts.length&&!files.length)||!posts.every(validLink))return null;
  if (consent && rights!==true) return null;
  if(files.length && (!consent || !job))return null;
  const seen=new Set();
  for(const f of files) {
    if(!f||typeof f.name!=='string'||f.name.length>150||!f.name||!Number.isSafeInteger(f.size)||f.size<1||seen.has(f.name)||
      !matches(f.proof, seal(key,'file',ref,job,f.name,f.size)))return null;
    seen.add(f.name);
  }
  const notes=raw.marks??[];
  if(!Array.isArray(notes)||notes.length>6)return null;
  const marks=[];
  for(const m of notes){
    if(!m||!Number.isInteger(m.file)||m.file<0||m.file>=files.length||
      !Number.isInteger(m.sec)||m.sec<0||m.sec>86400||typeof m.text!=='string'||!m.text.trim()||
      m.text.length>100||/[\x00-\x1f]/.test(m.text))return null;
    marks.push({file:m.file,sec:m.sec,text:m.text.trim()});
  }
  return {id:digest(receipt),previous,ref,payload:{job,posts,consent,rights:consent&&rights===true,...(marks.length?{marks}:{}),
    files:files.map(({name,size})=>({name,size}))}};
}
export async function receive(sql,owner,review) {
  await initReviews(sql);
  const {id,ref,previous,payload}=review;
  const body=JSON.stringify(payload);
  const rows=previous ? await sql.query(`UPDATE mc_lucky_reviews SET
    history=history||jsonb_build_object('state',state,'at',updated_at,'by',reviewer,'note',note,'revision',revision,'payload',payload),
    revision=revision+1,version=version+1,updated_at=now(),payload=$3::jsonb,state='received',note='',link='',reviewer=''
    WHERE id=$1 AND ref=$2 AND version=$4 AND state='changes' RETURNING ${fields}`,[id,ref,body,previous])
   : await sql.query(`INSERT INTO mc_lucky_reviews(id,ref,payload,owner_id) VALUES($1,$2,$3::jsonb,$4)
      ON CONFLICT(id) DO NOTHING RETURNING ${fields}`,[id,ref,body,owner]);
  if(rows[0]) return rows[0];
  // A lost response must never open a second review.
  return (await sql.query(`SELECT ${fields} FROM mc_lucky_reviews WHERE id=$1 AND ref=$2 AND payload=$3::jsonb AND version >= $4`,[id,ref,body,previous+1]))[0];
}
/* A pasted link goes into the same queue as a sent review: the team sees whose clip it is and its views, then says if it counts toward the 7.
   Links that came in before this existed get one ticket together. Links already inside a sent review keep that ticket. */
export async function filePosts(sql,{ref,owner=null,name=''}) {
  const rows=await sql.query("SELECT key,url,title FROM mc_xvisor_posts WHERE ref=$1 AND own='' AND review='' ORDER BY reported_at NULLS LAST,key LIMIT 30",[ref]);
  if(!rows.length)return 0;
  const sent=new Map(),open=(await sql.query("SELECT id,state,payload->'posts' AS posts FROM mc_lucky_reviews WHERE ref=$1 AND state<>'closed' ORDER BY created_at DESC LIMIT 200",[ref])).filter(r=>Array.isArray(r.posts));
  const known=await keysFor(sql,open.flatMap(r=>r.posts));
  for(const r of open)for(const url of r.posts){const k=known.get(url);if(k&&!sent.has(k))sent.set(k,r);}
  const fresh=[];
  for(const p of rows){
    const r=sent.get(p.key);
    if(!r){fresh.push(p);continue;}
    await sql.query('UPDATE mc_xvisor_posts SET review=$2,own=$3 WHERE key=$1',[p.key,r.id,['approved','published'].includes(r.state)?'yes':'']);
  }
  if(!fresh.length)return 0;
  const id=digest('posts|'+ref+'|'+fresh.map(p=>p.key).join('|'));
  const job=(fresh.length>1?`ลิงก์ที่แจ้งไว้ ${fresh.length} คลิป`:fresh[0].title||'คลิปที่แปะลิงก์').slice(0,120);
  // taken out and pasted again: the closed ticket opens once more
  await sql.query(`INSERT INTO mc_lucky_reviews(id,ref,payload,owner_id) VALUES($1,$2,$3::jsonb,$4)
    ON CONFLICT(id) DO UPDATE SET state='received',note='',version=mc_lucky_reviews.version+1,updated_at=now() WHERE mc_lucky_reviews.state='closed'`,
    [id,ref,JSON.stringify({job,posts:fresh.map(p=>p.url),consent:false,rights:false,files:[],kind:'clip',by:name?nameFor(name):''}),owner]);
  await sql.query('UPDATE mc_xvisor_posts SET review=$2 WHERE key=ANY($1::text[])',[fresh.map(p=>p.key),id]);
  return fresh.length;
}
// links that came in through the team's Sheet get their ticket too, without waiting for the person to open the page.
// U- links (no confirmed code) are filed only when the person sends them: before that the team was promised to see just how many there are
export async function fileAll(sql,limit=40) {
  for(const {ref} of await sql.query("SELECT DISTINCT ref FROM mc_xvisor_posts WHERE own='' AND review='' AND ref NOT LIKE 'U-%' LIMIT $1",[limit]))await filePosts(sql,{ref});
}
const urlsOf=job=>Array.isArray(job.payload?.posts)?job.payload.posts:[];
// two links of one clip are one row, so they are asked about once. A pasted-link ticket answers only for the clips filed under it
const isPasted=job=>job.payload?.kind==='clip';
async function keysOf(sql,job) {
  const keys=[...new Set((await keysFor(sql,urlsOf(job))).values())].filter(Boolean);
  return isPasted(job)&&keys.length?(await sql.query('SELECT key FROM mc_xvisor_posts WHERE key=ANY($1::text[]) AND review=$2',[keys,job.id])).map(p=>p.key):keys;
}
async function withLinks(sql,jobs) {
  const known=await keysFor(sql,jobs.flatMap(urlsOf)),keys=[...new Set(known.values())].filter(Boolean);
  const rows=keys.length?await sql.query(`SELECT p.key,p.ref,p.url,p.views,p.source,p.author,p.views_at,p.own,p.review,${COUNTS} AS counts,
    (p.author<>'' AND EXISTS(SELECT 1 FROM mc_xvisor_posts q WHERE q.platform=p.platform AND q.author=p.author AND q.ref<>p.ref)) AS shared
    FROM mc_xvisor_posts p WHERE p.key=ANY($1::text[])`,[keys]):[];
  const by=new Map(rows.map(r=>[r.key,r]));
  return jobs.map(job=>({...job,ref:String(job.ref).startsWith('U-')?'':job.ref,links:urlsOf(job).filter((url,i,all)=>all.findIndex(o=>known.get(o)===known.get(url))===i).flatMap(url=>{
    const p=by.get(known.get(url));
    return p&&p.ref===job.ref&&(!isPasted(job)||p.review===job.id)?[{url,views:p.views===null?null:Number(p.views),source:p.source,author:p.author,viewsAt:p.views_at?new Date(p.views_at).toISOString():'',own:p.own,counts:p.counts===true,shared:p.shared===true}]:[];
  })}));
}
export async function reviewDesk(sql,raw) {
  await initReviews(sql);await ensureHub(sql);
  const {action,id,state,version,reviewer}=raw;
  if(action==='list') {
    const page=Number.isSafeInteger(raw.page)&&raw.page>0?Math.min(raw.page,10000):0;
    // Summarize the whole queue, independently of the current filter and page.
    const filter=raw.filter||'all';
    const search=raw.search==null?'':raw.search;
    if(typeof search!=='string'||search.length>80||typeof filter!=='string')return {ok:false,error:'INVALID'};
    if(filter!=='all'&&filter!=='waiting'&&!Object.hasOwn(transitions,filter))return {ok:false,error:'INVALID'};
    const [jobs,groups]=await Promise.all([
      sql.query(`SELECT ${fields},ref,payload,reviewer,created_at FROM mc_lucky_reviews
        WHERE ($2::text='all' OR state=$2 OR ($2='waiting' AND state IN ('received','checking') AND updated_at <= now()-interval '48 hours'))
        AND ($3::text='' OR strpos(lower(ref),lower($3))>0 OR strpos(lower(payload->>'job'),lower($3))>0
          OR strpos(lower(payload->>'by'),lower($3))>0 OR strpos(left(id,8),lower($3))=1)
        ORDER BY CASE WHEN state IN ('received','checking') THEN 0 WHEN state IN ('published','closed') THEN 2 ELSE 1 END,
        CASE WHEN state IN ('received','checking') THEN updated_at END ASC,updated_at DESC,id LIMIT 41 OFFSET $1`,[page*40,filter,search.trim().replace(/^#/,'')]),
      sql.query(`SELECT state,count(*)::int AS total,
        count(*) FILTER (WHERE updated_at <= now()-interval '48 hours')::int AS waiting
        FROM mc_lucky_reviews GROUP BY state`),
    ]);
    const counts=Object.fromEntries(Object.keys(transitions).map(k=>[k,0]));
    let waiting=0;
    for(const group of groups){
      if(Object.hasOwn(counts,group.state))counts[group.state]=Number(group.total);
      if(['received','checking'].includes(group.state))waiting+=Number(group.waiting);
    }
    return {ok:true,jobs:await withLinks(sql,jobs.slice(0,40)),more:jobs.length>40,counts,waiting};
  }
  const note=String(raw.note||'').trim(),link=String(raw.link||'').trim();
  const who=typeof reviewer==='string'&&reviewer&&reviewer.length<=60;
  // the clip is the person's own (it counts toward the 7) or it is not; url = only that link of the ticket
  if(action==='own') {
    const only=raw.url?(await keysFor(sql,[raw.url])).get(raw.url):'';
    if(!validKey(id)||!Number.isSafeInteger(version)||!who||!['yes','no'].includes(raw.own)||note.length>500||(raw.url&&!only))return {ok:false,error:'INVALID'};
    const row=(await sql.query(`UPDATE mc_lucky_reviews SET version=version+1,updated_at=now(),reviewer=$2,
      history=history||jsonb_build_object('state','own-'||$3::text,'at',updated_at,'by',$2::text,'note',$4::text,'revision',revision)
      WHERE id=$1 AND version=$5 RETURNING id,ref,payload`,[id,reviewer,raw.own,only||note,version]))[0];
    if(!row)return {ok:false,error:'STALE_OR_RIGHTS'};
    const keys=await keysOf(sql,row),mine=only?keys.filter(k=>k===only):keys;
    await sql.query('UPDATE mc_xvisor_posts SET own=$3 WHERE ref=$1 AND key=ANY($2::text[])',[row.ref,mine,raw.own]);
    // the same channel inside this ticket needs no second answer
    if(raw.own==='yes')await sql.query(`UPDATE mc_xvisor_posts p SET own='yes' WHERE p.ref=$1 AND p.key=ANY($3::text[]) AND p.own='' AND p.author<>''
      AND EXISTS(SELECT 1 FROM mc_xvisor_posts q WHERE q.ref=$1 AND q.key=ANY($2::text[]) AND q.platform=p.platform AND q.author=p.author)`,[row.ref,mine,keys]);
    const reply=async()=>({ok:true,version:version+1,links:(await withLinks(sql,[row]))[0].links});
    const all=await sql.query('SELECT own FROM mc_xvisor_posts WHERE ref=$1 AND key=ANY($2::text[])',[row.ref,keys]);
    const yes=all.filter(p=>p.own==='yes').length;
    if(all.some(p=>p.own===''))return reply();
    // a pasted link is finished with this answer; a sent review keeps its own state
    const said=note||(yes===all.length?'คลิปของพี่ นับเข้า 7 คลิปแล้ว':yes?`นับเข้า 7 คลิป ${yes} จาก ${all.length} ลิงก์ ที่เหลือไม่ได้อยู่ในช่องของพี่`:'คลิปนี้ไม่ได้อยู่ในช่องของพี่ จึงไม่นับ');
    await sql.query("UPDATE mc_lucky_reviews SET state='closed',note=$2 WHERE id=$1 AND payload->>'kind'='clip'",[id,said]);
    return reply();
  }
  // the team opened the post and typed what it says
  if(action==='views') {
    const key=raw.url?(await keysFor(sql,[raw.url])).get(raw.url):'',views=raw.views;
    if(!validKey(id)||!key||!who||!Number.isSafeInteger(views)||views<0||views>2e9)return {ok:false,error:'INVALID'};
    const row=(await sql.query('SELECT id,ref,payload FROM mc_lucky_reviews WHERE id=$1',[id]))[0];
    if(!row||!(await keysOf(sql,row)).includes(key)||!(await sql.query('SELECT 1 FROM mc_xvisor_posts WHERE key=$1 AND ref=$2',[key,row.ref])).length)return {ok:false,error:'INVALID'};
    await saveViews(sql,key,views,'team');
    return {ok:true};
  }
  const from=Object.keys(transitions).filter(k=>transitions[k].includes(state));
  if(action!=='decide'|| !validKey(id)||!from.length||!Number.isSafeInteger(version)||typeof reviewer!=='string'||!reviewer||reviewer.length>60||
    note.length>500||(['changes','closed'].includes(state)&&!note)||(state==='published'?!validLink(link):!!link))return {ok:false,error:'INVALID'};
  const rows=await sql.query(`UPDATE mc_lucky_reviews SET state=$1,reviewer=$2,note=$3,link=$4,version=version+1,updated_at=now(),
    history=history||jsonb_build_object('state',state,'at',updated_at,'by',reviewer,'note',note,'revision',revision)
    WHERE id=$5 AND version=$6 AND state=ANY($7::text[])
    AND ($1 NOT IN ('approved','published') OR payload->>'rights'='true') RETURNING id,ref,payload`,[state,reviewer,note,link,id,version,from]);
  // an approved review is the person's own work: its links count too, unless the team already said otherwise
  const links=rows.length&&state==='approved'?await keysOf(sql,rows[0]):[];
  if(links.length)await sql.query("UPDATE mc_xvisor_posts SET own='yes' WHERE ref=$1 AND key=ANY($2::text[]) AND own=''",[rows[0].ref,links]);
  return rows.length?{ok:true}:{ok:false,error:'STALE_OR_RIGHTS'};
}
