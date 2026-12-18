import {pages} from '../../share/room-map.js';

export const n = v => v.toLocaleString('th-TH');
export const pct = (part,all) => all ? n(Math.round(part*1000/all)/10)+'%' : '—';
export function label(page,code) {
  const {sections,actions} = pages[page];
  return (code.startsWith('s_') ? sections[code.slice(2)] : actions[code])?.[1] || 'รายการเดิม';
}

export function summarize(data,page) {
  const own = row => row.page === page;
  const depths = data.depths.filter(own);
  const reach = min => depths.reduce((v,r)=>v+(r.depth>=min?r.views:0),0);
  const views = reach(0);
  const clicked = depths.reduce((v,r)=>v+r.clicks,0);
  const avg = depths.reduce((v,r)=>v+r.depth*r.views,0)/(views || 1);
  const steps = [0,25,50,75,90,100].map(at=>({at,views:reach(at)}));
  const events = data.events.filter(own);
  const sections = Object.keys(pages[page].sections).map(key=>{
    const code = 's_'+key;
    return {code,views:events.find(e=>e.code===code)?.views || 0};
  });
  const actions = events.filter(e=>!e.code.startsWith('s_')).sort((a,b)=>b.hits-a.hits);
  return {views,clicked,avg,steps,sections,actions,recent:data.recent.filter(own),bottom:reach(100)};
}

// Local preview only. No writes, requests, identifiers or server data.
export function example(days) {
  const data = {depths:[],events:[],recent:[]};
  Object.entries(pages).forEach(([page,config],i)=>{
    const codes = Object.keys(config.sections).map(s=>'s_'+s);
    const actions = [
      ['quick','box','quickbuy','card1','start','coach','clip','buy'],
      ['read','water','item1','dformula','faq1','buy','build'],
      ['read','protein','dhmb','dcycle','buy','control'],
      ['demo','ep4','dorder','dapp','daily'],['item1','domega','dasta','buy','absorb'],
      ['begin','day7','clip7','xircle','pack'],['food','move','sleep','ep4','kitapp','apple','playstore']
    ][i];
    const count = [168,52,41,39,32,64,111][i]*Math.ceil(days/4);
    const totals = new Map();
    for(let v=0;v<count;v++){
      const depth = Math.min(100,((v*43+i*17)%113));
      const trail = codes.map((code,j)=>[code,Math.round(100*j/codes.length)]).filter(([,at])=>at<=depth);
      const clicked = v%3!==0;
      if(clicked) trail.push([actions[(v*7+Math.floor(v/3))%actions.length],depth]);
      if(clicked && v%5===0) trail.push([actions[0],depth]);
      const unique = new Set();
      for(const [code] of trail){
        const row = totals.get(code) || {page,code,hits:0,views:0};
        row.hits++;
        if (!unique.has(code)) row.views++;
        unique.add(code);
        totals.set(code,row);
      }
      data.depths.push({page,depth,views:1,clicks:Number(clicked)});
      if(v<20) data.recent.push({page,stamp:'ตัวอย่าง '+(v+1),depth,trail:trail.map(pair=>pair.join(':'))});
    }
    data.events.push(...totals.values());
  });
  return data;
}
