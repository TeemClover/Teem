/* RoutineX · ปุ่มสั่งซื้อในเนื้อหน้า (หน้าแรก ห้อง A ห้อง B)
   ใช้กติการหัสผู้แนะนำชุดเดียวกับ /share/ref.js และปุ่มลอยของ /share/carry.js:
   รหัสจาก ?ref= ในลิงก์มาก่อน ถ้าไม่มีใช้รหัสล่าสุดที่จำไว้ในเครื่อง ไม่มีเลยใช้รหัสของบริษัท
   เริ่มทำงานหลังสคริปต์ defer ทั้งหน้าโหลดครบ จึงวางแท็กไว้ตรงไหนก็ได้
   (ถ้า /share/ref.js โหลดไม่ได้ ลิงก์ยังไปหน้าสั่งซื้อด้วยรหัสของบริษัทตาม href เดิม) */
function rxSell() {
  const S = window.MyCloverShare;
  const links = [...document.querySelectorAll('a[data-buy]')];
  if (!S || !links.length) return;
  const KEY = 'myclover.share.ref';
  let urlRef = '';
  try { urlRef = S.clean(new URLSearchParams(location.search).get('ref')); } catch { urlRef = ''; }
  /* ลิงก์ห้อง A / B ที่มีรหัสติดมา: จำรหัสไว้แบบเดียวกับ carry.js หน้าอื่นจะได้ใช้รหัสเดียวกันต่อ */
  try { if (urlRef && urlRef.toUpperCase() !== S.DEFAULT_REF) localStorage.setItem(KEY, urlRef); } catch { /* เก็บไม่ได้ก็ใช้รหัสจากลิงก์ต่อไป */ }
  const current = () => {
    if (urlRef) return urlRef;
    try { return S.clean(localStorage.getItem(KEY)); } catch { return ''; }
  };
  const fill = () => links.forEach((a) => { a.href = S.buyUrl(current()); });
  fill();
  addEventListener('pageshow', fill);
  /* ปุ่มสั่งซื้อในเนื้อหน้าอยู่บนจอแล้ว ปุ่มลอยหลบให้ ไม่ซ้อนกัน */
  if ('IntersectionObserver' in window) {
    const seen = new Set();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
      document.documentElement.classList.toggle('buy-inview', seen.size > 0);
    }, { threshold: 0.6 });
    links.forEach((a) => io.observe(a));
  }
  links.forEach((a) => a.addEventListener('click', () => {
    const ref = current();
    a.href = S.buyUrl(ref);
    S.track('click', 'routinex', 'buy', ref);
  }));
}
/* สคริปต์ defer ทำงานตามลำดับในหน้า: ถ้า ref.js ยังมาไม่ถึง รอจน DOMContentLoaded (หรือ load) แล้วลองใหม่ ทำครั้งเดียว */
let rxSellDone = false;
function rxSellBoot() {
  if (rxSellDone || !window.MyCloverShare) return;
  rxSellDone = true;
  rxSell();
}
rxSellBoot();
document.addEventListener('DOMContentLoaded', rxSellBoot);
addEventListener('load', rxSellBoot);
