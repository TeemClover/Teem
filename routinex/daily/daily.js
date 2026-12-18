// RoutineX · ห้อง D — Daily Balance
// ฉากทั้งหมดขับด้วย CSS จากค่า --T ของ /routinex/scene.js ไฟล์นี้แค่เลือกคลิปให้ตรงกับจอ แล้วเปิดเครื่อง
import { createRoom, failSafe } from '/routinex/scene.js?v=20261130';

// คลิปสาหร่ายและคลิปห้องเพาะเลี้ยงมีสองสัดส่วน (แนวนอน / แนวตั้ง) เก็บไว้เฉพาะแบบที่ตรงกับจอ อีกแบบเอาออกเพื่อไม่ให้ถูกโหลด
const tall = matchMedia('(max-aspect-ratio:1/1),(max-width:820px)').matches;
document.querySelectorAll(tall ? '.scene video.v-wide' : '.scene video.v-tall').forEach((v) => v.remove());
// ภาพนิ่งของคลิปเดียวกันเป็นฐานอยู่ข้างใต้ จนกว่าคลิปจะพร้อมเล่นจึงค่อยให้เห็นคลิป: ไม่มีจอดำ ไม่มีกระตุกตอนโหลด
document.querySelectorAll('.scene video').forEach((v) => {
  v.style.visibility = 'hidden';
  v.addEventListener('playing', () => { v.style.visibility = ''; }, { once: true });
});

try { window.roomD = createRoom({ key: 'daily' }); } catch (e) { failSafe(e); }
