import * as THREE from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

// One articulated figure for the room and the flying host. Units are metres.
// Reference poses: /xvisor/learn/voice/lucky-{1,2,3}.webp.
export function makeLucky(home, mobile) {
  const bot = new THREE.Group();
  home.add(bot);
  const segments = mobile ? 20 : 28;
  const helmet = new THREE.SphereGeometry(1, segments, 16);
  const ball = new THREE.SphereGeometry(1, mobile ? 12 : 16, 10);
  const shell = new THREE.MeshPhysicalMaterial({
    color: '#edf2ff', roughness: .24, clearcoat: .92, clearcoatRoughness: .14,
    emissive: '#bac8df', emissiveIntensity: .22,
  });
  const black = new THREE.MeshStandardMaterial({color: '#061221', roughness: .14, metalness: .46});
  const light = color => new THREE.MeshBasicMaterial({color, toneMapped: false});
  const mint = light('#24ffe7'), green = light('#13cc37'), shine = light('#ffffff');
  function part(parent, shape, material, x,y,z, sx=1,sy=1,sz=1) {
    const m = new THREE.Mesh(shape, material);
    m.position.set(x,y,z); m.scale.set(sx,sy,sz);
    m.userData.dynamic = true;
    parent.add(m);
    return m;
  }
  function joint(parent,x,y,z) {
    const pivot = new THREE.Group();
    pivot.position.set(x,y,z); parent.add(pivot); return pivot;
  }
  // A soft rectangular faceplate, inset into a pearly helmet.
  const head = joint(bot,0,.53,0);
  const visor = new RoundedBoxGeometry(.596,.39,.225,3,.11);
  part(head,helmet,shell,0,.23,0,.387,.316,.32);
  part(head,visor,black,0,.219,.207);
  const eye = new THREE.CapsuleGeometry(.032,.078,4,10);
  const eyes = [-1,1].map(s => part(head,eye,mint,s*.146,.236,.321));
  part(head,new THREE.TorusGeometry(.046,.009,6,16,Math.PI),mint,0,.191,.323,1,.68,1).rotation.z = Math.PI;
  part(head,ball,shine,.187,.365,.315,.036,.009,.01).rotation.z = -.27;
  const stalk = joint(head,0,.526,0);
  part(stalk,new THREE.CylinderGeometry(.011,.015,.128,12),shell,0,.064,0);
  const lamp = part(stalk,ball,mint,0,.14,0,.052,.052,.052);
  part(stalk,ball,shine,.012,.159,.044,.013,.013,.009);
  part(bot,helmet,shell,0,.294,0,.245,.243,.218);
  part(bot,ball,black,0,.485,0,.196,.064,.185);
  part(bot,ball,green,0,.49,.004,.198,.028,.186);
  const heart = new THREE.Shape();
  heart.moveTo(0,0);
  heart.bezierCurveTo(-.017,.028,-.091,.095,-.039,.12);
  heart.bezierCurveTo(-.02,.13,-.006,.118,0,.11);
  heart.bezierCurveTo(.006,.118,.02,.13,.039,.12);
  heart.bezierCurveTo(.091,.095,.017,.028,0,0);
  const leaf = new THREE.ShapeGeometry(heart,6);
  for(let i=0;i<4;i++) part(bot,leaf,green,0,.30,.22).rotation.z = (i+.5)*Math.PI/2;
  const arms = [], feet = [];
  for (const s of [-1,1]) {
    part(head,ball,shell,s*.358,.23,0,.07,.147,.147);
    part(head,ball,mint,s*.407,.23,.036,.026,.096,.094);
    const arm = joint(bot,s*.229,.39,0);
    part(arm,ball,black,0,0,0,.069,.068,.07);
    part(arm,ball,shell,0,-.13,.012,.09,.154,.098);
    arms.push(arm);
    feet.push(part(bot,ball,shell,s*.13,.045,.024,.121,.143,.149));
  }
  // The guide moves to camera space when flying. Keep the room's hit target at home.
  const flight = new THREE.Group();
  const destination = new THREE.Vector3();
  flight.matrixAutoUpdate = false;
  let airborne = false, cheer = -10, start = -10, lastT = 0;
  function pose(t, still, x=0, y=0) {
    lastT = t;
    const wave = still ? 0 : Math.max(0,1-(t-cheer)/1.45);
    const bob = still ? 0 : Math.sin(2.35*t);
    const lift = Math.sin(Math.PI*wave);
    bot.position.y = .21 + .043*bob + .14*lift;
    bot.rotation.z = -.09 + .05*bob - .15*lift;
    head.rotation.set(.03 + y*.15, x*.31, -.12 + .055*bob + .18*lift);
    arms[0].rotation.z = -2.36 + (still ? 0 : .2*Math.sin(t*4) + wave*.63*Math.sin(t*15));
    arms[1].rotation.z = .77 + .12*bob + 1.56*lift;
    feet[0].rotation.z = -.34 - .12*bob; feet[1].rotation.z = .3 + .12*bob;
    feet[0].position.z = .045 + .065*lift;
    stalk.rotation.z = -.13 - .12*bob;
    lamp.scale.setScalar(.052 + .006*bob + .019*lift);
    for (const eye of eyes) eye.scale.y = !still && t%4.1>3.95 ? .1 : 1;
  }
  pose(0,true);
  function fly(camera, box, width, height, t, dt, still, pointer) {
    if (Boolean(box) !== airborne) {
      airborne = Boolean(box);
      if (airborne) {
        camera.add(flight); flight.add(bot); start = t;
      } else {
        home.add(bot); flight.removeFromParent();
      }
    }
    if (!box) { pose(t,still); return; }
    // Convert CSS pixels to a point 1.6 m ahead of the lens, including any view offset.
    destination.set(box.x/width*2-1,1-box.y/height*2,0).applyMatrix4(camera.projectionMatrixInverse);
    destination.multiplyScalar(-1.6/destination.z);
    const k = still || t === start ? 1 : 1-Math.exp(-dt*8);
    const entrance = still ? 0 : Math.max(0,1-(t-start)/1.35);
    destination.y += entrance*entrance*.38;
    if (!still && box.travelling) {
      destination.x += .18*(1+Math.sin(t*3.6));
      destination.y += .14 + .08*Math.cos(t*3.6);
    }
    flight.position.lerp(destination,k);
    const scale = 3.2 * Math.min(box.height,box.width*1.5) / (height * camera.projectionMatrix.elements[5] * 1.56);
    flight.scale.setScalar(THREE.MathUtils.lerp(flight.scale.x,scale,k));
    // Off-axis projection keeps Lucky round even in the corners of a wide phone lens.
    const pos = flight.position, s = flight.scale.x;
    flight.matrix.set(s,0,s*pos.x/pos.z,pos.x, 0,s,s*pos.y/pos.z,pos.y, 0,0,s,pos.z, 0,0,0,1);
    flight.matrixWorldNeedsUpdate = true;
    // Offset the pivot back from the chest so the figure stays centred on its touch target.
    const x = still ? 0 : THREE.MathUtils.clamp(pointer.x-(box.x/width*2-1),-1,1);
    const y = still ? 0 : THREE.MathUtils.clamp(pointer.y-(box.y/height*2-1),-1,1);
    pose(t,still,x,y);
    bot.position.y -= .82;
  }
  return {fly, greet: () => {cheer=lastT;}, get airborne() {return airborne;}};
}
