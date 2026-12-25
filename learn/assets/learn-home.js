/* ห้องเรียนของฉัน · ความคืบหน้าของเควสต์ฟรีกับของเล่นติดครัว
   อ่านจากเครื่องนี้อย่างเดียว (ชุดเดียวกับหน้า /classroom/) ไม่ส่งขึ้นเซิร์ฟเวอร์และไม่แตะข้อมูลบัญชี */
const QUESTS = [['free-ai', 'ซอสขวดแรก'], ['image-ai', 'ชิมด้วยภาพ'], ['clip-ai', 'คลิปจากซอส'], ['notebooklm', 'ซอสเดียวหลายเมนู'], ['prompts', 'ผู้ช่วยที่รู้ใจ'], ['first-web', 'เว็บของคุณเอง']];
const $ = id => document.getElementById(id);
function journey() {
  try { const v = JSON.parse(localStorage.getItem('mc_course_journey_v1') || 'null'); return v?.version === 1 && v.lessons && typeof v.lessons === 'object' ? v.lessons : {}; } catch { return {}; }
}
export function questState(lessons) {
  const done = QUESTS.filter(([id]) => lessons[id]?.done === true).map(([id]) => id);
  const steps = ([id]) => lessons[id]?.done === true ? 3 : [0, 1, 2].filter(i => Array.isArray(lessons[id]?.cleared) && lessons[id].cleared[i] === true).length;
  const xp = QUESTS.reduce((sum, quest) => sum + steps(quest) * 100 + (done.includes(quest[0]) ? 200 : 0), 0);
  const started = QUESTS.find(quest => !done.includes(quest[0]) && steps(quest) > 0);
  const next = started || QUESTS.find(([id]) => !done.includes(id)) || null;
  return { done, xp, next, step: next ? steps(next) : 0 };
}
function paint() {
  const { done, xp, next, step } = questState(journey());
  for (const a of document.querySelectorAll('[data-quest]')) {
    a.dataset.state = done.includes(a.dataset.quest) ? 'done' : next?.[0] === a.dataset.quest ? 'next' : '';
    a.setAttribute('aria-label', a.querySelector('span').textContent + (a.dataset.state === 'done' ? ' ทำแล้ว' : ''));
  }
  $('quest-xp').hidden = !xp; $('quest-xp').textContent = xp + ' XP';
  const go = $('quest-go'), note = $('quest-note');
  if (!next) { go.href = '/classroom/dungeon/'; go.textContent = 'เข้าสู่ด่านลับ →'; note.textContent = 'ครบทั้ง 6 บทแล้ว เชฟซอสตัวจริง'; return; }
  go.href = `/classroom/${next[0]}.html`;
  if (!xp) return;
  go.textContent = step ? `ทำต่อขั้น ${Math.min(step + 1, 3)} →` : 'ไปบทต่อไป →';
  note.textContent = `${step ? 'ค้างอยู่ที่' : 'ต่อไป'} · ${next[1]}`;
}
if (typeof document !== 'undefined' && document.getElementById('my-kitchen')?.querySelector?.('#quest-steps')) {
  const classroom = $('classroom'), kitchen = $('my-kitchen');
  const follow = () => { kitchen.hidden = !classroom.hidden; };
  new MutationObserver(follow).observe(classroom, { attributes: true, attributeFilter: ['hidden'] });
  follow(); paint(); addEventListener('pageshow', paint); addEventListener('storage', paint);
}
