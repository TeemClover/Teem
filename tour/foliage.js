import * as THREE from './vendor/three.module.min.js';

// Paint four plant silhouettes once. Keeping the colours in this small atlas
// avoids running the house's entire lighting pass on every overlapping leaf.
function paintSprays(c, size) {
  let seed = 1147;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = palette => palette[Math.floor(rand()*palette.length)];
  const dark = ['#155647','#256b50','#417e48','#487c41'];
  const sun = ['#95ba60','#70a759','#b5d575','#83bd78','#579c67'];
  const pink = ['#c86b76','#ec9087','#ffb097','#f7b7b1','#ffddd0'];
  const tile = (i,draw) => {
    c.save();
    c.scale(size/512,size/512);
    c.translate(256*(i%2),256*Math.floor(i/2));
    c.beginPath(); c.rect(4,4,248,248); c.clip();
    draw(); c.restore();
  };
  function leaf(x,y,a,length,width,color) {
    c.save(); c.translate(x,y); c.rotate(a);
    c.fillStyle=color;
    c.beginPath(); c.moveTo(0,0);
    c.bezierCurveTo(-width,-length*.21,-width*.66,-length*.7,0,-length);
    c.bezierCurveTo(width*.98,-length*.63,width*.71,-length*.21,0,0);
    c.fill();
    c.fillStyle='rgba(5,48,39,.2)';
    c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(-width*1.26,-length*.47,0,-length);
    c.quadraticCurveTo(-width*.25,-length*.51,0,0); c.fill();
    c.restore();
  }
  function twig(x,y,tx,ty,count,len,palette) {
    const bend = (rand()-.5)*41;
    c.strokeStyle='#506241'; c.lineWidth=2.4;
    c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo((x+tx)/2+bend,(y+ty)/2,tx,ty); c.stroke();
    for(let i=0;i<count;i++) {
      const t=.12+.88*i/(count-1), a=Math.atan2(tx-x+2*bend*(1-2*t),y-ty);
      const d=len*(.74+.46*rand());
      leaf(x+(tx-x)*t+2*bend*t*(1-t), y+(ty-y)*t,
        a+(i%2?1:-1)*(.48+rand()*.74),d,d*.44,pick(palette));
    }
    leaf(tx,ty,Math.atan2(tx-x,y-ty),len,len*.37,pick(palette));
  }
  // Broadleaf crown and a flowering crown. Bright tips sit above the cooler
  // interior, even when a mobile device has no shadow map.
  for (const i of [0,1]) tile(i,()=>{
    for(let j=0;j<22;j++) {
      const a=j*2.4, r=.4+.6*rand();
      const x=128+Math.cos(a)*r*94,y=117+Math.sin(a)*r*84;
      const palette=i ? (j<8 ? ['#a64c58','#cc7779','#d18a79'] : pink) : (j<10?dark:sun);
      twig(128,193,x,y,10,18+rand()*12,palette);
      if(i && j>=9) for(let k=0;k<6;k++) {
        const dx=x+(rand()-.5)*36,dy=y+(rand()-.5)*29;
        c.fillStyle=pick(pink);
        c.beginPath(); c.arc(dx,dy,3+rand()*6,0,Math.PI*2); c.fill();
        c.fillStyle='#ffe5c4'; c.fillRect(dx-1.6,dy-2,3,3);
      }
    }
  });
  tile(2,()=>{
    for(let i=0;i<12;i++) {
      const a=i*2.4,r=.64+rand()*.36;
      twig(129,245,128+Math.sin(a)*r*87,133-Math.cos(a)*r*85,8,32,i<6 ? dark : sun);
    }
  });
  tile(3,()=>{
    for(let i=0;i<35;i++) {
      const x=(rand()-.5)*149;
      leaf(128+x,241-rand()*22,x*.0045+rand()*.47-.235,66+rand()*145,7+rand()*9,pick(i%3?sun:dark));
    }
  });
}

export function makeFoliage(tex,mobile) {
  const size=mobile?384:512;
  const atlas=tex.canvasTex(size,size,paintSprays);
  atlas.anisotropy=1;
  const clock={value:0}, dusk={value:0};
  const material=new THREE.ShaderMaterial({
    uniforms:{atlas:{value:atlas},clock,dusk},
    side:THREE.DoubleSide,
    vertexShader:`
      uniform float clock;
      uniform float dusk;
      varying vec2 sampleUV;
      varying float haze;
      varying vec3 tint;
      void main() {
        vec3 root = instanceMatrix[3].xyz;
        float phase = dot(root.xz,vec2(.51,.34)) + clock*1.46;
        // Bend the tips, keeping the base of each spray attached to the branch.
        vec3 p = position;
        float tip = position.y + .5;
        p.x += (.024*sin(phase) + .009*sin(phase*2.3+root.y))*tip*tip;
        vec4 world = modelMatrix*instanceMatrix*vec4(p,1.);
        sampleUV = uv;
        haze = smoothstep(16.5,31.,length(root.xz))*.62;
        tint = instanceColor * (.51 + .85*tip);
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      uniform float dusk;
      varying vec2 sampleUV;
      varying float haze;
      varying vec3 tint;
      void main() {
        vec4 spray = texture2D(atlas,sampleUV);
        if (spray.a < .41) discard;
        vec3 color = mix(spray.rgb*tint,vec3(.18,.47,.39),haze);
        color *= mix(vec3(1.),vec3(.095,.16,.215),dusk);
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
  // Shallow folded sprays break up the silhouette as the camera passes.
  const tiles = Array.from({length:4},(_,i)=>{
    const geo=new THREE.PlaneGeometry(1,1,2,1);
    const {uv,position}=geo.attributes;
    for(let j=0;j<uv.count;j++) {
      position.setZ(j,position.getX(j)===0 ? .104 : 0);
      uv.setXY(j, (i%2+uv.getX(j))*.5, (1-Math.floor(i/2)+uv.getY(j))*.5);
    }
    return geo;
  });
  return {tiles,material,atlas,clock,dusk};
}
