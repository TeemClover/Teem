(() => {
  const summary = document.querySelector('#quick');
  if (summary) {
    try {
      const { start } = JSON.parse(localStorage.getItem('routinex.start.v1') || '{}');
      if (!/^\d{4}-\d\d-\d\d$/.test(start)) return;
      const date = new Date(start + 'T00:00:00');
      const now = new Date();
      now.setHours(0,0,0,0);
      const day = Math.round((now - date) / 86400000);
      if (day >= 0) {
        for (const a of document.querySelectorAll('.boxcta a[href^="/routinex/start/"],.bar a[href^="/routinex/start/"]')) {
          a.textContent = day > 28 ? 'ดูสรุปรอบ 28 วัน →' : 'ทำต่อ · Day ' + day + ' →';
          a.hash = day > 28 ? 'day28' : 'today';
        }
      }
    } catch { /* no saved plan */ }
    return;
  }
  const lab = document.querySelector('.rx-lab');
  if (!lab) return;
  const buttons = [...lab.querySelectorAll('button')];
  const result = lab.querySelector('output');
  for (const b of buttons) b.addEventListener('click', () => {
    if (b.hasAttribute('data-grams')) {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      const grams = buttons.reduce((n, x) => n + (x.getAttribute('aria-pressed') === 'true' ? +x.dataset.grams : 0), 0);
      lab.querySelector('.rx-fill i').style.setProperty('--p', (grams * 5) + '%');
      result.textContent = 'รวมที่เลือก ' + grams + ' จากโปรตีน 20 กรัมต่อซอง';
    } else {
      buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      result.textContent = b.dataset.explain;
    }
  });
})();
