import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {goals,kindOf,limit,nameOf,off,pages,sources} from './room-map.js';
import {track,depth,sourceOf} from './room-depth.js';
import {validateView,createViewStore} from '../api/_lib/room-depth.js';
import {createHandler} from '../api/share-stat.js';
import {ENOUGH,example,summarize,pct,time} from '../routinex/stat/summary.js';

const valid = {page:'xircle',visit:crypto.randomUUID(),depth:72,secs:48,from:'line',trail:['s_demo:15','food:15','ep4:72','ep4:53']};
const codes = p => [...Object.keys(p.actions), ...Object.keys(p.sections).map(x=>'s_'+x), ...Object.keys(p.marks).map(x=>'m_'+x), ...Object.keys(p.old)];
test('the same small vocabulary covers all eight routes, with no tracker inside the report',()=>{
  assert.equal(Object.keys(pages).length,8);
  for (const [page,p] of Object.entries(pages)) {
    // The review page is served from cloverx-office/review-site, so its HTML is not in this repo.
    if (!p.away) {
      const html=readFileSync(new URL('..'+p.path+'index.html',import.meta.url),'utf8');
      assert.equal(html.match(/\/share\/room-depth.js/g)?.length,1);
    }
    for (const code of codes(p)) {
      assert.ok(validateView({...valid,page,trail:[code+':30']}),page+' '+code);
      assert.ok(nameOf(page,code),page+' '+code+' has a label');
    }
    for (const [title,code,hint] of p.funnel) {
      assert.ok(title && (code==='goal' || kindOf(page,code)),page+' funnel '+code);
      assert.ok(hint===undefined || typeof hint==='string');
    }
  }
  assert.deepEqual(Object.keys(pages).filter(p=>pages[p].away),['review']);
  for (const file of ['index.html','report.js','summary.js']) {
    assert.doesNotMatch(readFileSync(new URL('../routinex/stat/'+file,import.meta.url),'utf8'),/room-depth.js/);
  }
  const longest=Object.values(pages).flatMap(codes).reduce((a,b)=>b.length>a.length?b:a);
  assert.ok(JSON.stringify({...valid,depth:100,secs:3600,from:'instagram',trail:Array(limit).fill(longest+':100')}).length<2000,longest);
});
// Every link to the order page, with the ids around it.
function orderLinks(html) {
  const open=[], found=[];
  for (const [,end,tag,attrs] of html.replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>/g,'').matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>/g)) {
    if (end) { const i=open.findLastIndex(o=>o.tag===tag); if (i>=0) open.length=i; continue; }
    const at=name=>attrs.match(new RegExp(' '+name+'="([^"]*)"'))?.[1];
    const el={tag,id:at('id'),classes:(at('class')||'').split(' '),buy:/ data-buy(?=[\s>]|$)/.test(attrs),carry:at('data-carry')};
    if (tag==='a' && (el.buy || el.carry==='buy')) found.push({...el,inside:open.map(o=>o.id).filter(Boolean)});
    if (!/^(area|br|circle|hr|img|input|line|link|meta|path|rect|source|use)$/.test(tag) && !attrs.endsWith('/')) open.push(el);
  }
  return found;
}
const meets = (el,selector) => {
  const [,area,name,attr] = selector.match(/^(?:#([\w-]+) )?(?:\.([\w-]+)|\[(data-buy|data-carry="buy")\])$/) || [];
  return (name ? el.classes.includes(name) : attr==='data-buy' ? el.buy : attr ? el.carry==='buy' : false) && (!area || el.inside.includes(area));
};
test('every order link has a code that counts as an order, and the first screen always has one',()=>{
  const first={routinex:'film',absorb:'story',build:'story',control:'story',daily:'story',xircle:'overview'};
  for (const [page,area] of Object.entries(first)) {
    const html=readFileSync(new URL('..'+pages[page].path+'index.html',import.meta.url),'utf8');
    const links=orderLinks(html);
    assert.ok(links.length>=3,page);
    const found=links.map(el=>Object.entries(pages[page].actions).find(([,[selector]])=>meets(el,selector))?.[0]);
    for (const code of found) assert.ok(goals.buy.includes(code),page+' order link counted as '+code);
    assert.equal(new Set(found).size,found.length,page+' tells its order links apart');
    assert.equal(found[0],'buyhero',page);
    assert.ok(links[0].inside.includes(area),page+' first screen');
  }
  const xircle=readFileSync(new URL('../xircle/index.html',import.meta.url),'utf8');
  assert.ok(orderLinks(xircle).some(el=>el.inside.includes('video-dialog')));          // under the overview film
});
test('on the home page the reviews follow the one-minute summary',()=>{
  const html=readFileSync(new URL('../routinex/index.html',import.meta.url),'utf8');
  const at=Object.keys(pages.routinex.sections).map(key=>html.indexOf(`id="${pages.routinex.sections[key][0].slice(1)}"`));
  assert.ok(at.every(i=>i>0));
  assert.deepEqual(at,[...at].sort((a,b)=>a-b));                                          // the map lists sections in page order
  assert.deepEqual(Object.keys(pages.routinex.sections).slice(0,4),['film','quick','proof','inbox']);
});
test('codes from the page before 29 Dec stay readable and are never reused',()=>{
  for (const [page,p] of Object.entries(pages)) for (const code of Object.keys(p.old)) {
    assert.ok(code.startsWith('s_')?!Object.hasOwn(p.sections,code.slice(2)):!Object.hasOwn(p.actions,code),page+' '+code);
  }
  for (const [page,p] of Object.entries(pages)) for (const code of p.past || []) assert.ok(kindOf(page,code)==='s' && nameOf(page,code),page+' '+code);
  for (const [page,trail] of [['routinex',['s_top:0','box:3','s_all:20','kitbuy:44']],['daily',['s_ch1:4','item2:30','topbuy:30']]]) {
    const {secs,from,...before}=valid;
    assert.deepEqual(validateView({...before,page,trail}),{...before,page,trail,secs:0,from:'',clicked:true});
  }
});
test('buying and asking mean the same on every selling page',()=>{
  for (const page of ['routinex','absorb','build','control','daily']) {
    for (const code of ['buydock','buyend','ask1','ask4','line']) assert.ok(kindOf(page,code)==='a',page+' '+code);
  }
  assert.ok(goals.buy.every(code=>!goals.ask.includes(code)));
  for (const code of [...goals.buy,...goals.ask]) assert.ok(Object.keys(pages).some(page=>kindOf(page,code)==='a'),code);
  assert.ok(!goals.ask.includes('askdock') && !goals.ask.includes('askend'));   // opening the sheet is not asking yet
});
test('only fixed codes, depth, seconds and the kind of source, never referral, scores, text or repeated impressions',()=>{
  assert.equal(validateView(valid).clicked,true);
  assert.equal(validateView({...valid,trail:['s_demo:5']}).clicked,false);
  assert.equal(validateView({...valid,page:'routinex',trail:['s_film:0','m_play:1','m_v50:1']}).clicked,false);
  assert.equal(validateView({...valid,page:'routinex',trail:['m_play:1','m_play:2']}),null);
  for(const change of [{ref:'TEST'},{score:3},{message:'hi'},{visit:'user'},{page:'constructor'},{page:'routinex'},
    {depth:101},{depth:-1},{depth:2.5},{depth:'80'},...['constructor:2','https://foo','s_demo:73','food:1:3','ep10:0','food:-1','s_test:1','m_play:1','m_constructor:1','s_toString:1'].map(s=>({trail:[s]})),
    {trail:['s_demo:4','s_demo:8']},{trail:Array(limit+1).fill('food:4')},
    {secs:-1},{secs:3601},{secs:1.5},{secs:'9'},{from:'https://l.facebook.com/'},{from:'constructor'},{from:7}]){
    assert.equal(validateView({...valid,...change}),null,JSON.stringify(change).slice(0,60));
  }
});
test('depth clamps overscroll; a short page already fits',()=>{
  assert.deepEqual([-80,0,500,1000,1400].map(y=>depth(y,1800,800)),[0,0,50,100,100]);
  assert.equal(depth(0,400,800),100);
});
test('the source is one word from a short list, never the address',()=>{
  const at='www.myclover.com', phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  for (const [ref,ua,want] of [
    ['',phone,'direct'],['',phone+' Safari Line/15.2.0','line'],['https://liff.line.me/',phone,'line'],
    ['https://l.facebook.com/',phone+' [FBAN/FBIOS;FBAV/500]','facebook'],['https://m.facebook.com/x?token=1',phone,'facebook'],
    ['https://l.instagram.com/',phone+' Instagram 300.0','instagram'],['https://www.tiktok.com/@x',phone,'tiktok'],['',phone+' musical_ly_38 BytedanceWebview','tiktok'],
    ['https://www.youtube.com/',phone,'youtube'],['https://www.google.com/',phone,'search'],['https://www.google.co.th/',phone,'search'],
    ['https://drive.google.com/',phone,'link'],['https://example.com/?secret=1',phone,'link'],['https://notfacebook.com/',phone,'link'],
    ['https://www.myclover.com/review/',phone+' Line/15','site'],['https://myclover.com/',phone,'site'],['not a url',phone,'direct'],[undefined,undefined,'direct'],
  ]) {
    assert.equal(sourceOf(ref,ua,at),want,ref+' '+ua);
    assert.ok(sources[want]);
  }
});
function browser(navigator={},extra={}) {
  let now=0;
  const listeners={},calls=[],frames=[];
  const addEventListener=(name,fn)=>listeners[name]=fn;
  const w={navigator,crypto,performance:{now:()=>now},location:new URL(extra.at||'https://www.myclover.com/xircle/?ref=PRIVATE'),
    innerHeight:800,innerWidth:390,scrollY:0,addEventListener,requestAnimationFrame:fn=>frames.push(fn),setTimeout:()=>1,clearTimeout(){},
    document:{hidden:false,referrer:'https://l.facebook.com/l.php?u=PRIVATE',addEventListener,documentElement:{scrollHeight:1800},querySelector:s=>s==='#overview'?{
      getBoundingClientRect:()=>({top:-w.scrollY,bottom:600-w.scrollY,height:600,left:0,right:300,width:300}),matches:()=>false}:null},
    fetch:async(url,opts)=>{calls.push({url,...opts});return {ok:true};}};
  Object.defineProperties(w,Object.getOwnPropertyDescriptors(extra.w||{}));
  track(w);
  return {w,listeners,calls,last:()=>JSON.parse(calls.at(-1).body),advance:ms=>{now+=ms;frames.splice(0).forEach(f=>f());}};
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
  assert.equal(event.from,'facebook');
  assert.ok(validateView(event));
  assert.equal(calls[0].credentials,'omit');
  assert.equal(calls[0].referrerPolicy,'origin');
  assert.doesNotMatch(JSON.stringify(calls),/PRIVATE/);
  assert.equal(JSON.parse(calls[0].body).visit,event.visit);
});
test('reading time stops when the page is hidden or nobody touches it',()=>{
  const {w,listeners,calls,last,advance}=browser();
  advance(20000);listeners.scroll();
  advance(10000);w.document.hidden=true;listeners.visibilitychange();
  assert.equal(last().secs,30);
  advance(600000);w.document.hidden=false;listeners.visibilitychange();   // ten minutes away
  advance(5000);listeners.pagehide();
  assert.equal(last().secs,35);
  listeners.pageshow();advance(4000000);listeners.pagehide();              // left open on a table: only 90 seconds count
  assert.equal(last().secs,125);
  assert.equal(calls.length,3);
  assert.ok(validateView(last()));
});
test('moments announced by the page count once, are not clicks, and survive a late tracker',()=>{
  const at='https://www.myclover.com/routinex/';
  const {listeners,last}=browser({},{at,w:{rxMarks:['m_play']}});
  for (const detail of ['m_play','m_v50','m_v50','m_nope','play','s_film',undefined]) listeners['rx:mark']({detail});
  listeners.pagehide();
  assert.deepEqual(last().trail,['m_play:0','m_v50:0']);
  assert.equal(validateView(last()).clicked,false);
});
test('DNT, GPC and a staff device suppress tracking',()=>{
  for(const pref of [{doNotTrack:'1'},{globalPrivacyControl:true}]) assert.deepEqual(browser(pref).listeners,{});
  assert.deepEqual(browser({},{w:{localStorage:{getItem:key=>key===off?'1':null}}}).listeners,{});
  assert.ok(browser({},{w:{localStorage:{getItem:()=>null}}}).listeners.click);
  assert.ok(browser({},{w:{get localStorage(){throw new Error('blocked');}}}).listeners.click);
});
test('storage binds arrays, merges cumulative updates, limits abuse and omits visit IDs from reports',async()=>{
  const queries=[];
  const store=createViewStore({query:async(q,args)=>{queries.push([q,args]);return [{hits:2}];}});
  await store.accept({headers:{'x-forwarded-for':'192.0.2.1'}},validateView(valid));
  assert.doesNotMatch(JSON.stringify(queries),/192\.0\.2\.1/);
  assert.match(queries.at(-1)[0],/ON CONFLICT\(visit\).*DO UPDATE/);
  assert.deepEqual(queries.at(-1)[1],[valid.visit,'xircle',72,true,48,'line',valid.trail]);
  const written=queries.length;
  await store.report(7);
  const asked=queries.slice(written);
  assert.equal(asked.length,5);
  for(const [q,args] of asked){
    assert.match(q,/Asia\/Bangkok/);
    assert.deepEqual(args,q.includes('$2')?[7,goals.buy,goals.ask]:[7]);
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
    for(const r of s.recent)assert.ok(validateView({...valid,page,depth:r.depth,secs:r.secs,from:r.source,trail:r.trail}));
    assert.ok(s.clicked<s.views && s.clicked>0);
    assert.ok(s.actions.reduce((v,r)=>v+r.hits,0)>s.clicked);
    assert.equal(s.steps[0].views,s.views);
    assert.equal(s.steps.at(-1).views,s.bottom);
    assert.ok(s.steps.every((r,i)=>!i || s.steps[i-1].views>=r.views));
    assert.equal(s.base.name,pages[page].until?'หน้าเดิม':'ช่วงก่อน');
    assert.equal(s.funnel[0].views,s.views);
    assert.equal(s.funnel.length,pages[page].funnel.length+1);
    assert.equal(s.now.views,s.views);
    assert.equal(s.origins.reduce((v,r)=>v+r.views,0),s.views);
  }
  assert.equal(summarize({depths:[],events:[],recent:[]},'build').views,0);
});
test('visits to the earlier pages and to the present ones are never added together',async()=>{
  const timed=Object.entries(pages).filter(([,p])=>p.since);
  assert.deepEqual(timed.map(([page])=>page),['routinex','absorb','build','control','daily','xircle']);
  for(const [page,{since,until,past}] of timed){
    for(const t of [since,until]) assert.match(t,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+07:00$/,page);   // Thai time, written out
    assert.ok(Date.parse(until)<=Date.parse(since) && past.length,page);
  }
  const ask=async(days,old)=>{const seen=[];await createViewStore({query:async(q,args)=>{if(args)seen.push(q);return [];}}).report(days,old);return seen;};
  const start=new Date(pages.routinex.since).toISOString(), end=new Date(pages.routinex.until).toISOString();
  const now=await ask(7), before=await ask(90,true);
  assert.equal(now.length,5);assert.equal(before.length,5);
  for(const q of now) assert.ok(q.includes(`"routinex":"${start}"`) && /AND at >= coalesce\(/.test(q));
  for(const q of before) assert.ok(q.includes(`"routinex":"${end}"`) && /AND at < coalesce\(/.test(q));
  for(const q of [...now,...before]) assert.doesNotMatch(q,/"(review|start)":/);                     // these two never changed: count everything
  assert.deepEqual((({days,old})=>({days,old}))(await createViewStore({query:async()=>[]}).report(90,true)),{days:90,old:true});
});
test('only the visit report can ask for the earlier pages, and only after signing in',async()=>{
  const calls=[], store=name=>()=>({report:async(...args)=>{calls.push([name,...args]);return {};}});
  let session={id:1};
  const handler=createHandler({connect:()=>({}),authenticate:async()=>session,ensureAuth:async()=>{},ensure:async()=>{},store:store('share'),views:store('visits')});
  const get=async url=>{
    const res={setHeader(){},end(){}};
    await handler({method:'GET',url,headers:{cookie:'mc_backoffice_session=x',host:'www.myclover.com'}},res);
    return res.statusCode;
  };
  for(const q of ['?report=journey&days=7','?report=journey&days=90&set=old','?days=0&set=old','?report=journey&days=0']) await get('/api/share-stat'+q);
  assert.deepEqual(calls,[['visits',7,false],['visits',90,true],['share',0,false]]);
  session=null;
  assert.equal(await get('/api/share-stat?report=journey&days=90&set=old'),401);
  assert.equal(calls.length,3);
});
test('the earlier pages are read with their own headings, and only the present ones get advice',()=>{
  const row=(part,views,buy)=>({page:'routinex',part,views,bottom:0,buy,ask:0,goal:buy,secs:null});
  const data={depths:[{page:'routinex',depth:50,views:200,clicks:20}],recent:[],totals:[row('now',200,20)],
    events:[['s_top',200],['s_absorb',90],['s_clip',30],['float',12]].map(([code,views])=>({page:'routinex',code,views,hits:views}))};
  const old=summarize({...data,old:true},'routinex');
  assert.deepEqual(old.sections.slice(0,2),[{code:'s_top',views:200},{code:'s_absorb',views:90}]);
  assert.equal(old.funnel[1].views,200);assert.equal(old.funnel.at(-1).views,20);
  assert.equal(old.drop,null);assert.equal(old.base,null);assert.equal(old.clip,undefined);
  assert.equal(summarize({...data,old:true},'review').sections.length,0);
  // The present page is compared with the earlier one, then with the period before once that has expired.
  const now=(...rest)=>summarize({...data,totals:[row('now',40,8),...rest]},'routinex').base;
  assert.deepEqual([now(row('old',200,20),row('before',60,3)).name,now(row('old',ENOUGH-1,2),row('before',60,3)).name,now(row('old',4,1))],['หน้าเดิม','ช่วงก่อน',null]);
});
test('the report names the step that loses most people, and stays quiet on small numbers',()=>{
  const at=(film,quick,inbox)=>summarize({depths:[{page:'routinex',depth:50,views:film,clicks:0}],recent:[],
    events:[['s_film',film],['s_quick',quick],['s_inbox',inbox],['s_daily',inbox],['s_proof',inbox],['s_order',inbox]].map(([code,views])=>({page:'routinex',code,views,hits:views}))},'routinex');
  const s=at(100,90,40);
  assert.equal(s.drop.to.code,'s_proof');
  assert.equal(pct(s.drop.rate,1),'55.6%');
  assert.ok(s.drop.to.hint);
  assert.equal(at(100,100,100).drop,null);          // the last step is buying: low is normal, never named as the fault
  assert.equal(at(ENOUGH-1,20,1).drop,null);
  assert.equal(time(null),'—');assert.equal(time(48),'48 วินาที');assert.equal(time(125),'2 นาที 5 วิ');assert.equal(time(120),'2 นาที');
});
