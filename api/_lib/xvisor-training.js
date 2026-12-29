/* โรงเรียน X-VISOR (/xvisor/training/) · รายการบทเรียน และการนับว่าแต่ละคนดูไปถึงไหน
   - ที่นี่มีแค่ชื่อบท เวลา และข้อความ รหัสวิดีโอ YouTube อยู่ใน env XVISOR_TRAINING = {"online":"<id>","offline":"<id>"}
     เพราะ repo นี้เปิดสาธารณะ แต่คลิปให้ดูเฉพาะคนที่ล็อกอิน
   - การดูแบ่งเป็นช่องละ 5 วินาที ช่องที่เล่นผ่านจริงเท่านั้นที่นับ ลากข้ามไม่นับ ดูครบ 90% ของคลิป = ดูจบ
   - หลักสูตรอยู่ใน COURSES บทเรียนมี 3 แบบ: คลิป YouTube (รหัสอยู่ใน env) · คลิปในเว็บ (film) · ทำตามทีละขั้น (doing) ที่ติ๊กเอง
   - เรียนจบ 1 บท ได้ดาว 1 ดวง ได้แล้วไม่หาย
   - featured = คอร์สเด่น ขึ้นก่อนทุกคอร์ส · soon = เลขตอนถัดไปที่ยังไม่เปิด หน้าเรียนขึ้น Coming Soon แล้วชวนไปคอร์สอื่นก่อน
   เพิ่มบทใหม่: เพิ่มใน LESSONS พร้อม course และเพิ่มรหัสวิดีโอใน env ถ้าเป็นตอนที่รออยู่ ขยับหรือลบ soon ของคอร์สนั้นด้วย */

export const SEG = 5;            // seconds in one cell
export const DONE_AT = 0.9;      // share of the video that counts as finished
const MAX_CREDIT = 600;          // most seconds one report can add

