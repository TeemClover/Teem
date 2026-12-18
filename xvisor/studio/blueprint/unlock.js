const id=k=>document.getElementById(k),form=id('lock'),inside=id('inside'),content=id('content'),pass=id('pass'),submit=form.querySelector('button');
let timer,request;
function lock(){
 clearTimeout(timer);request?.abort();request=null;
 content.replaceChildren();inside.hidden=true;form.hidden=false;pass.value='';id('msg').textContent='';submit.disabled=false;
}
function arm(){clearTimeout(timer);timer=setTimeout(lock,5*60*1000)}
for(const event of ['pointerdown','keydown','scroll'])window.addEventListener(event,()=>{if(!inside.hidden)arm()},{passive:true});
function add(parent,tag,text){const el=document.createElement(tag);el.textContent=text||'';parent.append(el);return el}
function show(data){
 add(content,'h1',data.headline);add(content,'p',data.summary);
 const cards=add(content,'div');cards.className='numbers';
 for(const [n,label] of data.metrics){const card=add(cards,'p');add(card,'strong',n);card.append(document.createTextNode(label))}
 data.sections.forEach(([title,...items],index)=>{
  const panel=add(content,'details');panel.open=index===0;add(panel,'summary',title);
  for(const [h,p] of items){add(panel,'h3',h);add(panel,'p',p)}
 });
 form.hidden=true;inside.hidden=false;arm();window.scrollTo(0,0);id('exit').focus();
}
form.onsubmit=async e=>{
 e.preventDefault();if(submit.disabled)return;
 submit.disabled=true;id('msg').textContent='กำลังตรวจรหัส…';
 const req=request=new AbortController();
 try{
  const response=await fetch('/api/lucky-studio-blueprint',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({password:pass.value}),signal:req.signal});
  pass.value='';if(req!==request)return;
  if(!response.ok){id('msg').textContent=response.status===401?'รหัสไม่ถูกต้อง ลองอีกครั้งครับ':response.status===429?'ลองหลายครั้งเกินไป กรุณารอสักครู่':'ยังเปิดไม่ได้ ลองอีกครั้งครับ';pass.focus();return}
  const data=await response.json();if(req===request)show(data);
 }catch{if(req===request){content.replaceChildren();id('msg').textContent='เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง'}}
 finally{if(req===request){pass.value='';submit.disabled=false;request=null}}
};
id('exit').onclick=()=>{lock();pass.focus()};
window.addEventListener('pagehide',lock);
document.addEventListener('visibilitychange',()=>{if(document.hidden)lock()});
window.addEventListener('keydown',e=>{if(e.key==='Escape')lock()});
lock();
