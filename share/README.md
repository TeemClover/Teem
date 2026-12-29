# /share · หน้าเดียวที่ X-VISOR ส่งให้ลูกค้า

- `/share/?ref=CODE` ปุ่ม 2x2: รูทีน (`/routinex/`) · เซอเคิล (`/xircle/`) · รวมรีวิว (`/review/`) · สั่งซื้อ (`https://buy.xircle.health/?ref=CODE&openExternalBrowser=1`)
- `/share/code/` X-VISOR ใส่ Code แล้วกด "สร้าง Link" ได้ลิงก์ `/share/?ref=CODE` พร้อมปุ่มคัดลอก ส่งต่อ และเปิดดู
- `/share/slide/` สไลด์วิธีใช้ 10 ภาพ กดปุ่ม ลูกศรคีย์บอร์ด ปัด หรือแตะครึ่งจอเพื่อเปลี่ยน ลิงก์ตรงด้วย `#3` มีปุ่มบันทึกภาพ (JPG 1920×1080) และเต็มจอ ภาพอยู่ใน `slide/img/` ต้นฉบับ HTML ของสไลด์อยู่นอก repo ที่ `~/Claude/share-launch-slides/source/slides.html` บนเครื่อง M2 ของ Teem

## กติกาของรหัส (`ref.js`)

- `ref` ถูกกรองเหลือ `A–Z a–z 0–9 - _` ยาวไม่เกิน 32 ตัว แล้วส่งต่อไปที่ปุ่มสั่งซื้อเท่านั้น
- หน้า `/share/` ไม่แก้ตัวพิมพ์ของรหัสที่มากับลิงก์ ส่วนช่องกรอกใน `/share/code/` ทำเป็นตัวพิมพ์ใหญ่ และรับลิงก์ที่มี `?ref=` ติดมาได้
- รหัสล่าสุดถูกจำไว้ในเครื่องของลูกค้า (`localStorage` คีย์ `myclover.share.ref`) ถ้าเปิด `/share/` แบบไม่มีรหัส ปุ่มสั่งซื้อยังใช้รหัสเดิม รหัสในลิงก์มาก่อนรหัสที่จำไว้เสมอ
- ไม่มีรหัสเลย (ไม่มีในลิงก์และไม่เคยจำไว้) ปุ่มสั่งซื้อใช้รหัสของบริษัท `CLOVERX` → `https://buy.xircle.health/?ref=CLOVERX&openExternalBrowser=1` (ตั้งที่ `DEFAULT_REF` ใน `ref.js` และ `href` ของปุ่มใน `index.html`) ป้ายรหัสบนปุ่มขึ้นเฉพาะรหัสของ X-VISOR

## ไฟล์

`index.html` `share.css` `share.js` `ref.js` `code/index.html` `code/code.js` `assets/`

โทนสี: ขาวฟ้าของ Clover X (ฟ้าโลโก้ `#4388FD`, น้ำเงินเข้ม `#0E1B3D`) ตาม Teem 26 พ.ย. · `assets/cloverx-logo.png` ไดคัตจาก Source `cloverx-logo-01.jpg`

- `assets/routinex-box.webp` `assets/routinex-logo.webp` ย่อจาก `/routinex/assets/`
- `assets/xircle-band.webp` `assets/xircle-logo.svg` ย่อจาก `/xircle/assets/`
- `assets/og-share.jpg` ภาพพรีวิวตอนส่งลิงก์ 1200×630 จัดวางด้วย HTML จากภาพสองชุดข้างบน
- ตัวอักษรใช้ไฟล์ของ `/xircle/assets/fonts/`

ตรวจ: `node --test tests/share/share.test.mjs` · แก้ CSS หรือ JS แล้วเปลี่ยนเลข `?v=` ในทั้งสองหน้า

## สถิติ /share/stat/ (26 พ.ย. 2026)

