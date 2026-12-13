// Stable codes are the only event vocabulary, shared by the browser, API and report.
// Each entry contains a selector and an editorial label. Never read rendered text.
export const limit = 80;
const rows = (keys, make) => Object.fromEntries(keys.map(make));
const rooms = ['absorb','build','control','daily'];
const letters = 'ABCD';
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
  food:'อาหาร', omega:'โอเมกา', asta:'แอสตาแซนธิน', dek:'วิตามิน D', minerals:'แร่ธาตุ', two:'สองสูตร', vitc:'วิตามิน C'
};
const chapters = [0,1,2,3,4];
function product(page,i) {
  return {
    title:letters[i]+' · '+['Absorb','Build','Control','Daily'][i], path:'/routinex/'+page+'/',
    sections:{
      ...rows(chapters,n=>['ch'+n,['#ch'+n,'เรื่องราว · ตอน '+(n+1)]]),
      lab:['#inside','ทดลองใช้งาน'], glance:['.rx-glance','ข้อมูลสรุป'], topics:['.rx-tiles','เลือกอ่านเพิ่มเติม'],
      ...(page==='build'?{}:{faq:['.rx-faq','คำถามที่พบบ่อย']}),
      end:['.rx-close','สรุปท้ายห้อง'], next:['.rx-next','ไปห้องถัดไป']
    },
    actions:{
      topbuy:['.bar [data-buy]','สั่งซื้อ · แถบบน'], endbuy:['.rx-close [data-buy]','สั่งซื้อ · ท้ายห้อง'],
      buy:['[data-buy]','สั่งซื้อ · เนื้อหา'], read:['#readToggle','สลับโหมดอ่าน'],
      sources:['#srcOpen,#srcOpen2,button[data-src],[data-open="sources"],[data-open="evidence"]','ดูแหล่งข้อมูล'],
      close:['#srcClose,[data-close],[data-dd-close]','ปิดรายละเอียด'], replay:['#filmReplay,.again','ดูซ้ำ'],
      more:['a[href="#more"]','ข้ามไปส่วนรายละเอียด'], story:['a[href="#story"]','ดูเรื่องราว'],
      ...rows(chapters,n=>['go'+n,['a[data-i="'+n+'"]','ข้ามไปตอน '+(n+1)]]),
      ...rows(Object.keys(topics),key=>['d'+key,['[data-dd="'+key+'"],[data-dd-next="'+key+'"],[data-open="'+key+'"]','อ่าน · '+topics[key]]]),
      ...rows([1,2,3,4,5,6,7,8],n=>['faq'+n,['.rx-faq details:nth-of-type('+n+') summary','คำถามที่ '+n]]),
      info:['summary','ดูคำอธิบาย'], water:['[data-water="0"]','ทดลอง · น้ำ 150 มล.'], light:['[data-water="1"]','ทดลอง · น้ำ 250–300 มล.'],
      ...rows(['เวย์','ถั่วเหลือง','ถั่วลันเตา'],(name,j)=>['gram'+j,['button[data-grams]:nth-of-type('+(j+1)+')','ทดลองเพิ่ม · '+name]]),
      protein:['[data-grams]','ทดลองเพิ่มโปรตีน'],
      ...rows(page==='daily'?['AstaMega+','Vita Matrix']:['ใยอาหาร','กีวี','รสหวาน'],(name,j)=>['item'+(j+1),['button[data-explain]:nth-of-type('+(j+1)+')','สำรวจ · '+name]]),
      detail:['[data-explain]','สำรวจส่วนผสม'], demo:['a[href^="/xircle/#try"]','ลองใช้ Xircle'],
      ...lesson, ...common, external:['a[href^="https://"]','เปิดแหล่งข้อมูลภายนอก']
    }
  };
}
const days = [0,3,7,14,21,28];
export const pages = {
  routinex:{
    title:'RoutineX', path:'/routinex/',
    sections:{
      top:['#top','เปิดกล่อง'],
      ...rows(rooms,(key,i)=>[key,['.course--'+letters[i].toLowerCase(),'แนะนำ '+letters[i]+' · '+key]]),
      all:['.stage--all','ชุดรวม'], quick:['#quick','สรุป 1 นาที'], coach:['#coach','พบโค้ชซิง'],
      clip:['#clip','คลิปเปิดกล่อง'], recap:['.recap','ทบทวน A B C D'], end:['.doors','สั่งซื้อและรีวิว']
    },
    actions:{
      inbox:['[data-inbox-go]','ดูในกล่อง'], box:['[data-box-open]','เปิดกล่อง'], quick:['[data-room-event="quick"]','สรุป 1 นาที'],
      begin:['.bar a[href^="/routinex/start/"]','เริ่ม · แถบบน'], gotbox:['.gotbox','ได้รับกล่องแล้ว'],
      ...rows(rooms,(k,i)=>['peek'+i,['a.peek[href^="/routinex/'+k+'/"]','ดูตัวอย่าง '+letters[i]]]),
      ...rows(rooms,(k,i)=>['card'+i,['[data-room-event="room-'+letters[i].toLowerCase()+'"]','ห้อง '+letters[i]+' · สรุป 1 นาที']]),
      ...rows(rooms,(k,i)=>['tab'+i,['.recap__tab[data-go="'+i+'"]','แท็บสรุป '+letters[i]]]),
      ...rows(rooms,(k,i)=>['go'+i,['[data-go="'+(i+1)+'"]','เลื่อนไป '+letters[i]]]),
      prev:['[data-step="-1"]','สรุปก่อนหน้า'], next:['[data-step="1"]','สรุปถัดไป'],
      kitbuy:['.stage [data-buy]','สั่งซื้อ · ในกล่อง'], quickbuy:['#quick [data-buy]','สั่งซื้อ · สรุป 1 นาที'],
      buy:['[data-buy]','สั่งซื้อ · ท้ายหน้า'], jump:['a[href="#clip"]','ไปคลิปเปิดกล่อง'],
      coach:['#coach .clip__btn','เล่นคลิปโค้ช'], clip:['.clip__btn','เล่นคลิปเปิดกล่อง'],
      ...rows([18,115,172],(t,i)=>['clip'+t,['[data-clip-at="'+t+'"]','ข้ามไป '+['0:18','1:55','2:52'][i]]]),
      ...common
    }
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
    }
  },
  xircle:{
    title:'Xircle', path:'/xircle/',
    sections:{
      intro:['#overview','เปิดตัว Xircle'], demo:['#try','ลองใช้ก่อนโหลด'], features:['#highlights','ฟีเจอร์เด่น'],
      day:['#first-day','วันแรก'], band:['#band','Xircle Band'], scale:['#scale','Xircle Scale'], app:['#app','แอป Xircle'],
      tour:['#tour','บทเรียน'], start:['#start','เริ่มใช้งาน'], more:['#more','เรียนรู้ต่อ']
    },
    actions:{
      lang:['#lang','เปลี่ยนภาษา'], film:['.film-stage','เล่นวิดีโอแนะนำ'], hero:['.hero-next','ดูฟีเจอร์เด่น'],
      ...rows(['band','scale','app','tour','more','start','try'],(k,i)=>['go'+k,['a[href="#'+k+'"]','ไปที่ '+['Band','Scale','แอป','บทเรียน','เรียนรู้ต่อ','เริ่มใช้งาน','ทดลอง'][i]]]),
      ...rows(['home','food','move','sleep'],(k,i)=>[k,['[data-shot="'+k+'"]','ทดลอง · '+['หน้าแรก','กิน','ขยับ','นอน'][i]]]),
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
    }
  }
};
