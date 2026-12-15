/* /qr/<code>/ · สคริปต์ร่วมของหน้าที่ QR บนสินค้าชี้มา: เก็บสถิติ
   เปิดหน้า (view) และกดปุ่มไหนต่อ (click จาก data-go) ส่งไป /api/qr-stat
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
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('[data-go]');
    if (link) track('click', link.getAttribute('data-go'));
  }, true);
})();
