import { database,currentUser } from './_lib/core.js';
import { sameOrigin } from './_lib/share-stat.js';
import { myReviews,reviewDesk } from './_lib/lucky-reviews.js';
import { timingSafeEqual } from 'node:crypto';

export default async function reviews(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))};
  if(req.method!=='POST')return send(405,{ok:false});
  let body;
  try {
    body=typeof req.body==='string'||Buffer.isBuffer(req.body)?JSON.parse(String(req.body)):req.body;
    if(!body||typeof body!=='object'||Buffer.byteLength(JSON.stringify(body))>5000)throw Error();
  } catch {return send(400,{ok:false});}
  try{
    if(body.action==='mine'){
      if(!sameOrigin(req))return send(403,{ok:false});
      const sql=database(),user=await currentUser(req,sql);
      return send(200,{ok:true,jobs:await myReviews(sql,user?.id||null,body.keys)});
    }
    const a=Buffer.from(String(req.headers['x-lucky-key']||'')),b=Buffer.from(process.env.LUCKY_FEED_KEY?.trim()||'');
    if(!a.length||a.length!==b.length||!timingSafeEqual(a,b))return send(403,{ok:false});
    const result=await reviewDesk(database(),body);
    return send(result.ok?200:409,result);
  } catch {return send(503,{ok:false,error:'UNAVAILABLE'});}
}
