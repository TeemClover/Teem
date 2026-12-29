/* หมุนจอแล้วยังอยู่เรื่องเดิม
   หน้าแนวตั้งกับแนวนอนยาวไม่เท่ากัน แต่เบราว์เซอร์จำแค่ว่าเลื่อนมากี่พิกเซล คนที่หมุนมือถือดูคลิปแล้วหมุนกลับจึงไปโผล่คนละเรื่อง
   ไฟล์นี้จำชิ้นที่อยู่กลางจอไว้หลังหยุดเลื่อน แล้วพากลับไปหาชิ้นเดิมเมื่อความกว้างจอเปลี่ยน
   data-pins = ฉากที่มีของตรึงจอ (sticky) ตำแหน่งของชิ้นข้างในบอกไม่ได้ว่าเลื่อนมาถึงไหน จึงจำเป็นสัดส่วนของทั้งฉาก */
(() => {
  const d = document, w = window, root = d.documentElement;
  const pins = d.currentScript?.dataset.pins || '.dive,.scene,.abcd__stack';
  let keep = null, was = root.clientWidth, turning = false, hush = 0, idle, settle, raf;

  const note = () => {
    if (turning || performance.now() < hush) return;
    const y = w.innerHeight / 2;
    const hit = d.elementsFromPoint(root.clientWidth / 2, y).find((e) => e.tagName !== 'MAIN' && e.closest('main'));
    if (!hit) return;
    const el = hit.closest(pins) || hit, r = el.getBoundingClientRect();
    keep = r.height ? { el, part: hit.closest('main > *'), at: (y - r.top) / r.height } : null;
  };
  const back = () => {
    if (!keep) return;
    let r = keep.el.getBoundingClientRect();
    if (!r.height) r = keep.part.getBoundingClientRect();
    if (!r.height) return;
    const by = r.top + keep.at * r.height - w.innerHeight / 2;
    if (Math.abs(by) <= 8) return;
    hush = performance.now() + 300; // ไม่จดจุดใหม่จากการเลื่อนของเราเอง จดเฉพาะตอนคนเลื่อน
    w.scrollTo({ top: w.scrollY + by, behavior: 'instant' });
  };

  w.addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(note, 140); }, { passive: true });
  w.addEventListener('resize', () => {
    if (root.clientWidth === was) return;
    was = root.clientWidth; turning = true;
    cancelAnimationFrame(raf); raf = requestAnimationFrame(back);
    clearTimeout(settle); settle = setTimeout(() => { back(); turning = false; }, 340);
  });
})();
