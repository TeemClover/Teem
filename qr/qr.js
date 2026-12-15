/* /qr/<code>/ · สคริปต์ร่วมของหน้าที่ QR บนสินค้าชี้มา: เก็บสถิติ ส่งไป /api/qr-stat
   view = เปิดหน้า · click = แตะปุ่มที่มี data-go · reach = เลื่อนถึงส่วนที่มี data-reach (นับหลังหน้าเลิก locked)
   stay = อยู่ในหน้านานแค่ไหนก่อนออก/สลับแอป · หน้าส่งเองได้ด้วย window.qrTrack(kind, target) เช่น watch ของคลิป
   รหัสเครื่องสุ่มเก็บใน localStorage ใช้นับเครื่องไม่ซ้ำเท่านั้น ไม่มีข้อมูลส่วนตัว
   ปุ่มใหม่: ใส่ data-go="<ชื่อ>" แล้วเพิ่มชื่อใน TARGETS ของ api/_lib/qr-stat.js กับป้ายใน qr/stat/stat.js
   (15 ธ.ค. 2569: หน้า 1216 เปลี่ยนเป็น Digital Card ของพิณ ส่วนโปสเตอร์/เล่นคลิปของหน้าเดิมย้ายไปอยู่ในหน้าเอง) */
(function () {
  'use strict';
  var code = document.body.getAttribute('data-qr') || '';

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
  window.qrTrack = track;

  /* เลื่อนถึงส่วนไหน: ครั้งเดียวต่อการเปิดหน้า เริ่มนับเมื่อหน้าเปิดแล้ว (body ไม่มี class locked) */
  function watchReach() {
    if (!('IntersectionObserver' in window)) return;
    var seen = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var name = e.target.getAttribute('data-reach');
        io.unobserve(e.target);
        if (seen[name]) return;
        seen[name] = 1;
        track('reach', name);
      });
    }, { threshold: 0.3 });
    var items = document.querySelectorAll('[data-reach]');
    for (var i = 0; i < items.length; i++) io.observe(items[i]);
  }
  if (!document.body.classList.contains('locked')) watchReach();
  else if (window.MutationObserver) {
    var mo = new MutationObserver(function () {
      if (document.body.classList.contains('locked')) return;
      mo.disconnect(); watchReach();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  /* อยู่นานแค่ไหน: ส่งครั้งเดียวตอนออกหรือสลับไปแอปอื่นครั้งแรก เป็นช่วง (วินาทีขั้นต่ำ) */
  var t0 = Date.now(), staySent = false, STEPS = [300, 180, 60, 30, 10, 0];
  function stay() {
    if (staySent) return;
    staySent = true;
    var sec = (Date.now() - t0) / 1000;
    for (var i = 0; i < STEPS.length; i++) if (sec >= STEPS[i]) { track('stay', String(STEPS[i])); return; }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') stay(); });
  window.addEventListener('pagehide', stay);
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('[data-go]');
    if (link) track('click', link.getAttribute('data-go'));
  }, true);
})();
