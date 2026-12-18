// DK-108 กล่องสุ่มคลิป บังคับได้ · the X-VISOR control page (www.myclover.com/xvisor/108/)
// Same library, defaults and live preview as the team's DK-09 panel; the person picks, the page writes one line
// "dk108 {...}" (only what differs from the defaults) to paste into Lucky's chat. Nothing is sent anywhere.
// Saved styles stay in this browser (localStorage "dk108.styles").
const APP = 'app/';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const J = f => fetch(APP + f).then(r => r.json());
const [looksJ, presets, defaults, thumbs] = await Promise.all(['looks.json', 'presets.json', 'settings.default.json', 'thumbs/index.json'].map(J));
const looks = looksJ.looks;
// the parts of the settings this page shows; anything else keeps the skill's default
const KEYS = ['mood', 'density', 'variety', 'title.on', 'hero.on', 'hero.behind', 'numbers', 'products', 'accents', 'nameTag', 'cuts.on', 'cuts.strength', 'sfx.on',
  'captions.on', 'captions.style', 'captions.size', 'captions.y', 'grade.light', 'grade.contrast', 'grade.saturation', 'grade.warmth', 'grade.gamma', 'grade.sharp'];
const get = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
const set = (o, k, v) => { const ps = k.split('.'); let a = o; for (const p of ps.slice(0, -1)) a = a[p] ??= {}; a[ps.at(-1)] = v; };
const fresh = () => Object.fromEntries(KEYS.map(k => [k, get(defaults, k)]));
let S = fresh(), seed = 7;

// ---------- the line for Lucky: only what differs from the defaults ----------
function diff() {
  const out = {};
  for (const k of KEYS) { const v = S[k], d = get(defaults, k); if (JSON.stringify(v) !== JSON.stringify(d)) set(out, k, v); }
  return out;
}
const line = () => `dk108 ${JSON.stringify(diff())}`;
function promptText() {
  const d = diff(), what = [];
  const mood = presets.moods.find(m => m.id === S.mood);
  if (S.mood !== 'auto') what.push(`โทน${mood?.name ?? S.mood}`);
  if (d.captions?.style) what.push(`ซับแบบ${looks.find(l => l.id === S['captions.style'])?.name ?? ''}`);
  if (d.grade) what.push('ปรับแสงสีตามที่ตั้ง');
  const how = what.length ? ` (${what.join(' · ')})` : '';
  return `${START[start].ask(how)} ถ้าเครื่องยังไม่มี DK-108 ให้อัปเดตสกิลก่อน\n${line()}`;
}

// ---------- where today's clip starts: new footage, an old clip, or a DK-108 clip to improve ----------
const START = {
  new: { name: 'ฟุตใหม่', ask: how => `ลัคกี้ พี่มีฟุตใหม่ที่เพิ่งถ่ายในโฟลเดอร์ของพี่ ตัดด้วย DK-103 ก่อน แล้วใส่ตัวหนังสือ DK-108 ต่อเลย${how} ส่งแผ่นรวม 12 จังหวะให้พี่ดูก่อน แล้วทำคลิปจริง` },
  old: { name: 'คลิปเก่า', ask: how => `ลัคกี้ เอาคลิปเก่าที่เคยตัดด้วย DK-103 มาใส่ตัวหนังสือ DK-108${how} ให้พี่เลือกตอน หรือทำทุกตอน ส่งแผ่นรวม 12 จังหวะให้พี่ดูก่อน แล้วทำคลิปจริง ถ้าเทปเดิมยังมีช่วงที่ไม่เคยใช้ ชวนพี่ทำคลิปใหม่จากช่วงนั้นด้วย` },
  improve: { name: 'พัฒนาต่อ', ask: how => `ลัคกี้ พัฒนาคลิป DK-108 ที่ทำไว้แล้วให้ดีขึ้น${how} เปิดคลิปล่าสุดให้พี่ดู แล้วถามทีละข้อแบบ A หรือ B ว่าอยากแก้อะไร เช่น เอาคำออก เปลี่ยนแบบตรงวินาทีไหน ปรับแสงสี หรือสุ่มหน้าตาใหม่ วาดใหม่เฉพาะช่วงที่แก้` },
};
function pickedStart() {
  const q = new URLSearchParams(location.search).get('start');
  if (START[q]) return q;
  try { const v = localStorage.getItem('dk108.start'); if (START[v]) return v; } catch { /* private window */ }
  return 'new';
}
let start = pickedStart();
function paintStart() {
  for (const b of $$('[data-start]')) b.setAttribute('aria-checked', String(b.dataset.start === start));
  $('#start-now').textContent = START[start].name;
}
paintStart();

