/* AI ใส่ซอส · ตัวพาทำทีละขั้นของบทเรียนฉบับสั้น
   ความคืบหน้าใช้ชุดเดิม mc_course_journey_v1 (งานที่ผู้เรียนยืนยันเอง) และ mc_learn ผ่าน quest.js
   mc_sauce_kit_v1 จำเรื่องของคุณกับ AI ที่ใช้ เก็บในเครื่องนี้เท่านั้น */
const JOURNEY = 'mc_course_journey_v1', KIT = 'mc_sauce_kit_v1';
const URLS = { chatgpt: ['ChatGPT', 'https://chatgpt.com/'], claude: ['Claude', 'https://claude.ai/new'], gemini: ['Gemini', 'https://gemini.google.com/app'] };
const slug = document.body.dataset.lesson;
const allowed = document.body.dataset.ais.split(' ').filter(id => URLS[id]);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const $ = (selector, root = document) => root.querySelector(selector);
const read = key => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* เรียนต่อได้แม้เครื่องไม่ให้เก็บ */ } };

const kit = { ai: '', topic: '', ...read(KIT) };
if (typeof kit.topic !== 'string') kit.topic = '';
const saveKit = () => write(KIT, kit);

function loadJourney() {
  const v = read(JOURNEY);
  const state = v?.version === 1 && v.lessons && typeof v.lessons === 'object' && !Array.isArray(v.lessons) ? v : { version: 1, lessons: {} };
  if (!state.lessons[slug] || typeof state.lessons[slug] !== 'object') state.lessons[slug] = {};
  return state;
}
let journey = loadJourney();
const mine = () => journey.lessons[slug];
const cleared = i => mine().done === true || (Array.isArray(mine().cleared) && mine().cleared[i] === true);

let toastTimer;
function toast(text) {
  const box = $('#qToast'); if (!box) return;
  box.textContent = text; box.dataset.show = 'true';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { box.dataset.show = 'false'; }, 2400);
}

/* ── AI ที่ใช้ และเรื่องของคุณ: เลือกครั้งเดียว ทุกบทใช้ต่อ ── */
function paintKit() {
  const ai = allowed.includes(kit.ai) ? kit.ai : allowed[0];
  if (ai) {
    $$('[data-pick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pick === ai)));
    $$('.q-body [data-ai]').forEach(el => { el.hidden = el.dataset.ai !== ai; });
    $$('[data-open]').forEach(a => { a.href = URLS[ai][1]; $('span', a).textContent = URLS[ai][0]; });
  }
  $$('[data-topic]').forEach(el => { el.textContent = kit.topic.trim() || 'งานของฉัน'; });
}
$$('[data-pick]').forEach(b => b.addEventListener('click', () => { kit.ai = b.dataset.pick; saveKit(); paintKit(); }));
$$('[data-tool]').forEach(a => a.addEventListener('click', () => { kit.ai = a.dataset.tool; saveKit(); }));
const resetCopies = () => $$('.q-card').forEach(card => { delete card.dataset.copied; const b = $('[data-copy]', card); b.dataset.ok = 'false'; b.textContent = 'คัดลอกคำสั่ง'; });
const topic = $('#qTopic');
if (topic) {
  const chips = $$('[data-topic-chips] button');
  const paintChips = () => chips.forEach(b => b.setAttribute('aria-pressed', String(b.textContent === kit.topic)));
  const set = value => { kit.topic = value.slice(0, 80); saveKit(); paintKit(); paintChips(); resetCopies(); };
  topic.value = kit.topic; paintChips();
  topic.addEventListener('input', () => set(topic.value));
  chips.forEach(b => b.addEventListener('click', () => { topic.value = b.textContent; set(topic.value); }));
}
$$('[data-who-chips] button').forEach((b, i, all) => {
  if (i === 0) b.setAttribute('aria-pressed', 'true');
  b.addEventListener('click', () => {
    all.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $$('[data-who]').forEach(el => { el.textContent = b.textContent; }); resetCopies();
  });
});
const tastes = $$('[data-taste-chips] button');
function paintTaste() {
  const picked = tastes.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);
  const card = $('[data-taste]')?.closest('.q-card'); if (!card) return;
  card.hidden = !picked.length; $('[data-taste]').textContent = picked.join(' และ '); resetCopies();
}
tastes.forEach(b => b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); paintTaste(); }));
if (tastes.length) paintTaste();

