import {pages,limit} from '../../share/room-map.js';
import {example,summarize,label,pct,n} from './summary.js';

const $ = id => document.getElementById(id);
const node = (tag,text,cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
let days=7, page='routinex', data, demo=false, busy=false;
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
  const {views,avg,clicked,bottom,sections,steps,actions,recent} = summarize(data,page);
  for(const [key,btn] of Object.entries(buttons)){
    btn.setAttribute('aria-pressed',key===page);
    btn.querySelector('b').textContent=n(data.depths.reduce((sum,r)=>sum+(r.page===key?r.views:0),0));
  }
  for(const b of period) b.setAttribute('aria-pressed',Number(b.value)===days);
  $('stamp').textContent=demo?'ตัวอย่าง · เลือกดูได้ทั้ง 7 หน้า':'เวลาไทย · อัปเดต '+new Date(data.generatedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'});
  $('name').textContent=pages[page].title;
  $('visit').href=pages[page].path;
  $('kpis').replaceChildren();
  const kpi=(title,value,sub)=>{
    const box=node('div',title);
    box.append(node('b',value),node('span',sub));
    $('kpis').append(box);
  };
  kpi('เปิดหน้า',n(views),'ครั้ง รวมการเปิดซ้ำ');
  kpi('เลื่อนลึกเฉลี่ย',views?pct(avg,100):'—','จุดไกลสุดต่อการเปิด');
  kpi('กดอย่างน้อย 1 ครั้ง',pct(clicked,views),n(clicked)+' จาก '+n(views)+' ครั้ง');
  kpi('ถึงท้ายหน้า',pct(bottom,views),n(bottom)+' จาก '+n(views)+' ครั้ง');
  $('detail').hidden=!views;
  $('csv').disabled=!views || busy;
  for(const id of ['depths','sections','events','recent']) $(id).replaceChildren();
  if(!views){
    $('insight').textContent='ยังไม่มีข้อมูลของหน้านี้ในช่วงที่เลือก ลองเปลี่ยนช่วงเวลาหรือเลือกหน้าอื่น';
    return;
  }
  const lost=views-steps[2].views;
  $('insight').textContent=n(lost)+' จาก '+n(views)+' ครั้งเลื่อนไม่ถึงครึ่งหน้า'+
    (actions.length?' · กดมากที่สุด “'+label(page,actions[0].code)+'” '+n(actions[0].hits)+' ครั้ง':' · ยังไม่มีการกดปุ่มที่ติดตาม');
  function meter(id,title,count){
    const row=node('div',title,'metric'), track=node('div',null,'track'), bar=node('i');
    row.append(node('b',n(count)+' · '+pct(count,views)));
    bar.style.width=Math.min(100,100*count/views)+'%';
    track.append(bar);
    $(id).append(row,track);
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
    const hits=r.trail.filter(t=>!t.startsWith('s_')).length;
    details.append(node('summary',r.stamp+' · ลึกสุด '+r.depth+'% · กด '+hits+' ครั้ง'));
    for(const item of r.trail){
      const [code,at]=item.split(':');
      ol.append(node('li',at+'% · '+(code.startsWith('s_')?'เห็นหัวข้อ ':'กด ')+label(page,code)));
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
  for(const id of ['recent','events','kpis','depths','sections','insight','stamp']) $(id).replaceChildren();
  for(const btn of Object.values(buttons)) btn.querySelector('b').textContent='';
}
function show(){
  $('gate').hidden=true;
  $('sample').hidden=!demo;
  $('exit').textContent=demo?'ปิดตัวอย่าง':'ออกจากระบบ';
  $('exit').hidden=$('report').hidden=false;
  $('refresh').hidden=demo;
  render();
}
async function request(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
    headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(15000)});
  if(!res.ok) throw Object.assign(new Error(),{status:res.status});
  return res.json();
}
async function load(range=days,action){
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
    const result=demo?example(range):await request('/api/share-stat?report=journey&days='+range);
    if(!Array.isArray(result.depths)) throw new Error();
    data=result;
    days=range;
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
$('auth').onsubmit=e=>{e.preventDefault();load(days,'login');};
$('exit').onclick=()=>demo?gate():load(days,'logout');
$('demo').onclick=()=>{demo=true;$('password').value='';load();};
$('refresh').onclick=()=>load();
period.forEach(b=>b.onclick=()=>load(Number(b.value)));
$('csv').onclick=()=>{
  const {steps,sections,actions,views}=summarize(data,page);
  const rows=[['หน้า','ช่วงวัน','ประเภท','รายการ','จำนวนการเปิด','สัดส่วน','จำนวนกด']];
  const add=(type,title,r)=>rows.push([pages[page].title,days,type,title,r.views,pct(r.views,views),r.hits??'']);
  steps.forEach(s=>add('เลื่อนถึง',s.at+'%',s));
  sections.forEach(s=>add('หัวข้อ',label(page,s.code),s));
  actions.forEach(s=>add('กด',label(page,s.code),s));
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
  const a=node('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  a.download=(demo?'DEMO-':'')+page+'-'+days+'d.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('pageshow',e=>{if(e.persisted){gate();load();}});
load();
