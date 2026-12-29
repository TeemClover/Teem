#!/usr/bin/env node
/**
 * Renders the static X-VISOR pages from xvisor/_src/*.html and xvisor/pack/manifest.json.
 * The manifest (vendored from TeemClover/xvisor) is the only place the start message,
 * the entry buttons, the lesson list and the version are written. xvisor/pack/history.json
 * (kept by sync-xvisor-pack.mjs) holds every release with its notes: it feeds the "previous
 * update" line in every footer and the patch notes page /xvisor/changelog/.
 *
 *   node scripts/build-xvisor-pages.mjs          write the pages
 *   node scripts/build-xvisor-pages.mjs --check  exit 1 if a page is out of date
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const X = join(ROOT, 'xvisor');
const manifest = JSON.parse(await readFile(join(X, 'pack', 'manifest.json'), 'utf8'));
const history = JSON.parse(await readFile(join(X, 'pack', 'history.json'), 'utf8'));
if (history[0]?.version !== manifest.version) {
  throw new Error(`xvisor/pack/history.json must start with ${manifest.version}: run scripts/sync-xvisor-pack.mjs`);
}
const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const entryIcon = { story: 'mic', clip: 'film', channel: 'cal', product: 'app', assets: 'pic', learn: 'hi', review: 'up', teach: 'mic' };
const entries = manifest.entries.map(entry => `        <div class="entry">
          <i class="ico i-${entryIcon[entry.id] || 'hi'}" aria-hidden="true"></i>
          <b>${esc(entry.label)}</b>
          <span>${esc(entry.hint)}</span>
          <button class="btn btn--small" type="button" data-copy="start" data-context="${esc(entry.context)}">คัดลอกเพื่อ${esc(entry.label)}</button>
        </div>`).join('\n');

const lessons = manifest.lessons.map(lesson => `        <li><a href="/xvisor/learn/${esc(lesson.id)}/" data-lesson-done="${esc(lesson.id)}" data-total="3">
          <span class="no" aria-hidden="true">${lesson.no}</span>
          <span><b>บทที่ ${lesson.no} · ${esc(lesson.title)}</b><small>ประมาณ ${lesson.minutes} นาที <span data-lesson-count></span></small></span>
        </a></li>`).join('\n');

// 2026-12-02 → 2 ธ.ค. 2569, the way the learners read dates.
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thaiDate = iso => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
};
// Releases less than 48 hours apart count as one round, so the footer's "previous update" is
// always at least two days older than the current one and shows a real change.
const DAY = 86400000;
const rounds = [];
for (const item of history) {
  const round = rounds.at(-1);
  if (round && Date.parse(round[0].updated) - Date.parse(item.updated) < 2 * DAY) round.push(item);
  else rounds.push([item]);
}
const prev = rounds[1]?.[0];
const versionLine = `${manifest.release ? `🍀 ${esc(manifest.release)} · ` : ''}ชุดสกิล X-VISOR เวอร์ชัน <b>${esc(manifest.version)}</b> · อัปเดต ${thaiDate(manifest.updated)}`;
const prevLine = prev
  ? `<p class="ver-prev" style="font-size:12px;opacity:.7">ครั้งก่อน เวอร์ชัน ${esc(prev.version)} · ${thaiDate(prev.updated)}</p>`
  : '';
const changelog = rounds.map((round, index) => {
  const first = round.at(-1);
  const last = round[0];
  const span = round.length > 1 ? `${esc(first.version)} → ${esc(last.version)}` : esc(last.version);
  const days = first.updated === last.updated ? thaiDate(last.updated) : `${thaiDate(first.updated)} – ${thaiDate(last.updated)}`;
  const tag = index === 0 ? ' <span class="tag">ตอนนี้</span>' : index === 1 ? ' <span class="tag prev">ครั้งก่อน</span>' : '';
  const releases = round.map(item => `    <div class="rel"><b>${esc(item.version)}</b><time datetime="${esc(item.updated)}">${thaiDate(item.updated)}</time>
      <ul>${(item.notes || []).map(note => `<li>${esc(note)}</li>`).join('')}</ul>
    </div>`).join('\n');
  return `  <section class="round">
    <h2>${span}${tag}</h2>
    <small>${days} · ${round.length} เวอร์ชัน</small>
${releases}
  </section>`;
}).join('\n');

function render(source, tokens) {
  return source.replace(/\{\{([A-Z_]+)\}\}/g, (match, name) => {
    if (!(name in tokens)) throw new Error(`unknown token ${match}`);
    return tokens[name];
  });
}
// One cache key for the shared CSS and JS, taken from their content: every built page asks for the
// same URL, and a change to any of these files changes the key (then --check asks for a rebuild).
const assetHash = createHash('sha1');
for (const file of ['launch.css', 'course.css', 'guide.css', 'site.js', 'learn/lucky-guide.css', 'learn/upgrade.js', 'xcademy.css', 'desk.css']) {
  assetHash.update(await readFile(join(X, file)));
}
const assetV = assetHash.digest('hex').slice(0, 10);
// The home hub offers the same entries as small action rows.
const entryEmoji = { story: '📖', clip: '🎬', channel: '🗓️', product: '📦', assets: '🖼️', learn: '🎓', review: '📤', teach: '🤝' };
const entryActions = manifest.entries.map(entry => `          <button class="action" type="button" data-copy="text" data-text="${esc(entry.context)}" data-status="#entryStatus">
            <span class="action-art" aria-hidden="true"><span class="emo">${entryEmoji[entry.id] || '🍀'}</span></span>
            <span><strong>${esc(entry.label)}</strong><small>${esc(entry.hint)}</small></span><span aria-hidden="true">⧉</span>
          </button>`).join('\n');
// One header for every page: the CloverX sign, Xcademy, and the four places. xvisor/xcademy.css draws it.
const SIGN = '<svg viewBox="2540 -23 668 668" aria-hidden="true"><path fill="#5a9dff" d="M3070.4 301.3C3073.8 201.7 3115.6 104.8 3185 35.4L3149.7 -0L2708.3 441.3C2723.2 393.1 2729.4 342.2 2726.3 290.3C2723.9 252 2716.6 214.1 2704.9 177.9L2819.8 292.7L2855.1 257.4L2597.8 -0L2562.4 35.4C2627.9 100.8 2670.5 197.3 2676.3 293.3C2681.1 370.7 2665.1 484.5 2562.4 587.2L2597.8 622.6L3041.5 178.9C3029 217.8 3021.8 258.5 3020.4 299.6C3018.7 348.4 3025.2 396.2 3039.3 441.5L2927.7 329.9L2892.3 365.2L3149.7 622.6L3185 587.2C3107.5 509.7 3066.8 408.1 3070.4 301.3Z"/></svg>';
const PLACES = [
  ['/xvisor/training/', 'ห้องเรียน', 'training', '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M7 12v4.5c3 2.4 7 2.4 10 0V12M21 9.5V15"/>'],
  ['/xvisor/team/', 'ทีม', 'team', '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.4-3.6 2.8-5.4 6-5.4s5.6 1.8 6 5.4M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14c2.1.7 3.3 2.4 3.5 5"/>'],
  ['/xvisor/#start', 'ลัคกี้', 'lucky', '<rect x="4" y="7" width="16" height="12" rx="5"/><path d="M12 7V4M9.5 12v2M14.5 12v2"/>'],
  ['/xvisor/me/', 'ออฟฟิศ', 'me', '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>'],
];
const LUCKY = new Set(['tools', 'code', 'ultra', 'pocket', 'assets', 'home']);
const bar = (current, extra = '') => `<header class="xc-bar">
  <div class="xc-in">
    <a class="xc-brand" href="/xvisor/" aria-label="Xcademy หน้าแรก">${SIGN}<span><b>Xcademy</b><small>@myClover.com</small></span></a>
    <nav class="xc-tabs" aria-label="เมนู">
${PLACES.map(([href, label, id, icon]) => `      <a href="${href}"${id === current || (id === 'lucky' && LUCKY.has(current)) ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</a>`).join('\n')}
    </nav>${extra}
  </div>
</header>`;

// Illustrated four steps: files from the phone into one folder, then Claude Code opens that folder.
const partial = name => readFile(join(X, '_src', 'partials', name), 'utf8').then(text => text.replace(/\n$/, ''));
const folderSteps = await partial('folder-steps.html');
const startSteps = await partial('start-steps.html');
const editSteps = await partial('edit-steps.html');
const sortPrompt = await partial('sort-prompt.html');
const upgradeMods = await partial('upgrade-mods.html');

const homeNews = '\n' + await partial('home-news.html');
const base = {
  BAR: bar(''),
  FOLDER_STEPS: folderSteps,
  START_STEPS: startSteps,
  EDIT_STEPS: editSteps,
  SORT_PROMPT: sortPrompt,
  UPGRADE_MODS: upgradeMods,
  ENTRY_ACTIONS: entryActions,
  ASSET_V: assetV,
  START: esc(manifest.prompts.start),
  UPDATE: esc(manifest.prompts.update || manifest.prompts.start),
  VERSION: esc(manifest.version),
  UPDATED: esc(manifest.updated),
  VERSION_LINE: versionLine,
  PREV_LINE: prevLine,
  CHANGELOG: changelog,
  ENTRIES: entries,
  LESSONS: lessons,
};

const jobs = [
  ['index.html', 'index.html', { ...base, BAR: bar('home', '{{NEWS}}').replace('{{NEWS}}', () => homeNews) }],
  ['story.html', 'story/index.html', base],
  ['how.html', 'how/index.html', { ...base, BAR: bar('training') }],
  ['learn.html', 'learn/index.html', { ...base, BAR: bar('training') }],
  ['tools.html', 'tools/index.html', { ...base, BAR: bar('tools') }],
  ['code.html', 'code/index.html', { ...base, BAR: bar('code') }],
  ['ultra.html', 'ultra/index.html', { ...base, BAR: bar('ultra') }],
  ['team.html', 'team/index.html', { ...base, BAR: bar('team') }],
  ['me.html', 'me/index.html', { ...base, BAR: bar('me') }],
  ['connect.html', 'connect/index.html', { ...base, BAR: bar('me') }],
  ['training.html', 'training/index.html', { ...base, BAR: bar('training') }],
  ['pocket.html', 'pocket/index.html', { ...base, BAR: bar('pocket') }],
  ['slides.html', 'slides/index.html', { ...base, BAR: bar('training') }],
  ['advance.html', 'advance/index.html', { ...base, BAR: bar('training') }],
  ['prep.html', 'prep/index.html', { ...base, BAR: bar('training') }],
  ['assets.html', 'assets/index.html', { ...base, BAR: bar('assets') }],
  ['feedback.html', 'feedback/index.html', { ...base, BAR: bar('training') }],
  ['changelog.html', 'changelog/index.html', base],
  ...manifest.lessons.map((lesson, index) => {
    const next = manifest.lessons[index + 1];
    return [`lesson-${lesson.id}.html`, `learn/${lesson.id}/index.html`, {
      ...base,
      BAR: bar('training'),
      NO: String(lesson.no),
      TITLE: esc(lesson.title),
      MINUTES: String(lesson.minutes),
      CONTEXT: esc(lesson.context),
      LESSON_ID: esc(lesson.id),
      NEXT: next
        ? `<a class="btn" href="/xvisor/learn/${esc(next.id)}/">ไปบทที่ ${next.no} · ${esc(next.title)}</a>`
        : '<a class="btn" href="/xvisor/">กลับไปทำคลิปจริงที่หน้าแรก</a>',
    }];
  }),
];

const check = process.argv.includes('--check');
let stale = 0;
for (const [src, out, tokens] of jobs) {
  let source = await readFile(join(X, '_src', src), 'utf8');
  if (src.startsWith('lesson-')) {
    const shell = await readFile(join(X, '_src', 'lesson-shell.html'), 'utf8');
    source = shell.replace('{{BODY}}', () => source.replace(/\n$/, ''));
  }
  const html = render(source, tokens);
  const target = join(X, out);
  if (check) {
    const current = await readFile(target, 'utf8').catch(() => null);
    if (current !== html) { console.log(`OUT OF DATE xvisor/${out}`); stale++; }
    continue;
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
  console.log(`wrote xvisor/${out}`);
}
// Pages written by hand (or copied in with their own bundle) keep everything but the header: that comes from here,
// between two marks, so all of /xvisor has the same one. A fresh copy without the marks gets them on the next build.
const HAND = [['108', 'tools'], ['108plus', 'tools'], ['send', 'me'], ['board', 'team'], ['motion', 'tools'], ['studio', 'tools'], ['studio/talk', 'tools']];
for (const [dir, place] of HAND) {
  const target = join(X, dir, 'index.html'), current = await readFile(target, 'utf8');
  const link = `<!--xc-css--><link rel="stylesheet" href="/xvisor/xcademy.css?v=${assetV}"><!--/xc-css-->`, head = `<!--xc-bar-->${bar(place)}<!--/xc-bar-->`;
  let html = /<!--xc-css-->/.test(current) ? current.replace(/<!--xc-css-->[\s\S]*?<!--\/xc-css-->/, () => link) : current.replace('</head>', () => `${link}</head>`);
  const old = /<!--xc-bar-->[\s\S]*?<!--\/xc-bar-->|<header class="bar">[\s\S]*?<\/header>/;
  html = old.test(html) ? html.replace(old, () => head) : html.replace(/<body[^>]*>/, open => `${open}\n${head}`);
  if (html === current) continue;
  if (check) { console.log(`OUT OF DATE xvisor/${dir}/index.html (header)`); stale++; } else { await writeFile(target, html); console.log(`wrote xvisor/${dir}/index.html (header)`); }
}
if (stale) process.exit(1);
if (check) console.log('xvisor pages are up to date');
