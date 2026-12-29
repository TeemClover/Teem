// Stable codes are the only event vocabulary, shared by the browser, API and report.
// Each entry contains a selector and an editorial label. Never read rendered text.
//
// sections  หัวข้อที่ขึ้นจอ (ในข้อมูลขึ้นต้นด้วย s_)      actions  ปุ่มและลิงก์ที่กด ตัวแรกที่ตรงได้ไป
// marks     จังหวะที่หน้าเว็บบอกเองผ่าน event "rx:mark" เช่น คลิปดูถึงครึ่ง (ในข้อมูลขึ้นต้นด้วย m_)
// funnel    เส้นทางจากเปิดหน้าถึงสั่งซื้อ เรียงตามหน้า ใช้ในหน้ารายงาน
// old       รหัสของหน้ารุ่นก่อน 29 ธ.ค. 2569 เก็บไว้อ่านข้อมูลเดิม ห้ามเอารหัสเดิมไปใช้ความหมายใหม่
// since     เวลาที่หน้ารุ่นนี้ขึ้นเว็บ รายงานนับตั้งแต่เวลานี้ จึงไม่ปนกับหน้าเดิม
// until     เวลาที่หน้ารุ่นก่อนเลิกใช้ ก่อนหน้านั้นคือ "หน้าเดิม" ในรายงาน ใช้เทียบว่าหน้าใหม่ดีขึ้นไหม
// past      หัวข้อของหน้ารุ่นก่อน เรียงตามหน้า
export const limit = 80;
// เครื่องของทีมงานปิดการนับได้จากหน้ารายงาน เก็บแค่ค่านี้ค่าเดียวในเครื่อง ไม่มีรหัสเครื่องหรือรหัสคน
export const off = 'myclover.stat.off';
const rows = (keys, make) => Object.fromEntries(keys.map(make));
const rooms = ['absorb','build','control','daily'];
const letters = 'ABCD';
// หน้าแรก ห้อง A B C D และ Xircle: ยกเครื่อง 29 ธ.ค. แล้วย้ายรีวิวกับเพิ่มปุ่มสั่งซื้อ 30 ธ.ค. จึงเริ่มนับใหม่
// แก้หน้าครั้งใหญ่รอบหน้า ให้เลื่อน since กับ until มาเป็นเวลาที่ขึ้นเว็บรอบนั้น
const version = { since:'2026-12-30T04:10:00+07:00', until:'2026-12-29T21:10:00+07:00' };

// ช่องทางที่มา บอกได้แค่ประเภท ไม่เก็บที่อยู่เว็บหรือลิงก์
export const sources = {
  line:'LINE', facebook:'Facebook', instagram:'Instagram', tiktok:'TikTok', youtube:'YouTube', search:'ค้นหา',
  site:'หน้าอื่นในเว็บเรา', link:'เว็บอื่น', direct:'เปิดลิงก์ตรง',
};
// ปุ่มที่นับว่า "สั่งซื้อ" กับ "ทักถาม" ใช้ความหมายเดียวกันทุกหน้า
export const goals = {
  buy:['buyhero','buyfaq','buyclip','buylook','buydock','buyend','float','buy','topbuy','endbuy','kitbuy','quickbuy'],
  ask:['ask1','ask2','ask3','ask4','line'],
};

