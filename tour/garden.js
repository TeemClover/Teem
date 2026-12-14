import * as THREE from './vendor/three.module.min.js';

// Colour and occlusion are baked into a shared crown. One draw per kind of
// planting, including on devices where the sun has no shadow map.
function crown(geo) {
  const positions = geo.attributes.position, colors = [];
  for (let i = 0; i < positions.count; i++) {
    const t = .62 + .38 * positions.getY(i);
    colors.push(.14 + .86 * t, t, .24 + .56 * t);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function nursery(parent) {
  const batches = [];
  const transform = new THREE.Object3D();
  function instances(name, geo, material, cast = false) {
    const rows = [];
    batches.push(() => {
      if (!rows.length) return;
      const mesh = new THREE.InstancedMesh(geo, material, rows.length);
      mesh.name = name;
      mesh.userData.scenery = true;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      rows.forEach(([matrix, tint], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint);
      });
      parent.add(mesh);
    });
    return (x,y,z,w,h,d,tint,rx=0,ry=0,rz=0) => {
      transform.position.set(x,y,z);
      transform.rotation.set(rx,ry,rz);
      transform.scale.set(w,h,d);
      transform.updateMatrix();
      rows.push([transform.matrix.clone(), new THREE.Color(tint)]);
    };
  }
  return {instances, finish: () => batches.forEach(build => build())};
}

export function plantGarden(parent, {M, tex, shade, mobile, webDesk}) {
  let seed = 236;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tau = 2 * Math.PI;
  const {instances, finish} = nursery(parent);
  const foliage = M('#ffffff', {vertexColors:true, roughness:.91});
  const bush = instances('topiary', crown(new THREE.SphereGeometry(1,9,6)), foliage, true);
  const bud = instances('petals', crown(new THREE.OctahedronGeometry(1)), foliage);
  const petal = [];
  for(let i=0;i<5;i++) {
    const a=i*tau/5;
    petal.push(0,0,0, Math.cos(a+.58),.58,Math.sin(a+.58), 1.1*Math.cos(a),.84,1.1*Math.sin(a),
      0,0,0, 1.1*Math.cos(a),.84,1.1*Math.sin(a), Math.cos(a-.58),.58,Math.sin(a-.58));
  }
  const daisy = new THREE.BufferGeometry();
  daisy.setAttribute('position', new THREE.Float32BufferAttribute(petal,3));
  daisy.computeVertexNormals();
  const bloom = instances('flowers',daisy,M('#ffffff',{side:THREE.DoubleSide}));
  // Two folded triangles for a leaf. Keep the pointed tips close to the crown.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([
    0,-1,0, 0,.1,-1, .41,1,0, 0,.1,1
  ],3));
  blade.setIndex([0,1,2,0,2,3]);
  blade.computeVertexNormals();
  const leaf = instances('leaves', blade, M('#ffffff',{side:THREE.DoubleSide}));
  const post = instances('branches', new THREE.CylinderGeometry(.62,1,1,7), M('#ffffff'), true);
  const stone = instances('river-stones', new THREE.IcosahedronGeometry(1,0), M('#ffffff'));
  const path = instances('limestone', new THREE.BoxGeometry(), M('#ffffff',{map:tex.plaster}));
  const disk = instances('terraces', new THREE.CylinderGeometry(1,1,1,48), M('#ffffff'));
  const shadow = instances('root-shadows', new THREE.PlaneGeometry(), shade);
  const contact = (x,z,w,d) => shadow(x,-.053,z,w,d,1,'#ffffff',-Math.PI/2);
  const lamp = M('#fff0c2', {emissive:'#ffc475',emissiveIntensity:1.6});
  const pathLight = new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    map:tex.canvasTex(64,64,c=>{
      const g=c.createRadialGradient(32,32,0,32,32,32);
      g.addColorStop(0,'rgba(255,208,97,.84)'); g.addColorStop(.44,'rgba(255,164,46,.24)');
      g.addColorStop(1,'rgba(255,153,36,0)'); c.fillStyle=g; c.fillRect(0,0,64,64);
    })
  });
  const halo = instances('garden-light',new THREE.PlaneGeometry(),pathLight);
  const globe = instances('lanterns', new THREE.SphereGeometry(1,10,7), lamp);
  const greens = ['#37765b','#589247','#82ad50','#317554','#93b85d','#458d6f'];
  const petals = ['#ffd9bf','#ef82a1','#fff4d6','#b9a7fa','#ffaf54'];
  const choose = list => list[Math.floor(random()*list.length)];
  const grove = (x,z,s,blossom) => {
    const base = blossom ? ['#e58b83','#fab5ad','#f39d99','#ffdfc1'] : greens;
    const bark = '#67462e';
    contact(x+.6*s,z-.4*s,7*s,5*s);
    post(x,1.53*s,z,.21*s,3.22*s,.23*s,bark,0,0,.07);
    const tint = choose(base);
    for (let i=0;i<7;i++) {
      const a = i*2.4, r = (i ? .92+random()*.73 : 0)*s;
      const px = x+Math.cos(a)*r, pz = z+Math.sin(a)*r;
      const y = (i ? 3.35+random()*1.15 : 4.99)*s;
      const h = y-1.88*s;
      post((px+x)/2, y-h/2, (pz+z)/2, .105*s, Math.hypot(r,h), .105*s, bark, 0,-a,-Math.atan2(r,h));
      const col = i%2 ? choose(base) : tint;
      bush(px,y,pz,1.38*s,1.16*s,1.25*s,col,0,a,.12);
      for (let k=0;k<(mobile?3:6);k++) {
        const b = k*2.4, size = (.42+random()*.36)*s;
        bush(px+Math.cos(b)*s,y+(.58-random()*.84)*s,pz+Math.sin(b)*s,size,.93*size,size,k%3?col:choose(base),.13*i,b,.17*k);
        if (blossom) {
          const distance = s+size*.87;
          bud(px+Math.cos(b)*distance,y+.21*s,pz+Math.sin(b)*distance,.14*s,.14*s,.14*s,'#fff1da');
        }
      }
    }
  };
  for (const [x,z,s,pink] of [
    [-15.4,4,1.55,true],[-17,-3,1.7],[-12.7,-5,1.15],[-11.4,10.4,1.04],
    [14.7,2.7,1.29,true],[16,-4,1.54],[14.8,10,1.05],[-3,-11,1.29],[8,-12,1.36]
  ]) grove(x,z,s,pink);
  // Staggered tree line all the way around the back garden.
  for (let i=0;i<76;i++) {
    const a = (i+.25)*Math.PI/76, r = 23+random()*17, h = 2+random()*5;
    bush(Math.cos(a)*r,h*.23,4-Math.sin(a)*r,3.6,h,3.1,choose(greens));
  }
  const bed = (x,z,size,flowers=true) => {
    const s = size * (.68+random()*.52);
    contact(x,z,s*3.6,s*2.8);
    bush(x,.23*s,z,s,s*.73,s*.86,choose(greens),.15,z,.1);
    // Fresh leaves and low rosettes soften the outline of each bed.
    for(let i=0;i<(mobile?6:11);i++) {
      const a=i*2.4, r=.84*s;
      leaf(x+r*Math.cos(a),s*.37,z+r*Math.sin(a),.175*s,.4*s,.155*s,greens[i%6],0,-a,-.59);
    }
    if (!flowers) return;
    const c = choose(petals);
    for (let i=0;i<(mobile?5:9);i++) {
      const a = i*2.4, r = (.22+random()*.58)*s, b = (.078+random()*.085)*s;
      const y = (.23+.73*Math.sqrt(1-(r/s)**2))*s;
      bloom(x+Math.cos(a)*r,y,z+Math.sin(a)*r,b,b*.84,b,i%4?c:'#fff6cd',.68,a,.13);
    }
  };
  for (const side of [-1,1]) {
    for (let i=0;i<28;i++) bed(side*(13.4+random()*3),i*.77-6,1.16,i%3===0);
    for (let i=0;i<14;i++) bed(-5.5+side*(1.88+random()*.55)+Math.max(i-4,0)*.45,5.6+i*.99,.38+random()*.52);
  }
  for (let i=0;i<31;i++) bed(-4+i*.52,4.27+random()*.36,.43+random()*.31);
  for (let i=0;i<26;i++) bed(9.5+random()*3.2,5+random()*8,.48+random()*.94);
  for (let i=0;i<26;i++) bed(1.8+random()*10,12.8+random()*4.9,.5+random()*.79);
  for (let i=0;i<13;i++) bed(-10+random()*3,11+random()*5,.75+random()*.66);
  // A broad limestone walk curves past the water, with low opal bollards.
  for (let i=0;i<21;i++) {
    const z = 4.95+i*.78, x = -5.5+Math.max(0,i-5)*.34;
    const yaw = i<5?0:i===5?.2:.41;
    path(x,-.048-i*.0007,z,2.26,.13,i<5?.685:.74,i%3?'#eddbb5':'#decbaa',0,yaw);
    if (i%4===1) for (const side of [-1,1]) {
      const px=x+side*1.37, pz=z-side*Math.sin(yaw)*1.37;
      path(px,.35,pz,.135,.76,.135,'#31423a');
      globe(px,.78,pz,.155,.16,.155,'#ffffff');
      halo(px,.78,pz+.078,1.24,1.24,1,'#fff7bc');
      halo(px,.029,pz,2.34,2.34,1,'#ffda85',-Math.PI/2);
      contact(px,pz,.88,.77);
    }
  }
  // A shallow pool. The liner, pads, ripples and stones have separate depths
  // so that the view stays stable at the low angle from the front door.
  const water = tex.canvasTex(512,256,(c,w,h)=>{
    const g=c.createRadialGradient(250,110,5,256,120,255);
    g.addColorStop(0,'#80d7cd'); g.addColorStop(.7,'#3faaa5'); g.addColorStop(1,'#17595e');
    c.fillStyle=g; c.fillRect(0,0,w,h);
    for (let i=0;i<200;i++) {
      c.fillStyle='rgba(255,255,221,.26)';
      c.fillRect(random()*w,random()*h,3+random()*21,1.5);
    }
  });
  const pool = instances('lily-pond',new THREE.CircleGeometry(1,64),M('#ffffff',{map:water,roughness:.21,metalness:.21}));
  const pad = instances('lily-pads',new THREE.CircleGeometry(1,12,0,5.83),M('#ffffff'));
  const ring = instances('ripples',new THREE.RingGeometry(.965,1,36,0,5.15),M('#b2efe4'));
  disk(.66,-.05,9,3.78,.14,2.82,'#c9c29a');
  pool(.66,.03,9,3.6,2.64,1,'#ffffff',-Math.PI/2);
  for (let i=0;i<54;i++) {
    const a = tau*i/54, s = .18+random()*.29;
    const x = .66+3.68*Math.cos(a), z = 9+2.7*Math.sin(a);
    stone(x,.06,z,s*1.26,s*.68,s,choose(['#777c72','#c3bca4','#969887']),0,a);
    if (i%3===0) bed(x+.44*Math.cos(a),z+.48*Math.sin(a),.38+random()*.49);
  }
  for (const [x,z] of [[-1.45,9],[.2,10.46],[2.07,7.85],[2.99,9.34]]) {
    ring(x,.052,z,.68,.68,1,'#ffffff',-Math.PI/2,0,x);
    for (let i=0;i<4;i++) pad(x+.43*Math.cos(i*2),.045+i*.005,z+.43*Math.sin(i*2),.25,.23,1,'#68943d',-Math.PI/2,0,i*2);
    for (let i=0;i<7;i++) bud(x+.12*Math.cos(i),.14,z+.12*Math.sin(i),.125,.18,.09,'#ff9fae',0,-i,-.86);
    bud(x,.23,z,.083,.09,.083,'#ffe980');
  }
  if (webDesk) {
    disk(6.4,-.057,9.8,2.65,.096,2.13,'#ad8a65');
    disk(6.4,-.018,9.8,2.54,.034,2.02,'#dbbb8c');
    shadow(6.24,.003,9.8,5,2.5,1,'#ffffff',-Math.PI/2);
    for (let i=0;i<6;i++) bed(5.2+i*.67,7.78,.54);
  }
  finish();
  return pathLight;
}
