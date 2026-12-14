import * as THREE from './vendor/three.module.min.js';

// Floor-space footprints [centre x, centre z, width, depth]. Bake one
// translucent contact layer per room, also used on phones without shadow maps.
const contacts = {
  living: [[.2,-2.55,4.6,2.15],[2.94,-2.99,2.7,1.25],[-3.54,-1.29,1.4,4.9],
    [-2.55,1.24,2.2,1.53],[-3,2.55,1.76,1.65],[3.35,2.4,1.12,.98],[.2,.4,4.61,4.61]],
  kitchen: [[-.8,-2.92,7.4,1.9],[2.9,-2.92,2,1.89],[-3.15,.35,1.56,1.21],[0,.41,4.19,2.32],
    ...[-.9,0,.9].map(x=>[x,1.4,.91,.74]),[2.35,1.75,.91,.68],[3.36,-1.41,1.13,1.01]],
  classroom: [[3,.9,2.1,1.7],[2.6,-2.15,2.1,1.32],[3.35,2.9,1,1],[-3.23,-2.8,1.5,1.4],
    ...[-2.3,.2].flatMap(x=>[-.8,1.3].flatMap(z=>[[x,z,2.11,1.53],[x,z+.65,1,.98]]))],
  office: [[-.25,-2.91,8.4,2.32],[-2.4,-1.95,1.62,1.14],[1.9,-1.95,1.62,1.14],
    [-3.22,.3,2,2.3],[-2.85,2.45,2.31,1.8],[3.4,-1.15,1.29,1.13]],
};

function floorShadows(tex, id) {
  return tex.canvasTex(512,448,(c,w,h)=>{
    c.scale(w/8,h/7);
    c.translate(4,3.5);
    for(const [x,z,width,depth] of contacts[id]) {
      c.save();
      c.translate(x,z);
      c.scale(width/2,depth/2);
      const g = c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,'rgba(35,15,6,.51)');
      g.addColorStop(.52,'rgba(36,17,8,.27)');
      g.addColorStop(1,'rgba(46,20,12,0)');
      c.fillStyle=g;
      c.fillRect(-1,-1,2,2);
      c.restore();
    }
    for (const [x,z,dx,dz] of [[0,-3.5,0,1.7],[-4,0,1,0],[4,0,-1,0]]) {
      const g=c.createLinearGradient(x,z,x+dx,z+dz);
      g.addColorStop(0,'rgba(35,17,8,.47)');
      g.addColorStop(.3,'rgba(36,18,8,.14)');
      g.addColorStop(1,'rgba(46,20,12,0)');
      c.fillStyle=g; c.fillRect(-4,-3.5,8,7);
    }
  });
}

