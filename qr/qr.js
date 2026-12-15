/* /qr/<code>/ · สคริปต์ร่วมของหน้าที่ QR บนสินค้าชี้มา
   1) โปสเตอร์เต็มความกว้างคอลัมน์เสมอ (15 ธ.ค. 2569 Teem: ไม่ย่อ ไม่จางขอบซ้ายขวา)
   2) เก็บสถิติ: เปิดหน้า (view) และกดปุ่มไหนต่อ (click) ส่งไป /api/qr-stat
      รหัสเครื่องสุ่มเก็บใน localStorage ใช้นับเครื่องไม่ซ้ำเท่านั้น ไม่มีข้อมูลส่วนตัว */
(function () {
  'use strict';
  var body = document.body;
  var code = body.getAttribute('data-qr') || '';

  /* ---------- 1 · โปสเตอร์เต็มความกว้าง ---------- */
  function fit() {
    var col = Math.min(document.documentElement.clientWidth, 480);
    body.style.setProperty('--pw', col + 'px');
  }
  fit();
  var t = 0;
  window.addEventListener('resize', function () { cancelAnimationFrame(t); t = requestAnimationFrame(fit); });

  /* ---------- 1b · เล่นคลิป YouTube ในหน้า (ปุ่ม data-yt) ---------- */
  var player = document.getElementById('player');
  var frame = player && player.querySelector('.player__frame');
  var opener = null;
  function openClip(id, from) {
    if (!player || !/^[\w-]{6,20}$/.test(id)) return;
    opener = from || null;
    frame.innerHTML = '';
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0&modestbranding=1';
    f.title = player.getAttribute('aria-label') || 'YouTube';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    frame.appendChild(f);
    player.hidden = false;
    var x = player.querySelector('.player__x'); if (x) x.focus();
  }
  function closeClip() {
    if (!player || player.hidden) return;
    player.hidden = true;
    frame.innerHTML = '';                       // หยุดเสียงทันที
    if (opener) opener.focus();
  }
  document.addEventListener('click', function (event) {
    var b = event.target.closest && event.target.closest('[data-yt]');
    if (b) { event.preventDefault(); openClip(b.getAttribute('data-yt'), b); return; }
    if (player && !player.hidden && (event.target === player || (event.target.closest && event.target.closest('.player__x')))) closeClip();
  });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') closeClip(); });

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
