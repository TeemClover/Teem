import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pages,limit} from './room-map.js';
import {track,depth} from './room-depth.js';
import {validateView,createViewStore} from '../api/_lib/room-depth.js';
import {example,summarize,pct} from '../routinex/stat/summary.js';

const valid = {page:'xircle',visit:crypto.randomUUID(),depth:72,trail:['s_demo:15','food:15','ep4:72','ep4:53']};
test('the same small vocabulary covers all seven routes, with no tracker inside the report',()=>{
  assert.equal(Object.keys(pages).length,7);
  for (const [page,p] of Object.entries(pages)) {
    const html=readFileSync(new URL('..'+p.path+'index.html',import.meta.url),'utf8');
    assert.equal(html.match(/\/share\/room-depth.js/g)?.length,1);
    for (const code of [...Object.keys(p.actions), ...Object.keys(p.sections).map(x=>'s_'+x)]) {
      assert.ok(validateView({...valid,page,trail:[code+':30']}),page+' '+code);
    }
  }
  assert.doesNotMatch(readFileSync(new URL('../routinex/stat/index.html',import.meta.url),'utf8'),/room-depth.js/);
  assert.ok(JSON.stringify({...valid,depth:100,trail:Array(limit).fill('playstore:100')}).length<2000);
});
test('only fixed codes and depth, never referral, scores, text or repeated section impressions',()=>{
  assert.equal(validateView(valid).clicked,true);
  assert.equal(validateView({...valid,trail:['s_demo:5']}).clicked,false);
  for(const change of [{ref:'TEST'},{score:3},{message:'hi'},{visit:'user'},{page:'constructor'},{page:'routinex'},
    {depth:101},{depth:-1},{depth:2.5},{depth:'80'},...['constructor:2','https://foo','s_demo:73','food:1:3','ep10:0','food:-1','s_test:1'].map(s=>({trail:[s]})),
    {trail:['s_demo:4','s_demo:8']},{trail:Array(limit+1).fill('food:4')}]){
    assert.equal(validateView({...valid,...change}),null);
  }
});
test('depth clamps overscroll; a short page already fits',()=>{
  assert.deepEqual([-80,0,500,1000,1400].map(y=>depth(y,1800,800)),[0,0,50,100,100]);
  assert.equal(depth(0,400,800),100);
});
function browser(navigator={}) {
  let now=0;
  const listeners={},calls=[],frames=[];
  const addEventListener=(name,fn)=>listeners[name]=fn;
  const w={navigator,crypto,performance:{now:()=>now},location:new URL('https://www.myclover.com/xircle/?ref=PRIVATE'),
    innerHeight:800,scrollY:0,addEventListener,requestAnimationFrame:fn=>frames.push(fn),setTimeout:()=>1,clearTimeout(){},
    document:{hidden:false,addEventListener,documentElement:{scrollHeight:1800},querySelector:s=>s==='#overview'?{
      getBoundingClientRect:()=>({top:-w.scrollY,bottom:600-w.scrollY,height:600,width:300}),matches:()=>false}:null},
    fetch:async(url,opts)=>{calls.push({url,...opts});return {ok:true};}};
  track(w);
  return {w,listeners,calls,advance:ms=>{now+=ms;frames.splice(0).forEach(f=>f());}};
}
test('anonymous snapshots keep the high water mark after backscroll; same clicks count separately',()=>{
  const {w,listeners,calls,advance}=browser();
  advance(1);listeners.scroll();advance(420);
  w.scrollY=860;listeners.scroll();advance(10);
  w.scrollY=140;
  const press=selector=>listeners.click({isTrusted:true,composedPath:()=>[{matches:s=>s===selector || s.startsWith('a, button')}]});
  press('[data-v]'); assert.equal(calls.length,0);
  press('[data-shot="food"]');press('[data-shot="food"]');
  listeners.pagehide();
  assert.equal(calls.length,2);
  const event=JSON.parse(calls.at(-1).body);
  assert.equal(event.depth,86);
  assert.deepEqual(event.trail,['s_intro:0','food:14','food:14']);
  assert.ok(validateView(event));
  assert.equal(calls[0].credentials,'omit');
  assert.equal(calls[0].referrerPolicy,'origin');
  assert.doesNotMatch(JSON.stringify(calls),/PRIVATE/);
  assert.equal(JSON.parse(calls[0].body).visit,event.visit);
});
test('DNT and GPC suppress tracking',()=>{
  for(const pref of [{doNotTrack:'1'},{globalPrivacyControl:true}]) assert.deepEqual(browser(pref).listeners,{});
});
test('storage binds arrays, merges cumulative updates, limits abuse and omits visit IDs from reports',async()=>{
  const queries=[];
  const store=createViewStore({query:async(q,args)=>{queries.push([q,args]);return [{hits:2}];}});
  await store.accept({headers:{'x-forwarded-for':'192.0.2.1'}},validateView(valid));
  assert.doesNotMatch(JSON.stringify(queries),/192\.0\.2\.1/);
  assert.match(queries.at(-1)[0],/ON CONFLICT\(visit\).*DO UPDATE/);
  assert.deepEqual(queries.at(-1)[1].at(-1),valid.trail);
  await store.report(7);
  for(const [q,args] of queries.slice(-3)){
    assert.match(q,/Asia\/Bangkok/);assert.deepEqual(args,[7]);
    assert.doesNotMatch(q,/SELECT (?:page,)?visit/);
  }
  assert.equal(await createViewStore({query:async()=>[]}).accept({headers:{}},validateView(valid)),false);
});
test('page totals distinguish clicks from views, include zeroes and use cumulative thresholds',()=>{
  assert.equal(pct(0,0),'—');
  const data=example(7);
  for(const page in pages){
    const s=summarize(data,page);
    assert.equal(s.recent.length,20);
    for(const r of s.recent)assert.ok(validateView({...valid,page,depth:r.depth,trail:r.trail}));
    assert.ok(s.clicked<s.views && s.clicked>0);
    assert.ok(s.actions.reduce((v,r)=>v+r.hits,0)>s.clicked);
    assert.equal(s.steps[0].views,s.views);
    assert.equal(s.steps.at(-1).views,s.bottom);
    assert.ok(s.steps.every((r,i)=>!i || s.steps[i-1].views>=r.views));
  }
  assert.equal(summarize({depths:[],events:[],recent:[]},'build').views,0);
});
