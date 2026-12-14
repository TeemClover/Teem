/**
 * Builds the myClover house: the outside follows our real two-storey home (see
 * /showcase/house/: two orange hip roofs, big dark-framed windows, a glass balcony, a carport
 * and solar panels); the inside is four rooms of the website, two per floor.
 *
 *   ชั้น 2   ห้องโปรเจกต์ (office, x<0)  ห้องเรียน (classroom, x>0)  ┐ โถงบันได (stairs, x>8):
 *   ชั้น 1   ห้องนั่งเล่น (living, x<0)   ห้องครัว (kitchen, x>0)      ┘ ครัว → ห้องเรียน
 *
 * Pure scene construction: returns the pieces the tour animates. Every interactive object is
 * tagged with an item id that matches a `[data-item]` link in index.html (label, text, URL).
 * Flat decals (pictures, screens, labels) use a depth bias so they never z-fight on phones.
 */
import * as THREE from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {buildExhibit} from './exhibit.js';
import {interiorDetails} from './interiors.js';
import {plantGarden, balconyPlants} from './garden.js?v=leaves1';
import {makeLucky} from './lucky.js';
import {FONT, imageTex} from './textures.js';
import {batchStaticSiblings} from './batching.js';
import {centeredText} from './labels.js';
import {miniatureHouse} from './miniature-house.js';
import {shareTV, drawTV, SHARE_ASSETS} from './share-tv.js';

export const H = 3.2, SLAB = 0.2, F2 = H + SLAB, D = 7, W = 8; // wall height, floor-2 level, room depth/width
export const CLOVER_ROOMS = ['living', 'kitchen', 'classroom', 'office'];
export const ROOMS = {living: [-4, 0], kitchen: [4, 0], classroom: [4, F2], office: [-4, F2]}; // centre x, floor y
export const STAIR = {x0: 8.24, x1: 11.24}; // the stair hall added to the right of the kitchen
export const HERO_CLOVER = {wide: [12.4, 9.9, 0.5], tall: [-1.5, 10.4, 0.5]};

/** Art slots: a purpose-made picture dropped in /tour/art/ replaces the borrowed one once the
 * slot is mapped to its filename in /tour/art/manifest.json (see IMAGE-PROMPTS.md).
 * `aspect` = the frame's width/height; any picture is cropped to fill it, never stretched. */
export const ART = {
  'teem-portrait': {fallback: '/meet/img/teem.jpg', aspect: 3 / 5},
  'ako-portrait': {fallback: '/meet/img/ako.jpg', aspect: 3 / 5},
  'ako-cookbook': {fallback: '/tour/art/ako-cookbook-v1.webp', aspect: 3 / 2},
  'forge-cover': {fallback: '/img/card-forge.jpg', aspect: 2 / 3},
  'walkthrough-cover': {fallback: '/img/col-walkthrough.webp', aspect: 2 / 3},
  'table-map': {fallback: '/frontdoor/art/underpaper-valley-mobile.webp', aspect: 4 / 3},
  'course-poster': {fallback: '/img/classroom-hero.jpg', aspect: 3 / 2},
  'teambook-cover': {fallback: '', aspect: 11 / 8},
  'screen-airova': {fallback: '/tour/art/screen-airova-cinema.webp', aspect: 16 / 9},
  'screen-resume': {fallback: '/img/og-resume.jpg', aspect: 16 / 9},
  'screen-xvisor': {fallback: '/xvisor/xvisor-intro-hero.webp', aspect: 16 / 9},
  // A real capture of the shipped brand experience, loaded only near the office.
  'screen-xircle': {fallback: '/work/media/xircle-presentation.webp', aspect: 16 / 9},
  'dungeon-screen': {fallback: '/tour/art/dungeon-screen.webp', aspect: 16 / 10},
};

/* one shared 1×1 texture: every picture material is born with a map, so swapping in the real
 * image later never recompiles a shader mid-scroll (a recompile is a visible hitch in HD) */
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;