const common = {
  float:['#mc-buy','สั่งซื้อ · ปุ่มลอย'],
  ...rows(rooms,(key,i)=>[key,['a[href^="/routinex/'+key+'/"],a[href^="../'+key+'/"]','ไปห้อง '+letters[i]+' · '+key]]),
  start:['a[href^="/routinex/start/"]','เริ่ม 28 วัน'],
  home:['a[href^="/routinex/"]','หน้าแรก RoutineX'],
  docs:['a[href^="/xircle/doc/"]','เอกสารอ้างอิง'],
  xircle:['a[href^="/xircle/"]','ไปหน้า Xircle'],
  review:['a[href^="/review/"]','ดูรีวิว'],
  line:['a[href^="https://lin.ee/"]','ติดต่อ LINE'],
  share:['[data-share-page]','แชร์หน้านี้'],
  dl:['a[href^="https://www.xircle.health/download"]','ดาวน์โหลด Xircle'],
  skip:['a.skip','ข้ามไปเนื้อหา'],
};
const lesson = rows(Array.from({length:9},(_,i)=>i+1), n=>['ep'+n,['[data-ep="'+n+'"],a[href^="/xircle/?ep='+n+'"]','เปิดบทเรียน EP.'+n]]);
const topics = {
  micro:'จุลินทรีย์', formula:'สูตรผลิตภัณฑ์', body:'ความเชื่อมโยงของร่างกาย', pre:'พรีไบโอติก',
  cycle:'วงจรกล้ามเนื้อ', basics:'พื้นฐาน 3 เรื่อง', hmb:'โปรตีนกับ HMB', order:'ลำดับการกิน', move:'การขยับ',
  sleep:'การนอน', coach:'การให้คะแนน', trio:'อุปกรณ์ทั้งสาม', app:'แอป', band:'Band', scale:'Scale',
  food:'อาหาร', omega:'โอเมกา', asta:'แอสตาแซนธิน', dek:'วิตามิน D', minerals:'แร่ธาตุ', two:'สองสูตร', vitc:'วิตามิน C',
  label:'ปริมาณทุกตัว', src:'แหล่งข้อมูล',
};
// ปุ่มสั่งซื้อ ถามก่อน และแผ่นคำถาม หน้าตาเดียวกันทั้งหน้าแรกและห้อง
const closing = asks => ({
  buyhero:['.first-buy','สั่งซื้อ · จอแรก'], buyfaq:['#faq [data-buy]','สั่งซื้อ · ในคำถาม'], buydock:['#dock [data-buy]','สั่งซื้อ · แถบล่าง'], buyend:['#order [data-buy]','สั่งซื้อ · ท้ายหน้า'],
  askdock:['#dock [data-ask]','เปิดแผ่นถามก่อน · แถบล่าง'], askend:['#order [data-ask]','เปิดแผ่นถามก่อน · ท้ายหน้า'],
  ...rows(asks,(q,i)=>['ask'+(i+1),['#ask .asks a:nth-of-type('+(i+1)+')','ทักถาม · '+q]]),
  gotbox:['a.film__start,.foot a[href^="/routinex/start/"]','ได้กล่องแล้ว'],
  close:['[data-close]','ปิดแผ่นหรือคลิป'],
});
const questions = list => rows(list,(q,i)=>['q'+(i+1),['#faq details:nth-of-type('+(i+1)+') summary','คำถาม · '+q]]);
const goal = ['ทักถามหรือกดสั่งซื้อ','goal','คนเห็นปุ่มแล้วแต่ยังไม่กด ดูคำถามที่ถูกเปิดมากที่สุด แล้วตอบเรื่องนั้นให้ชัดก่อนถึงปุ่ม'];

