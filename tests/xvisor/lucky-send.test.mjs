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
