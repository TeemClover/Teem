// Builds the six short, hands-on lessons (and lesson 0) from tools/classroom-quick/lessons.mjs.
// Usage: node tools/build-classroom-quick.mjs [--check]
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MOTION_PAGES, withMotion } from './motion-pages.mjs';
import { AIS, LESSONS, CHECKED } from './classroom-quick/lessons.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const SITE = 'https://www.myclover.com';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const version = async files => { const h = createHash('sha1'); for (const f of files) h.update(await readFile(path.join(root, f))); return h.digest('hex').slice(0, 8); };
const TOPIC = 'งานของฉัน', WHO = 'ลูกค้าใหม่';
const TOPICS = ['ร้านของฉัน', 'งานประจำที่ทำซ้ำทุกสัปดาห์', 'เพจหรือช่องของฉัน', 'ประวัติและผลงานของฉัน'];

function fill(text, taste = '') {
  return esc(text)
    .replaceAll('{topic}', `<mark data-topic>${TOPIC}</mark>`)
    .replaceAll('{who}', `<mark data-who>${WHO}</mark>`)
    .replaceAll('{taste}', `<mark data-taste>${taste}</mark>`);
}
const openLink = (ai, extra = '') => `<a class="q-open" ${extra} href="${ai.url}" target="_blank" rel="noopener noreferrer">เปิด <span>${ai.name}</span> ↗</a>`;
function prompt(text, { ai = '', only = '', taste = '' } = {}) {
  return `<div class="q-card"${only ? ` data-ai="${only}"` : ''}><pre class="q-prompt" tabindex="0" aria-label="คำสั่งสำหรับคัดลอก">${fill(text, taste)}</pre>` +
    `<div class="q-do"><button type="button" class="q-copy" data-copy>คัดลอกคำสั่ง</button>${openLink(AIS[ai || only || 'chatgpt'], ai || only ? '' : 'data-open')}</div></div>`;
}
const choice = (kind, items) => `<div class="q-chips" data-${kind}-chips role="group">${items.map(t => `<button type="button" aria-pressed="false">${esc(t)}</button>`).join('')}</div>`;