const COACH = { name: 'พี่จา', role: 'X-VISOR' }, LUCKY = { name: 'ลัคกี้', role: 'คู่หู AI' };
export const COURSES = [
  { id: 'ja', title: 'ขายกับพี่จา', lead: 'บทสนทนาขาย 8 ขั้น ทั้งทางแชตและเจอตัว', coach: COACH, featured: true },
  { id: 'lucky', title: 'ใช้ลัคกี้ทำคลิป', lead: 'รู้จักลัคกี้ก่อน ตอนต่อไปกำลังทำ', coach: LUCKY, soon: 2 },
];
export const LESSONS = [
  {
    id: 'online', course: 'ja', no: 1, title: '8 ขั้น ขายแบบไม่เจอตัว', kind: 'ขายทางแชต', duration: 751, coach: COACH,
    lead: 'ลูกค้าทักมาถามราคา ตอบอย่างไรให้เขาอยากคุยต่อ',
    steps: [
      { at: 0, title: 'ทำไมไม่ควรรีบส่งราคา' },
      { at: 49, step: 1, title: 'เปิดบทสนทนา หาความต้องการ', keep: 'ขอชื่อก่อน แล้วถามว่าอยากดูแลเรื่องไหน' },
      { at: 79, step: 2, title: 'หาจุดชม แล้วตั้งเป้าหมาย', keep: 'ให้ลูกค้าบอกเองว่าอยากใช้เวลากี่เดือน' },
      { at: 165, step: 3, title: 'ถามเรื่องการใช้ชีวิต', keep: 'มื้อเย็น ของหวาน ออกกำลังกาย โรคประจำตัว ยาที่กิน' },
      { at: 214, step: 4, title: 'ใช้ AI ออกแบบแผน', keep: 'ขออนุญาตลูกค้าก่อนเอาข้อมูลสุขภาพไปใส่ AI' },
      { at: 325, step: 5, title: 'ถามเรื่องที่ยังกังวล', keep: 'รับฟัง เชื่อมโยง แล้วค่อยให้ข้อมูลเพิ่ม' },
      { at: 471, step: 6, title: 'ส่งแผน และบอกราคา', keep: 'ให้ทางเลือก เริ่มทีละเดือนหรือ 3 เดือน' },
      { at: 532, step: 7, title: 'ให้เห็นผลลัพธ์จริง', keep: 'ใช้ภาพที่เจ้าของอนุญาต บอกเสมอว่าผลแต่ละคนต่างกัน ห้ามรับปากผล' },
      { at: 601, step: 8, title: 'เสนอทางเลือก และฝากคลิป', keep: 'ลูกค้าเงียบ เราอย่าเงียบตาม' },
      { at: 678, title: 'สรุป 8 ขั้น' },
    ],
    practice: 'ลัคกี้ ช่วยซ้อมขายแบบไม่เจอตัว 8 ขั้นกับพี่หน่อย ลัคกี้เป็นลูกค้าที่ทักแชตมาถามราคา ให้พี่ตอบทีละขั้น จบแต่ละขั้นบอกว่าพี่ทำดีตรงไหน และปรับตรงไหน 1 ข้อ ช่วยเตือนด้วยถ้าพี่พูดคำที่รับปากผล',
  },
  {
    id: 'offline', course: 'ja', no: 2, title: '8 ขั้น ขายแบบเจอตัว', kind: 'นัดเจอลูกค้า', duration: 1634, coach: COACH,
    lead: 'นัดเจอครั้งแรก เตรียมอะไร เริ่มคุยอย่างไร',
    steps: [
      { at: 0, title: 'เตรียมอุปกรณ์ก่อนเจอลูกค้า', keep: 'กล่อง RoutineX แก้วเชค Band Scale โบรชัวร์ เปิดแอปให้พร้อม' },
      { at: 119, step: 1, title: 'ถามเป้าหมาย และข้อมูลส่วนตัว', keep: 'ถามว่าทำไมวันนี้ถึงอยากเริ่มดูแลตัวเอง' },
      { at: 216, step: 2, title: 'ถามว่าเคยลองอะไรมาแล้ว', keep: 'จำคำตอบไว้ใช้ตอนเสนอแผนในขั้น 7' },
      { at: 303, step: 3, title: 'ชวนมองสุขภาพทั้งระบบ', keep: 'วันนี้ดีกว่าเมื่อวาน ก็พอแล้ว' },
      { at: 396, step: 4, title: 'เล่า Xircle ให้เป็นระบบ', keep: 'MaxAge คืออายุประมาณการ ไม่พูดว่าพี่จะอยู่ได้ถึงเท่าไร' },
      { at: 624, step: 5, title: 'เล่า RoutineX ให้เป็นการคุย', keep: 'ชวนดูภาพในโบรชัวร์ ไม่ต้องอ่านทุกตัวอักษร' },
      { at: 1197, step: 6, title: 'ให้ลูกค้าได้ลองจริง', keep: 'ชิมโปรตีน ลองใส่ Band ลองขึ้น Scale' },
      { at: 1322, step: 7, title: 'เสนอแผน และบอกราคา', keep: 'แผนต้องตรงกับเป้าหมายที่ลูกค้าเล่าไว้' },
      { at: 1435, step: 8, title: 'ถามเรื่องที่กังวล แล้วชวนเริ่ม', keep: 'อย่าปล่อยให้เงียบ ถามว่ายังกังวลเรื่องไหน' },
      { at: 1611, title: 'สรุป 8 ขั้น' },
    ],
    practice: 'ลัคกี้ ช่วยซ้อมขายแบบเจอตัว 8 ขั้นกับพี่หน่อย ลัคกี้เป็นลูกค้าที่นัดเจอกันครั้งแรก ให้พี่พูดทีละขั้น จบแต่ละขั้นบอกว่าพี่ทำดีตรงไหน และปรับตรงไหน 1 ข้อ ช่วยเตือนด้วยถ้าพี่พูดคำที่รับปากผล',
  },
  {
    id: 'meet', course: 'lucky', no: 1, title: 'รู้จักลัคกี้ 12 อย่าง', kind: 'คลิปสั้น', duration: 163, coach: LUCKY,
    film: { src: '/xvisor/img/lucky/lucky-12-duo.mp4', poster: '/xvisor/img/lucky/lucky-12-duo.jpg', ratio: '4/5' },
    lead: 'ลัคกี้พาดูเองทีละปุ่ม ว่าช่วยอะไรพี่ได้บ้าง',
    steps: [
      { at: 0, title: 'ลัคกี้ทำอะไรได้บ้าง' },
      { at: 7, title: 'คิดเรื่อง เขียนบท ตัดคลิป' },
      { at: 33, title: 'ซับ ซีน หน้าแอป ภาพสินค้า' },
      { at: 70, title: 'ตรวจคำ แคปชัน ตารางโพสต์' },
      { at: 97, title: 'ดูยอด และ Lucky Ultra' },
      { at: 118, title: 'ติดตรงไหน พิมพ์ถามได้เลย' },
    ],
    practice: 'ลัคกี้ พี่เพิ่งดูคลิป 12 อย่างจบ ช่วยเลือกให้หน่อยว่าพี่ควรเริ่มจากอย่างไหน ถามพี่ทีละข้อ ให้เลือก A หรือ B',
  },
];
export const lessonOf = id => LESSONS.find(lesson => lesson.id === id) || null;
export const cells = lesson => (lesson.doing ? lesson.steps.length : Math.ceil(lesson.duration / SEG));