- หน้า `share/stat/` ล็อกอินด้วยรหัสหลังบ้านเดียวกับ `/shelf/admin/` (`/api/backoffice-auth`) แล้วอ่าน `/api/share-stat?days=1|7|30|90|0`
- เก็บที่ `api/share-stat.js` + `api/_lib/share-stat.js` ตาราง `mc_share_events` (Neon) สร้างเองตอนเรียกครั้งแรก เก็บ 400 วัน
- ชื่อเจ้าของรหัส (27 พ.ย.): ถาม `POST https://buy.xircle.health/api/register/referral {code}` ทีละรหัส (ช่องเดียวกับหน้าสมัคร buy.xircle.health/register ไม่มีแบบดึงทั้งหมด) ใน `api/_lib/xircle-referral.js` จำไว้ในตาราง `mc_share_ref_names` (ชื่อจริงถามใหม่ทุก 7 วัน · รหัสผิดไม่ถามซ้ำ เพราะคนใส่มั่ว · ถามไม่สำเร็จ 10 นาที) แต่ละครั้งที่เปิดหน้าถามได้ไม่เกิน 40 รหัส / 5 วินาที ที่เหลือหน้าโหลดซ้ำเอง · หาไม่เจอขึ้นป้าย "รหัสผิด"
- ตาราง (27 พ.ย.): แสดงทีละ 10 / 25 / 50 / 100 แถว (ค่าเริ่ม 10) มีปุ่มเลื่อนหน้า และปุ่ม "ซ่อนรหัสผิด" จำค่าที่เลือกไว้ใน localStorage `myclover.sharestat.ui` · กราฟ "การแชร์รายวัน" เลือกดู เปิดหน้าแชร์ / กดเมนู / กดสั่งซื้อ / สร้างลิงก์ แตะแท่งวันไหนดูรายชั่วโมงของวันนั้น หรือกด "ช่วงเวลา" ดูรวมทั้งช่วง (API ส่ง `hourly` = วัน × ชั่วโมง เวลาไทย)
  ชนิด `view` (เปิดหน้า) · `click` (กดปุ่ม) · `gen` (กดสร้าง Link) · หน้า share / code / routinex / xircle / review
  ไม่เก็บ IP ไม่เก็บข้อมูลส่วนตัว รหัสเครื่องสุ่มใน localStorage ถูก hash ก่อนเก็บ ใช้นับคนไม่ซ้ำเท่านั้น
- 4 ปุ่มในหน้าแชร์เปิดแท็บใหม่ ปุ่ม รูทีน เซอเคิล รีวิว พก `?ref=CODE` ไปด้วย (ไม่มีรหัสใส่ `?from=share`)
- ปุ่มสั่งซื้อเล็กมุมขวาล่าง: `share/carry.js` ใส่ท้ายหน้าแบบ
  `<script defer src="/share/ref.js"></script><script defer src="/share/carry.js" data-page="xircle"></script>`
  ใช้แล้วใน `/xircle/` `/routinex/` และหน้ารีวิว (repo TomThanet/cloverx-office โฟลเดอร์ review-site, deploy ด้วย vercel CLI)

## รายงานการใช้งานแต่ละหน้า /routinex/stat/

ดูว่าคนเลื่อนถึงไหนและกดอะไร ใน `/routinex/` ห้อง A B C D `/routinex/start/` `/xircle/` และ `/review/` ใช้รหัสผ่านเดียวกับหน้า `/share/stat/`

- รหัสหัวข้อและปุ่มทั้งหมดอยู่ใน `room-map.js` ไฟล์เดียว ตัวนับในหน้าเว็บ (`room-depth.js`) เซิร์ฟเวอร์ และรายงานอ่านจากไฟล์นี้ เพิ่มหรือย้ายหัวข้อแล้วให้แก้ที่นี่ ปุ่มสั่งซื้อทุกปุ่มต้องมีรหัสของตัวเอง
- ยกเครื่องหน้าไหน ให้เลื่อน `since` (เวลาที่รุ่นใหม่ขึ้นเว็บ) กับ `until` (เวลาที่รุ่นก่อนเลิกใช้) ของหน้านั้น และย้ายลำดับหัวข้อเดิมไปไว้ใน `past` รายงานจะไม่เอาสองรุ่นมารวมกัน ปุ่ม "หน้าเดิม" ใช้เปิดดูรุ่นก่อน
- เก็บ 90 วัน ไม่เก็บชื่อ รหัสเครื่อง หรือ IP ตัวจริง (IP ใช้แค่กันยิงซ้ำ และเก็บเป็นค่าที่แปลงกลับไม่ได้)
- "ไม่นับเครื่องนี้" กดได้ตั้งแต่หน้าล็อกอินโดยไม่ต้องใส่รหัส มีผลกับทั้งรายงานนี้และสถิติของ `/share/stat/` ปุ่มสั่งซื้อและรหัสผู้แนะนำยังทำงานเหมือนเดิม