/* ----- ห้อง A B C D ----- */
const room = {
  absorb:{ quiz:['ไม่ได้กินเลย','มีบ้าง แต่ไม่ครบ','ครบทุกมื้อ'], clip:2,
    faq:['กินผักอยู่แล้ว ต้องมีไหม','โพรไบโอติกกับพรีไบโอติก','ทุกคนต้องกินไหม','ต่างจากที่เคยกินอย่างไร'],
    ask:['ควรเริ่มที่ใยอาหารไหม','รสชาติเป็นยังไง','ราคาเท่าไร','กินยาประจำอยู่'] },
  build:{ quiz:['กาแฟดำ','ขนมปังขาว','ไข่ไก่'], clip:3,
    faq:['ไม่ได้ออกกำลังกาย ได้อะไร','แพ้นมหรือถั่วเหลือง','ใครไม่ควรกิน','กินไข่กับปลาอยู่แล้ว'],
    ask:['โปรตีนถึงไหม','รสชาติเป็นยังไง','ราคาเท่าไร','มีโรคประจำตัว'] },
  control:{ quiz:['กิน','ขยับ','นอน'], clip:4,
    faq:['ไม่มี Band หรือ Scale เริ่มได้ไหม','ต้องเลิกกินข้าวไหม','ต้องถ่ายรูปทุกมื้อไหม','ตัวเลขแม่นแค่ไหน'],
    ask:['เริ่มแก้เรื่องไหนก่อน','ต้องมี Band หรือ Scale ไหม','ไม่มีเวลาออกกำลังกาย','ราคาเท่าไร'] },
  daily:{ quiz:['ปลาทะเล','ผักใบเขียว','ผลไม้','ไข่','ถั่ว เมล็ดพืช'], clip:1,
    faq:['กินตอนไหน กินอย่างไร','กินปลาและผักประจำ ยังต้องใช้ไหม','มาจากสาหร่ายทั้งหมดไหม','แต่ละตัวมีกี่มิลลิกรัม','มีโรคประจำตัวหรือกินยา'],
    ask:['กินวิตามินตัวอื่นอยู่','มีโรคประจำตัวหรือกินยา','หนึ่งกล่องมีอะไรบ้าง','ราคาเท่าไร'] },
};
const chapters = [0,1,2,3,4];
function product(page,i) {
  const own = room[page], last = page==='daily';
  const beats = last ? [2,3] : [2,3,4];
  return {
    title:letters[i]+' · '+['Absorb','Build','Control','Daily'][i], path:'/routinex/'+page+'/', ...version,
    past:[...chapters.map(n=>'s_ch'+n),'s_lab','s_glance','s_topics',...(page==='build'?[]:['s_faq']),'s_end','s_next'],
    sections:{
      story:['#story','ฉากเข้าไปดูข้างใน'], quiz:['#quiz','คำถามชวนคิด'], pack:['#pack',page==='control'?'แอปและอุปกรณ์':'ซองจริง'],
      ...(last?{vita:['#vita','ในแคปซูล Vita Matrix'],worth:['#worth','ความคุ้ม 3 เม็ด']}:{use:['#use',page==='control'?'เริ่มจากตรงไหน':'กินยังไง']}),
      faq:['#faq','คำถามที่พบบ่อย'],
      ...(last?{four:['#four','สรุป 4 ห้อง']}:{next:['#next','ไปห้องถัดไป']}),
      order:['#order','สั่งซื้อ · ท้ายหน้า'],
    },
    actions:{
      look:['.port__hit','แตะเข้าไปดูข้างใน'],
      ...rows(own.quiz,(a,n)=>['pick'+(n+1),['#quiz .opt:nth-of-type('+(n+1)+')','ตอบ · '+a]]),
      ...(last?{vita:['#vita button','แตะดูวิตามินทีละตัว'],tovita:['a[href="#vita"]','ไปดู Vita Matrix']}:{}),
      cut:['[data-cut]','ฟังคุณทอมเล่าเรื่องนี้'], full:['#clip a[href^="/routinex/"]','ไปฟังทั้งคลิป'],
      next:['#next','ไปห้องถัดไป'],
      ...questions(own.faq), ...closing(own.ask),
      ...rows(Object.keys(topics),key=>['d'+key,['[data-dd="'+key+'"],[data-dd-next="'+key+'"]','อ่าน · '+topics[key]]]),
      ...lesson, ...common,
      shop:['a[href^="https://www.xircle.health/products/"]','ไปร้านทางการของ Xircle'], external:['a[href^="https://"]','เปิดแหล่งข้อมูลภายนอก'],
    },
    marks:{ ...rows(beats,n=>['d'+n,'ฉากที่ '+n]), quiz:'ตอบคำถามชวนคิดแล้ว', ...(last?{vita:'แตะดูวิตามินแล้ว'}:{}), play:'เล่นคลิปคุณทอม', ['c'+own.clip]:'ฟังคลิปเกิน 4 วินาที' },
    funnel:[['เห็นฉากแรก','s_story'],['ตามไปจนจบฉาก','m_d'+beats.at(-1),'ฉากอาจยาวหรือช้าไป ลองลดระยะเลื่อนหรือสลับฉากที่น่าสนใจขึ้นก่อน'],
      ['ตอบคำถามชวนคิด','m_quiz','คำถามอาจยังไม่ชวนกด ลองเปลี่ยนคำถามหรือลดตัวเลือก'],
      [page==='control'?'เห็นแอปและอุปกรณ์':'เห็นซองจริง','s_pack','คนออกก่อนเห็นสินค้า ลองดึงซองจริงขึ้นมาให้เร็วขึ้น'],
      ...(last?[['เห็นในแคปซูล Vita Matrix','s_vita','เรื่องแอสตาแซนธินอาจกินที่มาก ลองสลับ Vita Matrix ขึ้นก่อน']]:[]),
      ['เห็นคำถามที่พบบ่อย','s_faq','เนื้อหากลางหน้าอาจยาวไป'],['เห็นปุ่มสั่งซื้อท้ายหน้า','s_order','คนอ่านคำถามแล้วออก ดูว่าคำถามไหนถูกเปิดมากที่สุด'],goal],
    old:{
      ...rows(chapters,n=>['s_ch'+n,'เรื่องราว · ตอน '+(n+1)]), s_lab:'ทดลองใช้งาน', s_glance:'ข้อมูลสรุป', s_topics:'เลือกอ่านเพิ่มเติม', s_end:'สรุปท้ายห้อง', ...(last?{s_next:'ไปหน้าถัดไป'}:{}),
      topbuy:'สั่งซื้อ · แถบบน', endbuy:'สั่งซื้อ · ท้ายห้อง', buy:'สั่งซื้อ · เนื้อหา', read:'สลับโหมดอ่าน', sources:'ดูแหล่งข้อมูล', replay:'ดูซ้ำ',
      more:'ข้ามไปส่วนรายละเอียด', story:'ดูเรื่องราว', ...rows(chapters,n=>['go'+n,'ข้ามไปตอน '+(n+1)]), ...rows([1,2,3,4,5,6,7,8],n=>['faq'+n,'คำถามที่ '+n+' (หน้าเดิม)']),
      info:'ดูคำอธิบาย', water:'ทดลอง · น้ำ 150 มล.', light:'ทดลอง · น้ำ 250–300 มล.', ...rows(['เวย์','ถั่วเหลือง','ถั่วลันเตา'],(name,j)=>['gram'+j,'ทดลองเพิ่ม · '+name]),
      protein:'ทดลองเพิ่มโปรตีน', ...rows(last?['AstaMega+','Vita Matrix']:['ใยอาหาร','กีวี','รสหวาน'],(name,j)=>['item'+(j+1),'สำรวจ · '+name]),
      detail:'สำรวจส่วนผสม', demo:'ลองใช้ Xircle',
    },
  };
}