// ---------- live preview: one iframe, updated in place (no reload, no flicker) ----------
const pv = $('#pv');
let ready = false, pending = null, timer = 0;
const search = () => `?mode=mix&seed=${seed}&s=${encodeURIComponent(JSON.stringify(diff()))}`;
pv.src = APP + 'preview.html' + search();
addEventListener('message', e => {
  if (e.source !== pv.contentWindow) return;
  if (e.data?.type === 'dk09-ready') { ready = true; if (pending) { pv.contentWindow.postMessage({ type: 'dk09-set', search: pending }, '*'); pending = null; } }
  if (e.data?.type === 'dk09-plan') describe(e.data.style);
});
function refresh() {
  $('#prompt').textContent = promptText();
  clearTimeout(timer);
  timer = setTimeout(() => {
    const s = search();
    if (ready) pv.contentWindow.postMessage({ type: 'dk09-set', search: s }, '*'); else pending = s;
  }, 120);
}
// what the preview is showing, in words (from the plan the preview built)
function describe(st) {
  if (!st) return;
  const name = id => looks.find(l => l.id === id)?.name;
  const bits = [];
  if (st.title) bits.push(`หัวเรื่อง: ${name(st.title) ?? st.title}`);
  const heroes = (st.heroes || []).map(h => name(h.look)).filter(Boolean);
  if (heroes.length) bits.push(`คำใหญ่: ${[...new Set(heroes)].slice(0, 3).join(', ')}`);
  if (st.captions) bits.push(`ซับ: ${name(st.captions) ?? st.captions}`);
  if (st.cuts?.length) bits.push(`คัท: ${[...new Set(st.cuts.map(c => name('cut-' + c)).filter(Boolean))].join(', ')}`);
  $('#pv-what').textContent = bits.join(' · ');
}