/* ── คัดลอก ── */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* เบราว์เซอร์ในแอปบางตัวไม่ให้ ใช้วิธีเดิม */ }
  const area = document.createElement('textarea'); area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;opacity:0';
  document.body.append(area); area.select(); let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove(); return ok;
}
$$('[data-copy]').forEach(button => button.addEventListener('click', async () => {
  const card = button.closest('.q-card'), source = $('.q-prompt', card);
  if (await copy(source.textContent)) {
    card.dataset.copied = 'true'; button.dataset.ok = 'true'; button.textContent = 'คัดลอกแล้ว ✓'; toast('คัดลอกแล้ว เปิด AI แล้ววางได้เลย');
  } else {
    const range = document.createRange(); range.selectNodeContents(source); const s = getSelection(); s.removeAllRanges(); s.addRange(range);
    toast('แตะค้างที่ข้อความ แล้วเลือกคัดลอก');
  }
}));

/* ── ทีละขั้น ── */
const steps = $$('.q-step'), finish = $('#finish');
function show(target) {
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const focus = $('summary,h2', target); if (focus.tagName === 'H2') focus.tabIndex = -1; focus.focus({ preventScroll: true });
}
function paint() {
  const now = steps.findIndex((_, i) => !cleared(i));
  steps.forEach((el, i) => { el.dataset.cleared = String(cleared(i)); el.dataset.now = String(i === now); });
  $$('.q-rail a').forEach(a => { a.dataset.done = String(journey.lessons[a.dataset.lesson]?.done === true); });
  if (!finish) return;
  const done = mine().done === true, boxes = $$('[data-check]', finish);
  finish.dataset.done = String(done);
  boxes.forEach(b => { b.checked = done || mine()[b.dataset.check] === true; b.disabled = done; });
  const save = $('.q-save', finish);
  save.disabled = done || !boxes.every(b => b.checked);
  save.textContent = done ? 'เก็บรางวัลแล้ว ✓' : 'เก็บรางวัล +200 XP';
}
steps.forEach((el, i) => { el.open = steps.findIndex((_, n) => !cleared(n)) === i; });
if (location.hash) { const target = steps.find(el => '#' + el.id === location.hash); if (target) target.open = true; }
$$('[data-clear]').forEach(button => button.addEventListener('click', () => {
  const i = Number(button.dataset.clear), fresh = !cleared(i);
  if (fresh) {
    if (!Array.isArray(mine().cleared)) mine().cleared = [false, false, false];
    mine().cleared[i] = true; mine().started = true; mine().step = Math.min(i + 1, 2); journey.last = slug; write(JOURNEY, journey);
  }
  steps[i].open = false; const next = steps[i + 1]; if (next) next.open = true;
  paint(); if (fresh) toast('+100 XP ผ่านขั้น ' + (i + 1)); show(next || finish);
}));
if (finish) {
  $$('[data-check]', finish).forEach(b => b.addEventListener('change', () => { mine()[b.dataset.check] = b.checked; write(JOURNEY, journey); paint(); }));
  $('.q-save', finish).addEventListener('click', () => {
    Object.assign(mine(), { done: true, started: true, step: 2, cleared: [true, true, true], finishedAt: Date.now() }); journey.last = slug; write(JOURNEY, journey);
    window.MC_QUEST?.track?.('learn')?.mark(slug);
    paint(); $('.q-state', finish).textContent = 'ยอดเยี่ยม ของชิ้นนี้ใช้ต่อในบทถัดไปได้เลย';
    toast('🎁 ได้รางวัลแล้ว'); $('.q-go', finish).focus({ preventScroll: true });
    const door = $('#qDoor'); if (door?.showModal) setTimeout(() => door.showModal(), 900);
  });
}
$('#qDoor [data-close]')?.addEventListener('click', () => $('#qDoor').close());
addEventListener('storage', event => { if (event.key === JOURNEY) { journey = loadJourney(); paint(); } if (event.key === KIT) { Object.assign(kit, read(KIT)); paintKit(); } });
paintKit(); paint();
