// RoutineX · หน้าแรก — แถบสรุป 4 ห้อง ปัดวน A → B → C → D → A
// ไม่มี JS ก็ยังปัดดูได้ 4 ใบตามปกติ ไฟล์นี้เพิ่มการวนกลับ ปุ่มเลือกห้อง และปุ่มลูกศร
(() => {
  const root = document.querySelector('[data-recap]');
  const track = root && root.querySelector('.recap__track');
  if (!track) return;
  const real = [...track.children];
  const n = real.length;
  if (n < 2) return;

  // ใบสำเนาหัวท้าย: ปัดเลย D ไปเจอ A (สำเนา) แล้วย้ายกลับมาที่ A ตัวจริงเงียบ ๆ ตอนหยุดเลื่อน
  const copy = (el) => {
    const c = el.cloneNode(true);
    c.setAttribute('aria-hidden', 'true');
    c.inert = true;
    c.classList.add('is-copy');
    c.querySelectorAll('a,button').forEach((x) => { x.tabIndex = -1; });
    return c;
  };
  track.prepend(copy(real[n - 1]));
  track.append(copy(real[0]));
  const all = [...track.children];
  const tabs = [...root.querySelectorAll('[data-go]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const left = (el) => el.offsetLeft - (track.clientWidth - el.offsetWidth) / 2;
  const near = () => {
    let best = 0, d = Infinity;
    all.forEach((el, i) => { const x = Math.abs(left(el) - track.scrollLeft); if (x < d) { d = x; best = i; } });
    return best;
  };
  const jump = (i) => {
    track.style.scrollSnapType = 'none';
    track.style.scrollBehavior = 'auto';
    track.scrollLeft = left(all[i]);
    void track.offsetWidth;
    track.style.scrollSnapType = '';
    track.style.scrollBehavior = '';
  };
  const go = (i) => track.scrollTo({ left: left(all[i]), behavior: calm ? 'auto' : 'smooth' });

  let at = 1;
  const mark = () => {
    at = near();
    const k = ((at - 1) % n + n) % n;
    tabs.forEach((t, i) => t.setAttribute('aria-selected', i === k ? 'true' : 'false'));
    all.forEach((el, i) => el.classList.toggle('is-on', i === at));
    root.dataset.at = real[k].dataset.k || '';
  };
  const settle = () => {
    const i = near();
    if (i === 0) jump(n);
    else if (i === n + 1) jump(1);
    mark();
  };

  root.classList.add('is-js');
  jump(1);
  mark();

  let raf = 0, timer = 0;
  track.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; mark(); });
    clearTimeout(timer);
    timer = setTimeout(settle, 140);
  }, { passive: true });
  if ('onscrollend' in window) track.addEventListener('scrollend', () => { clearTimeout(timer); settle(); });

  tabs.forEach((t, i) => t.addEventListener('click', () => go(i + 1)));
  root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => go(Math.max(0, Math.min(n + 1, near() + Number(b.dataset.step))))));
  track.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    go(Math.max(0, Math.min(n + 1, near() + (e.key === 'ArrowRight' ? 1 : -1))));
  });

  // จอเปลี่ยนขนาดหรือหมุนเครื่อง: จัดให้ใบเดิมอยู่กลางเหมือนเดิม
  if ('ResizeObserver' in window) new ResizeObserver(() => { jump(at); mark(); }).observe(track);
  window.recap = { go, jump, near, get at() { return at; } };
})();
