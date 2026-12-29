import {goals,nameOf,pages,sources} from '../../share/room-map.js';

export const n = v => v.toLocaleString('th-TH');
export const pct = (part,all) => all ? n(Math.round(part*1000/all)/10)+'%' : '—';
export const time = s => s ? (s >= 60 ? n(Math.floor(s/60))+' นาที'+(s%60 ? ' '+s%60+' วิ' : '') : n(s)+' วินาที') : '—';
export const label = (page,code) => nameOf(page,code) || 'รายการเดิม';
export const from = code => sources[code] || 'ไม่ทราบ';
/** น้อยกว่านี้ยังสรุปไม่ได้ ตัวเลขแกว่งตามคนไม่กี่คน */
export const ENOUGH = 30;

export function summarize(data,page) {
  const own = row => row.page === page;
  const depths = data.depths.filter(own);
  const reach = min => depths.reduce((v,r)=>v+(r.depth>=min?r.views:0),0);
  const views = reach(0);
  const clicked = depths.reduce((v,r)=>v+r.clicks,0);
  const avg = depths.reduce((v,r)=>v+r.depth*r.views,0)/(views || 1);
  const steps = [0,25,50,75,90,100].map(at=>({at,views:reach(at)}));
  const events = data.events.filter(own);
  const seen = code => events.find(e=>e.code===code)?.views || 0;
  // หน้ารุ่นก่อนมีหัวข้อคนละชุด รายงานจึงใช้รายการของรุ่นนั้น
  const old = !!data.old, listed = old ? pages[page].past || [] : Object.keys(pages[page].sections).map(key=>'s_'+key);
  const sections = listed.map(code=>({code,views:seen(code)}));
  const actions = events.filter(e=>!/^[sm]_/.test(e.code)).sort((a,b)=>b.hits-a.hits);

  const none = {views:0,bottom:0,buy:0,ask:0,goal:0,secs:null};
  const total = part => (data.totals || []).find(r=>own(r) && r.part===part) || none;
  const now = total('now'), before = total('before'), past = total('old');
  // เทียบกับหน้าเดิมก่อน ถ้าไม่มีหรือข้อมูลหมดอายุแล้วค่อยเทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน
  const base = old ? null : past.views>=ENOUGH ? {...past,name:'หน้าเดิม'} : before.views>=ENOUGH ? {...before,name:'ช่วงก่อน'} : null;
  const route = old ? [...listed.map(code=>[label(page,code),code]),['ทักถามหรือกดสั่งซื้อ','goal']] : pages[page].funnel;
  const funnel = [['เปิดหน้า',null,''],...route]
    .map(([title,code,hint])=>({title,code,hint,views:code===null?views:code==='goal'?now.goal:seen(code)}));
  // ขั้นที่คนหายมากที่สุด เทียบกับขั้นก่อนหน้า ขั้นสุดท้ายคือการตัดสินใจซื้อซึ่งต่ำเป็นปกติ จึงดูแยก
  // หน้าเดิมเลิกใช้แล้ว จึงไม่บอกจุดที่ควรแก้
  let drop = null;
  if (!old) funnel.forEach((step,i)=>{
    if (!i || step.code==='goal' || funnel[i-1].views<ENOUGH) return;
    const rate = (funnel[i-1].views-step.views)/funnel[i-1].views;
    if (rate>0 && (!drop || rate>drop.rate)) drop = {i,rate,from:funnel[i-1],to:step};
  });
  const film = !old && pages[page].clip;
  const clip = film ? film.map(key=>({code:'m_'+key,views:seen('m_'+key)})) : undefined;
  const parts = film && Object.keys(pages[page].marks).filter(k=>/^c\d$/.test(k)).map(k=>({code:'m_'+k,views:seen('m_'+k)}));
  const origins = (data.origins || []).filter(own).sort((a,b)=>b.views-a.views);
  return {views,clicked,avg,steps,sections,actions,recent:data.recent.filter(own),bottom:reach(100),now,before,base,funnel,drop,clip,parts,origins};
}

// Local preview only. No writes, requests, identifiers or server data.
export function example(days) {
  const data = {depths:[],events:[],recent:[],totals:[],origins:[]};
  const places = Object.keys(sources), buys = new Set(goals.buy), asks = new Set(goals.ask);
  Object.entries(pages).forEach(([page,config],i)=>{
    const codes = Object.keys(config.sections).map(s=>'s_'+s), marks = Object.keys(config.marks).map(m=>'m_'+m);
    const actions = [
      ['play','buyhero','in0','q1','askdock','ask2','five','buydock'],
      ['look','pick2','cut','dformula','q1','buyhero','next'],
      ['look','pick3','dhmb','dcycle','buydock','ask1','next'],
      ['look','pick1','dorder','dapp','next'],['look','vita','dlabel','tovita','buyend'],
      ['begin','day7','clip7','xircle','pack'],['deckfood','food','sleep','ep4','kitapp','apple','buyclip'],
      ['pick1','clip','next','showroutinex','more','buyclip'],
    ][i];
    const count = [168,52,41,39,32,64,111,96][i]*Math.ceil(days/4);
    const totals = new Map(), origins = new Map();
    const sum = {page,part:'now',views:count,bottom:0,buy:0,ask:0,goal:0,secs:74+i*9};
    for(let v=0;v<count;v++){
      const depth = Math.min(100,((v*43+i*17)%113));
      const trail = codes.map((code,j)=>[code,Math.round(100*j/codes.length)]).filter(([,at])=>at<=depth);
      const far = j => (v*5+i)%(marks.length+4)>j+2;
      const clicked = v%3!==0, film = page==='routinex', plays = film && v%3===1; // หน้าแรก: ฟังถึงไหนนับเฉพาะครั้งที่กดเล่น
      marks.forEach((code,j)=>{if(film ? plays && (!j || far(j)) : far(j))trail.push([code,Math.min(depth,2)]);});
      const rest = film ? actions.slice(1) : actions;
      if(plays) trail.push(['play',2]);
      if(clicked) trail.push([rest[(v*7+Math.floor(v/3))%rest.length],depth]);
      if(clicked && !film && v%5===0) trail.push([actions[0],depth]);
      const unique = new Set();
      for(const [code] of trail){
        const row = totals.get(code) || {page,code,hits:0,views:0};
        row.hits++;
        if (!unique.has(code)) row.views++;
        unique.add(code);
        totals.set(code,row);
      }
      const buy = [...unique].some(c=>buys.has(c)), ask = [...unique].some(c=>asks.has(c));
      if(depth===100) sum.bottom++;
      if(buy) sum.buy++;
      if(ask) sum.ask++;
      if(buy || ask) sum.goal++;
      const source = places[(v*v+i)%7===0?0:(v+i)%places.length];
      const o = origins.get(source) || {page,source,views:0,goal:0};
      o.views++;
      if(buy || ask) o.goal++;
      origins.set(source,o);
      data.depths.push({page,depth,views:1,clicks:Number(clicked)});
      if(v<20) data.recent.push({page,stamp:'ตัวอย่าง '+(v+1),depth,secs:12+(v*29)%240,source,trail:trail.map(pair=>pair.join(':'))});
    }
    data.events.push(...totals.values());
    data.origins.push(...origins.values());
    data.totals.push(sum,{...sum,part:pages[page].until?'old':'before',views:Math.round(count*0.86),bottom:Math.round(sum.bottom*0.7),buy:Math.round(sum.buy*0.72),ask:Math.round(sum.ask*0.9),goal:Math.round(sum.goal*0.75),secs:sum.secs-11});
  });
  return data;
}
