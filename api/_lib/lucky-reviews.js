import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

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
  return sql.query(`SELECT ${fields},payload->'marks' AS marks FROM mc_lucky_reviews WHERE owner_id=$1 OR id=ANY($2::text[]) ORDER BY updated_at DESC LIMIT 40`,[owner,ids]);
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
export async function reviewDesk(sql,raw) {
  await initReviews(sql);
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
          OR strpos(left(id,8),lower($3))=1)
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
    return {ok:true,jobs:jobs.slice(0,40),more:jobs.length>40,counts,waiting};
  }
  const note=String(raw.note||'').trim(),link=String(raw.link||'').trim();
  const from=Object.keys(transitions).filter(k=>transitions[k].includes(state));
  if(action!=='decide'|| !validKey(id)||!from.length||!Number.isSafeInteger(version)||typeof reviewer!=='string'||!reviewer||reviewer.length>60||
    note.length>500||(['changes','closed'].includes(state)&&!note)||(state==='published'?!validLink(link):!!link))return {ok:false,error:'INVALID'};
  const rows=await sql.query(`UPDATE mc_lucky_reviews SET state=$1,reviewer=$2,note=$3,link=$4,version=version+1,updated_at=now(),
    history=history||jsonb_build_object('state',state,'at',updated_at,'by',reviewer,'note',note,'revision',revision)
    WHERE id=$5 AND version=$6 AND state=ANY($7::text[])
    AND ($1 NOT IN ('approved','published') OR payload->>'rights'='true') RETURNING id`,[state,reviewer,note,link,id,version,from]);
  return rows.length?{ok:true}:{ok:false,error:'STALE_OR_RIGHTS'};
}
