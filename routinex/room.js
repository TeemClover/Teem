// RoutineX · ห้อง A / B — ของใช้ร่วมบนแผ่นสรุป: หน้าต่างอ่านลึก, ช่องแอบดูห้องถัดไป
// ไม่ยุ่งกับฉากเลื่อนของแต่ละห้อง (js/main.js) สคริปต์นี้ทำงานไม่ได้ หน้าก็ยังอ่านได้ครบ
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ───────── หน้าต่างอ่านลึก: <dialog> ของเบราว์เซอร์เอง (คีย์บอร์ด โฟกัส ปุ่ม Esc มากับตัว) ─────────
const dialogs = new Map($$('dialog.rx-dd').map((d) => [d.id.replace(/^dd-/, ''), d]));
let opener = null;
function openDeep(name, from) {
  const d = dialogs.get(name);
  if (!d || d.open || typeof d.showModal !== 'function') return;
  opener = from || document.activeElement;
  d.showModal();
  const sc = d.querySelector('.rx-dd__scroll');
  if (sc) sc.scrollTop = 0;
}
$$('[data-dd]').forEach((b) => b.addEventListener('click', () => openDeep(b.dataset.dd, b)));
for (const d of dialogs.values()) {
  d.addEventListener('wheel', (e) => { if (e.target === d) e.preventDefault(); }, { passive: false });   // เลื่อนล้อเมาส์บนฉากหลัง: หน้าข้างหลังไม่ขยับ
  d.setAttribute('closedby', 'any');                 // แตะนอกหน้าต่างเพื่อปิด (เบราว์เซอร์ใหม่ทำให้เอง)
  let downOn = null;                                 // ลากเลือกข้อความแล้วปล่อยนอกหน้าต่าง ต้องไม่ปิด
  d.addEventListener('pointerdown', (e) => { downOn = e.target; });
  d.addEventListener('click', (e) => {
    if (e.target === d && downOn === d) d.close();   // เบราว์เซอร์ที่ยังไม่มี closedby
    else if (e.target.closest('[data-dd-close]')) d.close();
  });
  // ปุ่มในหน้าต่างที่เปิดลิ้นชักแหล่งข้อมูล / งานวิจัยของห้อง: ปิดหน้าต่างก่อน ไม่งั้นลิ้นชักจะอยู่ข้างหลังและกดไม่ได้
  d.addEventListener('click', (e) => { if (e.target.closest('[data-src],[data-open]')) d.close(); }, true);
  // ต่อไปอ่านอีกเรื่องได้เลย โดยไม่ต้องปิดแล้วหาการ์ดใหม่
  d.addEventListener('click', (e) => {
    const next = e.target.closest('[data-dd-next]');
    if (!next) return;
    const keep = opener;
    d.close();
    requestAnimationFrame(() => openDeep(next.dataset.ddNext, keep));
  });
  d.addEventListener('close', () => {
    if (![...dialogs.values()].some((x) => x.open) && opener?.focus) opener.focus({ preventScroll: true });
  });
}

// ───────── ช่องแอบดูห้องถัดไป: คลิปสั้นเล่นเมื่ออยู่บนจอ กดแล้วช่องขยายเป็นฉากเปิดของห้องนั้น ─────────
const doors = $$('[data-peek-room]');
if (doors.length && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target.querySelector('video');
      if (!v) continue;
      if (e.isIntersecting && !calm.matches && !document.hidden) {
        if (!v.src) v.src = v.dataset.src;
        v.play()?.catch?.(() => {});
      } else if (!v.paused) v.pause();
    }
  }, { threshold: 0.35 });
  doors.forEach((a) => io.observe(a));
}
doors.forEach((a) => a.addEventListener('click', (e) => {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // เปิดแท็บใหม่: หน้านี้ไม่ได้ไปไหน
  const win = a.querySelector('.rx-door__win');
  if (!win) return;
  document.documentElement.classList.add('rx-leaving');   // ฉากเปิดของห้องนี้ปล่อยชื่อ ให้ช่องแอบดูใช้ชื่อเดียวกันได้โดยไม่ซ้ำ
  win.style.viewTransitionName = 'room-hero';
}));
addEventListener('pageshow', () => {
  document.documentElement.classList.remove('rx-leaving');
  doors.forEach((a) => a.querySelector('.rx-door__win')?.style.removeProperty('view-transition-name'));
});

window.RoomUI = { openDeep, get opener() { return opener; } };