export const TRAINING_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS mc_training_watch (
    user_id TEXT NOT NULL, lesson TEXT NOT NULL,
    seen TEXT NOT NULL DEFAULT '', pct INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0,
    opens INTEGER NOT NULL DEFAULT 1, started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_at TIMESTAMPTZ NOT NULL DEFAULT now(), done_at TIMESTAMPTZ,
    PRIMARY KEY (user_id, lesson))`,
];

// {"online":"<11 characters>"} → only ids that look like YouTube's; a missing or broken setting gives {}
export function videoIds(raw) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw)).filter(([id, v]) => lessonOf(id) && /^[A-Za-z0-9_-]{11}$/.test(String(v))));
  } catch { return {}; }
}

const blank = n => '0'.repeat(n);
const fit = (seen, n) => (String(seen || '').replace(/[^01]/g, '0') + blank(n)).slice(0, n);
const count = seen => seen.split('1').length - 1;

// [[from,to],…] in cells, both ends included → Set of cells; anything outside the video is dropped
export function askedCells(ranges, n) {
  const out = new Set();
  for (const pair of (Array.isArray(ranges) ? ranges : []).slice(0, 400)) {
    if (!Array.isArray(pair)) continue;
    const from = Math.max(0, Math.floor(Number(pair[0]))), to = Math.min(n - 1, Math.floor(Number(pair[1])));
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
    for (let i = from; i <= to; i++) out.add(i);
  }
  return out;
}

/* The browser reports every cell it has played since the page opened. A report can only add what could have been
   played since the last one (YouTube goes up to 2x); the rest is taken when the same cells come again. */
export function addWatch(lesson, before, ranges, elapsed) {
  const n = cells(lesson), seen = fit(before, n).split('');
  let room = Math.floor(Math.min(MAX_CREDIT, Math.max(0, elapsed) * 2 + 15) / SEG);
  for (const i of [...askedCells(ranges, n)].sort((a, b) => a - b)) {
    if (seen[i] === '1') continue;
    if (room-- <= 0) break;
    seen[i] = '1';
  }
  const text = seen.join(''), share = count(text) / n;
  return { seen: text, pct: Math.floor(share * 100), done: share >= DONE_AT };
}

// a step of a lesson done by hand, ticked or unticked by the person
export function tickStep(lesson, before, step, on) {
  const seen = fit(before, cells(lesson)).split('');
  seen[step] = on ? '1' : '0';
  const text = seen.join(''), n = count(text);
  return { seen: text, pct: Math.floor(n / seen.length * 100), done: n === seen.length };
}

// how much of each step was played, 0–100
export function stepShares(lesson, seen) {
  const n = cells(lesson), all = fit(seen, n);
  if (lesson.doing) return [...all].map(c => (c === '1' ? 100 : 0));
  return lesson.steps.map((step, i) => {
    const from = Math.floor(step.at / SEG), to = Math.max(from + 1, Math.floor((lesson.steps[i + 1]?.at ?? lesson.duration) / SEG));
    const part = all.slice(from, to);
    return part.length ? Math.round(count(part) / part.length * 100) : 0;
  });
}

const iso = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : ''; };
// the share comes from the cells, not the saved number: a clip that was replaced by a longer one starts counting on its new length
export function lessonState(lesson, row) {
  const n = cells(lesson), pct = Math.floor(count(fit(row?.seen, n)) / n * 100);
  return { pct: row?.done_at ? 100 : pct, played: pct, pos: Number(row?.pos) || 0, done: Boolean(row?.done_at), doneAt: iso(row?.done_at), lastAt: iso(row?.last_at), steps: stepShares(lesson, row?.seen) };
}

// what Lucky and /xvisor/me need: how many are finished and what comes next
export function schoolSummary(rows) {
  const done = new Set(rows.filter(r => r.done_at).map(r => r.lesson));
  const list = LESSONS.map(lesson => ({ id: lesson.id, course: lesson.course, title: lesson.title, pct: lessonState(lesson, rows.find(r => r.lesson === lesson.id)).pct, done: done.has(lesson.id) }));
  // carry on in the course that was opened last, then the first one still open
  const last = rows.filter(r => lessonOf(r.lesson)).sort((a, b) => new Date(b.last_at || 0) - new Date(a.last_at || 0))[0], here = last && lessonOf(last.lesson).course;
  const next = list.find(lesson => !lesson.done && lesson.course === here) || list.find(lesson => !lesson.done);
  const courses = COURSES.map(c => { const mine = list.filter(l => l.course === c.id), n = mine.filter(l => l.done).length; return { id: c.id, title: c.title, stars: n, total: mine.length, done: n === mine.length && !c.soon }; });
  return { stars: list.filter(l => l.done).length, courses, done: list.filter(l => l.done).length, total: list.length, next: next ? { id: next.id, title: next.title, url: `https://www.myclover.com/xvisor/training/#${next.id}` } : null, lessons: list };
}