export function buildHouse({renderer, hd, tex, found, mobile, opened = new Set(), art = new Map(), webDesk = false}) {
  const root = new THREE.Group();
  // tickers run only with motion allowed; live(t, dt, still, scene) runs every drawn frame (the TV keeps cycling by cuts)
  const out = {root, hotspots: [], collectibles: new Map(), tickers: [], live: [], lights: [], screens: [], smoke: [], steam: [], lazy: new Map(), areas: new Map(), music: null};
  let area = 'outside'; // which room is being built: pictures load per room, as the visitor gets near
  const geoCache = new Map(), matCache = new Map(), solidMaterials = new WeakSet(), decalMaterials = new WeakMap();
  const artUrl = slot => art.has(slot) ? `/tour/art/${art.get(slot)}` : ART[slot].fallback;

  /* ---------- helpers ---------- */
  const M = (color, o = {}) => {
    // key by texture uuid: JSON.stringify on a texture would serialise its whole canvas
    const key = color + Object.entries(o).map(([k, v]) => `${k}:${v?.isTexture ? v.uuid : v}`).join(',');
    if (!matCache.has(key)) { const material = new THREE.MeshStandardMaterial({color, roughness: 0.72, ...o}); matCache.set(key, material); solidMaterials.add(material); }
    return matCache.get(key);
  };
  const nm = (t, s = 1) => t ? {normalMap: t, normalScale: new THREE.Vector2(s, s)} : {}; // HD-only relief
  const fabricCache = new Map();
  const fabric = color => { if (!fabricCache.has(color)) fabricCache.set(color, hd
    ? new THREE.MeshPhysicalMaterial({color, map: tex.fabric, ...nm(tex.fabricN, 0.8), roughness: 0.9, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.4)})
    : new THREE.MeshStandardMaterial({color, map: tex.fabric, roughness: 0.92})); return fabricCache.get(color); };
  const wood = (color = '#b07a4c') => hd ? M(color, {map: tex.grain, normalMap: tex.grainN, roughness: 0.42}) : M(color, {map: tex.grain, roughness: 0.5});
  function geo(kind, args) {
    const key = kind + args.join(',');
    if (!geoCache.has(key)) {
      geoCache.set(key, kind === 'rbox' ? new RoundedBoxGeometry(args[0], args[1], args[2], hd ? 3 : 1, Math.min(args[3], args[0] / 2.2, args[1] / 2.2, args[2] / 2.2))
        : kind === 'box' ? new THREE.BoxGeometry(...args)
        : kind === 'cyl' ? new THREE.CylinderGeometry(args[0], args[1], args[2], hd ? 32 : 18)
        : kind === 'sph' ? new THREE.SphereGeometry(args[0], hd && args[0] >= 0.1 ? 24 : 12, hd && args[0] >= 0.1 ? 16 : 8)
        : new THREE.IcosahedronGeometry(args[0], args[1]));
    }
    return geoCache.get(key);
  }
  const place = (m, parent, x, y, z, rot) => { m.position.set(x, y, z); if (rot) m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const asMat = m => typeof m === 'string' ? M(m) : m;
  // rounded box sitting on y (bottom), centred on x/z
  const rb = (p, [w, h, d], [x, y, z], mat, rot, r = 0.04) => place(new THREE.Mesh(geo('rbox', [w, h, d, r]), asMat(mat)), p, x, y + h / 2, z, rot);
  // A shared unit box lets rails, window frames and cabinetry of different sizes batch together.
  const box = geo('box', [1,1,1]);
  const bx = (p, [w, h, d], [x, y, z], mat, rot) => {
    const mesh = place(new THREE.Mesh(box, asMat(mat)), p, x, y + h / 2, z, rot);
    mesh.scale.set(w,h,d);
    return mesh;
  };
  const cy = (p, [rt, rb_, h], [x, y, z], mat) => place(new THREE.Mesh(geo('cyl', [rt, rb_, h]), asMat(mat)), p, x, y + h / 2, z);
  const sp = (p, r, [x, y, z], mat) => place(new THREE.Mesh(geo('sph', [r]), asMat(mat)), p, x, y, z);
  const blob = (p, r, [x, y, z], color, detail = 1) => place(new THREE.Mesh(geo('ico', [r, detail]), M(color, {flatShading: !hd, roughness: 0.8})), p, x, y, z);
  // flat decal: pulled toward the camera in depth so it never fights the surface behind it
  const plane = (p, [w, h], [x, y, z], mat, rot) => {
    // Decal bias must not leak into boxes that share the cached solid material.
    if (solidMaterials.has(mat)) { if (!decalMaterials.has(mat)) decalMaterials.set(mat, mat.clone()); mat = decalMaterials.get(mat); }
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); if (rot) m.rotation.set(...rot); m.receiveShadow = true; p.add(m); return m;
  };
  const photo = (url, aspect, glow = false, tint = '#d9d2c4') => {
    // A monitor already contains display-referred colour. Lighting it twice washes out text.
    const m = glow ? new THREE.MeshBasicMaterial({map:blank, color:tint, toneMapped:false})
      : new THREE.MeshStandardMaterial({map:blank, color:tint, roughness:.87});
    m.userData.art = url;
    if (url) { if (!out.lazy.has(area)) out.lazy.set(area, []); out.lazy.get(area).push(() => imageTex(url, m, renderer, aspect)); }
    return m;
  };
  const artMat = (slot, glow = false, tint) => photo(artUrl(slot), ART[slot].aspect, glow, tint);
  const hot = (obj, id) => {
    let art;
    obj.traverse(o => {
      o.userData.item = id;
      art ||= o.material?.userData?.art;
    });
    out.hotspots.push({root:obj, id, art, base:obj.position.clone(), rot:obj.rotation.clone()});
    return obj;
  };
  const group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
  function plant(p, x, z, s = 1, pot = '#e8dccb') {
    cy(p, [0.26 * s, 0.2 * s, 0.46 * s], [x, 0, z], M(pot, {roughness: 0.5}));
    cy(p,[.235*s,.23*s,.035*s],[x,.438*s,z],M('#492f24'));
    for(let i=0;i<13;i++) {
      const a=i*2.4, h=(.49+.046*i)*s, r=(.29-.017*i)*s;
      const l=sp(p,.16,[x+Math.cos(a)*r,.42*s+h*.49,z+Math.sin(a)*r],i%3?M('#286846'):M('#74a649'));
      l.scale.set(.67*s,Math.hypot(h*.5,r)/.16,.232*s);
      l.rotation.set(0,-a,-Math.atan2(r,h*.5));
    }
  }
  // Lamps hang on the root, not inside the room or facade they light: three.js compiles its lit shaders for an exact
  // number of lights, so a lamp that vanished with a hidden group recompiled every material in view, mid-walk.
  function lampLight(p, x, y, z, intensity = 6, dist = 7) {
    const l = new THREE.PointLight('#ffd9a0', 0, dist, 1.7); p.updateWorldMatrix(true, false);
    l.position.copy(root.worldToLocal(p.localToWorld(new THREE.Vector3(x, y, z)))); l.userData.max = intensity; root.add(l); out.lights.push(l); return l;
  }
  function label(text, w = 512, h = 128, bg = '#14281d', fg = '#fbf6ec', size = 56) {
    return tex.canvasTex(w, h, (c) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = `700 ${size}px ${FONT}`;
      const m = c.measureText(text); // centre the inked glyphs (Thai marks sit above and below the line)
      centeredText(c, text, w / 2, h / 2 + ((m.actualBoundingBoxAscent || size * 0.7) - (m.actualBoundingBoxDescent || 0)) / 2, w - 32);
    });
  }
  const canvasMat = (w, h, draw, glow = 0) => { const t = tex.canvasTex(w, h, draw); return new THREE.MeshStandardMaterial({map: t, roughness: 0.45, ...(glow ? {emissive: '#ffffff', emissiveMap: t, emissiveIntensity: glow} : {})}); };
  const ceramic = M('#f3efe6', {roughness: 0.25}), brass = M('#c9a24a', {metalness: 0.9, roughness: 0.25});
  const vase = (p, x, y, z, col, h = 0.28) => { cy(p, [0.06, 0.09, h], [x, y, z], M(col, {roughness: 0.2})); blob(p, 0.12, [x, y + h + 0.1, z], '#62b06c', 1); };
  const stack = (p, x, y, z, n, rot = 0) => { for (let k = 0; k < n; k++) rb(p, [0.34 - k * 0.02, 0.05, 0.24], [x, y + k * 0.052, z], ['#e37c5b', '#2e9e5b', '#f3efe6', '#4a8fd1'][k % 4], [0, rot + k * 0.12, 0], 0.01); };
  const clock = (p, x, y, z) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 40), ceramic); c.rotation.x = Math.PI / 2; place(c, p, x, y, z);
    const hand = bx(p, [0.02, 0.15, 0.01], [x, y - 0.02, z + 0.035], '#14281d'); hand.userData.dynamic = true; out.tickers.push(t => { hand.rotation.z = -t * 0.2; });
  };

  /* ---------- clover geometry ---------- */
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(-0.55, 0.3, -0.62, 0.92, -0.26, 1.0);
  leafShape.bezierCurveTo(-0.07, 1.05, 0, 0.88, 0, 0.76);
  leafShape.bezierCurveTo(0, 0.88, 0.07, 1.05, 0.26, 1.0);
  leafShape.bezierCurveTo(0.62, 0.92, 0.55, 0.3, 0, 0);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, {depth: 0.07, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: hd ? 4 : 2, curveSegments: hd ? 24 : 12});
  leafGeo.translate(0, 0.1, -0.05); // separate the bevels at the four leaf roots
  out.leafGeo = leafGeo;
  function clover(material, leaves = 4) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo('sph', [0.12]), material)); // rounded stem junction, no duplicate flat leaf faces
    for (let i = 0; i < leaves; i++) { const l = new THREE.Mesh(leafGeo, material); l.rotation.z = i * Math.PI * 2 / leaves + Math.PI / 4; l.castShadow = true; g.add(l); }
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, -0.6, 0.05), new THREE.Vector3(0.05, -1.3, 0.1)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.05, 8), material));
    return g;
  }

  /* ================= GROUND, GARDEN, CARPORT ================= */
  const ground = out.ground = new THREE.Mesh(new THREE.CircleGeometry(160, 64), new THREE.MeshStandardMaterial({color: '#97bc86', map: tex.grass, ...nm(tex.grassN), roughness: 1}));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true; root.add(ground);
  bx(root, [STAIR.x1 + 8.56, 0.36, D + 0.9], [(STAIR.x1 - 8.2) / 2 + 0.08, -0.4, 0], M('#d8cdb8', {roughness: 0.9})); // top 4 cm under the floors: never coplanar
  const paving = M('#baad9b', {roughness: 0.95});
  bx(root, [4.4, 0.04, 14], [-9.9, -0.06, 3.2], paving); // driveway under the carport
  const garden = out.garden = group(root);
  // Ground contact without a second lighting pass. Shared texture for all trees.
  const shade = new THREE.MeshBasicMaterial({transparent:true, depthWrite:false,
    map:tex.canvasTex(128,128,(c,w,h) => {
      const g = c.createRadialGradient(64,64,0,64,64,64);
      g.addColorStop(0,'rgba(16,46,31,.50)'); g.addColorStop(.64,'rgba(21,53,34,.24)'); g.addColorStop(1,'rgba(21,53,34,0)');
      c.fillStyle = g; c.fillRect(0,0,w,h);
    })});
  const shadeGeo = new THREE.PlaneGeometry(1,1);
  function contact(x,z,w,d) {
    const mesh = new THREE.Mesh(shadeGeo,shade);
    mesh.rotation.x = -Math.PI/2; mesh.scale.set(w,d,1); mesh.position.set(x,-.055,z);
    garden.add(mesh);
  }
  contact(.5,2,34,11);
  if (webDesk) contact(6.3,9.8,5.5,3);

  if (webDesk) {
    const desk = out.webDesk = group(garden, 6.2, 0, 9.8);
    desk.rotation.y = -0.14;
    const oak = wood('#b27a4f'), frame = M('#2b4234');
    rb(desk, [2.9, 0.16, 1.34], [0, 1.24, 0], oak);
    for (const x of [-1.22, 1.22]) for (const z of [-0.49, 0.49]) bx(desk, [0.13, 1.25, 0.13], [x, 0, z], oak);
    bx(desk, [0.64, 0.055, 0.42], [0, 1.4, 0], frame);
    bx(desk, [0.14, 0.34, 0.13], [0, 1.455, -0.05], frame);
    rb(desk, [1.75, 1.03, 0.13], [0, 1.76, -0.05], frame);
    plane(desk, [1.59, 0.87], [0, 2.275, 0.024], canvasMat(320, 175, c => {
      c.fillStyle = '#f5e7c6'; c.fillRect(0, 0, 320, 175);
      c.fillStyle = '#375744'; c.fillRect(0, 0, 320, 23); c.fillRect(19, 45, 142, 12);
      c.fillStyle = '#96ac82'; c.fillRect(19, 71, 109, 7); c.fillRect(19, 88, 83, 7);
      c.fillStyle = '#c68855'; c.fillRect(185, 42, 117, 115);
      c.fillStyle = '#edd8ac'; c.beginPath(); c.arc(243, 101, 34, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#774d33'; c.beginPath(); c.arc(243, 101, 26, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#375744'; c.fillRect(19, 121, 84, 20);
    }, 0.5));
    rb(desk, [0.7, 0.037, 0.27], [0, 1.4, 0.41], '#f0e5ce');
    hot(desk, 'web-desk');
  }
  // Two layers of rolling hills soften the horizon in the wide exterior shots.
  const hills = out.hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,6), new THREE.MeshBasicMaterial(), 26);
  const hillTransform = new THREE.Matrix4();
  for (let i=0;i<hills.count;i++) {
    const far = i%2 === 0;
    hillTransform.makeScale(16+i%5, (far?9:5)+Math.sin(i*2)*2,12);
    hillTransform.setPosition((i-13)*8,-1,far?-61:-39);
    hills.setMatrixAt(i,hillTransform);
    hills.setColorAt(i,new THREE.Color(far?'#82b8bd':'#689986'));
  }
  garden.add(hills);
  const flowers = out.flowers = group(garden);
  const {pathLight,plants} = plantGarden(flowers, {M, tex, shade, mobile, webDesk});
  out.pathLight = pathLight;
  out.plants = plants;
  { // Ground cover is only a few pixels tall: reserve bevelled leaves for the hero and quest.
    const N = hd ? 900 : mobile ? 260 : 480, leafMat = M('#3f9a57', {roughness: 0.6, side: THREE.DoubleSide});
    const meadowLeaf = new THREE.ShapeGeometry(leafShape, 3);
    const meshes = [0, 1, 2].map(() => new THREE.InstancedMesh(meadowLeaf, leafMat, N));
    const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    let seed = 3; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      let x, z; do { x = (r() - 0.5) * 70; z = (r() - 0.5) * 56 + 6; } while ((x > -12.5 && x < 12.6 && z < 11 && z > -5) || (Math.abs(x + 5.5) < 1.4 && z > 3));
      e.set(-Math.PI / 2 + (r() - 0.5) * 0.4, 0, r() * 6.28); q.setFromEuler(e); p.set(x, 0.05, z); const s = 0.13 + r() * 0.1; sc.set(s, s, s);
      m4.compose(p, q, sc);
      meshes.forEach((mesh, k) => { rot.makeRotationZ(k * Math.PI * 2 / 3); mesh.setMatrixAt(i, m4.clone().multiply(rot)); });
    }
    meshes.forEach(m => { m.receiveShadow = true; garden.add(m); });
  }
  const white = M('#f4f2ec', {map: tex.plaster, ...nm(tex.plasterN), roughness: 0.85}), grey = M('#c9c6bf', {roughness: 0.7}), frameMat = M('#2b2f31', {roughness: 0.45, metalness: 0.3});
  const railGlass = new THREE.MeshStandardMaterial({color: '#cfe6ee', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1, depthWrite: false});
  { // carport on the left, with a glass-railed deck above like the real house
    const cp = group(root, -9.9, 0, 0);
    for (const [x, z] of [[-1.7, 3.1], [-1.7, -3.0]]) cy(cp, [0.14, 0.14, H], [x, 0, z], white);
    bx(cp, [3.7, 0.22, D + 0.3], [-0.1, H - 0.02, 0.1], white); // stops at the side wall instead of overlapping the upstairs floor
    bx(cp, [3.9, 0.9, 0.04], [0, H + 0.2, D / 2 + 0.22], railGlass); bx(cp, [0.04, 0.9, D + 0.3], [-1.93, H + 0.2, 0.1], railGlass);
    bx(cp, [3.94, 0.05, 0.08], [0, H + 1.1, D / 2 + 0.22], frameMat); bx(cp, [0.08, 0.05, D + 0.18], [-1.93, H + 1.1, 0.04], frameMat);
    // the family car
    const car = group(cp, 0, 0, 0.4);
    const paint = M('#f2f2f0', {roughness: 0.25, metalness: 0.4}), tyre = M('#1c1c1c', {roughness: 0.8});
    const glassDark = () => new THREE.MeshStandardMaterial({color: '#2d3a44', roughness: 0.1, metalness: 0.5});
    rb(car, [1.85, 0.62, 4.3], [0, 0.32, 0], paint, null, 0.18);
    rb(car, [1.62, 0.55, 2.5], [0, 0.9, -0.25], paint, null, 0.2);
    for (const [x, z] of [[-0.93, 1.35], [0.93, 1.35], [-0.93, -1.4], [0.93, -1.4]]) { const w = cy(car, [0.34, 0.34, 0.24], [x, 0.22, z], tyre); w.rotation.z = Math.PI / 2; w.position.y = 0.34; }
    plane(car, [1.45, 0.42], [0, 1.2, 1.0], glassDark(), [-1.05, 0, 0]);
    for (const s of [-1, 1]) plane(car, [2.2, 0.38], [s * 0.815, 1.18, -0.25], glassDark(), [0, s * Math.PI / 2, 0]);
    for (const s of [-0.62, 0.62]) bx(car, [0.3, 0.1, 0.03], [s, 0.62, 2.16], M('#fff6d6', {emissive: '#fff1c0', emissiveIntensity: 0.4}));
  }

  /* ================= SHELL: floors, slab, back & side walls, partitions ================= */
  const floorMat = {
    wood: new THREE.MeshStandardMaterial({color: '#ffffff', map: tex.wood, ...nm(tex.woodN, 0.9), roughness: hd ? 0.38 : 0.5, metalness: 0.02}),
    tile: new THREE.MeshStandardMaterial({color: '#ffffff', map: tex.tile, ...nm(tex.tileN, 0.8), roughness: hd ? 0.32 : 0.35}),
  };
  const wallMat = {
    living: M('#5c8576', {map: tex.stripes, ...nm(tex.stripesN)}), kitchen: M('#e1be93', {map: tex.plaster, ...nm(tex.plasterN)}),
    classroom: M('#609296', {map: tex.plaster, ...nm(tex.plasterN)}), office: M('#133a39', {map: tex.plaster, ...nm(tex.plasterN)}),
  };
  for (const [id, [cx, fy]] of Object.entries(ROOMS)) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, D), id === 'kitchen' ? floorMat.tile : floorMat.wood);
    f.position.set(cx, fy - 0.06, 0); f.receiveShadow = true; root.add(f);
    const back = bx(root, [W, H, 0.24], [cx, fy, -D / 2 - 0.12], wallMat[id]); back.castShadow = false;
    bx(root, [W - 0.1, 0.14, 0.05], [cx + Math.sign(cx) * 0.05, fy, -D / 2 + 0.025], '#fbf8f1'); // skirting
    if (id !== 'kitchen') bx(root, [W - 0.1, 0.76, 0.03], [cx + Math.sign(cx) * 0.05, fy + 0.14, -D / 2 + 0.015], M(id==='office'?'#4c3224':'#b89069', {map: tex.plaster})); // ends above the skirting and before the partition
  }
  // floor-2 slab: between the ceiling of floor 1 (y=H) and the floor boxes of floor 2 (bottom F2-0.12)
  const storeySlab = bx(root, [16.4, SLAB - 0.12, D + 0.3], [0, H, 0], white);
  // Slab front is z=D/2+0.15. Keep the fascia front 2 cm ahead of it;
  // coincident faces used to shimmer along the whole storey in exterior views.
  const storeyEdge = bx(root, [16.44, 0.12, 0.14], [0, H + 0.02, D / 2 + 0.10], grey);
  storeySlab.userData.dynamic = storeyEdge.userData.dynamic = true; // individual seam measurements
  out.storey = {slab: storeySlab, edge: storeyEdge};
  // side walls (always visible; they frame the dollhouse), with window decals inside and out
  const sideWindow = canvasMat(256, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a9d8ef'); g.addColorStop(1, '#f4e6c3'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(60,110,70,.5)'; for (let x = 0; x < w; x += 42) { c.beginPath(); c.arc(x + 20, h - 10, 34, Math.PI, 0); c.fill(); } c.strokeStyle = '#2b2f31'; c.lineWidth = 12; c.strokeRect(6, 6, w - 12, h - 12); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke(); }, 0.45);
  // right wall: doorways into the stair hall (floor 1 near the front, floor 2 at the back)
  const DOOR1 = [1.5, 2.9], DOOR2 = [-3.25, -1.95], DH = 2.3, ZW = D / 2 + 0.12;
  function sideWall(x, fy, door) {
    // Butt against the front facade; overlapping boxes had duplicate exterior faces.
    const front = D / 2;
    if (!door) return bx(root, [0.24, H, front + ZW], [x, fy, (front - ZW) / 2], white);
    const [a, b] = door;
    bx(root, [0.24, H, a + ZW], [x, fy, (a - ZW) / 2], white); bx(root, [0.24, H, front - b], [x, fy, (b + front) / 2], white);
    bx(root, [0.24, H - DH, b - a], [x, fy + DH, (a + b) / 2], white);
    for (const z of [a, b]) bx(root, [0.3, DH - 0.01, 0.06], [x, fy + 0.01, z], wood('#8c6242')); // door frame
    bx(root, [0.3, 0.06, b - a - 0.06], [x, fy + DH - 0.03, (a + b) / 2], wood('#8c6242'));
  }
  for (const fy of [0, F2]) {
    sideWall(-8.12, fy); sideWall(8.12, fy, fy ? DOOR2 : DOOR1);
    for (const face of [-1, 1]) plane(root, [1.6, 1.3], [-8.12 + face * 0.125, fy + 1.75, 0.2], sideWindow, [0, face * Math.PI / 2, 0]);
    plane(root, [1.6, 1.3], [8.12 - 0.125, fy + 1.75, 0.2], sideWindow, [0, -Math.PI / 2, 0]);
  }
  // partitions between the two rooms of each floor, with a doorway near the back
  for (const fy of [0, F2]) {
    bx(root, [0.2, H, D - 2.2], [0, fy, 1.1], white);
    bx(root, [0.2, H, 0.9], [0, fy, -D / 2 + 0.45], white);
    bx(root, [0.2, 0.6, 1.3], [0, fy + H - 0.6, -D / 2 + 1.55], white); // lintel spans the doorway only
  }

  /* ================= FACADE: floor 1 sinks, floor 2 rises with the roof ================= */
  const FZ = D / 2 + 0.12;
  // One shared reflection across the panes, also on phones without shadow maps.
  // The glass reflects a tree line below translucent linen sheers. Reuse the
  // sheers as an emission mask so the garden reflection falls away at dusk.
  const skyGlass = tex.canvasTex(512,256,(c,w,h) => {
    const gradient = c.createLinearGradient(0,0,0,h);
    for (const [k,colour] of [[0,'#142d35'],[.41,'#397480'],[.82,'#91b4a3'],[1,'#476150']]) gradient.addColorStop(k,colour);
    c.fillStyle = gradient; c.fillRect(0,0,w,h);
    // Reuse the tree silhouette in the glazing without another scene render.
    const atlas=plants.atlas.image, half=atlas.width/2;
    c.save(); c.globalAlpha=.63;
    for(let i=0;i<12;i++) {
      const y=138+Math.cos(i*.91)*26;
      c.drawImage(atlas,0,0,half,half,i*46-50,y,136,153);
    }
    c.restore();
    const shade=c.createLinearGradient(0,145,0,h);
    shade.addColorStop(0,'rgba(13,50,55,0)');
    shade.addColorStop(1,'rgba(10,43,47,.9)');
    c.fillStyle=shade; c.fillRect(0,145,w,h-145);
    for (const side of [1,-1]) {
      c.save();
      if (side < 0) { c.translate(w,0); c.scale(-1,1); }
      for (let i=0; i<7; i++) {
        const x = i*15;
        const linen = c.createLinearGradient(x,0,x+16,0);
        linen.addColorStop(0,'rgba(128,104,69,.59)');
        linen.addColorStop(.52,'rgba(255,221,154,.84)');
        linen.addColorStop(1,'rgba(255,238,200,.71)');
        c.fillStyle = linen; c.fillRect(x,0,16,h);
      }
      c.restore();
    }
    const lintel = c.createLinearGradient(0,0,0,92);
    lintel.addColorStop(0,'rgba(10,26,29,.74)'); lintel.addColorStop(1,'rgba(20,30,40,0)');
    c.fillStyle=lintel; c.fillRect(0,0,w,92);
  });
  const glassMat = out.glassMat = new THREE.MeshStandardMaterial({map:skyGlass, roughness:.19, metalness:.33,
    emissiveMap:skyGlass, emissive:'#ff8340', emissiveIntensity:0});
  const bronze = M('#393932',{roughness:.4, metalness:.34});
  const cedar = wood('#ac6438'), walnut = wood('#553420');
  const strip = M('#ffedb7',{emissive:'#ffb359',emissiveIntensity:1.65});
  function fins(parent, x0, x1, y, height) {
    const count = Math.round((x1-x0)/.145), pitch = (x1-x0)/count;
    bx(parent,[x1-x0,height,.093],[(x0+x1)/2,y,FZ+.165],walnut);
    for(let i=0;i<count;i++) bx(parent,[pitch*.65,height-.02,.128],[x0+(i+.5)*pitch,y+.01,FZ+.26],cedar);
  }
  function frontWall(parent, fy, holes, xa = -8.24, xb = 8.24) { // holes: [x0, x1, y0, y1] in wall space, left to right
    const piece = (a, b, y0, y1) => { if (b - a > 0.01 && y1 - y0 > 0.01) bx(parent, [b - a, y1 - y0, 0.24], [(a + b) / 2, fy + y0, FZ], white); };
    const xs = [xa, ...holes.flatMap(h => [h[0], h[1]]), xb];
    for (let i = 0; i < xs.length; i += 2) piece(xs[i], xs[i + 1], 0, H);
    for (const [x0, x1, y0, y1] of holes) { piece(x0, x1, 0, y0); piece(x0, x1, y1, H); }
  }
  function glazing(parent, fy, [x0, x1, y0, y1], mullions = 2) {
    const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2;
    plane(parent, [w, h], [cx, fy + y0 + h / 2, FZ], glassMat);
    if (x0 < 8) {
      bx(parent,[w+.32,.082,.48],[cx,fy+y1+.051,FZ+.217],bronze);
      bx(parent,[w+.22,.075,.39],[cx,fy+y0-.13,FZ+.165],bronze);
      bx(parent,[w-.08,.028,.035],[cx,fy+y1+.017,FZ+.41],strip);
    }
    // Rails straddle the opening edge: their exposed tops/undersides are 4 cm
    // clear of the masonry reveal. Jambs meet the rails without overlapping.
    bx(parent, [w + 0.1, 0.08, 0.3], [cx, fy + y0 - 0.04, FZ], frameMat); bx(parent, [w + 0.1, 0.08, 0.3], [cx, fy + y1 - 0.04, FZ], frameMat);
    for (const x of [x0, x1]) bx(parent, [0.08, h - 0.08, 0.3], [x, fy + y0 + 0.04, FZ], frameMat);
    for (let k = 1; k <= mullions; k++) bx(parent, [0.05, h - 0.08, 0.12], [x0 + w * k / (mullions + 1), fy + y0 + 0.04, FZ + 0.02], frameMat);
  }
  const facade = out.facade = group(root);
  frontWall(facade, 0, [[-6.2, -4.8, 0, 2.4], [-3.6, -0.6, 0.35, 2.7], [1.0, 7.0, 0.35, 2.7]]);
  glazing(facade, 0, [-3.6, -0.6, 0.35, 2.7], 1); glazing(facade, 0, [1.0, 7.0, 0.35, 2.7], 3);
  // stair hall front: one tall window runs through both floors (lower half sinks, upper half lifts)
  const WX = [9.2, 10.6], stairWall = (parent, x0, x1, y0, y1) => bx(parent, [x1 - x0, y1 - y0, 0.24], [(x0 + x1) / 2, y0, FZ], white);
  stairWall(facade, STAIR.x0, WX[0], 0, H); stairWall(facade, WX[1], STAIR.x1, 0, H); stairWall(facade, WX[0], WX[1], 0, 0.6);
  glazing(facade, 0, [WX[0], WX[1], 0.6, H], 1);
  const door = out.door = group(facade, -6.2, 0, FZ + 0.03);
  rb(door, [1.4, 2.38, 0.09], [0.7, 0, 0], M('#3a2a20', {map: tex.grain, roughness: 0.4}), null, 0.02);
  cy(door, [0.04, 0.04, 0.3], [1.22, 0.9, 0.08], brass);
  for (const y of [0.5, 1.2, 1.9]) bx(door, [1.1, 0.03, 0.02], [0.7, y, 0.055], M('#2a1d15', {roughness: 0.5})); // grooves on the leaf
  bx(facade, [2.6, 0.12, 1.3], [-5.5, 2.62, FZ + 0.6], white); // porch canopy
  // welcome sign: fixed on the canopy (it used to ride on the door leaf and skewed as the door swung)
  const sign = group(facade, -5.5, 2.3, FZ + 1.2);
  rb(sign, [1.5, 0.34, 0.05], [0, 0, 0], wood('#6d4a30'), null, 0.015);
  plane(sign, [1.38, 0.26], [0, 0.17, 0.028], new THREE.MeshStandardMaterial({map: label('ยินดีต้อนรับ', 768, 144, '#fbf6ec', '#1d6b3d', 84), roughness: 0.6}));
  for (const dx of [-0.55, 0.55]) cy(sign, [0.008, 0.008, 0.02], [dx, 0.34, 0], brass);
  for (const dx of [-0.95, 0.95]) { const l = cy(facade, [0.09, 0.11, 0.3], [-5.5 + dx, 2.0, FZ + 0.18], M('#fff1cf', {emissive: '#ffcf7a', emissiveIntensity: 1.2})); l.castShadow = false; }
  rb(facade, [2.2, 0.12, 0.9], [-5.5, -0.06, FZ + 0.55], grey, null, 0.02); // front step
  out.porch = lampLight(facade, -5.5, 2.3, 4.8, 5, 6); // tour.js keeps it level with the facade as that sinks
  const upper = out.upper = group(root);
  frontWall(upper, F2, [[-7.2, -1.2, 0.2, 2.75], [1.4, 3.8, 0.9, 2.5], [4.6, 7.0, 0.9, 2.5]]);
  glazing(upper, F2, [-7.2, -1.2, 0.2, 2.75], 3); glazing(upper, F2, [1.4, 3.8, 0.9, 2.5], 1); glazing(upper, F2, [4.6, 7.0, 0.9, 2.5], 1);
  bx(upper, [6.6, 0.14, 1.3], [-4.2, F2 - 0.14, FZ + 0.65], white); // balcony deck
  bx(upper, [6.6, 0.95, 0.04], [-4.2, F2, FZ + 1.28], railGlass);
  bx(upper, [6.64, 0.05, 0.07], [-4.2, F2 + 0.95, FZ + 1.28], frameMat);
  for (const x of [-7.4, -1.0]) cy(upper, [0.1, 0.1, F2 - 0.14], [x, 0, FZ + 1.1], white); // balcony columns (they rise with it)
  // One continuous fascia across the house and stair hall, with no overlapping join.
  bx(upper, [STAIR.x1 + 8.3, 0.18, 0.4], [(STAIR.x1 - 8.2) / 2, F2 + H - 0.1, FZ + 0.06], grey);
  stairWall(upper, STAIR.x0, WX[0], H, F2 + H); stairWall(upper, WX[1], STAIR.x1, H, F2 + H); stairWall(upper, WX[0], WX[1], F2 + 2.6, F2 + H);
  stairWall(upper, WX[0], WX[1], H, H + 0.16); glazing(upper, H, [WX[0], WX[1], 0.26, SLAB + 2.6], 1); // no frame shares a face with the lower window

  // The two halves separate with the cutaway. Recessed timber screens
  // break up long spans of white render and give the stairs a vertical axis.
  for (const [storey,y,h] of [[facade,.018,3.167],[upper,3.197,3.254]]) {
    fins(storey,7.34,9.03,y,h);
    fins(storey,10.75,11.225,y,h);
    fins(storey,y<1?-.36:-.94,y<1?.74:1.16,y,h);
  }
  fins(facade,-7.97,-6.55,.09,3.06);
  bx(upper,[9.55,.16,.75],[3.85,3.205,FZ+.3],bronze);
  bx(upper,[9.31,.028,.064],[3.85,3.17,FZ+.57],strip);
  bx(upper,[6.73,.154,.16],[-4.2,3.244,FZ+1.37],cedar);
  for (let i=0;i<6;i++) bx(upper,[.046,.922,.062],[-7.41+i*1.284,3.408,FZ+1.325],bronze);
  const planters = [[-6.1,3.405,FZ+1.47,2.27],[-2.25,3.405,FZ+1.47,1.98],
    [2.6,3.797,FZ+.38,2.55],[5.8,3.797,FZ+.38,2.55]];
  for (const [x,y,z,w] of planters) {
    bx(upper,[w,.29,.378],[x,y,z],walnut);
    bx(upper,[w+.06,.06,.41],[x,y+.29,z],cedar);
  }
  balconyPlants(upper,planters,plants);

  /* ================= ROOFS: two hip roofs + solar panels (lift away when inside) ================= */
  const roof = out.roof = group(root);
  const roofTiles = tex.canvasTex(256,256,(c,w,h) => {
    c.fillStyle = '#a24524'; c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=32) {
      c.fillStyle = '#de804d'; c.fillRect(0,y,w,3);
      c.fillStyle = '#6c2a17'; c.fillRect(0,y+28,w,4);
      for(let x=y%64?0:16;x<w;x+=32) c.fillRect(x,y,2,32);
    }
  }, {repeat:[1,1]});
  const tile = M('#ffffff', {roughness: .75, side: THREE.DoubleSide, map:roofTiles});
  function hipRoof(cx, cz, w, d, h, y) {
    y += 0.025; // soffit top must not share the wall-cap plane when the roof closes
    const hw = w / 2, hd2 = d / 2, rl = Math.max(0, hw - hd2); // ridge half-length along x
    const A = [cx - hw, y, cz + hd2], B = [cx + hw, y, cz + hd2], C = [cx + hw, y, cz - hd2], Dd = [cx - hw, y, cz - hd2];
    const R1 = [cx - rl, y + h, cz], R2 = [cx + rl, y + h, cz];
    const tris = [A, B, R2, A, R2, R1, B, C, R2, C, Dd, R1, C, R1, R2, Dd, A, R1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tris.flatMap(v => [v[0] * 0.5, (v[2] + v[1]) * 0.5])), 2));
    g.computeVertexNormals();
    place(new THREE.Mesh(g, tile), roof, 0, 0, 0);
    bx(roof, [w, 0.16, d], [cx, y - 0.16, cz], white); // fascia / soffit
    bx(roof,[w+.012,.096,d+.012],[cx,y-.233,cz],bronze);
    for (const [a,b] of [[A,R1],[B,R2],[C,R2],[Dd,R1]]) {
      const start = new THREE.Vector3(...a), axis = new THREE.Vector3(...b).sub(start);
      const ridge = cy(roof,[.09,.09,axis.length()],[0,0,0],'#c66034');
      ridge.position.copy(start).addScaledVector(axis,.5);
      ridge.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
    }
    return {slope: Math.atan2(h, hd2)};
  }
  const top = F2 + H;
  hipRoof(-4.1, 0.1, 9.0, D + 1.6, 2.1, top);
  const right = hipRoof(4.1, -0.2, 9.0, D + 2.0, 2.5, top + 0.12);
  hipRoof((STAIR.x0 + STAIR.x1) / 2 + 0.1, 0, STAIR.x1 - STAIR.x0 + 0.5, D + 1.1, 1.3, top); // lower roof over the stair hall
  const solar = M('#ffffff', {roughness: 0.25, metalness: 0.5, map: tex.canvasTex(128, 128, c => { c.fillStyle = '#1f2d4a'; c.fillRect(0, 0, 128, 128); c.strokeStyle = 'rgba(200,220,255,.35)'; c.lineWidth = 2; for (let k = 0; k <= 128; k += 32) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k, 128); c.stroke(); c.beginPath(); c.moveTo(0, k); c.lineTo(128, k); c.stroke(); } })});
  for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { // panels on the front slope of the right roof, 6 cm above the tiles
    const along = 0.6 + r * 1.15, x = 2.3 + k * 1.1;
    const pz = -0.2 + (D + 2.0) / 2 - along * Math.cos(right.slope), py = top + 0.12 + along * Math.sin(right.slope) + 0.085;
    bx(roof, [1.0, 0.04, 1.05], [x, py, pz], solar, [right.slope, 0, 0]);
  }

  /* ================= LIVING ROOM (floor 1, left): book corner, game table, lounge ================= */
  // out.areas: what each room is made of, so the walk can leave out the rooms that cannot be seen from where it is
  const decorate = interiorDetails({tex, plane, bx, cy, sp, M, wood, brass, strip, bronze, plant, shade});
  function room(id) {
    area = id;
    const g = group(root, ...ROOMS[id]);
    out.areas.set(id, [g]);
    decorate(g,id);
    return g;
  }
  // Bend a rounded, solid panel around the seat. Use a separate geometry
  // cache so its curved silhouette never changes a shared flat cabinet door.
  const backs = new Map();
  function backrest(parent,x,y,z,width,height,radius,mat) {
    const key = [width,height,radius].join(',');
    if (!backs.has(key)) {
      const shape = new THREE.BoxGeometry(width,height,.062,16,6,1);
      const vertices = shape.attributes.position;
      for (let i=0;i<vertices.count;i++) {
        const u = vertices.getX(i), v = vertices.getY(i);
        const angle = u/radius, depth = radius+vertices.getZ(i);
        vertices.setY(i,v*(1-.21*(2*u/width)**8) + .016*Math.cos(angle*2));
        vertices.setX(i,depth*Math.sin(angle));
        vertices.setZ(i,depth*Math.cos(angle)-radius);
      }
      shape.computeVertexNormals();
      backs.set(key,shape);
    }
    place(new THREE.Mesh(backs.get(key),mat),parent,x,y,z,[-.095,0,0]);
  }
  const BW = -D / 2; // back wall face (room local z)
  {
    const g = room('living');
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.025, 64), new THREE.MeshStandardMaterial({map: tex.rug, roughness: 1}));
    rug.position.set(0.2, 0.0165, 0.4); rug.receiveShadow = true; g.add(rug);
    const sage = fabric('#2b554c');
    // Low walnut frame and separate upholstered seats with a turned welt.
    rb(g,[3.39,.125,.95],[.2,.116,BW+.871],walnut,null,.05);
    for(const x of [-1.24,1.64]) for(const z of [.54,1.23]) cy(g,[.064,.048,.123],[x,0,BW+z],walnut);
    rb(g,[3.48,.257,1.12],[.2,.229,BW+.85],sage,null,.122);
    rb(g,[3.34,.77,.26],[.2,.388,BW+.343],sage,null,.12);
    for(const side of [-1,1]) {
      const x=.2+side*.717;
      rb(g,[1.425,.226,.889],[x,.449,BW+1.008],fabric('#648e78'),null,.111);
      rb(g,[1.417,.024,.872],[x,.551,BW+1.024],fabric('#99b39a'),null,.012);
      rb(g,[1.437,.67,.298],[x,.58,BW+.621],fabric('#527d69'),[-.19,0,0],.145);
      rb(g,[.345,.617,1.124],[.2+side*1.589,.225,BW+.86],sage,null,.168);
      const pillow = group(g,.2+side*1.064,.869,BW+.927);
      pillow.rotation.set(-.26,-side*.21,-side*.14);
      rb(pillow,[.493,.489,.243],[0,-.229,0],fabric(side<0?'#d78b3d':'#df946f'),null,.12);
      sp(pillow,.037,[0,.01,.12],fabric('#fae8b4')).scale.z=.36;
    }
    rb(g,[.733,.238,.255],[.2,.659,BW+.956],fabric('#eddbb3'),[-.22,0,0],.11);
    // Matching portraits from /meet/: each frame has its own destination.
    for (const [id, slot, x] of [['teem-photo', 'teem-portrait', -0.55], ['ako-photo', 'ako-portrait', 0.65]]) {
      const frame = group(g, x, 1.36, BW + 0.03);
      rb(frame, [0.8, 1.34, 0.055], [0, 0, 0], wood('#6d4a30'), null, 0.012);
      plane(frame, [0.68, 1.22], [0, 0.67, 0.035], M('#fbf6ec'));
      plane(frame, [0.63, 1.05], [0, 0.74, 0.039], artMat(slot));
      plane(frame, [0.63, 0.11], [0, 0.115, 0.04], new THREE.MeshStandardMaterial({map: label(id === 'teem-photo' ? 'TEEM' : 'AKO', 384, 64, '#fbf6ec', '#294536', 40)}));
      hot(frame, id);
    }
    // game table: compass on the map (old homepage), CORE7 cards, dice, tea for guests
    rb(g,[2.19,.052,1.37],[.2,.4,.45],walnut,null,.025);
    rb(g,[2.226,.074,1.406],[.2,.446,.45],wood('#be8753'),null,.035);
    for (const [dx, dz] of [[-0.95, -0.58], [0.95, -0.58], [-0.95, 0.58], [0.95, 0.58]]) cy(g, [0.05, 0.04, 0.42], [0.2 + dx, 0, 0.45 + dz], '#6d4a30');
    const compass = group(g, -0.3, 0.52, 0.55);
    plane(compass, [0.84, 0.63], [0, 0.006, 0], artMat('table-map', false, '#e8dcc0'), [-Math.PI / 2, 0, 0.12]);
    const cbody = new THREE.MeshStandardMaterial({map: blank, transparent: true, alphaTest: 0.2, roughness: 0.35, metalness: 0.2, color: '#c9b27a'}); // a map from the start: adding one later is a new shader
    imageTex('/frontdoor/art/compass-body-mobile.webp', cbody, renderer, 1);
    plane(compass, [0.42, 0.42], [0.05, 0.035, 0.02], cbody, [-Math.PI / 2, 0, 0]).castShadow = true;
    const needleMat = new THREE.MeshStandardMaterial({map: blank, transparent: true, alphaTest: 0.2, color: '#ffffff'}); imageTex('/frontdoor/art/compass-needle.webp', needleMat, renderer, 1);
    const needle = plane(compass, [0.3, 0.3], [0.05, 0.05, 0.02], needleMat, [-Math.PI / 2, 0, 0]);
    needle.userData.dynamic = true; out.tickers.push(t => { needle.rotation.z = Math.sin(t * 0.9) * 0.35 + Math.sin(t * 2.3) * 0.08; });
    hot(compass, 'compass');
    const core7 = group(g, 0.8, 0.53, 0.45);
    const cards = ['gen-red', 'gen-green', 'gen-blue', 'gen-silver', 'fh-red-courage'].slice(0, hd ? 5 : 4);
    cards.forEach((name, k) => { // each card 5 mm above the one below: no shared depth
      const mid = (cards.length - 1) / 2;
      plane(core7, [0.24, 0.42], [(k - mid) * 0.12, 0.006 + k * 0.005, Math.abs(k - mid) * 0.035], photo(`/core7/assets/cards/${name}.webp`, 0.24 / 0.42, false, '#3a3f5c'), [-Math.PI / 2, 0, (k - mid) * 0.22]).castShadow = true;
    });
    rb(core7, [0.26, 0.08, 0.44], [0.45, 0, -0.12], M('#1d2340', {roughness: 0.5}), [0, 0.3, 0], 0.01);
    hot(core7, 'core7');
    for (let k = 0; k < 2; k++) { const d = rb(g, [0.11, 0.11, 0.11], [1.05 + k * 0.15, 0.52, 0.95 + k * 0.08], '#ffffff', null, 0.025); d.userData.dynamic = true; out.tickers.push(t => { d.rotation.y = t * 0.5 + k; }); }
    const tea = group(g, 0.2, 0.52, 0.05);
    sp(tea, 0.11, [0, 0.09, 0], ceramic).scale.set(1, 0.8, 1);
    cy(tea, [0.02, 0.03, 0.12], [0.13, 0.09, 0], ceramic).rotation.z = -0.9;
    for (let k = 0; k < 2; k++) cy(tea, [0.05, 0.037, 0.065], [-0.24 + k * 0.13, 0, 0.1], M('#ffffff', {roughness: 0.25}));
    // A porcelain tea set with a loop handle and two filled cups.
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.065,.012,6,20),ceramic);
    rim.position.set(-.104,.114,0); tea.add(rim);
    cy(tea,[.058,.076,.023],[0,.166,0],ceramic);
    sp(tea,.024,[0,.204,0],brass);
    for(const x of [-.24,-.11]) {
      cy(tea,[.057,.062,.007],[x,.002,.1],ceramic);
      cy(tea,[.044,.044,.003],[x,.065,.1],M('#9f552c'));
    }
    // console: Main Quest box (Hall) and the record player (plays the myClover instrumental)
    rb(g, [1.9, 0.62, 0.52], [2.95, 0, BW + 0.3], wood('#8c6242'), null, 0.03);
    for(let i=0;i<3;i++) {
      const x=2.344+i*.605;
      rb(g,[.579,.467,.052],[x,.081,BW+.578],wood('#69452f'),null,.025);
      cy(g,[.021,.021,.158],[x,.313,BW+.631],brass).rotation.z=Math.PI/2;
    }
    const hall = group(g, 2.45, 0.62, BW + 0.32);
    rb(hall, [0.7, 0.09, 0.44], [0, 0, 0], M('#e37c5b'), [0, 0.1, 0], 0.01); rb(hall, [0.68, 0.09, 0.42], [0, 0.095, 0], M('#4a8fd1'), [0, -0.08, 0], 0.01);
    rb(hall, [0.7, 0.09, 0.44], [0, 0.19, 0], M('#1d6b3d'), [0, 0.04, 0], 0.01);
    plane(hall, [0.66, 0.4], [0, 0.285, 0], canvasMat(512, 320, (c, w) => { c.fillStyle = '#1d6b3d'; c.fillRect(0, 0, w, 320); c.fillStyle = '#f2c14e'; c.font = `800 70px ${FONT}`; centeredText(c, 'MAIN QUEST', w / 2, 140, w - 40); c.fillStyle = '#fbf6ec'; c.font = `600 42px ${FONT}`; centeredText(c, 'CORE7 · XTY · Hall', w / 2, 220, w - 40); }), [-Math.PI / 2, 0, -0.04]);
    hot(hall, 'hall');
    const player = out.music = group(g, 3.45, 0.62, BW + 0.3);
    rb(player, [0.62, 0.12, 0.46], [0, 0, 0], wood('#5a3d28'), null, 0.02);
    const platter = group(player, -0.06, 0.12, 0.02);
    cy(platter, [0.2, 0.2, 0.02], [0, 0, 0], M('#2b2f31', {metalness: 0.6, roughness: 0.3}));
    cy(platter, [0.19, 0.19, 0.008], [0, 0.02, 0], M('#111111', {roughness: 0.35})); // the record
    cy(platter, [0.06, 0.06, 0.004], [0, 0.028, 0], M('#2e9e5b', {roughness: 0.5})); // green label
    const arm = group(player, 0.22, 0.12, -0.14); arm.rotation.y = 0.5;
    cy(arm, [0.025, 0.03, 0.06], [0, 0, 0], brass);
    rb(arm, [0.018, 0.018, 0.26], [0, 0.05, 0.12], M('#c9ced1', {metalness: 0.9, roughness: 0.2}), null, 0.006);
    for (const dx of [-0.42, 0.42]) { const sp_ = group(player, dx, 0, 0); rb(sp_, [0.18, 0.3, 0.2], [0, 0, 0], M('#2b2f31', {roughness: 0.5}), null, 0.02); cy(sp_, [0.055, 0.055, 0.01], [0, 0.14, 0.1], M('#6b7075', {metalness: 0.5})).rotation.x = Math.PI / 2; }
    player.userData.playing = 0;
    platter.userData.dynamic = true; arm.userData.dynamic = true; out.tickers.push((t, dt) => { const on = player.userData.playing; platter.rotation.y -= dt * 3.5 * on; arm.rotation.y = 0.5 - 0.35 * on; });
    player.traverse(o => { o.userData.music = true; });
    // book corner along the left wall: open shelf, three featured books, armchair, reading lamp
    const bs = group(g, -3.7, 0, -1.3); bs.rotation.y = Math.PI / 2;
    const shelfWood = wood('#8c6242');
    bx(bs, [3.6, 2.59, 0.05], [0, 0.01, -0.26], wood('#6b4a30'));
    for (const sx of [-1.8, 1.8]) rb(bs, [0.06, 2.62, 0.52], [sx, 0, 0], shelfWood, null, 0.01);
    rb(bs, [3.62, 0.06, 0.53], [0, 2.58, 0], shelfWood, null, 0.01);
    const N = hd ? 150 : 110, books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M('#ffffff', {roughness: 0.6}), N);
    const bcols = ['#aa5634','#738a74','#405064','#c28a46','#793f33','#eee2c7','#1f5347','#923a29'];
    const gilding = new THREE.InstancedMesh(box,M('#f0c47f',{roughness:.47}),N*2);
    const line = new THREE.Matrix4();
    const m4 = new THREE.Matrix4(), col = new THREE.Color(); let i = 0;
    for (let s = 0; s < 5 && i < N; s++) {
      let x = -1.72;
      while (x < 1.6 && i < N) {
        const w = 0.07 + ((i * 37) % 7) / 60, h = 0.3 + ((i * 13) % 5) / 40, lean = (i % 11 === 0) ? 0.18 : 0;
        const footprint = w * Math.cos(lean) + h * Math.abs(Math.sin(lean)), height = h * Math.cos(lean) + w * Math.abs(Math.sin(lean));
        if (x + footprint > 1.72) break;
        m4.compose(new THREE.Vector3(x + footprint / 2, 0.14 + s * 0.5 + height / 2, 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, lean)), new THREE.Vector3(w, h, 0.32));
        for (let band=0;band<2;band++) {
          line.makeScale(band ? .49 : .78,band ? .065 : .038, .019);
          line.setPosition(0,band ? .181 : -.36,.514);
          gilding.setMatrixAt(i*2+band,line.premultiply(m4));
        }
        books.setMatrixAt(i, m4); books.setColorAt(i, col.set(bcols[(i * 5 + s) % bcols.length])); x += footprint + 0.012; i++;
      }
      bx(bs, [3.5, 0.04, 0.48], [0, 0.09 + s * 0.5, 0], wood('#6b4a30'));
    }
    gilding.count=i*2; gilding.userData.scenery=true; bs.add(gilding);
    books.count = i; books.castShadow = true; bs.add(books);
    const shelfTable = group(g, -2.55, 0, 1.2); shelfTable.rotation.y = 0.55;
    rb(shelfTable, [1.7, 0.72, 0.62], [0, 0, 0], wood('#a8744a'), null, 0.05);
    for(let i=0;i<17;i++) bx(shelfTable,[.061,.589,.034],[-.761+.095*i,.051,.321],walnut);
    bx(shelfTable,[1.635,.018,.029],[0,.666,.322],brass);
    const featured = [
      {id: 'aisauce-book', mat: photo('/book/ai-sauce/pages/p01.jpg', 0.34 / 0.6, false, '#1d6b3d'), x: -0.5, ry: 0.28, size: [0.34, 0.6]}, // real cover of the field guide
      {id: 'forge-book', mat: artMat('forge-cover'), x: 0, ry: 0, size: [0.4, 0.6]},
      {id: 'walkthrough-book', mat: artMat('walkthrough-cover'), x: 0.5, ry: -0.28, size: [0.4, 0.6]},
    ];
    for (const b of featured) {
      const bk = group(shelfTable, b.x, 0.72, -0.08); bk.rotation.set(-0.18, b.ry, 0);
      rb(bk, [b.size[0] + 0.02, b.size[1] + 0.02, 0.06], [0, 0, 0], M('#f3efe6'), null, 0.01);
      plane(bk, b.size, [0, (b.size[1] + 0.02) / 2, 0.034], b.mat);
      hot(bk, b.id);
    }
    const chair = group(g, -3.0, 0, 2.55); chair.rotation.y = 0.75;
    const mustard = fabric('#c58b45');
    rb(chair,[.756,.152,.733],[0,.488,.067],fabric('#e3b567'),null,.076);
    rb(chair,[.473,.387,.178],[0,.626,-.16],fabric('#fff0d1'),[-.23,.23,-.112],.084);
    rb(chair, [0.76, 0.42, 0.85], [0, 0.12, 0], mustard, null, 0.12); rb(chair, [0.95, 0.78, 0.22], [0, 0.4, -0.36], mustard, null, 0.1);
    rb(chair, [0.2, 0.58, 0.85], [-0.48, 0.12, 0], mustard, null, 0.08); rb(chair, [0.2, 0.58, 0.85], [0.48, 0.12, 0], mustard, null, 0.08);
    for (const [dx, dz] of [[-0.38, -0.33], [0.38, -0.33], [-0.38, 0.33], [0.38, 0.33]]) cy(chair, [0.03, 0.02, 0.14], [dx, 0, dz], '#5a3d28');
    cy(g, [0.02, 0.02, 1.6], [-3.65, 0, 1.55], '#333333');
    const shade = cy(g, [0.17, 0.28, 0.3], [-3.65, 1.55, 1.55], M('#fff1cf', {emissive: '#ffd58a', emissiveIntensity: 1})); shade.castShadow = false;
    lampLight(g, -3.3, 1.6, 1.8, 4, 5);
    cy(g, [0.025, 0.025, 1.7], [-1.95, 0, BW + 0.35], '#333333');
    const ls = cy(g, [0.19, 0.33, 0.4], [-1.95, 1.58, BW + 0.35], M('#fff1cf', {emissive: '#ffd58a', emissiveIntensity: 1})); ls.castShadow = false;
    plane(g, [1.3, 0.65], [-1.5, 0.013, 2.9], new THREE.MeshStandardMaterial({map: label('WELCOME HOME', 512, 256, '#8a5a3c', '#f3e3c4', 60), roughness: 1}), [-Math.PI / 2, 0, 0]);
    plant(g, 3.35, 2.4, 1.05);
    { // Lucky leaves the game table to fly alongside a visitor on the guided walk.
      const lucky = group(g, 1.75, 0, 0.25); lucky.rotation.y = -0.1;
      out.lucky = makeLucky(lucky, mobile);
      hot(lucky, 'lucky');
    }
    { // TV over the audio console: the four /share cards play on their own (share-tv.js) → /share/?ref=O5F3LN
      const tv = group(g, 2.42, 2.12, BW);
      const [TW, TH] = mobile ? [768, 432] : [1024, 576];
      const screenTex = tex.canvasTex(TW, TH, (c, w, h) => drawTV(c, w, h, 0, 0, 0));
      const sheenTex = tex.canvasTex(256, 64, (c, w, h) => { // a slanted light band in the middle, clear edges
        c.transform(1, 0, -0.35, 1, 0.175 * h, 0);
        for (const [x0, x1, a] of [[112, 138, 0.9], [144, 150, 0.6]]) {
          const gr = c.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = gr; c.fillRect(x0, 0, x1 - x0, h);
        }
      });
      sheenTex.repeat.set(0.5, 1);
      const sheenMat = new THREE.MeshBasicMaterial({map: sheenTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending});
      sheenMat.visible = false;
      rb(tv, [1.38, 0.82, 0.045], [0, -0.41, 0.05], M('#14181b', {roughness: 0.32, metalness: 0.35}), null, 0.014);
      bx(tv, [0.32, 0.22, 0.026], [0, -0.11, 0.0135], '#2a2f33'); // wall bracket
      plane(tv, [1.3, 0.73125], [0, 0, 0.0745], new THREE.MeshBasicMaterial({map: screenTex, color: '#f4f6fa', toneMapped: false}));
      plane(tv, [1.3, 0.73125], [0, 0, 0.0765], sheenMat).userData.dynamic = true;
      bx(tv, [0.022, 0.008, 0.004], [0.6, -0.4, 0.075], M('#7fe0a8', {emissive: '#7fe0a8', emissiveIntensity: 1}));
      // its light on the wall behind (stays put when the TV is picked up)
      plane(g, [2.15, 1.4], [2.42, 2.12, BW + 0.006], new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: tex.canvasTex(256, 168, (c, w, h) => {
        const r = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(67,136,253,.3)'); r.addColorStop(0.5, 'rgba(67,136,253,.1)'); r.addColorStop(1, 'rgba(67,136,253,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h);
      })})).castShadow = false;
      hot(tv, 'share-tv');
      const player = shareTV({redraw: screenTex.userData?.redraw, sheen: sheenTex, sheenMaterial: sheenMat});
      out.live.push((t, dt, still, scene) => player.update(dt, still, scene === 'door' || scene === 'living' || scene === 'kitchen'));
      if (!out.lazy.has(area)) out.lazy.set(area, []);
      out.lazy.get(area).push(() => { // the real /share pictures, decoded before they are drawn
        if (typeof Image === 'undefined') return;
        const load = ([key, url]) => new Promise(done => { const im = new Image(); im.onload = () => (im.decode ? im.decode() : Promise.resolve()).then(() => done([key, im]), () => done([key, im])); im.onerror = () => done([key, null]); im.src = url; });
        return Promise.all(Object.entries(SHARE_ASSETS).map(load)).then(list => player.setImages(Object.fromEntries(list.filter(([, im]) => im))));
      });
    }
    lampLight(g, 0.2, 2.6, 0.6, 7, 9);
    if (hd) {
      clock(g, -1.2, 2.45, BW + 0.03);
      rb(g, [1.7, 0.05, 0.26], [2.95, 1.78, BW + 0.14], wood('#8c6242'), null, 0.01);
      vase(g, 2.35, 1.83, BW + 0.14, '#2f5d44'); vase(g, 3.55, 1.83, BW + 0.14, '#f2c14e', 0.2); stack(g, 2.95, 1.83, BW + 0.14, 3);
      stack(g, 1.0, 0.52, 0.02, 3, 0.6);
      const globe = sp(bs, 0.15, [1.2, 2.8, 0.02], M('#4a8fd1', {roughness: 0.4})); cy(bs, [0.05, 0.07, 0.08], [1.2, 2.64, 0.02], brass);
      globe.userData.dynamic = true; out.tickers.push(t => { globe.rotation.y = t * 0.3; });
      vase(bs, -1.2, 2.64, 0.02, '#e37c5b');
    }
  }

  /* ================= KITCHEN (floor 1, right): Ako's dishes + the XIRCLE Scale ================= */
  {
    const g = room('kitchen');
    // A classroom-style anatomical torso by the left wall: a lightweight, static exhibit.
    const anatomy = group(g, -2.83, 0, 0.35); anatomy.rotation.y = 0.47;
    buildExhibit(anatomy, {M, sp, cy, plane, label, brass, hd});
    hot(anatomy, 'absorb');
    const counterMat = M('#fbf8f1', {roughness: 0.4}), marble = M('#ffffff', {map: tex.marble, roughness: 0.25});
    rb(g, [5.6, 0.88, 0.7], [-0.8, 0, BW + 0.4], counterMat, null, 0.02);
    rb(g, [5.7, 0.06, 0.78], [-0.8, 0.88, BW + 0.42], marble, null, 0.01);
    for (let k = 0; k < 5; k++) { rb(g, [1.04, 0.62, 0.02], [-3.05 + k * 1.12, 0.14, BW + 0.765], M('#386c5b', {roughness: 0.5}), null, 0.01); cy(g, [0.012, 0.012, 0.2], [-3.05 + k * 1.12, 0.62, BW + 0.79], brass).rotation.z = Math.PI / 2; }
    bx(g, [5.6, 0.7, 0.02], [-0.8, 0.94, BW + 0.035], M('#ffffff', {map: tex.subway, ...nm(tex.subwayN), roughness: 0.2}));
    rb(g, [2.6, 0.7, 0.4], [-2.3, 1.9, BW + 0.22], M('#386c5b', {roughness: 0.5}), null, 0.02);
    rb(g, [2.4, 0.04, 0.3], [0.6, 2.35, BW + 0.17], wood('#8c6242'), null, 0.01);
    for (let k = 0; k < 6; k++) { cy(g, [0.08, 0.08, 0.2], [-0.35 + k * 0.38, 2.39, BW + 0.17], M(['#f2c14e', '#e37c5b', '#9ccf7a'][k % 3], {transparent: true, opacity: 0.85, roughness: 0.15})); cy(g, [0.085, 0.085, 0.04], [-0.35 + k * 0.38, 2.59, BW + 0.17], wood('#8c6242')); }
    // three of Ako's dishes, framed: pictures only (as links they made the kitchen too busy)
    ['chicken-egg-bowl', 'mushroom-egg-soup', 'tofu-tomato-cool'].forEach((slug, k) => {
      const f = group(g, -0.55 + k * 1.05, 1.2, BW + 0.035);
      rb(f, [0.92, 0.66, 0.04], [0, 0, 0], M('#fbf6ec'), null, 0.01);
      plane(f, [0.84, 0.56], [0, 0.33, 0.03], photo(`/ako/kitchen/art/${slug}-v1-mobile.webp`, 0.84 / 0.56, false, '#e8c9a0'));
    });
    rb(g, [1.1, 2.2, 0.8], [2.9, 0, BW + 0.5], M('#dfe5e2', {metalness: 0.45, roughness: 0.3}), null, 0.05);
    cy(g, [0.02, 0.02, 0.6], [2.42, 1.1, BW + 0.92], M('#bbbbbb', {metalness: 0.9, roughness: 0.2}));
    // the stove: a pot of Homechew sauce simmering (→ /homechew/)
    const stove = group(g, -2.4, 0.945, BW + 0.45);
    bx(stove, [0.9, 0.03, 0.6], [0, 0, 0], '#1f2320'); // hob, 5 mm above the marble top (was coplanar: flickered)
    for (const dx of [-0.2, 0.2]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 8, 28), M('#ff7a3d', {emissive: '#ff5a1f', emissiveIntensity: 1.4})); r.rotation.x = Math.PI / 2; r.position.set(dx, 0.045, 0); stove.add(r); }
    const potMat = M('#c9ced1', {metalness: 0.85, roughness: 0.22, side: THREE.DoubleSide});
    const pot = place(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.24, hd ? 40 : 24, 1, true), potMat), stove, -0.2, 0.15, 0); // open pot: you can see the sauce
    cy(stove, [0.18, 0.18, 0.012], [-0.2, 0.03, 0], potMat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 8, hd ? 40 : 24), potMat); rim.rotation.x = Math.PI / 2; place(rim, stove, -0.2, 0.27, 0);
    for (const s_ of [-1, 1]) rb(stove, [0.1, 0.025, 0.035], [-0.2 + s_ * 0.25, 0.22, 0], M('#2b2f31', {roughness: 0.5}), null, 0.01); // handles
    const sauce = cy(stove, [0.19, 0.19, 0.02], [-0.2, 0.2, 0], M('#b8411f', {roughness: 0.18, emissive: '#6b1a08', emissiveIntensity: 0.35})); // surface 5 cm under the rim
    const bubbles = [];
    for (let k = 0; k < (hd ? 9 : 6); k++) { const b = sp(stove, 0.022 + (k % 3) * 0.008, [-0.2 + Math.cos(k * 2.3) * 0.11 * ((k % 2) + 0.4), 0.222, Math.sin(k * 2.3) * 0.1], M('#d4552a', {roughness: 0.1})); b.castShadow = false; b.userData.dynamic = true; bubbles.push(b); }
    out.tickers.push(t => bubbles.forEach((b, k) => { const ph = (t * (0.7 + k * 0.09) + k * 0.37) % 1; b.scale.setScalar(ph < 0.85 ? ph / 0.85 : 0.001); b.position.y = 0.214 + ph * 0.012; }));
    const spoon = group(stove, -0.12, 0.2, 0.02); spoon.rotation.set(0.25, 0, -0.55); // wooden spoon resting in the pot
    rb(spoon, [0.022, 0.42, 0.012], [0, 0, 0], wood('#c08a55'), null, 0.005);
    sp(spoon, 0.04, [0, 0, 0], wood('#c08a55')).scale.set(1, 1.3, 0.35);
    // a finished jar beside the pot
    const jar = group(stove, 0.24, 0.03, 0.06);
    cy(jar, [0.07, 0.07, 0.17], [0, 0, 0], M('#c2411c', {roughness: 0.12}));
    cy(jar, [0.072, 0.072, 0.035], [0, 0.17, 0], M('#1d6b3d', {roughness: 0.4}));
    const jarLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.0715, 0.0715, 0.08, 32, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({map: label('homechew', 256, 96, '#fbf6ec', '#1d6b3d', 40), roughness: 0.6}));
    jarLabel.position.set(0, 0.085, 0); jar.add(jarLabel);
    hot(stove, 'homechew');
    for (let k = 0; k < 7; k++) { const s_ = new THREE.Mesh(geo('sph', [0.08]), new THREE.MeshStandardMaterial({color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false})); s_.userData = {phase: k / 7, base: new THREE.Vector3(-2.6, 1.2, BW + 0.45)}; g.add(s_); out.steam.push(s_); }
    for (let k = 0; k < 3; k++) { cy(g, [0.12, 0.1, 0.2], [0.6 + k * 0.35, 0.91, BW + 0.35], '#c56b4a'); for (let j = 0; j < 4; j++) blob(g, 0.08, [0.6 + k * 0.35 + (j % 2 - 0.5) * 0.08, 1.2 + j * 0.05, BW + 0.35 + (j > 1 ? 0.05 : -0.05)], ['#4f9a5c', '#62b06c', '#3f8a50'][k], 1); }
    rb(g, [2.8, 0.88, 1.15], [0, 0, 0.4], wood('#b98352'), null, 0.04);
    rb(g, [3.0, 0.06, 1.3], [0, 0.88, 0.4], marble, null, 0.015);
    const stoolRing = new THREE.TorusGeometry(.186,.013,6,24);
    for (const x of [-.9,0,.9]) {
      cy(g,[.23,.214,.04],[x,.618,1.4],walnut);
      cy(g,[.217,.226,.068],[x,.658,1.4],fabric('#28594c'));
      cy(g,[.032,.046,.589],[x,.031,1.4],bronze);
      place(new THREE.Mesh(stoolRing,brass),g,x,.256,1.4,[-Math.PI/2,0,0]);
      bx(g,[.364,.016,.026],[x,.248,1.4],brass);
      for (const dx of [-.135,.135]) cy(g,[.012,.014,.205],[x+dx,.645,1.57],brass);
      backrest(g,x,.891,1.624,.571,.167,.249,wood('#915632'));
    }
    const bowl = group(g, -0.55, 0.94, 0.4);
    cy(bowl,[.139,.13,.036],[0,0,0],M('#346758'));
    place(new THREE.Mesh(new THREE.TorusGeometry(.42,.011,6,32),brass),bowl,0,.42,0,[-Math.PI/2,0,0]);
    place(new THREE.Mesh(new THREE.SphereGeometry(0.42, hd ? 48 : 28, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M('#ffffff', {roughness: 0.2, side: THREE.DoubleSide})), bowl, 0, 0.42, 0);
    for (let k = 0; k < (hd ? 26 : 14); k++) {
      const a = k * 2.4, r = 0.06 + (k % 5) * 0.06;
      const leaf = sp(bowl,.119,[Math.cos(a)*r,.426+(k%3)*.028,Math.sin(a)*r],['#458442','#89bb53','#307347','#a4c762'][k%4]);
      leaf.scale.set(.39,1.09,.82); leaf.rotation.set(0,-a,-.87);
    }
    for (let k = 0; k < 6; k++) { const a = k * 1.1; sp(bowl, 0.055, [Math.cos(a) * 0.237, 0.542, Math.sin(a) * 0.237], M('#e2412f', {roughness: 0.25})); }
    hot(bowl, 'ako-kitchen');
    const rbk = group(g, 0.4, 0.94, 0.2); rbk.rotation.set(-0.55, -0.2, 0);
    rb(rbk, [0.66, 0.46, 0.035], [0, 0, 0], M('#ab6449'), null, 0.01);
    rb(rbk, [0.63, 0.43, 0.012], [0.004, 0.014, 0.026], M('#eee3d0'), null, 0.004);
    // Preserve the illustration and title contrast under the kitchen's warm lights.
    const recipeCover = artMat('ako-cookbook', true);
    plane(rbk, [0.6, 0.4], [0, 0.235, 0.037], recipeCover);
    const recipeTitle = new THREE.MeshBasicMaterial({map: tex.canvasTex(768, 144, c => {
      c.fillStyle = '#38513a'; c.font = `800 94px ${FONT}`;
      centeredText(c, 'ครัวเอโกะ', 384, 108, 700);
    }), transparent: true, depthWrite: false});
    plane(rbk, [0.54, 0.101], [0, 0.37, 0.039], recipeTitle);
    hot(rbk, 'ako');
    // Hamburg Food Fair on the island (→ /hamburg/): a Japanese hamburg steak on its hot plate, behind it the fair's table sign
    const fair = group(g, 0.3, 0.94, 0.86); fair.rotation.y = 0.1;
    rb(fair, [0.5, 0.03, 0.32], [0, 0, 0], wood('#8c6242'), null, 0.012);
    cy(fair, [0.16, 0.15, 0.028], [-0.03, 0.03, 0.02], M('#1f2320', {roughness: 0.45, metalness: 0.4})).scale.x = 1.3;
    sp(fair, 0.1, [-0.07, 0.098, 0.02], M('#5b2e1b', {roughness: 0.62})).scale.set(1.2, 0.55, 0.95);
    sp(fair, 0.08, [-0.07, 0.135, 0.02], M('#3a1508', {roughness: 0.14})).scale.set(1.15, 0.3, 0.9); // demi-glace
    sp(fair, 0.05, [-0.05, 0.158, 0.03], ceramic).scale.set(1, 0.2, 0.9); // a fried egg on top
    sp(fair, 0.022, [-0.045, 0.168, 0.03], M('#f6b93b', {roughness: 0.3}));
    blob(fair, 0.045, [0.11, 0.098, -0.03], '#4f9a5c', 1);
    cy(fair, [0.02, 0.02, 0.08], [0.11, 0.038, 0.07], M('#f08a3c', {roughness: 0.5})).rotation.z = Math.PI / 2;
    const fairSign = group(fair, 0.02, 0.03, -0.13); fairSign.rotation.x = -0.18;
    rb(fairSign, [0.4, 0.15, 0.02], [0, 0, 0], M('#4a2b20'), null, 0.008);
    plane(fairSign, [0.37, 0.12], [0, 0.075, 0.012], new THREE.MeshBasicMaterial({map: label('FOOD FAIR', 512, 166, '#4a2b20', '#f6efe3', 68)}));
    hot(fair, 'hamburg');
    rb(g, [0.6, 0.04, 0.34], [1.0, 0.94, 0.7], wood('#c79a63'), null, 0.02);
    sp(g, 0.1, [1.0, 1.04, 0.7], M('#d99a4e', {roughness: 0.7})).scale.set(2.6, 0.8, 0.9);
    cy(g, [0.26, 0.16, 0.1], [1.0, 0.94, 0.1], M('#2f5d44', {roughness: 0.4}));
    [['#f3a53a', 0.09], ['#e2412f', 0.085], ['#b7dd5a', 0.075], ['#f3a53a', 0.08]].forEach(([c, r], k) => sp(g, r, [1.0 + Math.cos(k * 1.6) * 0.1, 1.1 + (k === 3 ? 0.08 : 0), 0.1 + Math.sin(k * 1.6) * 0.1], M(c, {roughness: 0.4})));
    for (const dx of [-0.75, 0.75]) {
      cy(g, [0.008, 0.008, 1.2], [dx, H - 1.2, 0.4], '#333333');
      const s = cy(g, [0.12, 0.32, 0.32], [dx, H - 1.52, 0.4], M('#143933', {metalness:.32,roughness:.32})); s.castShadow = false;
    }
    for(const x of [-.75,.75]) {
      cy(g,[.32,.318,.024],[x,1.653,.4],brass);
      sp(g,.179,[x,1.663,.4],strip).scale.y=.52;
    }
    // XIRCLE Scale by the fridge (→ /xircle/): glass top, a small readout, the logo
    const scale = group(g, 2.35, 0, 1.75); scale.rotation.y = -0.35;
    rb(scale, [0.42, 0.05, 0.42], [0, 0, 0], M('#1b2226', {roughness: 0.2, metalness: 0.3}), null, 0.04);
    rb(scale, [0.4, 0.012, 0.4], [0, 0.05, 0], M('#e9eff1', {roughness: 0.05, metalness: 0.1}), null, 0.02);
    plane(scale, [0.26, 0.1], [0, 0.064, 0.1], canvasMat(256, 100, c => { c.fillStyle = '#0d1418'; c.fillRect(0, 0, 256, 100); c.fillStyle = '#7fe0a8'; c.font = `700 44px ${FONT}`; centeredText(c, 'XIRCLE', 128, 62, 224); c.fillStyle = 'rgba(127,224,168,.6)'; c.fillRect(40, 78, 176, 4); }, 0.9), [-Math.PI / 2, 0, 0]);
    hot(scale, 'xircle');
    lampLight(g, 0, 1.9, 0.4, 7, 7);
    if (hd) {
      cy(g, [0.012, 0.012, 1.6], [-1.6, 1.45, BW + 0.1], brass).rotation.z = Math.PI / 2;
      for (let k = 0; k < 5; k++) { const x = -2.2 + k * 0.3; cy(g, [0.008, 0.008, 0.32], [x, 1.13, BW + 0.12], M('#bbbbbb', {metalness: 0.9, roughness: 0.2})); sp(g, 0.05, [x, 1.1, BW + 0.14], M('#bbbbbb', {metalness: 0.9, roughness: 0.2})).scale.set(1, 0.4, 1); }
      for (let k = 0; k < 6; k++) cy(g, [0.05, 0.05, 0.015], [-0.35 + k * 0.07, 0.96, 0.92], M(k % 2 ? '#e2412f' : '#9ccf7a', {roughness: 0.4})).rotation.z = Math.PI / 2.3;
      rb(g, [0.3, 0.45, 0.02], [0.7, 0.35, BW + 0.785], fabric('#e37c5b'), null, 0.01);
    }
  }

  /* ================= STAIR HALL (right of the kitchen): floating stairs up to the classroom ================= */
  {
    area = 'stairs';
    const cx = (STAIR.x0 + STAIR.x1) / 2, w = STAIR.x1 - STAIR.x0, g = group(root, 0, 0, 0);
    // not in out.areas: this group holds the hall's own floor and walls, and their edges show from the garden
    const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, D), floorMat.wood); hallFloor.position.set(cx, -0.06, 0); hallFloor.receiveShadow = true; g.add(hallFloor);
    const hallWall = M('#27504c', {map: tex.plaster, ...nm(tex.plasterN)});
    bx(g, [w, F2 + H, 0.24], [cx, 0, -D / 2 - 0.12], hallWall).castShadow = false; // back
    bx(g, [0.24, F2 + H, D], [STAIR.x1 - 0.12, 0, 0], white); // butt joints with front/back walls
    plane(g, [0.24, 0.24], [STAIR.x1 - 0.245, 0.3, 3.0], M('#ffffff'), [0, -Math.PI / 2, 0]); // light switch plate
    // landing at floor 2, in front of the classroom door
    bx(g, [w - 0.24, 0.3, 1.5], [cx - 0.12, F2 - 0.3, -D / 2 + 0.75], floorMat.wood);
    // 16 floating oak treads + the landing make 17 risers of 20 cm along the outer wall
    const SX0 = 9.85, SX1 = STAIR.x1 - 0.24, zTop = -D / 2 + 1.5, zBot = 2.95, n = 16, run = (zBot - zTop) / n, rise = F2 / 17;
    const oak = wood('#c08a55');
    for (let i = 0; i < n; i++) rb(g, [SX1 - SX0, 0.06, run + 0.02], [(SX0 + SX1) / 2, (i + 1) * rise - 0.06, zBot - (i + 0.5) * run], oak, null, 0.012);
    for(let i=0;i<n;i++) {
      const y=(i+1)*rise, z=zBot-i*run;
      bx(g,[1.052,.025,.036],[10.423,y-.088,z-.041],strip);
      if(i%3===0) bx(g,[.035,.78,.034],[SX0-.061,y+.018,z-.2],brass);
    }
    for(let i=0;i<11;i++) bx(g,[.076,6.44,.084],[9.79+i*.111,.08,-3.438],cedar);
    for(const [dx,len] of [[-.81,3.11],[.12,1.91]]) {
      cy(g,[.01,.01,len],[cx+dx,F2+H-len,-.37],bronze);
      sp(g,.18,[cx+dx,F2+H-len,-.37],strip);
    }
    const L = Math.hypot(zBot - zTop, F2), slope = Math.atan2(F2, zBot - zTop);
    const along = (m, y) => { m.rotation.x = slope; m.position.set(m.position.x, y, (zBot + zTop) / 2); return m; };
    along(bx(g, [0.06, 0.28, L], [SX0 - 0.03, 0, 0], M('#2b2f31', {metalness: 0.4, roughness: 0.4})), F2 / 2 - 0.1); // stringer
    along(bx(g, [0.02, 0.85, L - 0.3], [SX0 - 0.03, 0, 0], railGlass), F2 / 2 + 0.45); // glass balustrade
    const rail = along(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, L, 12), M('#8c6242', {roughness: 0.4})), F2 / 2 + 0.92);
    rail.rotation.x = slope + Math.PI / 2; rail.position.x = SX0 - 0.03; rail.castShadow = true; g.add(rail);
    // fairy lights along the handrail: warm dots that make the climb feel like an invitation
    const bulbMat = M('#fff1cf', {emissive: '#ffcf7a', emissiveIntensity: 1.6});
    for (let k = 1; k < 18; k++) { const f = k / 18; const b = sp(g, 0.022, [SX0 - 0.03, f * F2 + 0.85 + Math.sin(k * 1.7) * 0.04, zBot - f * (zBot - zTop)], bulbMat); b.castShadow = false; }
    bx(g, [SX0 - STAIR.x0, 0.9, 0.02], [(STAIR.x0 + SX0) / 2, F2, zTop], railGlass); // landing edge over the hall
    bx(g, [SX0 - STAIR.x0, 0.04, 0.05], [(STAIR.x0 + SX0) / 2, F2 + 0.9, zTop], frameMat);
    // gallery on the outer wall, climbing with the stairs
    [['/img/resume-life-boardgame.webp', 4 / 3], ['/ako/kitchen/art/chicken-egg-bowl-v1-mobile.webp', 4 / 3], ['/img/party-teem.webp', 1]].forEach(([url, a], k) => {
      const f = group(g, SX1 - 0.02, 1.55 + k * 1.05, 1.9 - k * 1.55); f.rotation.y = -Math.PI / 2;
      const fw = a >= 1 ? 0.62 : 0.5, fh = fw / a;
      rb(f, [fw + 0.08, fh + 0.08, 0.04], [0, 0, 0], M('#f3efe6'), null, 0.01);
      plane(f, [fw, fh], [0, (fh + 0.08) / 2, 0.025], photo(url, fw / fh));
    });
    // bottom of the stairs: shoe bench, plant, a round mirror; a pendant drops down the stairwell
    rb(g, [0.9, 0.42, 0.36], [STAIR.x0 + 0.62, 0, -1.2], wood('#8c6242'), [0, Math.PI / 2, 0], 0.03);
    for (let k = 0; k < 3; k++) rb(g, [0.12, 0.08, 0.26], [STAIR.x0 + 0.45 + (k % 2) * 0.16, 0.42, -1.5 + k * 0.28], ['#e37c5b', '#1d6b3d', '#f2c14e'][k], [0, 0.2 * k, 0], 0.03);
    plant(g, STAIR.x0 + 0.55, 0.4, 1.1);
    const mir = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 48), M('#dfe8ea', {metalness: 0.95, roughness: 0.06})); mir.rotation.x = Math.PI / 2; place(mir, g, cx - 0.5, 1.6, -D / 2 + 0.02);
    cy(g, [0.006, 0.006, 2.4], [cx - 0.3, F2 + H - 2.4, 0.2], '#333333');
    const pend = cy(g, [0.12, 0.26, 0.34], [cx - 0.3, F2 + H - 2.74, 0.2], M('#fff1cf', {emissive: '#ffd58a', emissiveIntensity: 1.1})); pend.castShadow = false;
    lampLight(g, cx - 0.3, F2 + H - 3.0, 0.4, 6, 9);
  }

  /* ================= CLASSROOM (floor 2, right): course announcement + four lesson computers ================= */
  {
    const g = room('classroom');
    const flagCols = ['#e37c5b', '#f2c14e', '#2e9e5b', '#4a8fd1'];
    for (let k = 0; k < 16; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 3), M(flagCols[k % 4], {side: THREE.DoubleSide, roughness: 0.8})); f.rotation.x = Math.PI; f.position.set(-3.7 + k * 0.49, 2.9 - Math.sin(k / 15 * Math.PI) * 0.25, BW + 0.25); g.add(f); }
    // the whiteboard opens the free classroom; each laptop opens one lesson, the fourth one is playing the Dungeon
    const wb = group(g, -1.1, 1.0, BW + 0.05);
    rb(wb, [3.4, 1.6, 0.06], [0, 0, 0], M('#9aa3a8', {metalness: 0.5, roughness: 0.35}), null, 0.02);
    plane(wb, [3.28, 1.48], [0, 0.8, 0.04], canvasMat(1024, 420, (c, w) => {
      c.fillStyle = '#fdfefe'; c.fillRect(0, 0, w, 420);
      c.fillStyle = '#1d6b3d'; c.font = `800 92px ${FONT}`; c.fillText('AI ใส่ซอส', 60, 130);
      c.fillStyle = '#4a8fd1'; c.font = `600 44px ${FONT}`; c.fillText('คุย → สร้าง → ใช้ Source → ต่อยอด', 60, 215);
      c.strokeStyle = '#e37c5b'; c.lineWidth = 6; c.beginPath(); c.moveTo(60, 250); c.bezierCurveTo(300, 300, 520, 230, 760, 270); c.stroke();
      c.fillStyle = '#44584b'; c.font = `500 36px ${FONT}`; c.fillText('บทเรียนฟรี · ไม่ต้องสมัคร', 60, 350);
    }));
    rb(wb, [3.2, 0.05, 0.14], [0, -0.03, 0.08], M('#9aa3a8'));
    hot(wb, 'classroom');
    const LESSONS = [
      {id: 'lesson-1', img: '/img/classroom-kitchen-20260812-1445/lv1-source.webp', tag: 'บท 1 · SOURCE', col: '#2e9e5b'},
      {id: 'lesson-4', img: '/img/classroom-kitchen-20260812-1445/lv4-split.webp', tag: 'บท 4 · SPLIT', col: '#4a8fd1'},
      {id: 'lesson-5', img: '/img/classroom-kitchen-20260812-1445/lv5-season.webp', tag: 'บท 5 · SEASON', col: '#e9b949'},
      {id: 'dungeon', img: artUrl('dungeon-screen'), tag: 'THE DUNGEON', col: '#6ee7a8', game: true},
    ];
    const keyboard = canvasMat(384,128,(c,w,h)=>{
      c.fillStyle='#202d30'; c.fillRect(0,0,w,h);
      c.fillStyle='#758285';
      for(let row=0;row<5;row++) for(let k=0;k<14;k++) {
        if(row===4 && k>3 && k<10) continue;
        c.fillRect(6+k*27,5+row*25,row===4&&k===3?184:21,18);
      }
    });
    [[-2.3, -0.8], [0.2, -0.8], [-2.3, 1.3], [0.2, 1.3]].forEach(([dx, dz], k) => {
      const L = LESSONS[k];
      rb(g, [1.35, 0.05, 0.72], [dx, 0.72, dz], wood('#e0c9a0'), null, 0.02);
      for (const [lx, lz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) cy(g, [0.022, 0.022, 0.72], [dx + lx, 0, dz + lz], M('#6b7075', {metalness: 0.6}));
      const lap = group(g, dx, 0.77, dz + 0.05);
      const shell = M(L.game ? '#1f2a24' : '#c9ced1', {metalness: 0.6, roughness: 0.3});
      rb(lap, [0.66, 0.022, 0.44], [0, 0, 0], shell, null, 0.012);
      plane(lap, [0.56, 0.2], [0, 0.024, -0.053], keyboard, [-Math.PI / 2, 0, 0]); // keyboard deck
      plane(lap,[.185,.103],[0,.024,.133],M('#879490'),[-Math.PI/2,0,0]);
      const lid = group(lap, 0, 0.022, -0.21); lid.rotation.x = -0.28;
      rb(lid, [0.66, 0.43, 0.02], [0, 0, 0], shell, null, 0.01);
      plane(lid, [0.6, L.game ? 0.375 : 0.3375], [0, 0.235, 0.012], photo(L.img, L.game ? 16 / 10 : 16 / 9, true, '#223'));
      plane(lid, [0.6, 0.05], [0, 0.035, 0.013], new THREE.MeshStandardMaterial({map: label(L.tag, 512, 44, L.col, '#10201a', 30), emissive: '#ffffff', emissiveIntensity: 0.25})).castShadow = false;
      if (L.game) { // gamepad and a green glow: someone is mid-run in the Dungeon
        const pad = group(g, dx + 0.48, 0.77, dz + 0.22); pad.rotation.y = -0.4;
        rb(pad, [0.2, 0.035, 0.11], [0, 0, 0], M('#2b2f31', {roughness: 0.4}), null, 0.03);
        for (const [bx_, c] of [[0.05, '#e2412f'], [0.075, '#6ee7a8']]) cy(pad, [0.011, 0.011, 0.012], [bx_, 0.035, -0.01], c);
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshBasicMaterial({color: '#6ee7a8', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending}));
        glow.rotation.x = -Math.PI / 2; glow.position.set(dx, 0.776, dz); g.add(glow); // screen light spilling on the desk (no extra lamp: cheaper in HD)
      }
      hot(lap, L.id);
      const cloth = fabric(['#468576','#59768e','#ce8845','#478a80'][k]);
      const z = dz+.65;
      rb(g,[.498,.058,.471],[dx,.397,z],walnut,null,.026);
      rb(g,[.487,.084,.446],[dx,.452,z],cloth,null,.04);
      for (const side of [-1,1]) {
        for(const end of [-1,1]) cy(g,[.026,.019,.433],[dx+side*.185,.004,z+end*.156],wood('#8f5c39')).rotation.z=side*.101;
        cy(g,[.016,.017,.365],[dx+side*.159,.432,z+.198],bronze);
      }
      backrest(g,dx,.8,z+.246,.575,.233,.352,cloth);
      rb(g,[.106,.028,.017],[dx,.79,z+.283],brass,null,.006);
    });
    // course announcement easel → /courses/
    const ad = group(g, 2.6, 0, -2.2); ad.rotation.y = -0.4;
    for (const dx of [-0.45, 0.45]) cy(ad, [0.03, 0.03, 2.0], [dx, 0, 0.1], wood('#8c6242')).rotation.x = -0.12;
    cy(ad, [0.03, 0.03, 1.9], [0, 0, -0.35], wood('#8c6242')).rotation.x = 0.25;
    const board = group(ad, 0, 1.0, 0.18); board.rotation.x = -0.12;
    rb(board, [1.1, 1.5, 0.04], [0, 0, 0], M('#ffffff'), null, 0.01);
    plane(board, [1.0, 1.4], [0, 0.75, 0.03], canvasMat(600, 840, c => {
      c.fillStyle = '#fbf6ec'; c.fillRect(0, 0, 600, 840);
      c.fillStyle = '#e37c5b'; c.fillRect(0, 0, 600, 110);
      c.fillStyle = '#ffffff'; c.font = `800 62px ${FONT}`; centeredText(c, 'ประกาศ!', 300, 78, 540);
      c.fillStyle = '#14281d'; c.font = `800 60px ${FONT}`; centeredText(c, 'คอร์สเรียน', 300, 560, 540); centeredText(c, 'กับครูทีม', 300, 630, 540);
      c.fillStyle = '#1d6b3d'; c.font = `600 34px ${FONT}`; centeredText(c, 'เริ่มจาก AI ใส่ซอส', 300, 690, 540);
      c.fillStyle = '#2e9e5b'; c.beginPath(); c.roundRect(150, 730, 300, 70, 35); c.fill(); c.fillStyle = '#fff'; c.font = `700 34px ${FONT}`; centeredText(c, 'ดูรอบเรียน →', 300, 776, 264);
    }));
    plane(board, [0.86, 0.574], [0, 0.96, 0.036], artMat('course-poster'));
    hot(ad, 'courses');
    rb(g, [1.4, 0.78, 0.62], [2.7, 0, 0.9], wood('#b98352'), null, 0.03);
    for(const x of [2.375,3.025]) {
      rb(g,[.622,.624,.041],[x,.086,1.231],wood('#795032'),null,.019);
      bx(g,[.194,.022,.032],[x,.598,1.267],brass);
    }
    cy(g,[.216,.242,.046],[3,.78,.9],bronze);
    cy(g,[.173,.17,.012],[3,.826,.9],strip);
    cy(g, [0.13, 0.08, 0.07], [2.4, 0.78, 0.85], M('#ffffff', {roughness: 0.2}));
    cy(g, [0.115, 0.115, 0.012], [2.4, 0.846, 0.85], M('#6b3a1f', {roughness: 0.15})); // coffee surface 8 mm above the rim: the two used to share a plane and flickered
    const orb = group(g, 3.0, 1.55, 0.9);
    orb.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshStandardMaterial({color: '#7fd1a4', wireframe: true, emissive: '#2e9e5b', emissiveIntensity: 1.2})));
    orb.add(new THREE.Mesh(geo('sph', [0.15]), new THREE.MeshStandardMaterial({color: '#e8fff1', emissive: '#7fe0a8', emissiveIntensity: 2})));
    out.tickers.push(t => { orb.rotation.y = t * 0.8; orb.rotation.x = t * 0.3; orb.position.y = 1.55 + Math.sin(t * 1.6) * 0.07; });
    plant(g, 3.35, 2.9, 0.9);
    lampLight(g, 0, 2.7, 0.6, 7, 9);
    if (hd) {
      clock(g, -3.3, 2.3, BW + 0.03);
      plane(g, [1.1, 0.7], [1.45, 1.6, BW + 0.02], canvasMat(320, 200, c => { c.fillStyle = '#d6ecf5'; c.fillRect(0, 0, 320, 200); c.fillStyle = '#7fbf8e'; [[60, 70, 50, 35], [150, 60, 40, 50], [230, 80, 55, 40], [120, 140, 35, 25]].forEach(([x, y, a, b]) => { c.beginPath(); c.ellipse(x, y, a, b, 0.3, 0, 7); c.fill(); }); c.fillStyle = '#1d6b3d'; c.font = `700 22px ${FONT}`; c.fillText('โลกใบนี้ของเรา', 14, 190); }));
      for (const [dx, dz] of [[-2.3, -0.8], [0.2, -0.8], [-2.3, 1.3], [0.2, 1.3]]) { cy(g, [0.04, 0.035, 0.1], [dx + 0.5, 0.77, dz - 0.2], M('#f2c14e')); for (let k = 0; k < 3; k++) cy(g, [0.006, 0.006, 0.16], [dx + 0.5 + (k - 1) * 0.015, 0.8, dz - 0.2], ['#e37c5b', '#4a8fd1', '#2e9e5b'][k]); }
    }
  }

  /* ================= PROJECT ROOM (floor 2, left): CAIO practice, Clover X and selected work ================= */
  {
    const g = room('office');
    // Wall exhibits reuse the existing wall volume. Their fronts clear the frames by >1 cm;
    // nothing new occupies the circulation area, adds a light or needs an animation ticker.
    const wallExhibit = (id, width, height, position, material, frame = '#173f34') => {
      const exhibit = group(g, ...position);
      rb(exhibit, [width + 0.12, height + 0.12, 0.065], [0, -(height + 0.12) / 2, -0.025], M(frame, {roughness: 0.38}), null, 0.018);
      plane(exhibit, [width, height], [0, 0, 0.021], material);
      hot(exhibit, id);
      return exhibit;
    };
    const companyMat = canvasMat(960, 576, (c, w, h) => {
      c.fillStyle = '#f3f0e6'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#173f34'; c.fillRect(36, 34, w - 72, 7);
      c.font = `600 29px ${FONT}`; c.fillText('COMPANY', 56, 103);
      c.font = `700 100px ${FONT}`; c.fillText('CLOVER X', 48, 245);
      c.fillStyle = '#668465'; c.font = `500 35px ${FONT}`; c.fillText('Connected possibilities.', 56, 323);
      const colours = ['#cf5c59', '#5e9666', '#649fb8', '#8e9790'];
      colours.forEach((col, i) => { c.fillStyle = col; c.fillRect(56 + i * 209, 389, 190, 9); });
      c.fillStyle = '#173f34'; c.font = `600 28px ${FONT}`; c.fillText('EXPLORE CLOVERX.CO.TH  ↗', 56, 493);
    });
    wallExhibit('company-cloverx', 1.72, 1.03, [3.0, 2.36, BW + 0.07], companyMat);
    const pressMat = canvasMat(1536, 256, (c, w, h) => {
      c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#204b3c'; c.fillRect(0, 0, 265, h);
      c.fillStyle = '#d2e59c'; c.font = `700 70px ${FONT}`; c.fillText('depa', 38, 113);
      c.fillStyle = '#e7ede0'; c.font = `500 22px ${FONT}`; c.fillText('IN THE NEWS', 38, 166);
      c.fillStyle = '#173f34'; c.font = `700 48px ${FONT}`; c.fillText('CLOVER X · SLUSH 2026', 305, 78);
      c.font = `600 33px ${FONT}`; c.fillText('1 OF 8 THAI TEAMS SELECTED', 307, 137);
      c.fillStyle = '#5d7462'; c.font = `500 27px ${FONT}`; c.fillText('HELSINKI · 18–19 NOV 2026 · UPCOMING', 307, 201);
    });
    // Event dates are future-facing, not a publication date or an award claim.
    wallExhibit('depa-news', 3.74, 0.625, [-0.26, 2.65, BW + 0.075], pressMat, '#b8a783');

    const caioMat = canvasMat(1024, 576, (c, w, h) => {
      const gr = c.createLinearGradient(0, h, w, 0); gr.addColorStop(0, '#0c241e'); gr.addColorStop(1, '#285846'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#bdd99335'; c.lineWidth = 2;
      for (const r of [90, 145, 205]) { c.beginPath(); c.arc(874, 278, r, 0, Math.PI * 2); c.stroke(); }
      c.fillStyle = '#bdd69f'; c.font = `600 33px ${FONT}`; c.fillText('NARIN · TEEM', 58, 88);
      c.fillStyle = '#f6f3e5'; c.font = `700 132px ${FONT}`; c.fillText('CAIO', 51, 271);
      c.fillStyle = '#d2e59c'; c.font = `600 51px ${FONT}`; c.fillText('CLOVER X', 58, 354);
      c.fillStyle = '#c1d1c1'; c.font = `500 27px ${FONT}`; c.fillText('PROFILE & SELECTED WORK  ↗', 58, 491);
    }, 0.35);
    // One continuous worktop against the back wall; the doorway at x=4 stays clear.
    rb(g, [6.4, 0.07, 0.8], [-0.25, 0.75, BW + 0.46], wood('#a8744a'), null, 0.02);
    for (const dx of [-3.3, 2.8]) rb(g, [0.08, 0.75, 0.7], [dx, 0, BW + 0.46], M('#2f3a35', {metalness: 0.4}), null, 0.01);
    rb(g, [0.62, 0.68, 0.66], [-0.25, 0, BW + 0.46], M('#ece7db'), null, 0.02);
    for (const y of [0.19, 0.4, 0.61]) rb(g, [0.18, 0.018, 0.025], [-0.25, y, BW + 0.8], M('#7d8b80'), null, 0.006);
    const screens = [
      {id: 'office-xircle', mat: artMat('screen-xircle', true, '#ffffff'), tag: 'XIRCLE · BRAND EXPERIENCE', col: '#d3e899', x: -2.4, ry: 0.08},
      {id: 'resume', mat: caioMat, tag: 'CAIO · CLOVER X', col: '#e37c5b', x: -0.25, ry: 0},
      {id: 'airova', mat: artMat('screen-airova', true, '#223'), tag: 'AIROVA · GEN VIDEO', col: '#c5f36b', x: 1.9, ry: -0.08},
    ];
    for (const s_ of screens) {
      const mon = group(g, s_.x, 0.82, s_.z ?? BW + 0.45); mon.rotation.y = s_.ry;
      rb(mon, [1.6, 0.96, 0.05], [0, 0.26, 0], M('#1b1f1d', {roughness: 0.4}), null, 0.02);
      plane(mon, [1.52, 0.855], [0, 0.74, 0.032], s_.mat);
      plane(mon, [0.8, 0.13], [0, 0.2, 0.034], new THREE.MeshStandardMaterial({map: label(s_.tag, 512, 84, s_.col, '#10201a', 48)})).castShadow = false;
      cy(mon, [0.03, 0.03, 0.24], [0, 0.02, 0], M('#1b1f1d')); rb(mon, [0.34, 0.02, 0.2], [0, 0, 0.02], M('#1b1f1d'), null, 0.005);
      hot(mon, s_.id);
    }
    for (const x of [-2.4, 1.9]) {
      rb(g, [0.72, 0.018, 0.22], [x, 0.822, BW + 0.72], M('#39433e'), null, 0.008);
      rb(g, [0.1, 0.025, 0.14], [x + 0.5, 0.822, BW + 0.72], M('#e9ecef'), null, 0.012);
    }
    // Keep the game prototype as a smaller desk exhibit; the shipped company work leads.
    // The left/centre gap leaves the original hidden clover beside Airova unobstructed.
    const questTablet = group(g, -1.28, 0.832, BW + 0.70); questTablet.rotation.y = -0.1;
    rb(questTablet, [0.62, 0.41, 0.045], [0, 0.12, 0], M('#25392f'), null, 0.016);
    plane(questTablet, [0.56, 0.315], [0, 0.325, 0.036], artMat('screen-xvisor', true, '#ffffff'));
    cy(questTablet, [0.025, 0.03, 0.102], [0, 0.018, 0], M('#4f6555'));
    rb(questTablet, [0.24, 0.018, 0.18], [0, 0, 0], M('#4f6555'), null, 0.005);
    hot(questTablet, 'xvisor');
    // A shallow planning console in the front-left corner; no table in the walkway.
    const nook = group(g, -2.85, 0, 2.45);
    rb(nook, [1.45, 0.05, 0.66], [0, 0.73, 0], wood('#c49a6c'), null, 0.025);
    bx(nook,[1.273,.174,.083],[0,.555,.221],wood('#835531'));
    for(let i=0;i<14;i++) bx(nook,[.057,.165,.032],[-.585+i*.09,.56,.272],walnut);
    for (const x of [-0.64, 0.64]) rb(nook, [0.045, 0.73, 0.54], [x, 0, 0], M('#45564a'), null, 0.01);
    // A stool tucked beneath the console keeps the corner usable without filling the room.
    cy(nook, [0.22, 0.22, 0.08], [0.28, 0.42, 0.16], fabric('#c9d7bd'));
    for (const x of [0.13, 0.43]) for (const z of [0.03, 0.29]) cy(nook, [0.022, 0.022, 0.42], [x, 0, z], wood('#8c6242'));
    const nb = group(nook, -0.12, 0.79, -0.08); nb.rotation.set(-0.9, -0.12, 0);
    rb(nb, [0.9, 0.62, 0.035], [0, 0, 0], M('#2e9e5b', {roughness: 0.6}), null, 0.012);
    rb(nb, [0.86, 0.58, 0.012], [0, 0.02, 0.03], M('#fbf6ec', {roughness: 0.8}), null, 0.004);
    plane(nb, [0.77, 0.56], [0, 0.31, 0.043], art.has('teambook-cover') ? artMat('teambook-cover') : canvasMat(440, 320, c => { c.fillStyle = '#fbf6ec'; c.fillRect(0, 0, 440, 320); c.fillStyle = 'rgba(29,107,61,.12)'; for (let y = 60; y < 320; y += 28) c.fillRect(20, y, 400, 2); c.fillStyle = '#1d6b3d'; c.font = `800 44px ${FONT}`; c.fillText('TeamBook', 24, 50); }));
    cy(nb, [0.012, 0.012, 0.58], [0, 0.02, 0.05], '#e9b949');
    hot(nb, 'teambook');
    // House model on a built-in sideboard at the left wall, leaving the centre open.
    const table = group(g, -3.22, 0, 0.3);
    rb(table, [1.2, 0.72, 1.8], [0, 0.06, 0], M('#dfd7c8'), null, 0.025);
    rb(table, [1.28, 0.055, 1.88], [0, 0.78, 0], wood('#b78c60'), null, 0.02);
    plane(table, [0.94, 0.12], [0, 0.57, 0.908], new THREE.MeshStandardMaterial({map: label('บ้านจริงของเรา · 3D', 512, 80, '#dfd7c8', '#294536', 36)}));
    const model = group(table, 0, 0.84, -0.12);
    const turn = group(model); out.tickers.push(t => { turn.rotation.y = t * 0.25; });
    cy(turn, [0.6, 0.62, 0.04], [0, 0, 0], M('#f3efe6', {roughness: 0.5}));
    cy(turn, [0.56, 0.56, 0.012], [0, 0.04, 0], M('#5fae6a', {roughness: 0.9})); // lawn
    const miniature = miniatureHouse(); miniature.position.y = 0.064; turn.add(miniature);
    for (const x of [-0.35, 0.13, 0.34]) blob(turn, 0.045, [x, 0.09, 0.36], '#4f9a5c', 1); // low front planting, clear of the wider reference footprint
    hot(model, 'house3d'); // the model itself, not the whole table: its tap area must not cover the TeamBook
    cy(g, [0.05, 0.045, 0.1], [-3.02, 0.82, BW + 0.67], M('#e9e3d5'));
    // Two working seats, tucked towards the desk; both fronts of the room remain walkable.
    for (const x of [-2.4, 1.9]) {
      const chair = group(g, x, 0, -1.95);
      chair.rotation.y=x<0 ? -.136 : .136;
      rb(chair,[.553,.113,.498],[0,.421,0],fabric('#223c37'),null,.055);
      backrest(chair,0,.827,.294,.638,.56,.438,fabric('#335148'));
      rb(chair,[.075,.467,.054],[0,.43,.325],bronze,[-.081,0,0],.022);
      rb(chair,[.333,.066,.047],[0,.81,.34],wood('#aa7045'),null,.02);
      for(const sign of [-1,1]) {
        cy(chair,[.018,.02,.186],[sign*.246,.481,.04],bronze);
        rb(chair,[.069,.045,.355],[sign*.246,.657,.01],walnut,null,.021);
      }
      cy(chair, [0.035, 0.035, 0.44], [0, 0, 0], M('#555555', {metalness: 0.7}));
      cy(chair, [0.07, 0.07, 0.065], [0, 0.02, 0], M('#333333')); // hub joins the separated spokes
      for (let k = 0; k < 5; k++) rb(chair, [0.22, 0.035, 0.045], [Math.cos(k * 1.256) * 0.17, 0.04, Math.sin(k * 1.256) * 0.17], M('#333333'), [0, -k * 1.256, 0], 0.01);
    }
    rb(g, [1.45, 0.55, 0.04], [-0.25, 2.32, BW + 0.03], M('#ffffff', {map: tex.cork, ...nm(tex.corkN)}), null, 0.01);
    for (let k = 0; k < 3; k++) plane(g, [0.28, 0.24], [-0.69 + k * 0.44, 2.59, BW + 0.06], M(['#fff2ba', '#cbdcc5', '#edcdb9'][k]).clone(), [0, 0, (k - 1) * 0.03]);
    // Compact tower under the desk, instead of the tall rack on the floor.
    rb(g, [0.26, 0.5, 0.48], [-2.95, 0.03, BW + 0.48], M('#23282a', {roughness: 0.4}), null, 0.02);
    bx(g, [0.018, 0.018, 0.01], [-2.95, 0.41, BW + 0.725], M('#7fe0a8', {emissive: '#7fe0a8', emissiveIntensity: 0.6}));
    plant(g, -3.5, -1.3, 0.65, '#2f5d44');
    lampLight(g, -0.8, 2.4, -1.5, 7, 8);
    if (hd) {
      for (const x of [-2.4, 1.9]) for (let r = 0; r < 3; r++) for (let k = 0; k < 10; k++) bx(g, [0.052, 0.008, 0.038], [x - 0.3 + k * 0.066, 0.841, BW + 0.65 + r * 0.06], M('#8f9991', {roughness: 0.5}));
    }
  }

  /* ---------- hero clover (→ /meet/) ---------- */
  const heroMat = out.heroMat = new THREE.MeshPhysicalMaterial({color: '#079356', roughness: 0.16, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, emissive: '#00361a', emissiveIntensity: 0.35, sheen: 0.5, sheenColor: new THREE.Color('#b8ffd1')});
  const hc = out.heroClover = clover(heroMat); hc.scale.setScalar(2.1); hc.position.set(...HERO_CLOVER.wide); root.add(hc);
  hot(hc, 'meet');
  const halo = out.halo = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.72, 64), new THREE.MeshBasicMaterial({color: '#fff3b0', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false}));
  halo.position.copy(hc.position); root.add(halo);
  const cl = out.cloverLight = new THREE.PointLight('#9dffc3', 0, 14, 1.5); cl.position.set(HERO_CLOVER.wide[0], HERO_CLOVER.wide[1], 2.5); root.add(cl);

  /* ---------- hidden clovers (room-local spots → world) ---------- */
  const SPOTS = {living: [2.95, 1.32, BW + 0.3], kitchen: [1.8, 1.12, BW + 0.4], classroom: [0.95, 2.72, BW + 0.25], office: [0.8, 1.03, BW + 0.72]};
  for (const id of CLOVER_ROOMS) {
    const [cx, fy] = ROOMS[id], at = new THREE.Vector3(SPOTS[id][0] + cx, SPOTS[id][1] + fy, SPOTS[id][2]);
    const m = new THREE.MeshStandardMaterial({color: '#39b86b', roughness: 0.3, emissive: '#1d8a48', emissiveIntensity: 0.5});
    const c = clover(m); c.scale.setScalar(0.17); c.position.copy(at);
    c.add(new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 8), new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false}))); // finger-sized hit area
    c.traverse(o => { o.userData.collect = id; });
    c.userData = {id, collect: id, base: at.clone(), hint: 0, gone: 0};
    c.visible = !found.has(id); out.collectibles.set(id, c);
    const holder = group(root); holder.add(c); out.areas.get(id).push(holder); // the clover's own `visible` means "not collected yet"
  }

  /* ---------- hint beacons above every interactive object ---------- */
  const badge = seen => tex.canvasTex(128, 128, c => {
    c.shadowColor='rgba(20,37,28,.52)'; c.shadowBlur=14; c.shadowOffsetY=5;
    c.fillStyle='#fffdf6'; c.beginPath(); c.arc(64,64,41,0,Math.PI*2); c.fill();
    c.shadowBlur=0; c.shadowOffsetY=0;
    c.fillStyle=seen?'#839698':'#ce8e23'; c.beginPath(); c.arc(64,64,31,0,Math.PI*2); c.fill();
    c.strokeStyle='#fff'; c.lineWidth=8; c.lineCap='round'; c.lineJoin='round';
    c.beginPath();
    if(seen) { c.moveTo(48,64); c.lineTo(60,76); c.lineTo(81,52); }
    else { c.moveTo(48,64); c.lineTo(80,64); c.moveTo(64,48); c.lineTo(64,80); }
    c.stroke();
  });
  const goldBadge = badge(false), silverBadge = badge(true);
  const box3 = new THREE.Box3(), v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const hitMat = new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false});
  for (const h of out.hotspots) {
    h.invParent = h.root.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); // "toward the camera" in the parent's frame
    if (h.id === 'meet') continue;
    box3.setFromObject(h.root); box3.getCenter(v);
    // invisible, slightly larger tap area: flat things (a notebook, a map, cards) are tiny on a phone
    const size = box3.getSize(new THREE.Vector3()), hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(size.x, 0.2) + 0.12, Math.max(size.y, 0.14) + 0.12, Math.max(size.z, 0.2) + 0.12), hitMat);
    hit.position.copy(h.root.worldToLocal(v.clone())); hit.quaternion.copy(h.root.getWorldQuaternion(new THREE.Quaternion()).invert());
    hit.scale.divide(h.root.getWorldScale(new THREE.Vector3())); hit.userData.item = h.id; h.root.add(hit);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: goldBadge, toneMapped:false, transparent: true, depthWrite: false, depthTest: false, opacity: 0}));
    s.position.set(v.x, box3.max.y + 0.28, v.z); s.scale.setScalar(0.28); s.renderOrder = 10; s.userData.item = h.id;
    root.add(s); h.beacon = s;
    h.setOpened = seen => {
      h.opened = seen;
      s.material.map = seen ? silverBadge : goldBadge;
    };
    h.setOpened(opened.has(h.id));
  }
  for (const {root} of out.hotspots) root.userData.dynamic = true;
  out.batchedMeshes = batchStaticSiblings(root);
  // Static leaf meshes still inherit the moving door, roof and object transforms.
  root.traverse(o => {
    if (!o.isMesh || o.userData.dynamic || o.userData.collect || o === out.halo || o.userData.phase != null) return;
    if (!o.children.length) {
      o.updateMatrix(); o.matrixAutoUpdate = false;
    }
  });
  return out;
}
