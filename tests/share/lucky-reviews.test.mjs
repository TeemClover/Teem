import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {seal,validateReview,myReviews,receive,reviewDesk,digest} from '../../api/_lib/lucky-reviews.js';
import {createHandler} from '../../api/xvisor-send.js';
import {createHandler as upload} from '../../api/xvisor-upload.js';

const key='local-test',receipt='a'.repeat(64),ref='TEST01',job='demo',url='https://example.org/video';
const body={receipt,job,rights:true,files:[{name:'a.mp4',size:12,proof:seal(key,'file',ref,job,'a.mp4',12)}]};
const fake=()=>({query:async()=>[{hits:1}]});
async function call(h,input,extra={},method='POST',path='/api/xvisor-send'){
  const res={setHeader(){},end(t){this.data=JSON.parse(t)}};
  await h({body:input,method,url:path,headers:{origin:'https://www.myclover.com',host:'www.myclover.com',...extra}},res);
  return res.data;
}
test('no successful receipt for missing links or failed consent',async()=>{
  for(const which of ['consent','post']){
    const handler=createHandler({connect:fake,ensure:async()=>{},fetchImpl:async(_,opts)=>({json:async()=>({ok:new URLSearchParams(opts.body).get('action')!==which})})});
    const result=await call(handler,{ref,consent:true,posts:[url]});
    assert.equal(result.ok,false);assert.equal(result.error,which==='post'?'PARTIAL_POSTS':'CONSENT_FAILED');
  }
});
test('receipt is bound to confirmed files, owner ref and rights',()=>{
  assert.ok(validateReview(key,body,ref,[],true));
  assert.equal(validateReview(key,body,'OTHER',[],true),null);
  assert.equal(validateReview(key,{...body,rights:false},ref,[],true),null);
  assert.equal(validateReview(key,{...body,files:[...body.files,...body.files]},ref,[],true),null);
  assert.equal(validateReview(key,body,ref,[],false),null);
});
test('Drive completion proof requires final bytes and the exact job',async()=>{
  const session='https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test';
  let status=308;
  const h=upload({key,fetchImpl:async()=>({status,json:async()=>({ok:true,upload:session}),headers:{get:()=>''}})});
  const start=await call(h,{ref,job,name:'a.mp4',size:12,tracked:true},{},'POST','/?op=start');
  assert.ok(start.ticket);assert.equal(start.proof,undefined);
  const headers={'x-ref':ref,'x-job':job,'x-name':'a.mp4','x-ticket':start.ticket,'x-total':'12','x-session':session,'x-start':'0'};
  const put=()=>call(h,Buffer.alloc(12),headers,'PUT','/?op=chunk');
  assert.equal((await put()).proof,undefined);
  status=201;assert.equal((await put()).proof,body.files[0].proof);
  headers['x-job']='other';assert.equal((await put()).ok,false);
});
test('only the receipt digest reaches queries, optimistic locking rejects stale decisions',async()=>{
  const calls=[];
  const sql={query:async(q,args=[])=>{calls.push([q,args]);return [];}};
  await myReviews(sql,null,[receipt]);assert.deepEqual(calls.at(-1)[1],[null,[digest(receipt)]]);
  await receive(sql,null,validateReview(key,body,ref,[],true));
  assert.ok(calls.some(([q])=>q.includes('ON CONFLICT')));
  assert.ok(!JSON.stringify(calls).includes(receipt));
  const action={id:digest(receipt),action:'decide',reviewer:'team',version:1,state:'changes'};
  assert.equal((await reviewDesk(sql,action)).error,'INVALID');
  assert.equal((await reviewDesk(sql,{...action,note:'00:08'})).error,'STALE_OR_RIGHTS');
  assert.match(calls.at(-1)[0],/version=\$6/);
  assert.equal((await reviewDesk(sql,{...action,state:'published',link:'javascript:bad'})).error,'INVALID');
});
test('Apps Script counts only verified batches, and keeps separate edits even with the same filename',()=>{
  const code=readFileSync(new URL('../../xvisor/_src/server/content-inbox.gs',import.meta.url),'utf8');
  const ctx=vm.createContext({});vm.runInContext(code,ctx);
  vm.runInContext(`
    var rows=[],stored=[];
    withLock_=fn=>fn(); readByName_=k=>k==='files'?stored:rows;
    appendByName_=(_,row)=>rows.push(row);upsertPerson_=()=>{};playerPoints_=()=>({});
    var CacheService={getScriptCache:()=>({remove:()=>{}})},Utilities={formatDate:()=> '2026-12-12'};
    personRow_=()=>({consent:true});var found=false;
    const one=item=>{let more=true;return {hasNext:()=>more,next:()=>{more=false;return item}}};
    personFolder_=()=>({getFoldersByName:()=>one({getFilesByName:()=>one({isTrashed:()=>false,getSize:()=>found?12:5,getMimeType:()=>'video/mp4'})})});
    cols_=()=>({map:{'รหัสแนะนำ':0,'งาน':1,'ไฟล์':2},width:3});
    sheet_=()=>({getLastRow:()=>0,getRange:()=>({setValues:values=>values.forEach(v=>stored.push({'รหัสแนะนำ':v[0],'งาน':v[1],'ไฟล์':v[2]}))})});
  `,ctx);
  const data={job,files:JSON.stringify(body.files)};
  assert.equal(ctx.finish_(ref,{},data).ok,false);assert.equal(ctx.stored.length,0);
  ctx.found=true;assert.equal(ctx.finish_(ref,{},data).added,1);assert.equal(ctx.finish_(ref,{},data).added,0);
  const clip={file:'S01.mp4',skill:'DK-103',clip:'demo',itemId:'job_one_000001'};
  assert.equal(ctx.clip_(ref,{},clip).skip,false);
  assert.equal(ctx.clip_(ref,{},clip).skip,true);
  assert.equal(ctx.clip_(ref,{},{...clip,itemId:'job_two_000001'}).skip,false);
});test('review counts include other pages, waiting excludes jobs with the author',async()=>{
  const sql={query:async(q,args)=>{
    if(q.includes('GROUP BY state')) return [{state:'received',total:55,waiting:6},{state:'checking',total:4,waiting:1},{state:'changes',total:3,waiting:3}];
    if(q.includes('LIMIT 41')) {assert.deepEqual(args,[40,'received','']);return [{id:'demo'}];}
    return [];
  }};
  const r=await reviewDesk(sql,{action:'list',filter:'received',page:1});
  assert.equal(r.jobs.length,1);assert.equal(r.counts.received,55);assert.equal(r.counts.published,0);
  assert.equal(r.waiting,7);assert.equal(r.more,false);
  assert.equal((await reviewDesk(sql,{action:'list',filter:'invalid'})).ok,false);
});
test('only bounded notes referencing a confirmed file survive',()=>{
  const m={file:0,sec:8,text:'ดูซับ'};
  const valid=marks=>validateReview(key,{...body,marks},ref,[],true);
  assert.deepEqual(valid([{...m,unused:'ignored'}]).payload.marks,[m]);
  for(const marks of [[{...m,file:1}],[{...m,sec:-1}],[{...m,sec:0.5}],[{...m,text:' '.repeat(5)}],Array(7).fill(m)])assert.equal(valid(marks),null);
  assert.equal(validateReview(key,{...body,files:[],marks:[m]},ref,[url],true),null);
  assert.equal(valid([]).payload.marks,undefined);
});
test('global queue search is parameterized and applied before pagination',async()=>{
  let read=false;
  const sql={query:async(q,args)=>{
    if(q.includes('LIMIT 41')){read=true;assert.deepEqual(args,[0,'waiting','test_123%']);assert.ok(!q.includes('test_123%'));assert.ok(q.indexOf('strpos')<q.indexOf('LIMIT'));}return [];
  }};
  const r=await reviewDesk(sql,{action:'list',filter:'waiting',search:'#test_123%'});
  assert.ok(read&&r.ok);
  assert.equal((await reviewDesk(sql,{action:'list',search:'x'.repeat(81)})).ok,false);
});
