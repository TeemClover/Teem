import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
const read=p=>readFile(new URL(p,import.meta.url),'utf8');

test('welcome page keeps company exploration separate from personal-service funnels',async()=>{
 const html=await read('index.html');
 assert.match(html,/data-xircle-landing="welcome"/);
 for(const id of ['overview','highlights','band','scale','app','tour','start','more','routine','video-dialog'])assert.ok(html.includes(`id="${id}"`),`missing ${id}`);
 assert.doesNotMatch(html,/<(?:input|form)\b|นัดลอง|ทีมและเอโกะ|ทีม \+ เอโกะ|teambook\.me|\/meet\//);
 assert.doesNotMatch(html,/ห้องความรู้แมวขาว|ห้องแมวขาว/);
 assert.doesNotMatch(html,/รักษาโรค|หายขาด|รับประกันผล|ดีท็อกซ์|ลด\s*\d+\s*กิโล/,'device copy stays inside the communication boundary');
 assert.match(html,/ไม่ใช่เครื่องมือแพทย์/);
 const runtime=await read('welcome.js');
 assert.doesNotMatch(runtime,/localStorage|sessionStorage|setItem\(|XMLHttpRequest|\bfetch\(|sendBeacon|teambook\.me|\/meet\//);
});

test('motion is optional and video players load only after a visitor presses Play',async()=>{
 const html=await read('index.html'),js=await read('welcome.js'),css=await read('welcome.css');
 assert.match(js,/prefers-reduced-motion/);assert.match(css,/prefers-reduced-motion/);
 assert.match(html,/<dialog[^>]+id="video-dialog"/);
 assert.doesNotMatch(html,/<iframe\b/,'video connections require an explicit user action');
 assert.doesNotMatch(html,/<video\b[^>]*\bautoplay\b/,'previews start from the runtime, never before motion preferences are known');
 for(const video of html.matchAll(/<video\b[^>]*>/g)){assert.match(video[0],/\bmuted\b/);assert.match(video[0],/preload="none"/);}
 assert.match(js,/youtube-nocookie\.com\/embed\//);
 for(const id of ['weigh-btn','weigh-status'])assert.ok(html.includes(`id="${id}"`),`missing ${id}`);
 assert.match(html,/id="weigh-status"[^>]*>[^<]*ตัวเลขตัวอย่าง/,'the scale demo is labelled as sample numbers');
});

test('opening film and nine episodes ship in both orientations with local covers and previews',async()=>{
 const html=await read('index.html');
 assert.ok(html.includes('data-play="MU9jlnp__pg"'),'opening film');
 for(const list of ['PLLpWLuBth_ZU','PLbi96bODWmCo'])assert.ok(html.includes(`https://www.youtube.com/playlist?list=${list}`),`playlist ${list}`);
 const episodes=[...html.matchAll(/<a class="ep"[^>]*href="https:\/\/youtu\.be\/([\w-]{11})"[^>]*data-ep="(\d)"[^>]*data-h="([\w-]{11})"[^>]*data-v="([\w-]{11})"/g)];
 assert.equal(episodes.length,9);
 const ids=new Set();
 episodes.forEach(([,href,n,wide,tall],index)=>{assert.equal(Number(n),index+1);assert.equal(href,wide,'the no-script link is the 16:9 upload');assert.notEqual(wide,tall);ids.add(wide).add(tall);});
 assert.equal(ids.size,18,'every upload is listed once');
 for(const chip of html.matchAll(/class="ep-chip"[^>]*href="https:\/\/youtu\.be\/([\w-]{11})"[^>]*data-ep="(\d)"/g))assert.equal(chip[1],episodes[Number(chip[2])-1][3],`story link for EP.${chip[2]} matches the tour`);
 for(let n=1;n<=9;n++)for(const kind of ['h','v'])for(const type of ['mp4','webp'])await access(new URL(`assets/welcome/tour/ep0${n}-${kind}.${type}`,import.meta.url));
 const local=[...html.matchAll(/(?:src|poster|data-src)="(\/xircle\/[^"?#]+)/g)].map(match=>match[1]);
 assert.ok(new Set(local).size>=25,'covers, previews and product images are self-hosted');
 for(const path of new Set(local))await access(new URL(path.replace('/xircle/',''),import.meta.url));
 // pictures and clips that belong to one of the two layouts: every one of them ships, also the tall scenes shared with /routinex/
 const shared=[...html.matchAll(/(?:srcset|data-tall)="(\/(?:xircle|routinex)\/[^"?# ]+)/g)].map(match=>match[1]);
 assert.ok(shared.length>=8,'narrow screens get upright pictures and clips');
 for(const path of new Set(shared))await access(new URL('..'+path,import.meta.url));
 const hero=html.match(/<section class="hero"[\s\S]*?<\/section>/)?.[0]||'';
 const stage=hero.match(/<a class="film-stage"[\s\S]*?<\/a>/)?.[0]||'';
 assert.match(stage,/class="film-label">[^<]*2 นาที/,'the stage itself invites the visitor to play the two-minute film');
 const cards=[...hero.matchAll(/<li class="dk[^"]*" data-pos="(\d)"><a href="#try" data-go="(\w+)"><img src="(\/xircle\/assets\/welcome\/day-\d\d-\d+)\.webp" alt="([^"]+)"[^>]*><video ([^>]*)><\/video>/g)];
 assert.deepEqual(cards.map(card=>card[2]),['home','food','move','sleep'],'the hero tells one day in four cards');
 for(const [,pos,go,file,alt,video] of cards){
  assert.ok(alt.length>8,`card ${pos} is described`);
  assert.ok(html.includes(`data-shot="${go}"`),`card ${pos} opens a screen of the hands-on chapter`);
  assert.match(video,/\bmuted\b/,'the hero clips are silent');assert.match(video,/aria-hidden="true"/,'the hero clips are decoration; the still carries the meaning');
  assert.ok(video.includes(`data-src="${file}.mp4"`),'the clip belongs to its own still');
 }
 assert.match(hero,/class="hero-note">[^<]*ภาพจำลอง/,'the hero pictures are labelled as presentation scenes');
 assert.match(hero,/<a class="btn btn-go" href="https:\/\/buy\.xircle\.health\/[^"]*" data-carry="buy" target="_blank" rel="noopener">/,'the order button leads to the official shop and carries the referral');
 const js=await read('welcome.js');
 assert.match(js,/seen && !d\.hidden && !reduce\(\) && !\(navigator\.connection && navigator\.connection\.saveData\)/,'the hero clips stay off out of view, with reduced motion and with data saver');
});

test('Band scroll sequence ships every frame the runtime asks for and generated scenes are labelled',async()=>{
 const html=await read('index.html'),js=await read('welcome.js');
 const sets=[...js.matchAll(/\['([a-z])', (\d+), \d+\]/g)].map(m=>[m[1],Number(m[2])]);
 assert.deepEqual(sets.map(([set])=>set),['m','w'],'the runtime declares a narrow and a wide set');
 for(const [set,count] of sets){
  assert.ok(count>=24,'the runtime declares how many frames it draws');
  for(let i=0;i<count;i++)await access(new URL(`assets/welcome/band-turn/${set}${String(i).padStart(2,'0')}.webp`,import.meta.url));
  await assert.rejects(access(new URL(`assets/welcome/band-turn/${set}${String(count).padStart(2,'0')}.webp`,import.meta.url)),'no stray frames');
 }
 assert.match(html,/<canvas[^>]+id="band-seq"[^>]+aria-hidden="true"/);
 assert.match(js,/saveData/,'the sequence is skipped for data saver');
 assert.match(html,/class="scene-note"[^>]*>[^<]*ภาพจำลอง/,'the Band sequence is labelled as a presentation scene');
 const highlights=html.match(/<section class="hl"[\s\S]*?<\/section>/)?.[0]||'';
 assert.equal([...highlights.matchAll(/class="hud-note"[^>]*>[^<]*ภาพจำลอง/g)].length,5,'all five highlight cards use generated scenes and each is labelled');
 const allday=html.match(/<figure class="allday[\s\S]*?<\/figure>/)?.[0]||'';
 assert.match(allday,/data-src="\/xircle\/assets\/welcome\/band-sync\.mp4"/,'the 24/7 card plays the dawn sync clip');
 assert.match(allday,/class="hud-note"[^>]*>[^<]*ภาพจำลอง/,'the 24/7 clip is labelled as a presentation scene');
 assert.match(allday,/24\/7/,'the 24/7 card says the Band can stay on');
 assert.match(allday,/ชาร์จสัปดาห์ละครั้ง/,'the 24/7 card carries the owner\'s weekly-charge line');
 assert.doesNotMatch(html,/แบตเตอรี่[^<]{0,40}\d+\s*วัน/,'no battery-day figure is printed while the official pages disagree');
 for(const clip of ['hl-band-w-1.mp4','hl-food-w-1.mp4','hl-sleep-w-1.mp4','hl-week-w-1.mp4'])assert.ok(highlights.includes(`data-src="/xircle/assets/welcome/${clip}"`),`highlight clip ${clip}`);
 for(const video of highlights.matchAll(/<video[^>]*>/g))assert.match(video[0],/data-tall="[^"]+\.mp4"/,'every highlight clip has an upright version for narrow screens');
 const sleep=html.match(/<article class="hl-card hl-sleep"[\s\S]*?<\/article>/)?.[0]||'';
 assert.match(sleep,/<article class="hl-card hl-sleep" data-night="[\d.]+" data-cues="[\d.,]+"/,'the night runs on its own clock and names where each stage starts');
 const cues=sleep.match(/data-cues="([^"]+)"/)[1].split(',').map(Number);
 assert.deepEqual(cues,[...cues].sort((a,b)=>a-b),'the stages come in order');assert.ok(cues[0]===0&&cues.at(-1)<1,'the cues are fractions of the night');
 const sleepRows=new Set([...sleep.matchAll(/data-row="(\w+)"/g)].map(m=>m[1]));
 const cueRows=sleep.match(/data-rows="([^"]+)"/)[1].split(',');
 assert.equal(sleep.match(/data-cues="([^"]+)"/)[1].split(',').length,cueRows.length,'every stage of the night names the row of the app screen it lights');
 for(const row of cueRows)assert.ok(sleepRows.has(row),`the sleep screen has a ${row} row`);
 assert.deepEqual([...sleepRows],['awake','light','rem','deep'],'the sleep screen lists the four stages in the app\'s order');
 assert.match(sleep,/class="app-sleep"[^>]*aria-label="[^"]*ตัวเลขตัวอย่าง/,'the sleep screen is labelled as an example');
 for(const stage of ['หลับตื้น','หลับลึก','REM','ตื่น'])assert.ok(sleep.includes(stage),`sleep card names ${stage}`);
 assert.match(sleep,/class="hud-note"[^>]*>[^<]*ตัวเลขตัวอย่าง/,'sleep numbers are labelled as examples on the card');
 assert.deepEqual([...highlights.matchAll(/<article class="hl-card (hl-\w+)"/g)].map(m=>m[1]),['hl-all','hl-hud','hl-scan','hl-sleep','hl-habit'],'highlights run Band, Scale, Food Scan, Sleep, MaxAge');
 const maxage=html.match(/<article class="hl-card hl-habit"[\s\S]*?<\/article>/)?.[0]||'';
 assert.match(maxage,/<b>MaxAge<\/b>7 วันของคุณ/,'the last card is about MaxAge from seven days');
 for(const part of ['Habit Score 76','Body Composition','ค่าสุขภาพ','อายุจริง','Bio Age','Max Age'])assert.ok(maxage.includes(part),`MaxAge panel shows ${part}`);
 assert.match(maxage,/ไม่ใช่การวินิจฉัยทางการแพทย์/,'the MaxAge panel carries the not-a-diagnosis line');
 assert.doesNotMatch(maxage.match(/<div class="ma-rule"[\s\S]*?<\/div>/)[0],/\d+\s*ปี/,'no age figure is printed for Bio Age or Max Age');
 const food=html.match(/<article class="hl-card hl-scan"[\s\S]*?<\/article>/)?.[0]||'';
 for(const macro of ['โปรตีน','คาร์บ','ไขมัน','พลังงาน'])assert.match(food,new RegExp(`<dt><svg[^>]*><use href="#ic-[pcfk]"/></svg>${macro}</dt>`),`food total for ${macro} carries its icon and its name`);
 const dishes=[...food.matchAll(/<li style="[^"]*" data-p="(\d+)" data-c="(\d+)" data-f="(\d+)"><b>([^<]+)<\/b>/g)].map(m=>({p:+m[1],c:+m[2],f:+m[3],name:m[4]}));
 assert.deepEqual(dishes.map(d=>d.name),['กะเพราไก่ไข่ดาว','ต้มยำกุ้ง','ผัดผักบุ้ง','มะละกอ','สับปะรด'],'every dish is named, and the fruit is split into papaya and pineapple');
 const shown=key=>Number(food.match(new RegExp(`data-sum="${key}">(\\d+)<`))[1]);
 for(const key of ['p','c','f'])assert.equal(dishes.reduce((t,d)=>t+d[key],0),shown(key),`per-dish ${key} adds up to the meal total`);
 assert.equal(dishes.reduce((t,d)=>t+4*d.p+4*d.c+9*d.f,0),shown('k'),'energy is 4, 4 and 9 kcal per gram of the per-dish numbers');
 for(const d of dishes)for(const key of ['p','c','f'])assert.match(food,new RegExp(`<b>${d.name}</b><span class="mm">[\\s\\S]*?<span class="m-${key}">[\\s\\S]*?</i>${d[key]}</span>`),`${d.name} shows its ${key} value`);
 assert.match(food,/class="macro-title">รวมทั้งมื้อ</,'the totals are labelled as the sum of the meal');
 assert.match(html,/class="macro"[^>]*aria-label="[^"]*ตัวเลขตัวอย่าง/,'food numbers are labelled as examples');
 assert.equal([...html.matchAll(/<ul class="week"[^>]*>(.*?)<\/ul>/gs)][0][1].split('<li').length-1,7,'the Habit Score card shows seven days');
 assert.match(maxage,/class="hud-note"[^>]*>[^<]*ตัวเลขตัวอย่าง/,'the Habit Score number is labelled as an example');
 const hud=[...html.matchAll(/<li class="hud-[lr]"[^>]*><b>([^<]+)<\/b>/g)].map(match=>match[1]);
 for(const value of ['น้ำหนัก','ไขมันในร่างกาย','มวลกล้ามเนื้อ','มวลกระดูก','ปริมาณน้ำในร่างกาย'])assert.ok(hud.includes(value),`HUD names ${value}`);
});

test('company download destinations are the verified official store applications',async()=>{
 const {APP_LINKS}=await import('./brand-catalog.js');
 const html=await read('index.html');
 assert.equal(APP_LINKS.download,'https://www.xircle.health/download');
 assert.equal(APP_LINKS.ios,'https://apps.apple.com/th/app/id6785562482');
 assert.equal(APP_LINKS.android,'https://play.google.com/store/apps/details?id=health.xircle.app');
 for(const url of Object.values(APP_LINKS))assert.equal(new URL(url).protocol,'https:');
 for(const key of ['download','ios','android'])assert.ok(html.includes(`href="${APP_LINKS[key]}"`),`missing official app link ${APP_LINKS[key]}`);
});

test('Habix catalogue distinguishes real products from the FIVES selection framework',async()=>{
 const {HABIX_PRODUCTS,ROUTINE_STAGES}=await import('./brand-catalog.js');
 assert.equal(HABIX_PRODUCTS.length,5);
 assert.deepEqual(new Set(HABIX_PRODUCTS.map(p=>p.id)),new Set(['gus','protein-hmb','astamega','vita-matrix','flavor']));
 assert.equal(ROUTINE_STAGES.length,4);
 const control=ROUTINE_STAGES.find(p=>p.letter==='C');assert.ok(control);
 assert.ok(!control.products?.length,'Control describes behavior rather than an invented purchasable product');
 for(const product of HABIX_PRODUCTS){
  assert.ok(product.name&&product.summary&&product.href&&product.source);
  assert.match(product.href,/^\/xircle\/doc\/habix\//);
  assert.doesNotMatch(product.summary,/รักษาโรค|รับประกัน|หายขาด/);
 }
});

test('URL choices are bounded, legacy context is safe, and product paths round-trip without personal invitations',async()=>{
 const {readBrandState,brandURL,visitStation,adjacentStation,PATHS,STATIONS}=await import('./brand-state.js');
 for(const value of ['constructor','__proto__','toString','unknown','sleep&focus=move']){
  const state=readBrandState('https://www.myclover.com/xircle/?entry=compass&focus='+value);
  assert.ok(Object.hasOwn(PATHS,state.focus),`unsafe focus ${value}`);
  assert.doesNotThrow(()=>adjacentStation(state));
 }
 const bounded=readBrandState('/xircle/?path=eat&path=move&moment=bad&device=bad&loop=Z&product=bad&sample=eat,eat,private&trail=signal,private#visit-private');
 assert.equal(bounded.focus,'sleep');assert.equal(bounded.moment,'night');assert.equal(bounded.device,'app');assert.equal(bounded.loop,'A');assert.equal(bounded.product,'gus');assert.deepEqual(bounded.sample,['eat']);assert.deepEqual(bounded.seen,['hello','signal']);assert.equal(bounded.station,'hello');
 assert.equal(readBrandState('/xircle/?entry=compass&focus=food').focus,'eat');
 for(const anchor of ['official-media','download']){const state=visitStation(readBrandState('/xircle/?path=eat&sample=eat,move'),'finish');const url=new URL(brandURL(state,'https://www.myclover.com/xircle/'),'https://www.myclover.com');url.hash=anchor;assert.deepEqual(readBrandState(url.href),state,'non-station anchors/reload retain the active branded room');}
 assert.equal(readBrandState('/xircle/?at=constructor#official-media').station,'hello');assert.equal(readBrandState('/xircle/?at=finish&at=signal#download').station,'hello');
 const clean=new URL(brandURL(readBrandState('/xircle/'),'/xircle/?email=private&health=private&url=https://elsewhere.invalid&return=private&ref=private&category=app&watch=Eypp369NiH4'),'https://www.myclover.com');
 for(const key of ['email','health','url','return','ref'])assert.equal(clean.searchParams.has(key),false);
 assert.equal(clean.searchParams.get('category'),'app');assert.equal(clean.searchParams.get('watch'),'Eypp369NiH4');
 for(const query of ['?category=app&category=band&watch=Eypp369NiH4&watch=Ya94RJWqp1c','?category=private&watch=<script>']){const url=new URL(brandURL(readBrandState('/xircle/'),'/xircle/'+query),'https://www.myclover.com');assert.equal(url.searchParams.has('category'),false);assert.equal(url.searchParams.has('watch'),false);}
 for(const [hash,station] of [['sleep','signal'],['eat','signal'],['move','signal'],['devices','connect'],['routine','routine'],['start','finish']])assert.equal(readBrandState('/xircle/#'+hash).station,station);
 for(const focus of Object.keys(PATHS)){
  let state=readBrandState('/xircle/?path='+focus);for(const station of PATHS[focus])state=visitStation(state,station);
  assert.equal(new Set(state.seen).size,STATIONS.length);assert.equal(adjacentStation(state),'finish');
  const href=brandURL(state,'https://www.myclover.com/xircle/?watch=Eypp369NiH4&category=app&invite=123&notebook=create&mode=join&c=42');
  const url=new URL(href,'https://www.myclover.com');assert.equal(url.searchParams.get('watch'),'Eypp369NiH4');assert.equal(url.searchParams.get('category'),'app');
  for(const key of ['invite','notebook','mode','c'])assert.equal(url.searchParams.has(key),false);
  assert.deepEqual(readBrandState(href),state);
 }
});

test('English is a dictionary over the Thai page: every visible Thai text has a translation, the tour is hidden and Play opens the English film',async()=>{
 const html=await read('index.html'),css=await read('welcome.css'),js=await read('welcome.js'),src=await read('welcome.en.js');
 const win={};new Function('window',src)(win);
 const EN=win.XIRCLE_EN;
 assert.ok(EN&&EN.t&&EN.rules&&EN.title,'the dictionary loads');
 assert.ok(html.indexOf('welcome.en.js')<html.indexOf('welcome.js?'),'the dictionary loads before the runtime');
 assert.match(html,/<button class="lang" id="lang" type="button"[^>]*hidden>EN<\/button>/,'the switch is a button that stays hidden until the runtime is ready');
 assert.match(html,/data-play="MU9jlnp__pg"[^>]*data-play-en="SKO2pAW8xMs"[^>]*data-title-en="[^"]+"/,'the film link carries the English upload');
 assert.equal(EN.film.id,'SKO2pAW8xMs');
 assert.match(css,/html\[lang=en\] #tour,html\[lang=en\] \.ep-chip,html\[lang=en\] \.nav-links a\[href="#tour"\]\{display:none!important\}/,'the Thai-only tour and its links are hidden in English');
 assert.match(js,/history\.replaceState/,'the language choice lives in the address');
 assert.doesNotMatch(js,/localStorage|sessionStorage|document\.cookie/,'the language choice is not stored on the device');
 const thai=/[\u0E00-\u0E7F]/,norm=text=>text.replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
 const known=text=>Object.prototype.hasOwnProperty.call(EN.t,text)||EN.rules.some(([re])=>re.test(text));
 const body=html.slice(html.indexOf('<body'))
  .replace(/<section class="tour"[\s\S]*?<\/section>/,'')
  .replace(/<a class="ep-chip"[\s\S]*?<\/a>/g,'')
  .replace(/<script[\s\S]*?<\/script>/g,'');
 const missing=new Set();
 for(const match of body.matchAll(/>([^<>]+)</g)){const text=norm(match[1]);if(text&&thai.test(text)&&!known(text))missing.add(text);}
 for(const match of body.matchAll(/\s(?:aria-label|alt|title)="([^"]+)"/g)){const text=norm(match[1]);if(thai.test(text)&&!known(text))missing.add(text);}
 for(const name of ['data-now','data-title']){for(const match of body.matchAll(new RegExp(`\\s${name}="([^"]+)"`,'g'))){const text=norm(match[1]);if(thai.test(text)&&text!=='ทัวร์ 9 ตอน'&&text!=='XIRCLE ดูอะไรได้บ้าง? ครบทุกฟังก์ชันใน 2 นาที'&&!known(text))missing.add(text);}}
 missing.delete('ทัวร์ 9 ตอน');
 assert.deepEqual([...missing],[],'Thai texts on the page without an English line in welcome.en.js');
 for(const [th,en] of Object.entries(EN.t))assert.ok(!thai.test(en),`the English for "${th}" has no Thai left in it`);
});
