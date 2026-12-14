/** Nothing that happens while walking through the house may force the GPU to rebuild shaders or redraw what cannot be seen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import * as THREE from '../../tour/vendor/three.module.min.js';
import {buildHouse, CLOVER_ROOMS} from '../../tour/house.js';

const root = fileURLToPath(new URL('../../', import.meta.url));

function house(t, mobile = false) {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const tex = new Proxy({canvasTex: () => new THREE.Texture()}, {get: (target, key) => target[key] ?? (target[key] = new THREE.Texture())});
  return buildHouse({renderer: {}, hd: false, tex, found: new Set(), mobile});
}
const lit = h => { let n = 0; h.root.traverseVisible(o => { if (o.isLight) n++; }); return n; };

test('hiding the facade, the roof or the rooms never changes the number of lights (a change recompiles every lit shader)', t => {
  const h = house(t), before = lit(h);
  assert.ok(before >= 8, `found ${before} lights`);
  for (const part of [h.facade, h.upper, h.roof, h.flowers, ...[...h.areas.values()].flat()]) part.visible = false;
  assert.equal(lit(h), before);
  assert.equal(h.porch.parent, h.root, 'the porch lamp is lit from the root, tour.js moves it with the facade');
});

test('every room, with its hidden clover, can be left out while the house is closed', t => {
  const h = house(t);
  assert.deepEqual([...h.areas.keys()].sort(), ['classroom', 'kitchen', 'living', 'office']); // the stair hall carries part of the outer shell
  const inRoom = o => { for (let n = o; n; n = n.parent) for (const parts of h.areas.values()) if (parts.includes(n)) return true; return false; };
  for (const id of CLOVER_ROOMS) assert.ok(inRoom(h.collectibles.get(id)), id + ' clover');
  // what the garden view needs stays outside the rooms
  for (const part of [h.facade, h.upper, h.roof, h.door, h.heroClover]) assert.equal(inRoom(part), false);
  const outside = h.hotspots.filter(s => !inRoom(s.root)).map(s => s.id);
  assert.deepEqual(outside, ['meet'], 'only the big clover is pickable from the garden');
});

test('pictures are decoded off the main thread and reach the GPU one per frame', async () => {
  const src = await readFile(root + 'tour/textures.js', 'utf8');
  assert.match(src, /createImageBitmap\(await r\.blob\(\), BITMAP\)/);
  assert.match(src, /renderer\.initTexture\?\.\(t\)/);
  assert.match(src, /if \(uploads\.length\) requestAnimationFrame\(pump\)/);
  assert.match(src, /if \(!globalThis\.__introOpening\) \{/, 'none while the intro opens');
});

test('a cached copy of one tour file from another release cannot stop the house from loading', async () => {
  // 2026-10-12: tour.js imported a new name from textures.js. Beside a cached older textures.js the module graph
  // failed to link, nothing ran, and after the 6 s guard the page had no house.
  const tour = await readFile(root + 'tour/tour.js', 'utf8'), textures = await readFile(root + 'tour/textures.js', 'utf8');
  assert.match(tour, /import \{makeTextures, FONT\} from '\.\/textures\.js';/, 'only the names every release of textures.js has had');
  assert.match(textures, /export function sendPictures\(\) \{\}/, 'the release that imported it may still be cached');
  // and when the module is merely slow, the guard's verdict is withdrawn
  assert.match(tour, /classList\.add\('js-ready'\);[^\n]*\n[^\n]*\n\s*document\.documentElement\.classList\.remove\('static'\); document\.body\.classList\.remove\('no-webgl'\);/);
});

test('the house holds still while the loading intro opens onto it, and no longer than that', async () => {
  const tour = await readFile(root + 'tour/tour.js', 'utf8'), intro = await readFile(root + 'tour/intro.js', 'utf8'), css = await readFile(root + 'tour/tour.css', 'utf8');
  assert.match(tour, /window\.__introOpening && !heldAt\.redraw && scrollY === heldAt\.y && performance\.now\(\) - heldAt\.time < 2000/);
  assert.match(tour, /renderer\.setSize\(w, h, false\); heldAt\.redraw = true;/, 'a resize empties the canvas, so it is drawn again even while held');
  assert.match(intro, /window\.__introOpening = true;/);
  assert.match(intro, /classList\.add\('gone'\);[^\n]*window\.__introOpening = false;/);
  // the sheet is drawn per frame on a canvas; a CSS-stretched layer vanished on large screens once it passed the browser's size limit
  assert.match(intro, /const veil = document\.createElement\('canvas'\)/);
  assert.match(intro, /getContext\('2d', \{willReadFrequently: true\}\)/, 'CPU-backed: the GPU path stalled on the large curved path');
  assert.match(intro, /erase\(reach \*\* e, e \* 0\.3\); veil\.style\.opacity =/, 'each frame erases a larger clover; the fade is the element\'s opacity');
  assert.doesNotMatch(css, /intro-iris|\.intro-veil\{[^}]*will-change/);
  assert.match(intro, /setTimeout\(end, calm \? 500 : 1500\)/, 'ends by itself when a hidden tab sends no frames');
});

test('Lucky flies in the same scene, holds still for reduced motion and returns to the original hit target', t => {
  const h = house(t), camera = new THREE.PerspectiveCamera(80, 390/844, .3, 500);
  const home = h.hotspots.find(spot => spot.id === 'lucky').root;
  const bot = home.children.find(o => o.isGroup);
  const box = {x:62, y:750, width:90, height:132};
  const draw = (seconds, target, still) => {
    h.lucky.fly(camera,target,390,844,seconds,1/60,still,{x:.2,y:-.3});
    camera.updateMatrixWorld(true);
    return bot.matrixWorld.toArray();
  };
  const before = draw(0,box,true);
  assert.equal(h.lucky.airborne,true);
  assert.equal(bot.parent.parent,camera);
  h.lucky.greet();
  assert.deepEqual(draw(.5,box,true),before);
  assert.notDeepEqual(draw(.6,box,false),before);
  draw(2,null,false);
  assert.equal(bot.parent,home);
  assert.equal(camera.children.length,0);
  assert.equal(h.lucky.airborne,false);
});

test('inspectable objects use the artwork already assigned to their surfaces', t => {
  const h = house(t);
  const picture = id => h.hotspots.find(hot => hot.id === id).art;
  assert.equal(picture('aisauce-book'),'/book/ai-sauce/pages/p01.jpg');
  assert.equal(picture('ako'),'/tour/art/ako-cookbook-v1.webp');
  assert.equal(picture('teem-photo'),'/meet/img/teem.jpg');
  assert.equal(picture('house3d'),undefined);
  assert.ok(h.batchedMeshes > 220);
});


test('the garden uses a fixed number of batches and lighter planting on phones', t => {
  const inspect = mobile => {
    const h = house(t, mobile);
    const batches = h.flowers.children;
    assert.ok(batches.length > 0 && batches.length <= 20);
    for (const m of batches) {
      assert.ok(m.isInstancedMesh && m.userData.scenery, m.name);
      assert.equal(m.userData.item, undefined);
    }
    assert.equal(h.flowers.getObjectByName('garden-light').material, h.pathLight);
    assert.ok(h.flowers.getObjectByName('lily-pond'));
    const {material,atlas,clock,dusk} = h.plants;
    for(const name of ['canopy','blossoms','shrub','grass','ivy']) {
      const mesh=h.root.getObjectByName(name);
      assert.equal(mesh.parent, name==='ivy' ? h.upper : h.flowers);
      assert.equal(mesh.material,material);
      assert.ok(mesh.userData.scenery && !mesh.castShadow);
      assert.equal(mesh.geometry.index.count,12,'each spray uses four triangles');
    }
    assert.equal(material.uniforms.atlas.value,atlas);
    assert.equal(material.uniforms.clock,clock);
    assert.equal(material.uniforms.dusk,dusk);
    assert.equal(material.transparent,false,'no sorting pass for foliage');
    const n = batches.reduce((sum, m) => sum + m.count *
      (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
    return {n, batches: batches.length};
  };
  const wide = inspect(false), phone = inspect(true);
  assert.equal(wide.batches, phone.batches);
  assert.ok(phone.n < wide.n && phone.n < 30000 && wide.n < 40000, JSON.stringify({wide, phone}));
});

test('each room has a local floor shadow layer that cannot intercept taps', t => {
  const h = house(t);
  for (const id of CLOVER_ROOMS) {
    const [room] = h.areas.get(id);
    const floor = room.children.find(m => m.userData.scenery && m.rotation.x === -Math.PI / 2 && m.position.y < .01);
    assert.ok(floor?.material.transparent, id);
    assert.equal(floor.material.depthWrite, false);
    assert.equal(floor.receiveShadow, false);
  }
});

test('the whole anatomy exhibit lifts as one object and fits the mobile kitchen', t => {
  const h = house(t, true);
  const exhibit = h.hotspots.find(item => item.id === 'absorb').root;
  const bounds = new THREE.Box3().setFromObject(exhibit);
  const [kitchen] = h.areas.get('kitchen');
  assert.equal(exhibit.parent, kitchen);
  assert.ok(bounds.min.x > .1 && bounds.max.x < 2.48, 'clear of partition and counter');
  assert.ok(bounds.max.y < 3.2 && bounds.min.y > -.1);
  exhibit.traverse(part => {
    if (part.isMesh) assert.equal(part.userData.item,'absorb');
  });
});