export function interiorDetails({tex, plane, bx, cy, sp, M, wood, brass, strip, bronze, plant, shade}) {
  const oak = wood('#925733');
  const walnut = wood('#4d3024');
  const linen = M('#f4dfb4',{roughness:.86});
  const wash = new THREE.MeshBasicMaterial({transparent:true, depthWrite:false,
    map:tex.canvasTex(512,256,(c,w,h)=>{
      const edge = c.createLinearGradient(0,0,w,0);
      for (const [p,a] of [[0,.51],[.07,.12],[.22,0],[.78,0],[.93,.12],[1,.51]]) edge.addColorStop(p,'rgba(44,20,11,'+a+')');
      c.fillStyle=edge; c.fillRect(0,0,w,h);
      const light=c.createLinearGradient(0,0,0,h);
      light.addColorStop(0,'rgba(38,19,10,.68)');
      light.addColorStop(.061,'rgba(255,194,104,.71)');
      light.addColorStop(.21,'rgba(255,195,111,.08)');
      light.addColorStop(.56,'rgba(117,55,20,0)');
      light.addColorStop(1,'rgba(34,17,11,.46)');
      c.fillStyle=light; c.fillRect(0,0,w,h);
      for (const x of [88,256,424]) {
        const g=c.createRadialGradient(x,56,6,x,56,103);
        g.addColorStop(0,'rgba(255,231,157,.36)'); g.addColorStop(1,'rgba(255,195,97,0)');
        c.fillStyle=g; c.fillRect(x-105,0,210,h);
      }
    })});
  const down = [-Math.PI/2,0,0];
  function soft(g, size, pos, mat, rotation) {
    const layer=plane(g,size,pos,mat,rotation);
    layer.userData.scenery=true;
    layer.receiveShadow=false;
  }
  function ribs(g,x,z,n,height) {
    for(let k=0;k<n;k++) bx(g,[.069,height,.073],[x+k*.111,.15,z],oak);
  }
  function rug(g,x,z,w,d,field) {
    bx(g,[w,.014,d],[x,.006,z],field);
    bx(g,[w-.14,.004,d-.14],[x,.02,z],linen);
    bx(g,[w-.19,.004,d-.19],[x,.024,z],field);
  }
  return (g,id) => {
    const shadows = new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,map:floorShadows(tex,id)});
    soft(g,[8,7],[0,.003,0],shadows,down);
    soft(g,[7.84,3.18],[0,1.6,-3.494],wash);
    // Recessed picture lighting, kept on the room side of the cutaway.
    bx(g,[7.74,.127,.26],[0,3.067,-3.36],walnut);
    bx(g,[7.62,.031,.058],[0,3.031,-3.271],strip);
    bx(g,[7.71,.073,.077],[0,.896,-3.432],oak);
    for (const x of [-3.81,3.81]) bx(g,[.105,2.88,.132],[x,.16,-3.414],oak);
    if(id==='living') {
      ribs(g,-3.67,-3.408,14,2.85);
      ribs(g,3.25,-3.408,5,2.85);
      soft(g,[3.15,1.48],[.2,.032,.42],shade,down);
      for(const x of [-.77,1.17]) for(const z of [.03,.77]) soft(g,[.42,.34],[x,.034,z],shade,down);
      plant(g,-2.63,-2.52,1.22);
      // Brass reading lights at the two portrait frames.
      for(const x of [-.55,.65]) {
        bx(g,[.082,.045,.31],[x,2.69,-3.324],brass);
        bx(g,[.52,.053,.07],[x,2.684,-3.157],brass);
        bx(g,[.47,.021,.047],[x,2.66,-3.152],strip);
      }
    }
    if(id==='kitchen') {
      for(let i=0;i<31;i++) bx(g,[.061,.804,.04],[-1.33+i*.089,.05,.988],oak);
      for(const x of [-.9,0,.9]) {
        cy(g,[.213,.233,.046],[x,.006,1.4],bronze);
        cy(g,[.163,.163,.027],[x,.244,1.4],brass);
      }
      for(const x of [-3.16,-2.3,-1.44]) {
        bx(g,[.838,.656,.045],[x,1.921,-3.057],M('#25564a'));
        bx(g,[.26,.038,.05],[x,1.982,-3.011],brass);
      }
      bx(g,[2.53,.026,.084],[-2.3,1.871,-3.164],strip);
      bx(g,[2.35,.024,.036],[.6,2.322,-3.22],strip);
      bx(g,[1.04,.028,.014],[2.9,.85,-2.586],bronze);
      plant(g,3.36,-1.41,1.02);
    }
    if(id==='classroom') {
      ribs(g,.9,-3.415,26,2.85);
      ribs(g,-3.66,-3.41,6,2.85);
      plant(g,-3.23,-2.8,1.28);
      for(const x of [-2.3,.2]) for(const z of [-.8,1.3]) {
        cy(g,[.223,.238,.032],[x,.008,z+.65],bronze);
        bx(g,[1.17,.134,.042],[x,.573,z-.31],oak);
      }
      // Long, softly upholstered storage bench beneath the display board.
      bx(g,[3.91,.405,.52],[-1.04,.04,-3.163],walnut);
      for (let i=0;i<5;i++) bx(g,[.752,.351,.053],[-2.58+i*.77,.073,-2.867],oak);
      bx(g,[3.98,.079,.584],[-1.04,.447,-3.16],linen);
    }
    if(id==='office') {
      ribs(g,-3.68,-3.397,13,2.85);
      ribs(g,1.65,-3.397,4,2.85);
      plant(g,3.4,-1.15,1.06);
      const wool=M('#20443e',{map:tex.fabric,roughness:1});
      rug(g,.19,1.27,4.41,2.78,wool);
      // A woven four-leaf inlay on the studio carpet.
      for(let i=0;i<4;i++) {
        const a=.785+i*Math.PI/2;
        const l=sp(g,.34,[.19+Math.cos(a)*.42,.03,1.27+Math.sin(a)*.42],M('#547967',{map:tex.fabric}));
        l.scale.set(1,.009,.76); l.rotation.y=-a;
      }
      bx(g,[6.26,.033,.058],[-.25,.709,-2.71],strip);

    }
  };
}
