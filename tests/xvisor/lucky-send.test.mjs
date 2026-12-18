import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';

test('Lucky home leads to a working receipt form with rights checks and resumable link submissions',async()=>{
const read=p=>fs.readFileSync(new URL('../../xvisor/'+p,import.meta.url),'utf8');
assert.ok(read('index.html').includes('/xvisor/send/#desk'));
const doc=read('send/index.html');
assert.ok(doc.includes('id="desk"'));
const make=()=>({value:'',textContent:'',innerHTML:'',hidden:false,style:{},appendChild(x){this.firstChild??=x},replaceChildren(){},addEventListener(t,f){this[t]=f},scrollIntoView(){},querySelectorAll(){return []},focus(){}});
const el=Object.fromEntries(Array.from(doc.matchAll(/ id="([^"]+)"/g),m=>[m[1],make()]));
let stored={}, calls=[],success=false;
const context={location:{search:''},window:make(),URLSearchParams,URL,AbortSignal,crypto:webcrypto,TextEncoder,document:{getElementById:x=>el[x],createElement:make},localStorage:{getItem:k=>stored[k],setItem:(k,v)=>stored[k]=v},fetch:async(u,o)=>{let b=JSON.parse(o.body);calls.push(b);return {ok:true,json:async()=>u.includes('lucky-reviews')?{jobs:[],ok:true}:success?{ok:true,posts:1,receipt:{id:'ab12f107c9'}}:{ok:false,error:'PARTIAL_POSTS',posts:0,failed:['one']}}}};
vm.createContext(context);vm.runInContext(doc.split('<script>')[1].split('</script>')[0],context);
el.ref.value='TEST01';el.posts.value='https://example.org/post';
const send=async()=>el.form.submit({preventDefault(){}});
el.consent.checked=true;await send();assert.match(el.err.textContent,/ยืนยันสิทธิ์/);
el.rights.checked=true;await send();assert.match(el.err.textContent,/ค้าง/);
assert.equal(Object.keys(stored).length,0);
success=true;await send();assert.match(el.doneTitle.textContent,/ab12f107/);
assert.equal(calls[1].review.receipt,calls[2].review.receipt);
assert.equal(JSON.parse(stored['lucky.receipts.v1']).length,1);
});

test('a revision copies feedback only on demand and clears local tickets on forget',async()=>{
  const doc=fs.readFileSync(new URL('../../xvisor/send/index.html',import.meta.url),'utf8');
  const make=()=>({value:'',style:{},dataset:{},reset(){},querySelectorAll(){return []},children:[],appendChild(c){this.children.push(c)},replaceChildren(){this.children=[]},addEventListener(){},setAttribute(){}});
  const el=Object.fromEntries(Array.from(doc.matchAll(/ id="([^"]+)"/g),m=>[m[1],make()]));
  let copied='',cleared=false;
  const job={state:'changes',revision:1,id:'private-receipt-id',note:'00:05 แก้ซับ',updated_at:'2026-12-12T00:00Z'};
  const ctx={location:{search:''},window:make(),URLSearchParams,URL,AbortSignal,crypto:webcrypto,TextEncoder,
    document:{getElementById:k=>el[k],createElement:make},confirm:()=>true,
    navigator:{clipboard:{writeText:async s=>{copied=s;}}},
    localStorage:{getItem:()=>null,removeItem:()=>{cleared=true;}},
    fetch:async()=>({json:async()=>({ok:true,jobs:[job]})})};
  vm.createContext(ctx);vm.runInContext(doc.split('<script>')[1].split('</script>')[0],ctx);
  await el.reload.onclick();
  const copy=el.tickets.children[0].children.find(c=>c.className==='copy-revision');
  assert.equal(copied,'');await copy.onclick();
  assert.match(copied,/00:05 แก้ซับ/);assert.ok(!copied.includes(job.id));
  el.forget.onclick();assert.equal(cleared,true);assert.equal(el.tickets.children.length,0);
});

test('clip notes stay local before sending and survive switching between videos',async()=>{
  const doc=fs.readFileSync(new URL('../../xvisor/send/index.html',import.meta.url),'utf8');
  const make=()=>({style:{},value:'',children:[],appendChild(x){this.children.push(x);this.firstChild??=x;},
    set innerHTML(x){this.children=[];},set textContent(s){this.label=s;this.children=[];},get textContent(){return this.label;},
    addEventListener(k,f){this[k]=f;},replaceChildren(){this.children=[];},scrollIntoView(){},setAttribute(){},pause(){},load(){},removeAttribute(){},focus(){}});
  const el=Object.fromEntries(Array.from(doc.matchAll(/ id="([^"]+)"/g),m=>[m[1],make()]));
  let copied='',revoked=0;
  const calls=[];
  class LocalUrl extends URL{static createObjectURL(){return 'blob:sample';}static revokeObjectURL(){revoked++;}}
  const ctx={location:{search:''},window:{...make(),confirm:()=>true},URLSearchParams,URL:LocalUrl,AbortSignal,crypto:webcrypto,TextEncoder,
    navigator:{clipboard:{writeText:async s=>{copied=s;}}},document:{getElementById:k=>el[k],createElement:make},
    fetch:async(u)=>{calls.push(u);return {json:async()=>({ok:true,jobs:[]})};}};
  vm.createContext(ctx);vm.runInContext(doc.split('<script>')[1].split('</script>')[0],ctx);
  el.files.files=['hidden-user.mp4','two.mp4'].map(name=>({name,type:'video/mp4',size:360}));
  el.files.change();
  const play=i=>el.fileList.children[i].children.find(x=>x.className==='watch-open').onclick();
  play(0);
  Object.assign(el.watch,{videoWidth:1080,videoHeight:1920,currentTime:77.5,duration:89});
  el.watch.onloadedmetadata();assert.match(el.watchInfo.textContent,/แนวตั้ง/);
  el.markText.value='ดูซับ';el.mark.onclick();
  await el.copyClip.onclick();assert.match(copied,/01:17 · ดูซับ/);assert.ok(!copied.includes('hidden-user'));
  play(1);assert.equal(el.marks.children.length,0);assert.equal(revoked,1);
  play(0);assert.equal(el.marks.children.length,1);
  el.marks.children[0].children[2].onclick();assert.equal(el.marks.children.length,0);
  assert.deepEqual(calls,['/api/lucky-reviews']);
});
