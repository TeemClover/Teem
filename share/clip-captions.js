/* ปิดซับอัตโนมัติของ YouTube ตอนคลิปเริ่มเล่น
   คลิปของเรามีซับอยู่ในภาพแล้ว แต่เครื่องที่ไม่เคยตั้งค่าไว้ YouTube จะเปิดซับอัตโนมัติขึ้นมาทับเอง และไม่มีพารามิเตอร์ใน src ที่ห้ามได้
   พอตัวเล่นแจ้งว่าโหลดซับแล้ว ไฟล์นี้สั่งปิดกลับไปครั้งเดียวต่อคลิป หลังจากนั้นคนดูกด CC เปิดเองได้ตามปกติ
   src ของ iframe ต้องมี enablejsapi=1 กับ origin
   หน้าที่ไม่ได้ใช้ YouTube API ให้เรียก MyCloverClips.listen(iframe) ตอนสร้าง iframe ด้วย */
(() => {
  const player = /^https:\/\/www\.youtube(?:-nocookie)?\.com$/, done = new WeakSet();
  const tell = (win, origin, message) => win?.postMessage(JSON.stringify(message), origin);

  addEventListener('message', (e) => {
    if (!player.test(e.origin) || !e.source || done.has(e.source) || typeof e.data !== 'string') return;
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m?.event !== 'apiInfoDelivery' || !m.info?.captions) return;
    done.add(e.source);
    tell(e.source, e.origin, { event: 'command', func: 'setOption', args: ['captions', 'track', {}] });
  });

  window.MyCloverClips = {
    /* ตัวเล่นจะส่งข่าวให้เฉพาะหน้าที่ทักไปก่อน (YouTube API ทักให้เองอยู่แล้ว) */
    listen: (iframe) => iframe.addEventListener('load', () => tell(iframe.contentWindow, new URL(iframe.src).origin, { event: 'listening', id: 1, channel: 'widget' }))
  };
})();
