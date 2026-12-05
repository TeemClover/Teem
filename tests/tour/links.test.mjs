/** Every internal link in the 3D house tour must land on a real page in this repository. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import * as THREE from '../../tour/vendor/three.module.min.js';
import {buildHouse} from '../../tour/house.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const html = await readFile(root + 'tour/index.html', 'utf8');
const approvedExternalItems = new Map([
  ['company-cloverx', 'https://www.cloverx.co.th/th'],
  ['depa-news', 'https://www.depa.or.th/th/article-view/20260918_01'],
]);
const publishedItems = ['compass','aisauce-book','core7','hall','forge-book','walkthrough-book','teem-photo','ako-photo','ako-kitchen','homechew','hamburg','xircle','absorb','ako','courses','lesson-1','lesson-4','lesson-5','dungeon','classroom','xvisor','teambook','resume','airova','house3d','meet','lucky','share-tv'];
const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];


async function exists(path) {
  const clean = path.split(/[?#]/)[0];
  for (const candidate of [clean, clean.endsWith('/') ? clean + 'index.html' : clean + '/index.html']) {
    try { if ((await stat(root + candidate.replace(/^\//, ''))).isFile()) return true; } catch {}
  }
  return false;
}

test('internal hrefs and assets resolve', async () => {
  const refs = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map(m => m[1]);
  assert.ok(refs.length > 15);
  const missing = [];
  for (const ref of new Set(refs)) if (!(await exists(ref))) missing.push(ref);
  assert.deepEqual(missing, []);
});

test('each room has one primary destination; clover rooms have a hint', () => {
  for (const room of ['living', 'kitchen', 'classroom', 'office']) {
    const section = html.split(`data-scene="${room}"`)[1].split('</section>')[0];
    assert.equal(section.match(/data-primary/g)?.length, 1, room);
    assert.match(section, new RegExp(`data-find="${room}" data-hint="[^"]+"`), room);
  }
  assert.match(html.split('data-scene="finale"')[1], /data-primary data-item="meet" href="\/meet\/"/);
});

test('every pickable object has a unique id, a real link and a description', () => {
  const items = [...html.matchAll(/<a [^>]*data-item="([\w-]+)"[^>]*>/g)];
  assert.ok(items.length >= 20, `only ${items.length} items`);
  const ids = items.map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate data-item');
  for (const id of publishedItems) assert.ok(ids.includes(id), `published object ${id} remains available`);
  for (const [tag, id] of items) {
    const href = attribute(tag, 'href');
    if (approvedExternalItems.has(id)) assert.equal(href, approvedExternalItems.get(id), id);
    else assert.match(href || '', /^\/(?!\/)/, `${id}: unapproved external destination`);
    assert.match(tag, /data-desc="[^"]{10,}"/, id);
  }
});

test('the professional office leads with XIRCLE and cites the exact approved company and news pages', () => {
  const office = html.split('data-scene="office"')[1].split('</section>')[0];
  const primary = [...office.matchAll(/<a\b[^>]*data-primary[^>]*>/g)];
  assert.equal(primary.length, 1);
  assert.equal(attribute(primary[0][0], 'data-item'), 'office-xircle');
  assert.equal(attribute(primary[0][0], 'href'), '/xircle/');
  assert.match(office, /data-item="xvisor"[^>]*href="\/xvisor\/"/, 'the previous game remains a secondary project');
  for (const [id, href] of approvedExternalItems) {
    const tag = [...office.matchAll(/<a\b[^>]*>/g)].map(m => m[0]).find(tag => attribute(tag, 'data-item') === id);
    assert.ok(tag, id + ' has a real office destination');
    assert.equal(attribute(tag, 'href'), href);
  }
  const news = html.match(/<a\b[^>]*data-item="depa-news"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(news);
  assert.doesNotMatch(news, /<time\b|datePublished|dateModified/, 'the article URL is a reference, not an inferred publication date');
});

test('the new professional office destinations have unique 3D objects inside the office', t => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const tex = new Proxy({canvasTex: () => new THREE.Texture()}, {get: (target, key) => target[key] ?? (target[key] = new THREE.Texture())});
  const house = buildHouse({renderer: {}, hd: false, tex, found: new Set(), mobile: false});
  const officeParts = house.areas.get('office');
  const belongsToOffice = object => { for (let node = object; node; node = node.parent) if (officeParts.includes(node)) return true; return false; };
  for (const id of ['office-xircle', ...approvedExternalItems.keys()]) {
    const hotspots = house.hotspots.filter(item => item.id === id);
    assert.equal(hotspots.length, 1, id + ' must have exactly one pickable object');
    assert.ok(belongsToOffice(hotspots[0].root), id + ' belongs to the office, not the garden or another room');
    assert.ok(html.includes(`data-item="${id}"`), id + ' has a readable DOM destination');
  }
});

test('Mediral is portfolio work only: no cabinet in the 3D office, still a card in the work folder', t => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const tex = new Proxy({canvasTex: () => new THREE.Texture()}, {get: (target, key) => target[key] ?? (target[key] = new THREE.Texture())});
  const house = buildHouse({renderer: {}, hd: false, tex, found: new Set(), mobile: false});
  assert.equal(house.hotspots.filter(item => item.id === 'mediral').length, 0, 'the Mediral display cabinet is gone from the house model');
  assert.doesNotMatch(html, /data-item="mediral"/, 'no room-list entry points at a missing 3D object');
  const workbench = html.split('<dialog id="workbench"')[1].split('</dialog>')[0];
  assert.match(workbench, /<h3>Mediral<\/h3>/, 'the portfolio keeps the Mediral card');
  assert.match(workbench, /href="\/mediral\/"/, 'the portfolio still opens /mediral/');
});

test('classroom computers open lessons and the Dungeon; the project room includes the Airova studio', () => {
  const cls = html.split('data-scene="classroom"')[1].split('</section>')[0], office = html.split('data-scene="office"')[1].split('</section>')[0];
  for (const href of ['/classroom/free-ai.html', '/classroom/notebooklm.html', '/classroom/prompts.html', '/classroom/dungeon/']) assert.ok(cls.includes(`href="${href}"`), href);
  for (const href of ['/xvisor/', '/teambook/', '/resume/', '/airova/', '/showcase/house/']) assert.ok(office.includes(`href="${href}"`), href);
  assert.doesNotMatch(html, /ไม่มีอะไรขาย/);
});

test('three.js is self-hosted, no third-party script origins', () => {
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
});

test('destinations open in a separate tab even without JavaScript', () => {
  for (const [tag] of html.matchAll(/<a\b[^>]*href="(?:\/|https?:\/\/)[^>]*>/g)) {
    assert.match(tag, /target="_blank"/);
    assert.match(tag, /rel="noopener noreferrer"/);
  }
});

test('all configured house art resolves, including the instructor and current project screens', async () => {
  const {slots} = JSON.parse(await readFile(root + 'tour/art/manifest.json', 'utf8'));
  for (const name of Object.values(slots)) {
    assert.match(name, /^[\w.-]+\.webp$/);
    assert.ok(await exists('/tour/art/' + name), name);
  }
  for (const slot of ['course-poster', 'screen-resume', 'screen-xvisor', 'screen-airova']) assert.ok(slots[slot]);
  const {ART} = await import('../../tour/house.js');
  assert.ok(await exists(ART['ako-cookbook'].fallback), 'generated Ako cookbook cover resolves');
  for (const [slot, path] of [['teem-portrait', '/meet/img/teem.jpg'], ['ako-portrait', '/meet/img/ako.jpg']]) {
    assert.equal(slots[slot], undefined, 'Meet portraits must not be replaced by generated art');
    assert.equal(ART[slot].fallback, path);
    assert.ok(await exists(path));
  }
});

test('the kitchen wall dishes are pictures, and the prize card points to the odd computer without a link', async () => {
  assert.doesNotMatch(html, /data-item="dish-/);
  assert.doesNotMatch(html, /<details class="more-items">\s*<summary>[^<]*ครัว/);
  const house = await readFile(root + 'tour/house.js', 'utf8'), tour = await readFile(root + 'tour/tour.js', 'utf8'), css = await readFile(root + 'tour/tour.css', 'utf8');
  assert.doesNotMatch(house, /hot\(f, id\)|'dish-/);
  assert.match(tour, /const PRIZE = 'dungeon';/);
  assert.match(tour, /\$\('#lucky-go'\)\?\.addEventListener\('click', goToPrize\)/, 'the prize card walks the visitor to the computer room');
  assert.match(tour, /\$\('#lucky-message'\)\.textContent = drawLucky\(\);/, 'with or without the prize, the card carries a line to keep');
  assert.match(html, /id="lucky-prize" class="lucky-prize" style="display:none">[^<]*คอมชั้น 2/);
  assert.doesNotMatch(tour, /รางวัลของคุณ|รับรางวัล'/, 'the prize computer reads the same for everyone');
  assert.match(html.split('data-scene="classroom"')[1].split('</section>')[0], /data-item="dungeon"/, 'the prize is a computer in the classroom');
  assert.match(css, /\.lucky\.golden \.actions a\{display:none\}/);
});