// ---------- cards: moods and caption styles, each with its poster from the real render ----------
const poster = (kind, id) => { const t = kind === 'mood' ? thumbs.moods?.[id] : thumbs.looks?.[id]; return t?.jpg ? APP + t.jpg : ''; };
function card(label, sub, img, on, attrs) {
  return `<button type="button" class="k-card${on ? ' on' : ''}" ${attrs}>${img ? `<img src="${img}" alt="" loading="lazy" width="90" height="160">` : '<span class="noimg">🎲</span>'}<b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
}
function drawMoods() {
  $('#moods').innerHTML = presets.moods.map(m => card(m.name, m.desc, m.id === 'auto' ? '' : poster('mood', m.id), S.mood === m.id, `data-mood="${m.id}"`)).join('');
}
function drawCaps() {
  const caps = looks.filter(l => l.cat === 'caption' && !l.off);
  $('#caps').innerHTML = card('อัตโนมัติ', 'ระบบเลือกให้', '', S['captions.style'] === 'auto', 'data-cap="auto"') +
    caps.map(l => card(l.name, '', poster('look', l.id), S['captions.style'] === l.id, `data-cap="${l.id}"`)).join('');
}
const GRADES = [['light', 'แสง', '☀️'], ['contrast', 'คอนทราสต์', '◐'], ['saturation', 'ความสดของสี', '💧'], ['warmth', 'ความอุ่น', '🌡️'], ['gamma', 'แกมม่า', '📈'], ['sharp', 'ความคม', '◇']];
$('#grades').innerHTML = GRADES.map(([k, n, i]) => `<label class="slide g"><span>${i} ${n} <em data-gv="${k}"></em></span><input type="range" min="-100" max="100" step="5" data-key="grade.${k}"></label>`).join('');

// ---------- inputs ↔ state ----------
function sync() {
  for (const el of $$('[data-key]')) {
    const v = S[el.dataset.key];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  for (const el of $$('[data-gv]')) { const v = S['grade.' + el.dataset.gv]; el.textContent = v ? (v > 0 ? '+' : '') + v : ''; }
  $('#cap-size-v').textContent = Math.round((S['captions.size'] / 50) * 100) + '%';
  for (const el of $$('[data-key="cuts.strength"]')) el.closest('label').classList.toggle('off', !S['cuts.on']);
  drawMoods(); drawCaps(); drawMine();
  refresh();
}
document.addEventListener('input', e => {
  const k = e.target.dataset?.key; if (!k) return;
  S[k] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
  sync();
});
document.addEventListener('click', e => {
  const m = e.target.closest('[data-mood]'); if (m) { S.mood = m.dataset.mood; sync(); }
  const c = e.target.closest('[data-cap]'); if (c) { S['captions.style'] = c.dataset.cap; S['captions.on'] = true; sync(); }
  const t = e.target.closest('[role="tab"]'); if (t) tab(t.dataset.tab);
  const y = e.target.closest('[data-mine]'); if (y) { const st = mine()[Number(y.dataset.mine)]; if (st) { S = { ...fresh(), ...st.s }; sync(); say(`ใช้สไตล์ "${st.name}" แล้ว`); } }
  const x = e.target.closest('[data-unmine]'); if (x) { const list = mine(); list.splice(Number(x.dataset.unmine), 1); saveMine(list); drawMine(); e.stopPropagation(); }
});
function tab(id) {
  for (const b of $$('[role="tab"]')) b.setAttribute('aria-selected', String(b.dataset.tab === id));
  for (const p of $$('.pane')) p.hidden = p.dataset.pane !== id;
}
$('#shuffle').onclick = () => { seed = Math.floor(Math.random() * 1e6); refresh(); };
$('#safe-btn').onclick = e => { const s = $('#safe'); s.hidden = !s.hidden; e.currentTarget.setAttribute('aria-pressed', String(!s.hidden)); };
$('#grade-reset').onclick = () => { for (const [k] of GRADES) S['grade.' + k] = 0; sync(); };
$('#reset').onclick = () => { S = fresh(); seed = 7; sync(); tab('mood'); say('เริ่มใหม่แล้ว'); };

// ---------- copy and saved styles ----------
const toast = $('#toast');
function say(m) { toast.textContent = m; toast.classList.add('on'); setTimeout(() => toast.classList.remove('on'), 1800); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-start]');
  if (!b) return;
  start = b.dataset.start;
  try { localStorage.setItem('dk108.start', start); } catch { /* private window */ }
  paintStart();
  refresh();
});
$('#copy-quick').onclick = () => copyPrompt();
$('#copy').onclick = () => copyPrompt();
async function copyPrompt() {
  const t = promptText();
  try { await navigator.clipboard.writeText(t); say('คัดลอกแล้ว ไปวางในแชตลัคกี้ได้เลย'); }
  catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); try { if (!document.execCommand('copy')) throw new Error('copy'); say('คัดลอกแล้ว'); } catch { say('คัดลอกไม่ได้ กดค้างที่ข้อความแทน'); } a.remove(); }
};
const mine = () => { try { return JSON.parse(localStorage.getItem('dk108.styles') || '[]'); } catch { return []; } };
const saveMine = list => { try { localStorage.setItem('dk108.styles', JSON.stringify(list.slice(0, 6))); } catch { /* private window */ } };
function drawMine() {
  const list = mine();
  $('#mine-box').hidden = !list.length;
  $('#mine').innerHTML = list.map((st, i) => `<button type="button" class="k-card" data-mine="${i}"><span class="noimg">⭐</span><b>${st.name.replace(/[<>&"]/g, '')}</b><small>${st.when ?? ''}</small><span class="x" data-unmine="${i}" title="ลบ">×</span></button>`).join('');
}
$('#save').onclick = () => {
  const name = (prompt('ตั้งชื่อสไตล์นี้ เช่น "รีวิวโปรตีน"', `สไตล์ที่ ${mine().length + 1}`) || '').trim().slice(0, 30);
  if (!name) return;
  const s = {}; for (const k of KEYS) if (JSON.stringify(S[k]) !== JSON.stringify(get(defaults, k))) s[k] = S[k];
  saveMine([{ name, s, when: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) }, ...mine()]);
  drawMine(); say('เก็บแล้ว อยู่ในขั้นที่ 1 · บอกลัคกี้ให้จำเป็นสไตล์ประจำได้ด้วย');
};

// ---------- how-to clip (filled in when it is published) ----------
try {
  const v = await fetch('howto.json').then(r => (r.ok ? r.json() : null));
  if (v?.mp4) {
    $('#howto-video').innerHTML = `<video src="${v.mp4}" poster="${v.poster ?? ''}" controls playsinline preload="none" aria-label="คลิปสอนใช้ DK-108"></video>`;
    $('#howto-video').hidden = false; $('#howto-soon').hidden = true;
  } else if (v?.youtube) {
    $('#howto-video').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.youtube)}?rel=0&playsinline=1" title="คลิปสอนใช้ DK-108" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    $('#howto-video').hidden = false; $('#howto-soon').hidden = true;
  }
} catch { /* no clip yet */ }

sync();
