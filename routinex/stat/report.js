import {limit,off,pages} from '../../share/room-map.js';
import {ENOUGH,example,from,label,n,pct,summarize,time} from './summary.js?v=3';

const $ = id => document.getElementById(id);
const node = (tag,text,cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
// span = ช่วงเวลาที่เลือก เป็นจำนวนวัน หรือ 'old' เมื่อดูหน้ารุ่นก่อน
let span='7', page='routinex', data, demo=false, busy=false;
const date = at => new Date(at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})+' น.';
const period = [...$('period').querySelectorAll('button')];
const buttons = {};
for(const [id,config] of Object.entries(pages)){
  const btn = node('button',config.title);
  btn.append(node('b'));
  buttons[id]=btn;
  btn.onclick=()=>{page=id;render();};
  $('pages').append(btn);
}
function render(){
  const {views,avg,clicked,bottom,sections,steps,actions,recent,now,before,base,funnel,drop,clip,parts,origins} = summarize(data,page);
  const old=span==='old', {since,until}=pages[page];
  for(const [key,btn] of Object.entries(buttons)){
    btn.setAttribute('aria-pressed',key===page);
    btn.querySelector('b').textContent=n(data.depths.reduce((sum,r)=>sum+(r.page===key?r.views:0),0));
  }
  for(const b of period) b.setAttribute('aria-pressed',b.value===span);
  $('stamp').textContent=demo?'ตัวอย่าง · เลือกดูได้ทั้ง '+Object.keys(pages).length+' หน้า':'เวลาไทย · อัปเดต '+new Date(data.generatedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'});
  $('name').textContent=pages[page].title;
  $('visit').href=pages[page].path;
  $('visit').hidden=old;
  $('version').textContent=old?(until?'หน้าเดิม ถึง '+date(until):'หน้านี้ไม่มีรุ่นก่อน'):since?'นับเฉพาะหน้าใหม่ ตั้งแต่ '+date(since):'';
  $('kpis').replaceChildren();
  const kpi=(title,value,sub)=>{
    const box=node('div',title);
    box.append(node('b',value),node('span',sub));
    $('kpis').append(box);
  };
  // เทียบกับหน้าเดิม หรือช่วงก่อนหน้าที่ยาวเท่ากัน บอกเฉพาะเมื่อมีข้อมูลพอ
  const than=key=>base?' · '+base.name+' '+pct(base[key],base.views):'';
  kpi('เปิดหน้า',n(views),before.views?'ช่วงก่อนหน้า '+n(before.views)+' ครั้ง':'ครั้ง รวมการเปิดซ้ำ');
  kpi('อยู่ในหน้านี้',time(now.secs),now.secs?'ค่ากลาง ครึ่งหนึ่งอยู่นานกว่านี้':old?'หน้าเดิมไม่ได้เก็บเวลา':'ยังไม่มีข้อมูล');
  kpi('ถึงท้ายหน้า',pct(bottom,views),n(bottom)+' ครั้ง'+than('bottom'));
  kpi('กดสั่งซื้อ',pct(now.buy,views),n(now.buy)+' ครั้ง'+than('buy'));
  kpi('ทักถาม',pct(now.ask,views),n(now.ask)+' ครั้ง'+than('ask'));
  $('detail').hidden=!views;
  $('csv').disabled=!views || busy;
  for(const id of ['funnel','clip','parts','origins','depths','sections','events','recent']) $(id).replaceChildren();
  $('first').hidden=!views || old;
  if(!views){
    $('insight').textContent=old?'ไม่มีข้อมูลหน้าเดิมของหน้านี้ เลือกช่วงเวลาด้านบนเพื่อดูหน้าปัจจุบัน':'ยังไม่มีข้อมูลของหน้านี้ในช่วงที่เลือก ลองเปลี่ยนช่วงเวลาหรือเลือกหน้าอื่น';
    return;
  }
  // จุดที่ควรแก้ก่อน: ขั้นที่คนหายมากที่สุด พร้อมสิ่งที่ลองทำได้
  $('fix').textContent=drop?'คนหายมากที่สุดก่อน “'+drop.to.title+'”':'ยังไม่เห็นจุดที่คนหายชัดเจน';
  $('why').textContent=drop?'จาก '+n(drop.from.views)+' เหลือ '+n(drop.to.views)+' ครั้ง หายไป '+pct(drop.rate,1)+(drop.to.hint?' · '+drop.to.hint:''):
    views<ENOUGH?'มีการเปิด '+n(views)+' ครั้ง รอให้ถึง '+n(ENOUGH)+' ครั้งก่อนค่อยสรุป':'ดูแต่ละขั้นด้านล่าง';
  const lost=views-steps[2].views;
  $('insight').textContent=(views<ENOUGH?'ข้อมูลยังน้อย ดูเป็นแนวโน้มเท่านั้น · ':'')+n(lost)+' จาก '+n(views)+' ครั้งเลื่อนไม่ถึงครึ่งหน้า · เลื่อนลึกเฉลี่ย '+pct(avg,100)+
    ' · กดอย่างน้อย 1 ครั้ง '+pct(clicked,views)+(actions.length?' · กดมากที่สุด “'+label(page,actions[0].code)+'” '+n(actions[0].hits)+' ครั้ง':'');
  function meter(id,title,count){
    const row=node('div',title,'metric'), track=node('div',null,'track'), bar=node('i');
    row.append(node('b',n(count)+' · '+pct(count,views)));
    bar.style.width=Math.min(100,100*count/views)+'%';
    track.append(bar);
    $(id).append(row,track);
  }
  $('orange').hidden=!drop;
  funnel.forEach((s,i)=>{
    const li=node('li',null,drop?.i===i?'worst':s.code==='goal'?'goal':'');
    li.style.setProperty('--w',Math.min(100,100*s.views/views)+'%');
    li.append(node('span',s.title),node('b',n(s.views)),node('i',pct(s.views,views)));
    $('funnel').append(li);
  });
  $('clipbox').hidden=!clip;
  if(clip){
    const plays=clip[0].views;
    $('clipsum').textContent=plays?'กดเล่น '+n(plays)+' จาก '+n(views)+' ครั้งที่เปิดหน้า ('+pct(plays,views)+')':'ยังไม่มีการเล่นคลิปในช่วงนี้';
    const bar=(id,title,count,all)=>{
      const row=node('div',title,'metric'), track=node('div',null,'track'), i=node('i');
      row.append(node('b',n(count)+' · '+pct(count,all)));
      i.style.width=Math.min(100,100*count/(all||1))+'%';
      track.append(i);
      $(id).append(row,track);
    };
    if(plays){
      clip.slice(1).forEach(s=>bar('clip',label(page,s.code),s.views,plays));
      parts.forEach(s=>bar('parts',label(page,s.code),s.views,plays));
    }
  }
  for(const r of origins){
    const tr=node('tr');
    tr.append(node('td',from(r.source)),node('td',n(r.views)),node('td',n(r.goal)+' · '+pct(r.goal,r.views)));
    $('origins').append(tr);
  }
  if(!origins.length){
    const tr=node('tr'), td=node('td',old?'หน้าเดิมไม่ได้เก็บช่องทาง':'ยังไม่มีข้อมูล');
    td.colSpan=3;tr.append(td);$('origins').append(tr);
  }
  steps.forEach(s=>meter('depths',s.at?s.at+'%':'เปิดหน้า',s.views));
  sections.forEach(s=>meter('sections',label(page,s.code),s.views));
  for(const r of actions){
    const tr=node('tr');
    tr.append(node('td',label(page,r.code)),node('td',n(r.hits)),node('td',n(r.views)+' · '+pct(r.views,views)));
    $('events').append(tr);
  }
  if(!actions.length){
    const tr=node('tr'), td=node('td','ยังไม่มีการกดปุ่มในช่วงนี้');
    td.colSpan=3;tr.append(td);$('events').append(tr);
  }
  for(const r of recent){
    const details=node('details'), ol=node('ol');
    const hits=r.trail.filter(t=>!/^[sm]_/.test(t)).length;
    details.append(node('summary',r.stamp+(r.source?' · '+from(r.source):'')+' · ลึกสุด '+r.depth+'% · กด '+hits+' ครั้ง'+(r.secs?' · '+time(r.secs):'')));
    for(const item of r.trail){
      const [code,at]=item.split(':');
      ol.append(node('li',at+'% · '+(code.startsWith('s_')?'เห็นหัวข้อ ':code.startsWith('m_')?'':'กด ')+label(page,code)));
    }
    if(!r.trail.length) ol.append(node('li','ยังไม่พบหัวข้อหรือการกด'));
    if(r.trail.length===limit) ol.append(node('li','ถึงขีดจำกัดของลำดับเหตุการณ์'));
    details.append(ol);
    $('recent').append(details);
  }
}
function gate(){
  demo=false;
  data=null;
  $('report').hidden=$('exit').hidden=true;
  $('gate').hidden=false;
  $('password').value='';
  for(const id of ['recent','events','kpis','depths','sections','insight','stamp','funnel','clip','parts','origins','fix','why','clipsum']) $(id).replaceChildren();
  for(const btn of Object.values(buttons)) btn.querySelector('b').textContent='';
}
function show(){
  $('gate').hidden=true;
  $('sample').hidden=!demo;
  $('exit').textContent=demo?'ปิดตัวอย่าง':'ออกจากระบบ';
  $('exit').hidden=$('report').hidden=false;
  $('refresh').hidden=$('before').hidden=demo;
  render();
}
async function request(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
    headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(15000)});
  if(!res.ok) throw Object.assign(new Error(),{status:res.status});
  return res.json();
}
async function load(range=span,action){
  if(busy) return;
  busy=true;
  $('status').textContent='กำลังโหลด…';
  const controls=[...document.querySelectorAll('button')];
  controls.forEach(b=>b.disabled=true);
  try{
    if(action) {
      const password=$('password').value;
      $('password').value='';
      await request('/api/backoffice-auth',action==='login'?{action,password}:{action});
      if(action==='logout'){gate();$('status').textContent='';return;}
    }
    const result=demo?example(Number(range)):await request('/api/share-stat?report=journey&days='+(range==='old'?'90&set=old':range));
    if(!Array.isArray(result.depths)) throw new Error();
    data=result;
    span=range;
    show();
    $('status').textContent='';
  }catch(err){
    if(action==='logout') {
      gate();
      $('status').textContent='ยังยืนยันการออกจากระบบไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วโหลดหน้าใหม่';
    }else if(err.status===401 || err.status===403){
      gate();
      $('status').textContent=action==='login'?'เข้าสู่ระบบไม่สำเร็จ ตรวจสอบรหัสผ่านอีกครั้ง':'';
    }else{
      if(!data) gate();
      $('status').textContent=err.status===429?'ลองอีกครั้งภายหลัง มีคำขอมากเกินไป':'โหลดรายงานไม่สำเร็จ กรุณาลองใหม่'+(data?' · ยังคงแสดงข้อมูลเดิม':'');
    }
  }finally{
    busy=false;
    controls.forEach(b=>b.disabled=false);
    $('csv').disabled=!data || !summarize(data,page).views;
  }
}
$('auth').onsubmit=e=>{e.preventDefault();load(span,'login');};
$('exit').onclick=()=>demo?gate():load(span,'logout');
$('demo').onclick=()=>{demo=true;$('password').value='';load(span==='old'?'7':span);};
$('refresh').onclick=()=>load();
period.forEach(b=>b.onclick=()=>load(b.value));
$('csv').onclick=()=>{
  const {steps,sections,actions,views,funnel,clip,parts,origins}=summarize(data,page);
  const rows=[['หน้า','ช่วงวัน','ประเภท','รายการ','จำนวนการเปิด','สัดส่วน','จำนวนกด']];
  const add=(type,title,r)=>rows.push([pages[page].title,span==='old'?'หน้าเดิม':span,type,title,r.views,pct(r.views,views),r.hits??'']);
  funnel.forEach(s=>add('เส้นทาง',s.title,s));
  [...(clip||[]),...(parts||[])].forEach(s=>add('คลิป',label(page,s.code),s));
  origins.forEach(s=>add('ที่มา',from(s.source),s));
  steps.forEach(s=>add('เลื่อนถึง',s.at+'%',s));
  sections.forEach(s=>add('หัวข้อ',label(page,s.code),s));
  actions.forEach(s=>add('กด',label(page,s.code),s));
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
  const a=node('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  a.download=(demo?'DEMO-':'')+page+'-'+(span==='old'?'old':span+'d')+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
// เครื่องของทีมงานไม่นับรวมกับลูกค้า ทั้งรายงานนี้และสถิติหน้าแชร์ ตั้งครั้งเดียวต่อเบราว์เซอร์ กดได้โดยไม่ต้องล็อกอิน
const mine=[...document.querySelectorAll('[data-mine]')];
const own=()=>{
  let skip=false, ready=true;
  try{skip=!!localStorage.getItem(off);}catch{ready=false;}
  for(const b of mine){
    b.hidden=!ready;
    b.setAttribute('aria-pressed',skip);
    b.textContent=skip?'✓ ไม่นับเครื่องนี้แล้ว':'ไม่นับเครื่องนี้';
  }
};
for(const b of mine) b.onclick=()=>{
  try{if(localStorage.getItem(off)) localStorage.removeItem(off); else localStorage.setItem(off,'1');}catch{/* เบราว์เซอร์ปิดที่เก็บ */}
  own();
};
own();
window.addEventListener('pageshow',e=>{if(e.persisted){gate();load();}});
load();
