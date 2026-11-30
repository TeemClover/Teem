// RoutineX · ห้อง C — Control
// ฉากทั้งหมดขับด้วย CSS จากค่า --T ของ /routinex/scene.js ไฟล์นี้แค่เปิดเครื่อง และเล่นคลิปในหน้าต่างอ่านลึก
import { createRoom, failSafe } from '/routinex/scene.js?v=20261130';

try { window.roomC = createRoom({ key: 'control' }); } catch (e) { failSafe(e); }

// คลิปสแกนอาหารในหน้าต่าง "แอป XIRCLE": เล่นเมื่อเปิดหน้าต่าง หยุดเมื่อปิด
const dd = document.getElementById('dd-app');
const clip = dd?.querySelector('video');
if (dd && clip) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  new MutationObserver(() => {
    if (dd.open && !calm.matches) clip.play()?.catch?.(() => {});
    else clip.pause();
  }).observe(dd, { attributes: true, attributeFilter: ['open'] });
}
