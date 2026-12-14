import * as THREE from './vendor/three.module.min.js';
import {makeFoliage} from './foliage.js';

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
  const plants = makeFoliage(tex,mobile);
  const [canopy,blossoms,shrub,grass] = ['canopy','blossoms','shrub','grass'].map((name,i)=>
    instances(name,plants.tiles[i],plants.material));
  const bud = instances('petals', crown(new THREE.OctahedronGeometry(1)), foliage);
  // A folded fan per petal with a honey-coloured centre. Vertex tint keeps
  // the whole border in one draw, including the flowers along the path.
  const petal=[], colours=[];
  for(let i=0;i<5;i++) {
    const a=i*tau/5;
    const point=(offset,rise,r)=>[r*Math.cos(a+offset),rise,r*Math.sin(a+offset)];
    const centre=[0,.14,0], tip=point(0,.69,1.18);
    for(const side of [-1,1]) {
      const edge=point(side*.49,.46,.84);
      petal.push(...centre,...tip,...edge);
      colours.push(1,.46,.04, 1,1,1, .94,.91,.91);
    }
  }
  const daisy = new THREE.BufferGeometry();
  daisy.setAttribute('position', new THREE.Float32BufferAttribute(petal,3));
  daisy.setAttribute('color', new THREE.Float32BufferAttribute(colours,3));
  daisy.computeVertexNormals();
  const bloom = instances('flowers',daisy,M('#ffffff',{side:THREE.DoubleSide,vertexColors:true}));
  const post = instances('branches', new THREE.CylinderGeometry(.49,1,1,6,1,true), M('#ffffff'), true);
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
  const greens = ['#91d7ca','#cfe69e','#fff2b5','#8bbdb4','#f6ecb9','#b0d7ce'];
  const petals = ['#ffd9bf','#ef82a1','#fff4d6','#b9a7fa','#ffaf54'];
  const choose = list => list[Math.floor(random()*list.length)];
  // All branches taper towards their tips. Place sprays in world space at
  // the tips, so the open spaces remain visible as you walk up to the door.
  function branch(from,to,radius) {
    const [x,y,z]=from, dx=to[0]-x, dy=to[1]-y, dz=to[2]-z;
    post(x+dx/2,y+dy/2,z+dz/2,radius,Math.hypot(dx,dy,dz),radius,'#654031',
      0,-Math.atan2(dz,dx),-Math.atan2(Math.hypot(dx,dz),dy));
  }
  for (const [x,z,s,pink] of [
    [-15.4,4,1.55,true],[-17,-3,1.67],[-12.7,-5,1.15],[-11.4,10.4,1.04],
    [14.7,2.7,1.37,true],[16,-4,1.54],[14.8,10,1.11],[-3,-11,1.29],[8,-12,1.36]
  ]) {
    const point=(a,y,b)=>[x+a*s,y*s,z+b*s];
    const fork=point(-.18,1.84,.07);
    const centre=point(.16,3.38,-.18);
    branch(point(0,-.1,0),fork,.221*s);
    branch(fork,centre,.156*s);
    contact(x+.6*s,z-.4*s,7*s,5*s);
    const near = z>0;
    for (let i=0;i<9;i++) {
      const theta = 2.4*i+z, r=1.67-i*.147;
      const mid = point(r*.7*Math.cos(theta),2.55+i*.27,r*.7*Math.sin(theta));
      const tip = point(r*Math.cos(theta),3.07+i*.252+random()*.34,r*Math.sin(theta));
      branch(i<4?fork:centre,mid,.084*s);
      branch(mid,tip,.053*s);
      const [px,py,pz]=tip;
      const spray = pink && i!==2 ? blossoms : canopy;
      const tint = pink ? '#ffece9' : choose(greens);
      spray(px,py,pz,2.96*s,2.3*s,1.5*s,tint,-.19,.18+.62*Math.cos(theta),.28*Math.sin(i));
      const count = near ? (mobile?4:7) : 2;
      for(let j=0;j<count;j++) {
        const a=j*2.4+i, dy=(random()-.43)*s, scale=(1.14+random()*.89)*s;
        const tx=px+Math.cos(a)*s, tz=pz+Math.sin(a)*s;
        const color = pink ? (dy>0?'#fff6df':'#ecacc4') : (dy>0?'#fffaca':choose(greens));
        spray(tx,py+dy,tz,scale,scale*.91,scale*.64,color,-.3+random()*.6,.2+.94*Math.sin(a),Math.sin(a)*.66);
        if (near && j%3===0) branch(tip,[tx,py+dy,tz],.03*s);
      }
    }
  }
  // Hazy forest behind the house. A pair of cheap overlapping sprays per
  // tree replaces the solid row of spheres on the horizon.
  for (let i=0;i<57;i++) {
    const a = (i+.25)*Math.PI/57, r = 23+random()*17, h = 2.8+random()*5;
    const x=Math.cos(a)*r,z=4-Math.sin(a)*r;
    canopy(x,h*.36,z,10,h*1.76,2,'#8ebaa8',0,a-1.57,.25*Math.sin(a*14));
    canopy(x+1,h*.63,z-.4,6,h,2,'#cae6d1',0,a-1.87,-.39);
  }
  function bed(x,z,size,flowers=true) {
    const s=size*(.73+random()*.48), near=z>4 && Math.abs(x)<13;
    contact(x,z,s*3.8,s*2.91);
    const tint = choose(greens);
    shrub(x,.54*s,z,2.22*s,1.33*s,s,tint,-.37,.19,.15*Math.cos(z));
    const count = near ? (mobile ? 4 : 7) : 3;
    for(let i=0;i<count;i++) {
      const a=i*2.4+x, r=.54*s;
      const h=(.73+random()*.51)*s;
      shrub(x+r*Math.cos(a),h*.396,z+r*Math.sin(a),s*1.28,h,s,choose(greens),
        -.25+.49*Math.sin(a),.22+Math.sin(a)*.97,.69*Math.cos(a));
    }
    if(near) for (let i=0;i<3;i++) {
      const a=2.4*i+z;
      grass(x+.81*s*Math.cos(a),s*.26,z+.76*s*Math.sin(a),.85*s,.73*s,s,tint,0,.87*Math.cos(a),-.24);
    }
    if (!flowers) return;
    const c=choose(petals);
    for (let i=0;i<(mobile?5:8);i++) {
      const a=i*2.4, r=(.12+random()*.59)*s, b=(.07+random()*.067)*s;
      const y=(.78+.22*random()-.43*r/s)*s;
      bloom(x+Math.cos(a)*r,y,z+Math.sin(a)*r,b,b*.74,b,i%4?c:'#fff6cd',.83+.26*Math.sin(i),.67*Math.sin(a),.31*Math.cos(i));
    }
  }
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
  return {pathLight,plants};
}

// Balcony plants travel with the upper storey while the garden stays put.
export function balconyPlants(parent,planters,plants) {
  const {instances,finish}=nursery(parent);
  const ivy=instances('ivy',plants.tiles[2],plants.material);
  for(const [x,y,z,w] of planters) {
    for(let k=0;k<11;k++) {
      const xx=x+(k/10-.5)*(w-.23);
      ivy(xx,y+.441,z+.058,.48,.37,.3,'#ebfcc9',-.31,Math.sin(k)*.79,.36*Math.sin(k));
      if(k%3!==0) ivy(xx,y+.293,z+.218,.297,.38+.18*Math.cos(k),.2,'#d0ebbb',.03,0,Math.PI+.17*Math.cos(k));
    }
  }
  finish();
}
