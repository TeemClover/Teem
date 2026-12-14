/** The living-room TV (tour/share-tv.js) and LUCKY: the /share cards cycle on their own without redrawing every frame. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import * as THREE from '../../tour/vendor/three.module.min.js';
import {buildHouse, ROOMS} from '../../tour/house.js';
import {slideAt, shareTV, SHARE_SLIDES, SHARE_TV_HREF, SHARE_ASSETS, HOLD, MOVE, PERIOD, FPS} from '../../tour/share-tv.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const html = await readFile(root + 'tour/index.html', 'utf8');

test('the TV plays the four /share cards in order, each resting before the next pushes in', () => {
  assert.deepEqual(SHARE_SLIDES.map(s => [s.letter, s.name, s.sub]), [
    ['A', 'รูทีน', 'เปิดกล่องดูข้างใน'], ['B', 'เซอเคิล', 'Band · Scale · แอป'], ['C', 'รวมรีวิว', 'คลิปจากคนใช้จริง'], ['D', 'สั่งซื้อ', 'ไปหน้าร้านเลย'],
  ]);
  const shown = [];
  for (let t = 0; t < PERIOD * 5; t += 0.05) { const s = slideAt(t); if (s.u === 0 && shown.at(-1) !== s.to) shown.push(s.to); }
  assert.deepEqual(shown, [0, 1, 2, 3, 0]);
  assert.ok(HOLD >= 2.5 && HOLD <= 4, 'about three seconds per card');
  const mid = slideAt(HOLD + MOVE / 2);
  assert.equal(mid.from, 0); assert.equal(mid.to, 1); assert.ok(mid.u > 0.3 && mid.u < 0.7);
  const cut = slideAt(HOLD + MOVE / 2, true);
  assert.equal(cut.from, cut.to, 'reduced motion changes cards by a cut'); assert.equal(cut.to, 1);
});

test('the canvas is redrawn only while a card moves, and not at all while nobody is looking', () => {
  const run = (seconds, still, near = true) => {
    let draws = 0; const tv = shareTV({redraw: () => draws++});
    for (let t = 0; t < seconds; t += 1 / 60) tv.update(1 / 60, still, near);
    return draws;
  };
  const cycle = PERIOD * SHARE_SLIDES.length, frames = cycle * 60;
  const moving = run(cycle, false);
  assert.ok(moving <= SHARE_SLIDES.length * (Math.ceil(MOVE * FPS) + 2), `${moving} redraws in one cycle`);
  assert.ok(moving < frames / 8, `${moving} of ${Math.round(frames)} frames repaint the TV`);
  assert.equal(run(cycle, true), SHARE_SLIDES.length + 1, 'reduced motion: the first picture, then one per cut');
  assert.equal(run(cycle, false, false), 0, 'away from the living room the TV keeps its picture');
});

test('the light sweep moves a texture offset, only while a card rests', () => {
  const sheen = {offset: {x: 0}}, sheenMaterial = {visible: false};
  const tv = shareTV({redraw: null, sheen, sheenMaterial});
  const seen = new Set();
  for (let t = 0; t < PERIOD; t += 1 / 60) { tv.update(1 / 60, false, true); if (sheenMaterial.visible) seen.add(sheen.offset.x.toFixed(2)); }
  assert.ok(seen.size > 10, 'the band travels across the glass');
  tv.update(0.5, true, true); assert.equal(sheenMaterial.visible, false, 'no sweep with reduced motion');
});

test('LUCKY and the TV stand in the living room and open X-VISOR and the team /share link', () => {
  const tex = new Proxy({canvasTex: () => new THREE.Texture()}, {get: (target, key) => target[key] ?? (target[key] = new THREE.Texture())});
  const house = buildHouse({renderer: {}, hd: false, tex, found: new Set(), mobile: false});
  for (const id of ['lucky', 'share-tv']) {
    const spot = house.hotspots.find(h => h.id === id);
    assert.ok(spot, id);
    const at = new THREE.Box3().setFromObject(spot.root).getCenter(new THREE.Vector3());
    assert.ok(at.x < 0 && at.x > ROOMS.living[0] - 4 && at.y < 3.2, `${id} is inside the living room: ${at.toArray()}`);
  }
  assert.equal(house.live.length, 1, 'the TV keeps its own clock');
  assert.equal(SHARE_TV_HREF, '/share/?ref=O5F3LN');
  const living = html.split('data-scene="living"')[1].split('</section>')[0];
  assert.match(living, /data-item="lucky" href="\/xvisor\/"[^>]*>🤖 ลัคกี้ หุ่นประจำบ้าน myClover</);
  assert.match(living, /data-item="share-tv" href="\/share\/\?ref=O5F3LN"[^>]*>📺 แชร์ให้ลูกค้า · \/share</);
  for (const url of Object.values(SHARE_ASSETS)) assert.match(url, /^\/share\/assets\/[\w.-]+$/);
});