export async function ensureTraining(sql) { for (const q of TRAINING_SCHEMA) await sql.query(q); }
export const watchRows = (sql, userId) => sql.query('SELECT lesson,seen,pct,pos,done_at,last_at FROM mc_training_watch WHERE user_id=$1', [userId]);

// everyone who opened the school, one row a person, for the team's page and Lucky Command Center
export async function everyone(sql) {
  const rows = await sql.query(`SELECT w.user_id,w.lesson,w.seen,w.pct,w.pos,w.opens,w.started_at,w.last_at,w.done_at,
      a.display_name,a.member_no,l.ref,l.verified,
      COALESCE((SELECT string_agg(DISTINCT i.provider,',') FROM mc_auth_identities i WHERE i.user_id=w.user_id),'') providers
    FROM mc_training_watch w JOIN mc_accounts a ON a.id=w.user_id LEFT JOIN mc_xvisor_links l ON l.user_id=w.user_id
    ORDER BY w.last_at DESC LIMIT 5000`);
  const people = new Map();
  for (const row of rows) {
    const lesson = lessonOf(row.lesson);
    if (!lesson) continue;
    if (!people.has(row.user_id)) {
      people.set(row.user_id, { userId: row.user_id, name: row.display_name || '', memberNo: row.member_no || '', providers: String(row.providers || '').split(',').filter(Boolean),
        ref: row.ref || '', verified: row.verified === true, lastAt: iso(row.last_at), lessons: {} });
    }
    people.get(row.user_id).lessons[row.lesson] = { ...lessonState(lesson, row), opens: Number(row.opens) || 0, startedAt: iso(row.started_at) };
  }
  return [...people.values()];
}
