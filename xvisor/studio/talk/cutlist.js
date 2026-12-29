// The cut list an AI writes and the person pastes. One line per piece, so any chat app can produce it:
//   0:03.2-0:07.8 คำที่พูด / แบ่งวรรคซับ / คำที่ *เน้น*
// Pure module (no DOM).
import { graphemes } from '../engine/layout.js';

const DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const plain = s => String(s || '').replace(/[๐-๙]/g, d => DIGITS.indexOf(d)).replace(/[\u200B\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ');
const CLOCK = '(?:\\d{1,2}:)?\\d{1,3}:\\d{1,2}(?:[.,]\\d{1,3})?|\\d{1,4}(?:[.,]\\d{1,3})?';
const LINE = new RegExp(`^[\\s>*•\\-–\\[(|]*(?:\\d{1,2}[.)]\\s+)?[\\[(*]*(${CLOCK})\\s*(?:s|วิ|วินาที)?\\s*(?:-->|[-–—−~]|ถึง|to)\\s*(${CLOCK})\\s*(?:s|วิ|วินาที)?[\\])*]*\\s*[|:：·\\-–—]*\\s*(.*)$`, 'i');

export function seconds(clock) {
  return clock.replace(',', '.').split(':').reduce((t, part) => t * 60 + Number(part), 0);
}

const tidy = s => s.replace(/^["“”']+|["“”']+$/g, '').replace(/\*\*/g, '*').replace(/\s+/g, ' ').trim();

// → { cuts: [{ start, end, text, phrases }], problems: [{ line, why }] }
export function parseCutList(input, duration = Infinity) {
  const cuts = [], problems = [];
  for (const raw of plain(input).split(/\r?\n/)) {
    const m = raw.match(LINE);
    if (!m) continue;
    const start = seconds(m[1]), end = seconds(m[2]), text = tidy(m[3].replace(/\|\s*$/, ''));
    const line = raw.trim().slice(0, 60);
    if (!(end > start)) { problems.push({ line, why: 'เวลาจบมาก่อนเวลาเริ่ม' }); continue; }
    if (start >= duration) { problems.push({ line, why: 'เวลาเลยความยาวคลิป' }); continue; }
    if (end - start < 0.4) { problems.push({ line, why: 'ช่วงสั้นเกินไป' }); continue; }
    cuts.push({ start, end: Math.min(end, duration), text, phrases: text.split(/\s*[/／]\s*/).map(s => s.trim()).filter(Boolean) });
  }
  return { cuts, problems };
}

// Thai speech runs at roughly 6–20 letters a second. Far outside that, the words and the time do not belong together.
export function pace(cut) {
  const rate = graphemes(cut.text.replace(/[\s*/]/g, '')) / (cut.end - cut.start);
  return !cut.text ? '' : rate > 24 ? 'fast' : rate < 3 ? 'slow' : '';
}

export function askAi(duration) {
  const length = `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}`;
  return `ช่วยเลือกช่วงที่ดีที่สุดจากไฟล์เสียงที่แนบมา ทำเป็นคลิปสั้นแนวตั้ง 30–60 วินาที
ไฟล์ยาว ${length} นาที

ฟังทั้งไฟล์ก่อน แล้วตอบเป็นลำดับตัดอย่างเดียว บรรทัดละ 1 ช่วง แบบนี้
0:03.2-0:07.8 คำที่พูดจริง / แบ่งวรรคซับ / คำที่ *เน้น*

กติกา
1. เวลาเป็น นาที:วินาที.ทศนิยม นับจากต้นไฟล์ เริ่มตรงคำแรก จบหลังคำสุดท้าย
2. บรรทัดแรกคือประโยคที่ทำให้คนหยุดดู เอามาจากตรงไหนของไฟล์ก็ได้ ที่เหลือเรียงให้เล่าเรื่องต่อกัน
3. ทั้งหมด 5–10 ช่วง แต่ละช่วงจบประโยค ตัดคำพูดผิด พูดซ้ำ และช่วงเงียบออก
4. พิมพ์ตามคำที่พูดจริง ห้ามแต่งเพิ่ม แบ่งวรรคซับด้วย / วรรคละไม่เกิน 18 ตัวอักษร
5. ใส่ *ดอกจัน* ครอบคำที่อยากเน้น ไม่เกินช่วงละ 1 คำ
6. ไม่เอาช่วงที่บอกว่ารักษาโรค หายจากโรค หรือรับประกันผลลัพธ์

ถ้าเปิดฟังไฟล์เสียงไม่ได้ ให้บอกว่า "ฟังไฟล์ไม่ได้" ห้ามเดาเวลา`;
}
