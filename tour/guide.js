// Stops point to existing objects. Their real destinations and artwork stay in the house.
const stops = {
  hero: ['ลัคกี้ · หุ่นประจำบ้าน', 'สวัสดีครับ! ให้ผมพาไปหาอะไรดี ๆ ติดมือกลับบ้านไหมครับ?', 'พาเดินทัวร์', 'เลือกห้อง'],
  door: ['หน้าประตู', 'ตามผมมาครับ ของที่มีตราสีทองแตะดูได้ทุกชิ้นเลย', 'เข้าบ้าน', 'เลือกห้อง'],
  living: ['01 · ห้องนั่งเล่น', 'ลองเปิดหนังสือ AI ใส่ซอส แล้วเลือกงานสักอย่างที่อยากให้ AI ช่วยดูครับ', 'ไปห้องครัว', 'เปิดหนังสือ', 'aisauce-book'],
  kitchen: ['02 · ห้องครัว', 'ในตู้เย็นมีอะไรบ้างครับ? ลองเปิดสมุดเอโกะ แล้วเลือกเมนูจากของที่มีดูสิ', 'ขึ้นห้องเรียน', 'ดูสมุดสูตร', 'ako'],
  stairs: ['บันได · ชั้น 2', 'อีกนิดเดียวครับ ชั้นบนมีบทเรียนให้ลองใช้ AI กับงานของตัวเอง', 'ไปห้องเรียน', 'เลือกห้อง'],
  classroom: ['03 · ห้องเรียน', 'เริ่มจากเรื่องที่คุณรู้ดีสักเรื่อง บทแรกจะพาทำไฟล์ให้ AI เข้าใจงานของคุณครับ', 'ไปห้องทำงาน', 'ลองบทแรก', 'lesson-1'],
  office: ['04 · ห้องทำงาน', 'อยากรู้ว่าบ้านนี้สร้างยังไง? ลองหมุนโมเดลบนโต๊ะ แล้วเปิดดูทีละชั้นได้เลยครับ', 'ชมยามเย็น', 'ดูโมเดลบ้าน', 'house3d'],
  finale: ['ก่อนกลับบ้าน', 'ขอให้ไอเดียที่เจอวันนี้เติบโตไปกับคุณนะครับ ผมมีการ์ดโชคดีให้ด้วย!', 'รับการ์ด', 'เลือกห้อง'],
};
const nextRoom = {hero:'living', door:'living', living:'kitchen', kitchen:'classroom', stairs:'classroom', classroom:'office', office:'finale'};

export function initGuide({host, jump, inspect, card, lucky}) {
  const bot = host.querySelector('.guide-bot');
  const title = host.querySelector('.guide-title'), line = host.querySelector('.guide-line');
  const next = host.querySelector('.guide-next'), feature = host.querySelector('.guide-feature');
  const close = host.querySelector('.guide-close'), map = document.querySelector('#guide-map');
  let guided = false, deadline = 0, room = 'hero', target = null, box = null, tapped = false;
  function measure() {
    if (host.hidden) { box = null; return; }
    const r = bot.getBoundingClientRect();
    box = {x:r.left+r.width/2, y:r.top+r.height/2, height:r.height, width:r.width};
  }
  new ResizeObserver(measure).observe(host);
  addEventListener('resize', measure);
  function paint() {
    document.body.classList.toggle('guided', guided);
    host.hidden = !guided && room !== 'hero';
    close.hidden = !guided;
    const [label, text, go, pick] = stops[room];
    title.textContent = label; line.textContent = text; tapped = false;
    next.textContent = go + ' →'; feature.textContent = pick;
    measure();
  }
  function travel(to) {
    guided = true;
    target = to;
    deadline = performance.now() + 3600;
    document.body.classList.add('guided');
    host.classList.add('travelling');
    close.hidden = false;
    line.textContent = 'ตามผมมาเลยครับ…';
    measure();
    next.focus({preventScroll:true});
    lucky.greet();
    jump(to);
  }
  function exit() {
    guided = false; target = null;
    host.classList.remove('travelling');
    paint();
    const heading = document.querySelector('#'+room+' h2');
    if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
    else next.focus({preventScroll:true});
  }
  bot.addEventListener('click', () => {
    lucky.greet();
    if (target) return;
    tapped = !tapped;
    if (!tapped) { line.textContent = stops[room][1]; return; }
    // Lucky is the X-VISOR companion: tapping him always offers the way to his own house.
    const xvisor = Object.assign(document.createElement('a'), {className:'guide-xvisor', href:'/xvisor/', target:'_blank', rel:'noopener noreferrer', textContent:'ไปทำคลิปกับผมที่ X-VISOR ↗'});
    line.replaceChildren('ดีใจที่ได้เจอคุณครับ! ', xvisor, ' · ในบ้านยังมีโคลเวอร์ซ่อนอยู่ 4 ใบนะครับ');
  });
  next.addEventListener('click', () => {
    if (target) return;
    if (room === 'finale') card(); else travel(nextRoom[room]);
  });
  feature.addEventListener('click', () => {
    if (target) return;
    const item = stops[room][4];
    if (item) inspect(item);
    else map.showModal();
  });
  for (const button of map.querySelectorAll('[data-stop]')) button.addEventListener('click', () => {
    map.close(); travel(button.dataset.stop);
  });
  close.addEventListener('click', exit);
  // Manual navigation takes precedence over any in-flight destination.
  function interrupt() {
    if (!target) return;
    target = null;
    host.classList.remove('travelling');
    line.textContent = stops[room][1];
  }
  for (const event of ['wheel','touchmove','popstate']) addEventListener(event, interrupt, {passive:true});
  document.querySelector('.rail').addEventListener('click', interrupt);
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open],.inspect:not([hidden])')) return;
    if (e.key === 'Escape' && guided) exit();
    if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)) interrupt();
  });
  paint();
  return {
    update(id, distance) {
      if (target && ((id === target && distance < .06) || performance.now() > deadline)) interrupt();
      if (target) return;
      if (room !== id || (guided && id === 'hero')) {
        room = id;
        if (room === 'hero') guided = false;
        paint();
        if (guided) lucky.greet();
      }
    },
    get box() {
      if (box) box.travelling = Boolean(target);
      return box;
    },
    get guided() { return guided; },
  };
}
