const $=s=>document.querySelector(s), demo=$('#demo'),clip=$('#movie'),viewer=$('#viewer'),play=$('#play'),sound=$('#sound');
const captions=[[0,'ตอนนี้ตัวผมเอง'],[.588,'ก็ทั้งทาน RoutineX'],[2.633,'ทานโปรตีน'],[3.133,'วันละประมาณ 2 ซอง'],[4.368,'แล้วก็ทาน G.U.S.+'],[5.5,'วันเว้นวัน'],[6.348,'']];
const products=['routinex-box-closed','habix-protein-hmb','habix-gus'];
function frame(){
 const t=demo.currentTime,phrase=captions.filter(c=>c[0]<=t).at(-1)[1];
 if($('#subtitle').textContent!==phrase)$('#subtitle').textContent=phrase;
 const product=products[t<2.633?0:t<4.368?1:2],pack=$('#pack');
 if(pack.dataset.p!==product){pack.dataset.p=product;pack.src='/xvisor/img/assets/'+product+'.webp';}
 pack.hidden=t>=6.348;
 $('#fill').style.width=100*t/(demo.duration||7)+'%';
}
demo.ontimeupdate=frame;
function state(){play.textContent=demo.paused?'▶':'Ⅱ';play.setAttribute('aria-label',demo.paused?'เล่นคลิป':'หยุดคลิป');}
demo.onplay=demo.onpause=state;
demo.onerror=()=>{play.disabled=sound.disabled=true;play.textContent='–';play.setAttribute('aria-label','แสดงภาพตัวอย่าง')};
function run(){if(!demo.error)demo.play().catch(state)}
play.onclick=()=>demo.paused?run():demo.pause();
sound.onclick=()=>{demo.muted=!demo.muted;sound.setAttribute('aria-pressed',String(!demo.muted));sound.setAttribute('aria-label',demo.muted?'เปิดเสียง':'ปิดเสียง');if(!demo.muted)run()};
for(const btn of document.querySelectorAll('[data-look]'))btn.onclick=()=>{
 $('#show').dataset.style=btn.dataset.look;
 for(const b of document.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed',String(b===btn));
};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let resume=false;
for(const b of document.querySelectorAll('[data-clip]'))b.onclick=()=>{
 resume=!demo.paused;demo.pause();
 const base=b.dataset.clip==='0'?'/xvisor/108/media/showreel':'/xvisor/img/reels/reel-'+b.dataset.clip;
 clip.poster=base+'.jpg';clip.src=base+'.mp4';$('#fallback').href=clip.src;$('#fallback').hidden=true;
 viewer.showModal();clip.play().catch(()=>{if(clip.error)$('#fallback').hidden=false});
};
clip.onerror=()=>$('#fallback').hidden=false;
viewer.onclick=e=>{if(e.target===viewer||e.target.closest('.close'))viewer.close()};
viewer.onclose=()=>{clip.pause();clip.removeAttribute('src');clip.load();if(resume)run()};
if(!reduced)run();
if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{if(!entry.isIntersecting){if(!demo.paused){demo.dataset.resume='yes';demo.pause()}}else if(demo.dataset.resume&&!viewer.open){delete demo.dataset.resume;run()}}).observe(demo);