const days = [0,3,7,14,21,28];
const parts = [[0,'กินเองมา 6 เดือน'],[29,'5 มาตรฐานที่ใช้คัดสาร'],[91,'ในซองมีอะไรบ้าง'],[152,'ทำไมซองเดียวพอ'],[184,'ทำไมกินอย่างเดียวไม่พอ'],[238,'ค่าร่างกายที่วัดไว้']];
export const pages = {
  routinex:{
    title:'RoutineX', path:'/routinex/', ...version, past:['s_top',...rooms.map(k=>'s_'+k),'s_all','s_quick','s_coach','s_clip','s_recap','s_end'],
    sections:{
      film:['#film','คลิปคุณทอม'], quick:['#quick','สรุป 1 นาที'], proof:['#proof','รีวิวผู้ใช้จริง'], inbox:['#inbox','เปิดกล่องดูข้างใน'],
      ...rows(rooms,(key,i)=>[key,['#'+letters[i].toLowerCase(),'แนะนำ '+letters[i]+' · '+key]]),
      coach:['#coach','โค้ชและวันแรก'], faq:['#faq','คำถามก่อนสั่งซื้อ'], order:['#order','สั่งซื้อ · ท้ายหน้า'],
    },
    actions:{
      play:['[data-film-play]','เล่นคลิปคุณทอม'], noclip:['.film__skip','ข้ามคลิป อ่านสรุป'],
      ...rows(parts,([at,name],i)=>['part'+i,['#film [data-at="'+at+'"]','ฟังเฉพาะเรื่อง · '+name]]),
      again:['[data-film-again]','ฟังคลิปอีกครั้ง'], openbox:['#film a[href="#inbox"]','ฟังจบ แล้วไปเปิดกล่อง'], along:['.film__more','เลื่อนอ่านไปด้วย'],
      pause:['[data-now-toggle]','หยุดหรือเล่นต่อ · แถบฟัง'], toclip:['[data-now-back]','กลับไปดูคลิป'],
      five:['#quick summary','ดูครบ 5 ข้อ'],
      ...rows(rooms,(k,i)=>['in'+i,['#'+letters[i].toLowerCase()+' a[href^="/routinex/'+k+'/"]','เข้าห้อง '+letters[i]+' จากหน้าแรก']]),
      meet:['#coach a[href^="/routinex/start/"]','ไปพบโค้ชซิง'], tile:['#proof .tile','กดคลิปรีวิวในหน้า'], proof:['[data-proof-all]','ดูคลิปรีวิวทั้งหมด'],
      ...questions(['ราคาเท่าไร','แต่ละวันต้องทำอะไร','ต้องมี Band หรือ Scale ไหม','ใครควรถามแพทย์ก่อน','28 วันเห็นผลแน่ไหม']),
      ...closing(['แบบฉันเหมาะไหม','ราคาเท่าไร','กินยาประจำอยู่','อยากฟังคนที่ใกล้เคียง']),
      ...common,
    },
    marks:{ play:'เล่นคลิปคุณทอม', v10:'ฟังรวม 10%', v25:'ฟังรวม 25%', v50:'ฟังรวม 50%', v75:'ฟังรวม 75%', v90:'ฟังรวม 90%', end:'ถึงท้ายคลิป',
      ...rows(parts,([,name],i)=>['c'+i,'ฟัง · '+name]) },
    clip:['play','v10','v25','v50','v75','v90'],
    funnel:[['เห็นคลิปคุณทอม','s_film'],['เห็นสรุป 1 นาที','s_quick','คนออกตั้งแต่จอแรก ลองเปลี่ยนประโยคเปิดหรือภาพของคลิป'],['เห็นรีวิว','s_proof','สรุป 1 นาทีอาจยาวไป ลองตัดให้สั้นลง'],
      ['เปิดกล่องดูข้างใน','s_inbox','รีวิวอาจยังไม่ชวนเลื่อนต่อ ลองเปลี่ยนคลิปหรือลดความสูงของช่วงนี้'],['อ่านถึงห้อง D','s_daily','ช่วง A B C D อาจยาวไป ดูว่าคนหยุดที่ห้องไหน'],
      ['เห็นปุ่มสั่งซื้อท้ายหน้า','s_order','คนอ่านคำถามแล้วออก ดูว่าคำถามไหนถูกเปิดมากที่สุด'],goal],
    old:{
      s_top:'เปิดกล่อง (หน้าเดิม)', s_all:'ชุดรวม (หน้าเดิม)', s_clip:'คลิปเปิดกล่อง (หน้าเดิม)', s_recap:'ทบทวน A B C D (หน้าเดิม)', s_end:'สั่งซื้อและรีวิว (หน้าเดิม)',
      inbox:'ดูในกล่อง', box:'เปิดกล่อง', quick:'สรุป 1 นาที', begin:'เริ่ม · แถบบน',
      ...rows(rooms,(k,i)=>['peek'+i,'ดูตัวอย่าง '+letters[i]]), ...rows(rooms,(k,i)=>['card'+i,'ห้อง '+letters[i]+' · สรุป 1 นาที']),
      ...rows(rooms,(k,i)=>['tab'+i,'แท็บสรุป '+letters[i]]), ...rows(rooms,(k,i)=>['go'+i,'เลื่อนไป '+letters[i]]),
      prev:'สรุปก่อนหน้า', next:'สรุปถัดไป', kitbuy:'สั่งซื้อ · ในกล่อง', quickbuy:'สั่งซื้อ · สรุป 1 นาที', buy:'สั่งซื้อ · ท้ายหน้า (หน้าเดิม)', jump:'ไปคลิปเปิดกล่อง',
      coach:'เล่นคลิปโค้ช', clip:'เล่นคลิปเปิดกล่อง', ...rows([18,115,172],(t,i)=>['clip'+t,'ข้ามไป '+['0:18','1:55','2:52'][i]]),
    },
  },
  ...rows(rooms,(k,i)=>[k,product(k,i)]),
  start:{
    title:'เริ่ม 28 วัน', path:'/routinex/start/',
    sections:{
      top:['#top','ได้รับกล่องแล้ว'], today:['#today','วันนี้ทำอะไร'], coach:['#coach','พบโค้ชซิง'],
      ...rows(days,n=>['day'+n,['#day'+n+' summary','หัวข้อวันที่ '+n]]),
      pack:['#pack','ซองประจำวัน'], together:['#together','ทำไปด้วยกัน']
    },
    actions:{
      road:['a[href="#road"]','ดูแผน 28 วัน'], box:['[data-open-box]','เปิดกล่อง'], begin:['#startToday','เริ่มวันนี้'],
      now:['#nowGo','ไปกิจกรรมวันนี้'], reset:['#resetStart','ตั้งวันใหม่'], next:['#nextRound','เริ่มรอบใหม่'],
      transfer:['.rx-move summary','ย้ายเครื่อง'], copy:['#copyMove','คัดลอกรหัสย้าย'], use:['#useMove','ใช้รหัสย้าย'], confirm:['#confirmMove','ยืนยันย้าย'],
      ...rows(days,n=>['day'+n,['#day'+n+' summary','เปิดหรือพับวันที่ '+n]]),
      ...rows(days,n=>['clip'+n,['#day'+n+' .clip__btn','เล่นคลิปวันที่ '+n]]),
      coach:['.clip__btn','เล่นคลิปโค้ช'], yt:['.clip__yt','ดูบน YouTube'], send:['[data-msg-send]','เปิดแชต'], msg:['[data-msg-copy]','คัดลอกข้อความ'],
      pack:['[data-parity]','สลับวันของซอง'], sachet:['[data-s]','ดูซอง'], ...common
    },
    marks:{},
    funnel:[['ได้รับกล่องแล้ว','s_top'],['เห็นวันนี้ทำอะไร','s_today','ลองให้ปุ่มเริ่มอยู่ในจอแรก'],['เห็นซองประจำวัน','s_pack','แผนรายวันอาจยาวไป'],['ทำไปด้วยกัน','s_together','']],
    old:{},
  },
  xircle:{
    title:'Xircle', path:'/xircle/', ...version, past:['intro','demo','features','day','band','scale','app','tour','start','more'].map(k=>'s_'+k),
    sections:{
      intro:['#overview','ภาพเปิด'], demo:['#try','ลองใช้ก่อนโหลด'], features:['#highlights','ฟีเจอร์เด่น'],
      ...rows([['all','Band'],['hud','Scale'],['scan','AI Food Scan'],['sleep','การนอน'],['habit','MaxAge']],([k,name],i)=>['card'+(i+1),['#highlights .hl-'+k,'การ์ด · '+name]]),
      day:['#first-day','วันแรก'], band:['#band','Xircle Band'], scale:['#scale','Xircle Scale'], app:['#app','แอป Xircle'], myday:['#day','หนึ่งวันในแอป'], score:['#score','คะแนนและ MaxAge'],
      tour:['#tour','บทเรียน'], start:['#start','เริ่มใช้งาน'], order:['#order','สั่งซื้อ · ท้ายหน้า'], more:['#more','เรียนรู้ต่อ']
    },
    actions:{
      lang:['#lang','เปลี่ยนภาษา'], film:['.film-stage','เล่นวิดีโอแนะนำ'],
      buyhero:['#overview [data-carry="buy"]','สั่งซื้อ · ภาพเปิด'], buyclip:['#video-dialog [data-carry="buy"]','สั่งซื้อ · ใต้คลิป'],
      buylook:['.look-buy','สั่งซื้อ · เลือกสี Band'], buyend:['#order [data-carry="buy"]','สั่งซื้อ · ท้ายหน้า'],
      ...rows([['home','เริ่มวัน'],['food','กิน'],['move','ขยับ'],['sleep','นอน']],([k,name])=>['deck'+k,['#deck [data-go="'+k+'"]','ภาพเปิด · '+name]]),
      trial:['#overview .hero-next','ลองใช้แอป · ภาพเปิด'], dish:['#try .xc-dishes button','ลองกดเมนูอาหาร'], dots:['.hl-dot','เลื่อนการ์ดฟีเจอร์'],
      ...rows(['band','scale','app','tour','more','start','try'],(k,i)=>['go'+k,['a[href="#'+k+'"]','ไปที่ '+['Band','Scale','แอป','บทเรียน','เรียนรู้ต่อ','เริ่มใช้งาน','ทดลอง'][i]]]),
      // หน้าแรกของแอปใช้รหัส tryhome เพราะ home เป็นลิงก์ไป RoutineX อยู่แล้ว
      ...rows(['home','food','move','sleep'],(k,i)=>[i?k:'tryhome',['[data-shot="'+k+'"]','ทดลอง · '+['หน้าแรก','กิน','ขยับ','นอน'][i]]]),
      watch:['#xc-watch','ดูวิธีใช้ 1 นาที'], weigh:['#weigh-btn','ทดลองชั่ง'], color:['[data-color]','เปลี่ยนสี Band'],
      ...lesson, play:['#tour-open','เล่นตอนที่เลือก'], ok:['#xc-ok','ทำได้แล้ว'], help:['#xc-help','ให้ X-VISOR ช่วย'],
      copy:['#xc-copy','คัดลอกลิงก์ตอน'], back:['#xc-back','กลับไปวันที่ 7'], note:['#xc-note','คัดลอกข้อความขอความช่วยเหลือ'],
      ...rows(['app','band','scale','all'],(k,i)=>['kit'+k,['[data-kit="'+k+'"]','เลือก · '+['มือถือ','Band','Scale','ครบชุด'][i]]]),
      apple:['a[href^="https://apps.apple.com"]','ไป App Store'], playstore:['a[href^="https://play.google.com"]','ไป Play Store'],
      ...rows(['NYJJ75-hJiQ','0D8C6kEIE4c','w31zX_f5iqI','4WHeeCpmxuM'],(k,i)=>['how'+i,['[data-play="'+k+'"]','วิธีติดตั้ง · '+['iOS','Android','Band','Scale'][i]]]),
      close:['#player-close','ปิดคลิป'], prev:['#player-prev','ตอนก่อนหน้า'], next:['#player-next','ตอนถัดไป'],
      yt:['#player-yt,a[href^="https://www.youtube.com/playlist"]','เปิด YouTube'],
      learn:['a[href^="/xircle/learn/"]','เรียนรู้ Xircle'], hardware:['a[href^="/xircle/hardware/"]','ดูอุปกรณ์'],
      products:['a[href^="https://www.xircle.health/products/"]','ดูผลิตภัณฑ์'], ...common,
      site:['a[href^="https://www.xircle.health/"]','เว็บไซต์ Xircle']
    },
    marks:{},
    funnel:[['เห็นภาพเปิด','s_intro'],['เห็นช่วงลองใช้แอป','s_demo','คนออกตั้งแต่จอแรก ลองเปลี่ยนภาพเปิดหรือประโยคเปิด'],['เห็นการ์ดฟีเจอร์','s_features','ช่วงลองใช้แอปอาจยังไม่ชวนเลื่อนต่อ'],
      ['เห็น Band','s_band','การ์ดฟีเจอร์อาจยาวไป ดูว่าคนหยุดที่การ์ดไหน'],['เห็นแอป','s_app','ช่วง Band ยาวที่สุดของหน้า ลองลดระยะเลื่อน'],['เห็นช่วงเริ่มใช้งาน','s_start','ลองย่อช่วงบทเรียน'],
      ['เห็นปุ่มสั่งซื้อท้ายหน้า','s_order','คนได้ข้อมูลครบแล้วออก ลองย้ายปุ่มสั่งซื้อขึ้นก่อนช่วงติดตั้ง'],goal],
    old:{hero:'ดูฟีเจอร์เด่น'},
  },
  // หน้าอยู่ใน repo cloverx-office (review-site) เสิร์ฟใต้เว็บเดียวกัน
  review:{
    title:'รีวิว', path:'/review/', away:true,
    sections:{ hero:['#hero','ภาพเปิด'], rail:['#rail','เลือกสินค้า'], wall:['#grid','ผนังคลิป'], end:['#start','ชวนเริ่มท้ายหน้า'] },
    actions:{
      ...rows([1,2,3],n=>['pick'+n,['#picks .pick:nth-child('+n+')','คลิปแนะนำใบที่ '+n]]),
      cover:['#drift span','แตะปกที่เลื่อน'], clip:['#grid .card','เปิดคลิปจากผนัง'], next:['#next','คลิปถัดไป'],
      buyclip:['.player-go .buy','สั่งซื้อ · ใต้คลิป'], buyend:['#start .buy','สั่งซื้อ · ท้ายหน้า'],
      about:['#about','รู้จักสินค้า · ใต้คลิป'], seebox:['#start a[href^="/routinex/"]','ดู RoutineX · ท้ายหน้า'], src:['#meta .src','ดูบนช่องต้นฉบับ'],
      ...rows([['all','ทั้งหมด'],['xircle','XIRCLE'],['routinex','RoutineX'],['habix','HabiX'],['community','กิจกรรม']],([k,name])=>['show'+k,['#rail [data-p="'+k+'"]','เลือกดู · '+name]]),
      showone:['#subrail [data-p]','เลือกดู · สินค้าย่อย'], channel:['[data-ch]','กรองช่องทาง'], sort:['[data-sort]','เรียงคลิป'],
      more:['#more','ดูเพิ่ม'], close:['#close','ปิดคลิป'], logo:['.brand','โลโก้'], ...common
    },
    marks:{clip:'เปิดคลิปแรก',clip3:'เปิดครบ 3 คลิป',clip7:'เปิดครบ 7 คลิป'},
    funnel:[['เห็นภาพเปิด','s_hero'],['เปิดดูอย่างน้อย 1 คลิป','m_clip','ลองเปลี่ยนคลิปแนะนำสามใบแรกหรือประโยคบนการ์ด'],['เปิดดูครบ 3 คลิป','m_clip3','คลิปแรกอาจยาวไป ลองเลือกคลิปสั้นขึ้นก่อน'],goal],
    old:{},
  },
};

/** ชื่อไทยของรหัส ใช้ในรายงาน */
export function nameOf(page, code) {
  const {sections,actions,marks,old} = pages[page];
  if (Object.hasOwn(old,code)) return old[code];
  if (code.startsWith('s_')) return sections[code.slice(2)]?.[1];
  if (code.startsWith('m_')) return marks[code.slice(2)];
  return actions[code]?.[1];
}
/** รหัสนี้เป็นของหน้านี้จริงไหม: ได้ 's' หัวข้อ, 'm' จังหวะ, 'a' การกด หรือ '' ถ้าไม่รู้จัก */
export function kindOf(page, code) {
  const {sections,actions,marks,old} = pages[page];
  const k = code.startsWith('s_') ? 's' : code.startsWith('m_') ? 'm' : 'a';
  const own = {s:sections,m:marks,a:actions}[k];
  return Object.hasOwn(own, k==='a' ? code : code.slice(2)) || Object.hasOwn(old,code) ? k : '';
}
