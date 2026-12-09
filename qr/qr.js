/* /qr/<code>/ · สคริปต์ร่วมของหน้าที่ QR บนสินค้าชี้มา
   1) จัดโปสเตอร์ให้พอดีจอ: ซองต้องไม่โดนแผงปุ่มบัง จอเตี้ยย่อโปสเตอร์ จอสูงเต็มความกว้าง
   2) เก็บสถิติ: เปิดหน้า (view) และกดปุ่มไหนต่อ (click) ส่งไป /api/qr-stat
      รหัสเครื่องสุ่มเก็บใน localStorage ใช้นับเครื่องไม่ซ้ำเท่านั้น ไม่มีข้อมูลส่วนตัว */
(function () {
  'use strict';
  var body = document.body;
  var code = body.getAttribute('data-qr') || '';

  /* ---------- 1 · พอดีจอ ---------- */
  var RATIO = 1672 / 941;   // สูง/กว้าง ของโปสเตอร์
  var SHOW = 0.665;         // ต้องเห็นถึงก้นซอง (66% ของความสูงโปสเตอร์)
  var OVERLAP = 30;         // ให้แผงทับขอบล่างซองได้นิดหน่อย
  var panel = document.getElementById('panel');
  function fit() {
    if (!panel) return;
    var vw = document.documentElement.clientWidth;
    var col = Math.min(vw, 480);
    var avail = panel.getBoundingClientRect().top + OVERLAP;
    var h = Math.min(col * RATIO, Math.max(avail, 200) / SHOW);
    var w = Math.round(h / RATIO);
    body.style.setProperty('--pw', w + 'px');
    body.classList.toggle('is-narrow', w < vw - 2);
  }
  fit();
  var t = 0;
  window.addEventListener('resize', function () { cancelAnimationFrame(t); t = requestAnimationFrame(fit); });
  if (window.ResizeObserver && panel) new ResizeObserver(fit).observe(panel);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  /* ---------- 2 · สถิติ ---------- */
  function visitor() {
    try {
      var id = localStorage.getItem('myclover.qr.vid') || '';
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) {
        id = window.crypto && crypto.randomUUID ? crypto.randomUUID()
          : 'v' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
        localStorage.setItem('myclover.qr.vid', id);
      }
      return id;
    } catch (e) { return ''; }
  }
  function track(kind, target) {
    try {
      if (!code || !window.fetch || !/^https?:$/.test(location.protocol)) return;
      fetch('/api/qr-stat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: kind, code: code, target: target || '', vid: visitor() }),
        keepalive: true,
        credentials: 'omit',
      }).catch(function () {});
    } catch (e) {}
  }
  track('view');
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('[data-go]');
    if (link) track('click', link.getAttribute('data-go'));
  }, true);
})();