function step(lesson, s, i) {
  const body = [`<p class="q-text">${esc(s.text)}</p>`];
  if (s.topic) body.push(`<label class="q-topic">เรื่องของคุณ<input type="text" id="qTopic" maxlength="80" autocomplete="off" placeholder="เช่น ร้านกาแฟเล็ก ๆ ของฉัน"></label>${choice('topic', TOPICS)}`);
  if (s.who) body.push(`<p class="q-label">ทำให้ใครดู</p>${choice('who', s.who)}`);
  if (s.taste) body.push(choice('taste', s.taste));
  if (s.open) body.push(`<div class="q-do q-do-solo"><a class="q-open q-open-main" href="${s.open.url}" target="_blank" rel="noopener noreferrer">เปิด ${esc(s.open.name)} ↗</a></div>`);
  if (s.prompt) body.push(prompt(s.prompt, { ai: lesson.ai?.[0] === 'notebook' ? '' : '', taste: s.taste ? s.taste[0] : '' }));
  if (s.promptBy) for (const [ai, text] of Object.entries(s.promptBy)) body.push(prompt(text, { only: ai }));
  if (s.by) for (const [ai, text] of Object.entries(s.by)) body.push(`<p class="q-by" data-ai="${ai}"><b>${AIS[ai].name}</b> ${esc(text)}</p>`);
  if (s.routes) body.push(`<div class="q-routes">${s.routes.map(r => `<div class="q-route"><b><span aria-hidden="true">${r.icon}</span> ${esc(r.title)}</b><p>${esc(r.text)}</p>${r.prompt ? prompt(r.prompt, { ai: r.ai }) : `<a class="q-open q-open-main" href="${r.href}" target="_blank" rel="noopener">${esc(r.go)} ↗</a>`}</div>`).join('')}</div>`);
  const last = i === lesson.steps.length - 1;
  body.push(`<button type="button" class="q-next" data-clear="${i}">${last ? 'ครบ 3 ขั้นแล้ว ไปเก็บรางวัล 🏆' : 'ทำแล้ว ไปขั้นต่อไป →'}</button>`);
  return `<details class="q-step" id="step-${i + 1}" data-step="${i}" open><summary><b class="q-num">${i + 1}</b><h2>${esc(s.title)}</h2></summary><div class="q-body">${body.join('\n')}</div></details>`;
}
const nav = `<nav class="q-top"><a class="q-brand" href="/hall.html#quest" aria-label="myClover"><img src="/icons/icon-192.png" alt="" width="28" height="28"><span>my<em>Clover</em></span></a><a class="q-all" href="/classroom/">ห้องเรียนทั้งหมด</a></nav>`;
const foot = `<footer>myclover.com · เรียนฟรี ตลอดชีพ · ใครเจอเรา คนนั้นโชคดี 🍀</footer>`;
function head({ title, description, file, image, item, v }) {
  const url = `${SITE}/classroom/${file}`;
  return `<!doctype html>
<html lang="th">
<head>
<!-- สร้างจาก tools/classroom-quick/lessons.mjs ด้วย node tools/build-classroom-quick.mjs อย่าแก้ไฟล์นี้ตรง ๆ -->
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0e271a">
<meta name="mc-act-view" content="lesson-open">
${item ? `<meta name="mc-item" content="learn:${item}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}${image}">
<link rel="stylesheet" href="/assets/classroom-quick.css?v=${v}">
<script>document.documentElement.classList.add('js')</script>`;
}
const LEGACY = { prompts: `<script>
(function(){var h=location.hash.slice(1),q=location.search,p=new URLSearchParams(q);
var map={deck:'season-commands',forge:'season-commands',promptCheck:'season-commands',deckExample:'season-commands',paths:'season-commands',promptLevels:'season-commands',agent:'season-agent',lessonTrailer:'season-video',trailerPrompt:'season-video'};
if(map[h])location.replace(map[h]+'.html'+q+'#'+h);else if(p.has('q')||p.has('add'))location.replace('season-commands.html'+q+location.hash);})();
</script>` };

function lessonPage(lesson, index, v) {
  const next = LESSONS[index + 1];
  const allowed = lesson.ai || Object.keys(AIS);
  const picker = lesson.ai?.[0] === 'notebook' ? '' : `<div class="q-pick" role="group" aria-label="เลือก AI ที่ใช้"><span>ใช้ AI ตัวไหน</span>${allowed.map(id => `<button type="button" data-pick="${id}" aria-pressed="false">${AIS[id].name}</button>`).join('')}</div>`;
  const rail = LESSONS.map((l, i) => `<a href="/classroom/${l.id}.html" data-lesson="${l.id}"${i === index ? ' aria-current="page"' : ''} aria-label="บท ${i + 1} ${l.word}"><b aria-hidden="true">${l.icon}</b><span>${l.word}</span></a>`).join('');
  const notebookPrompt = lesson.ai?.[0] === 'notebook';
  let steps = lesson.steps.map((s, i) => step(lesson, s, i)).join('\n');
  if (notebookPrompt) steps = steps.replaceAll(openLink(AIS.chatgpt, 'data-open'), `<a class="q-open" href="https://notebooklm.google.com/" target="_blank" rel="noopener noreferrer">เปิดสมุด ↗</a>`);
  return `${head({ title: `บทที่ ${index + 1} · ${lesson.title} · AI ใส่ซอส`, description: lesson.description, file: `${lesson.id}.html`, image: `/classroom/img/header-lesson${index + 1}.jpeg`, item: lesson.id, v })}
${LEGACY[lesson.id] ? LEGACY[lesson.id] + '\n' : ''}</head>
<body data-lesson="${lesson.id}" data-ais="${allowed.join(' ')}">
<a class="q-skip" href="#step-1">ข้ามไปขั้นแรก</a>
${nav}
<main>
<nav class="q-rail" aria-label="บทเรียนทั้ง 6 บท">${rail}</nav>
<header class="q-hero">
<div class="q-hero-text"><p class="q-kicker"><b>บท ${index + 1} จาก 6</b> ${lesson.name} · ${lesson.word}</p>
<h1>${esc(lesson.title)}</h1>
<p class="q-lead">${esc(lesson.lead)}</p>
<ul class="q-facts"><li>⏱ ${lesson.time}</li><li>🎁 ${esc(lesson.loot)}</li></ul></div>
<img src="/classroom/img/quick-lesson${index + 1}.webp" width="960" height="420" alt="ทีมกับเอโกะพาทำบท ${index + 1} ${lesson.word} 3 ขั้น" fetchpriority="high">
</header>
${lesson.quote ? `<figure class="q-quote"><figcaption>${esc(lesson.quote.small)}</figcaption><blockquote>${esc(lesson.quote.text)}</blockquote><p>${esc(lesson.quote.after)}</p></figure>` : ''}
${lesson.aiNote ? `<p class="q-note">${esc(lesson.aiNote)}</p>` : ''}
${picker}
<div class="q-steps">
${steps}
</div>
<section class="q-finish" id="finish" aria-labelledby="qFinishTitle"><span class="q-loot" aria-hidden="true">${lesson.icon}</span>
<h2 id="qFinishTitle">เก็บ${esc(lesson.loot)}</h2>
<label><input type="checkbox" data-check="artifact"> ${esc(lesson.artifact)}</label>
<label><input type="checkbox" data-check="review"> ${esc(lesson.review)}</label>
<button type="button" class="q-save" disabled>เก็บรางวัล +200 XP</button>
<p class="q-state" role="status" aria-live="polite"></p>
${next ? `<a class="q-go nx" href="/classroom/${next.id}.html">บทต่อไป ${next.icon} ${esc(next.title)} →</a>` : `<a class="q-go" href="/classroom/dungeon/">ประตูปรากฏแล้ว เข้าสู่ด่านลับ →</a>`}
</section>
<section class="q-help" aria-labelledby="qHelp"><h2 id="qHelp">ติดตรงไหน</h2>
${lesson.stuck.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('\n')}
</section>
<a class="q-more" href="${lesson.more.href}"><span aria-hidden="true">${lesson.more.icon}</span><span><b>${esc(lesson.more.title)}</b><small>${esc(lesson.more.text)}</small></span><em>${esc(lesson.more.go)} →</em></a>
${lesson.extra ? `<p class="q-extra">${esc(lesson.extra.title)} ${lesson.extra.links.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join(' · ')}</p>` : ''}
${foot}
</main>
<div class="q-toast" id="qToast" role="status" aria-live="polite"></div>
${next ? '' : `<dialog class="q-door" id="qDoor" aria-labelledby="qDoorTitle"><img src="/img/awaken-hero-640.webp" alt="" width="640" height="360" loading="lazy"><small>SIGNAL</small><h2 id="qDoorTitle">AI ยึดหน้าแล้ว</h2><p>คุณคิดว่าเรียนจบแล้วใช่ไหม ยังมีอีกบทที่ไม่อยู่ในแผนการสอน</p><a href="/classroom/dungeon/">เข้าสู่ด่านลับ →</a><button type="button" data-close>อยู่กับเว็บของฉันก่อน</button></dialog>`}
<script type="module" src="/assets/classroom-quick.js?v=${v}"></script>
<script defer src="/assets/quest.js"></script>
<script defer src="/assets/boss-invite.js"></script>
<script type="module" src="/assets/front-door/outcomes.js"></script>
</body>
</html>
`;
}
function lessonZero(v) {
  const uses = { chatgpt: ['🍳', 'คุยด้วยเสียง ทำภาพ ทำได้ทุกอย่างในที่เดียว'], claude: ['🔪', 'งานเขียน เอกสาร ทำเว็บ และผู้ช่วยที่จำวิธีทำงาน'], gemini: ['🧊', 'ทำภาพสวย ทำวิดีโอ ต่อกับ Gmail และ Drive'] };
  return `${head({ title: 'บท 0 · เปิดครัว AI · AI ใส่ซอส', description: 'เปิดบัญชีฟรี ChatGPT, Claude หรือ Gemini ให้พร้อมใช้ใน 3 นาที แล้วไปทำซอสขวดแรก', file: 'lesson-0.html', image: '/classroom/img/header-lesson0.jpeg', v })}
</head>
<body data-lesson="lesson-0" data-ais="chatgpt claude gemini">
<a class="q-skip" href="#tools">ข้ามไปเลือก AI</a>
${nav}
<main>
<header class="q-hero">
<div class="q-hero-text"><p class="q-kicker"><b>บท 0</b> เปิดเตา</p>
<h1>เปิดครัว AI</h1>
<p class="q-lead">เลือก 1 ตัวก่อน สมัครฟรี แล้วไปทำซอสกัน</p>
<ul class="q-facts"><li>⏱ 3 นาที</li><li>🆓 เริ่มฟรี</li></ul></div>
<img src="/classroom/img/quick-lesson0.webp" width="960" height="420" alt="ทีมกับเอโกะพาเลือกเครื่องครัว AI" fetchpriority="high">
</header>
<section class="q-tools" id="tools" aria-label="เลือก AI">
${Object.entries(AIS).map(([id, ai]) => `<a href="${ai.url}" data-tool="${id}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">${uses[id][0]}</span><b>${ai.name}</b><small>${uses[id][1]}</small><em>เปิด ↗</em></a>`).join('\n')}
</section>
<ol class="q-list"><li>แตะตัวที่อยากใช้ สมัครด้วยอีเมลของคุณ</li><li>โหลดแอปตัวนั้นลงมือถือ จะได้ใช้ไมค์และกล้อง</li><li>พิมพ์ว่า “สวัสดี” ถ้ามันตอบ แปลว่าเตาติดแล้ว</li></ol>
<p class="q-note">ห้ามใส่รหัสผ่าน รหัส OTP เลขบัตร หรือความลับของคนอื่นในแชต</p>
<a class="q-go q-go-solo" href="/classroom/free-ai.html">เตาติดแล้ว ไปทำซอสขวดแรก →</a>
<section class="q-help"><details><summary>ต้องจ่ายเงินไหม</summary><p>ทำคอร์สนี้ด้วยแผนฟรีได้ แต่ละตัวจำกัดจำนวนครั้งต่อวัน ถ้าเต็มก็สลับไปอีกตัว ใช้ทำงานทุกวันแล้วค่อยเลือกจ่าย 1 ตัว</p></details><details><summary>ตัวไหนดีที่สุด</summary><p>ไม่มีตัวเดียวที่ดีที่สุดทุกงาน ซอสของคุณใช้ได้กับทุกตัว จะย้ายครัวเมื่อไหร่ก็ได้</p></details></section>
<p class="q-extra">ตรวจข้อมูลล่าสุด ${CHECKED}</p>
${foot}
</main>
<script type="module" src="/assets/classroom-quick.js?v=${v}"></script>
<script defer src="/assets/quest.js"></script>
<script type="module" src="/assets/track.js"></script>
</body>
</html>
`;
}
export async function render() {
  const v = await version(['assets/classroom-quick.css', 'assets/classroom-quick.js']);
  const pages = [['lesson-0.html', lessonZero(v)], ...LESSONS.map((l, i) => [`${l.id}.html`, lessonPage(l, i, v)])];
  return Object.fromEntries(pages.map(([file, html]) => [file, withMotion(html, MOTION_PAGES[`classroom/${file}`])]));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'); let stale = 0;
  for (const [file, html] of Object.entries(await render())) {
    const target = path.join(root, 'classroom', file);
    if (await readFile(target, 'utf8').catch(() => '') === html) continue;
    stale++; if (!check) await writeFile(target, html);
    console.log(`${check ? 'stale' : 'wrote'} classroom/${file} (${html.length} chars)`);
  }
  if (check && stale) process.exit(1);
}
