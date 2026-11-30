// GLSL for the one shared stage. Everything is procedural: impostor spheres (orbs), impostor capsules (rods),
// a ceramic plate disc, kiwi cross-sections and a gradient background. No textures.

// Gut centre-line and tube shape, shared with stage.js. The tube is SEG rings of DZ, so it ends at END:
// the camera really flies out of that opening, and the glass film is seen through it.
export const TUN = { A: 3.2, B: 2.4, Y0: -30.0, SEG: 388, DZ: 0.52, END: -161.7 };
TUN.ZS = TUN.END + TUN.SEG * TUN.DZ;               // where the tube starts (z ≈ +40): the small intestine
// The way in, joined to the start of the tube: a straight drop (mouth, gullet, stomach), then a
// quarter turn into the gut. Measured by distance travelled, s. Keep in step with tract() in stage.js.
export const TR = (() => {
  const X0 = TUN.A * Math.sin(TUN.ZS * .041), YB = TUN.Y0 + TUN.B * Math.sin(TUN.ZS * .027 + .7);
  const RB = 7, YT = 14;
  return { X0, YB, RB, YT, YC: YB + RB, ZV: TUN.ZS + RB, LA: YT - (YB + RB), LB: RB * Math.PI / 2, LIP: 6 };
})();

const f = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const f4 = (n) => n.toFixed(4);
// Radius of the wall at (z, angle). Keep in step with tubeR() in stage.js.
const RAD = `
float ridge(float z,float th){ return pow(.5+.5*sin(z*.58+.45*sin(th*2.+z*.07)),4.); }
float tubeR(float z,float th){
  float lip = 1.-smoothstep(${f(TUN.END)}, ${f(TUN.END + 9)}, z);
  return 5.0 + .5*sin(z*.35) + .3*sin(z*.9+th*2.) - .62*ridge(z,th) + 2.2*lip*lip;
}`;

// Centre of the way in at distance s, and the second cross-section axis (the first is always x).
const TRACT = `
const float TLA=${f4(TR.LA)}, TLB=${f4(TR.LB)}, TRB=${f4(TR.RB)}, TX0=${f4(TR.X0)}, TYT=${f4(TR.YT)}, TYC=${f4(TR.YC)}, TZV=${f4(TR.ZV)}, TZS=${f4(TUN.ZS)};
void tract(float s,out vec3 c,out vec3 e2){
  if(s<TLA){ c=vec3(TX0,TYT-s,TZV); e2=vec3(0.,0.,1.); }
  else if(s<TLA+TLB){ float a=(s-TLA)/TRB; c=vec3(TX0,TYC-TRB*sin(a),TZS+TRB*cos(a)); e2=vec3(0.,-sin(a),cos(a)); }
  else { float z=TZS-(s-TLA-TLB); c=vec3(${f(TUN.A)}*sin(z*.041), ${f(TUN.Y0)}+${f(TUN.B)}*sin(z*.027+.7), z); e2=vec3(0.,-1.,0.); }
}
// How wide it is there: flared lips, narrow gullet, the stomach, a tight gate, then the gut.
float tractR(float s){
  float lip = 1.-smoothstep(${f(TR.LIP)},11.,s);
  float sto = sin(clamp((s-19.)/17.,0.,1.)*3.14159265); sto *= sto;
  return 2.7 + 5.6*lip*lip + 4.3*sto + 2.2*smoothstep(33.,TLA+TLB,s);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 aQuad; in vec3 aH0; in vec3 aH1; in vec3 aH2; in vec4 aP; in vec4 aQ; in vec3 aC; in vec3 aDir;
uniform mat4 uV; uniform mat4 uP; uniform vec2 uRes; uniform float uT; uniform float uFocus; uniform float uAper;
uniform vec3 uCam; uniform float uVis; uniform float uFogD;
const float PI = 3.14159265;
vec3 cl(float z){ return vec3(${f(TUN.A)}*sin(z*.041), ${f(TUN.Y0)}+${f(TUN.B)}*sin(z*.027+.7), z); }
float h11(float x){ return fract(sin(x*127.1)*43758.5453); }
${TRACT}
`;

// ── place() bodies ─────────────────────────────────────────────────────────
const PLACE = {
food: `
uniform float uS; uniform float uDig; uniform float uAbs; uniform float uBorn;
// a gold fibre: a wavy line that swims ahead along the way in
vec3 fibreP(float u,float k,float ph){
  float s = uS + k*2.4 + (u-.5)*10.;
  vec3 c, e2; tract(s,c,e2);
  float R = min(tractR(s)*.5, 2.6), open = 1.-smoothstep(3.,9.,s);
  // a slow corkscrew: seen along the way it reads as a curling strand, not a straight stick
  float a = u*6.6 + uT*.7 + ph*6.283 + k*2.094;
  vec2 w = vec2(cos(k*2.094+.6), sin(k*2.094+.6))*.5 + vec2(cos(a), sin(a*.92+.4))*(.42+.25*sin(u*3.1+ph*5.));
  return c + (vec3(1.,0.,0.)*w.x + e2*w.y)*R*(.6+.7*open);
}
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float seed=aP.z, ph=aP.w;
  sz=aP.x; rad=aP.y; col=aC; al=1.; dir=vec3(1.,0.,0.);
  if(aQ.y>.5){
    p = fibreP(aH0.x,aH0.y,ph); dir = normalize(fibreP(aH0.x+.012,aH0.y,ph)-p);
    // each strand draws itself out of the vegetable, tip first
    al = smoothstep(0.,.07,aH0.x)*(1.-smoothstep(.93,1.,aH0.x))*(1.-smoothstep(uBorn*1.15-.12,uBorn*1.15,aH0.x));
    col = aC*(.96+.07*sin(aH0.x*22.-uT*1.6));
  } else {
    // a nutrient bead: aH0.xy is its place in the cross-section, aH0.z how far ahead or behind it rides
    // born out of the vegetable: from one green knot, each bead swells, drifts apart and takes its own colour
    float born = clamp(uBorn*1.4 - seed*.4, 0., 1.); born = born*born*(3.-2.*born);
    float s = uS + aH0.z*mix(.1,1.,born);
    vec3 c, e2; tract(s,c,e2);
    float R = tractR(s), open = 1.-smoothstep(3.,9.,s);
    vec2 off = aH0.xy*mix(R*.6,3.7,open)*mix(.1,1.,born) + .22*born*vec2(sin(uT*.6+ph*6.283), cos(uT*.5+ph*4.7));
    // absorbed: it drifts to the wall of the small intestine and melts into it
    float k = clamp(uAbs*1.5 - seed*.5, 0., 1.); k = k*k*(3.-2.*k);
    off = mix(off, normalize(aH0.xy+1e-4)*R*.9, k);
    p = c + vec3(1.,0.,0.)*off.x + e2*off.y;
    // digested: big beads shrink in the stomach while small ones appear beside them
    float crumb = aQ.x;
    sz *= mix(1.-.42*uDig, uDig, crumb)*(1.-.55*k)*mix(.3,1.,born)*step(.001,born);
    col = mix(vec3(.40,.66,.22), col, smoothstep(.3,1.,born));
    al = mix(1., smoothstep(0.,.5,uDig), crumb)*(1.-smoothstep(.5,1.,k));
    col = mix(col, vec3(1.,.9,.7), k*.6);
  }
}`,
wall: `
uniform float uWall;
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float ph=aP.w, seed=aP.z;
  float wave = .5+.5*sin(aH0.z*.33 - uT*.8 + ph*1.3);
  dir = normalize(aDir + .16*vec3(sin(uT*.7+ph*6.),cos(uT*.6+ph*9.),sin(uT*.5+ph*3.)));
  sz = aP.x*(.85+.4*wave); rad=aP.y;
  p = aH0 + dir*sz*.5;
  col = aC*vec3(.8,.56,.54)*(.82+.3*wave);
  al = uWall * (.6+.4*seed);
}`,
micro: `
uniform vec3 uAS; uniform vec3 uA0; uniform vec3 uA1; uniform vec3 uA2; uniform float uMicro; uniform float uDimM;
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float ph=aP.w, seed=aP.z, g=aQ.z;
  p = aH0 + vec3(sin(uT*.35+ph*6.28)*1.1, cos(uT*.31+ph*4.1)*1.0, sin(uT*.27+ph*9.)*1.1);
  vec3 att = g<.5?uA0:(g<1.5?uA1:uA2);
  float s = g<.5?uAS.x:(g<1.5?uAS.y:(g<2.5?uAS.z:0.));
  float a = uT*.55*(.4+seed) + ph*6.283;
  vec3 tgt = att + aH1 + vec3(cos(a),sin(a*1.3),sin(a*.8))*.4;
  p = mix(p,tgt,s);
  dir = normalize(aDir + .5*vec3(sin(uT*.9+ph*7.),cos(uT*.8+ph*5.),sin(uT*.6+ph*3.)));
  sz=aP.x; rad=aP.y; col=aC;
  al = smoothstep(seed*.6, seed*.6+.4, uMicro) * uDimM * smoothstep(3., 10., length(p-uCam));
}`,
strand: `
uniform vec3 uHero; uniform vec4 uRope; uniform vec3 uSVis; uniform vec3 uSpd; uniform vec2 uStream; uniform float uPulse; uniform float uDiff;
vec3 ropeP(float u,float typ){
  vec3 base = uHero + (typ<.5 ? vec3(2.4,.5,.0) : vec3(2.8,-1.5,-1.4));
  float x=(u-.5)*7.4;
  float y=.55*sin(u*8.+uT*.7+typ*2.) + .2*sin(u*17.+uT*1.1);
  float z=.8*sin(u*5.+typ*3.);
  return base + vec3(x,y,z);
}
vec3 strP(float u,float k){
  float z = uStream.x - u*uStream.y;
  float ang = k*2.094 + u*3.4 + uT*.12;
  float rr = 1.15 + .25*sin(u*13.+k*2.);
  return cl(z) + vec3(cos(ang)*rr, sin(ang)*rr*.8, 0.);
}
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float typ=aQ.x, u=aP.z, ph=aP.w;
  sz=aP.x; rad=aP.y; col=aC; al=1.; dir=vec3(1.,0.,0.); p=vec3(0.);
  if(typ<1.5){
    p = ropeP(u,typ); vec3 p2=ropeP(u+.01,typ); dir=normalize(p2-p);
    al = typ<.5 ? uRope.x : uRope.y;
    if(typ<.5) col = aC*(1.+.25*sin(u*30.-uT*2.)*uPulse);
  } else if(typ<2.5){
    float a = uT*.25;
    vec3 ax = normalize(vec3(cos(a+.5), sin(a*1.3)*.5+.35, 0.));
    vec3 c0 = uHero + vec3(-2.5, .1+.12*sin(uT*.8), 0.);
    p=c0; dir=ax; sz=aP.x*(1.+.03*sin(uT*1.6)); al=uRope.z;
  } else if(typ<3.5){
    float a = uT*.25;
    vec3 ax = normalize(vec3(cos(a+.5), sin(a*1.3)*.5+.35, 0.));
    vec3 nn = vec3(-ax.y, ax.x, 0.);
    float side = aQ.y;
    float tt = (u-.5);
    float bl = 2.6*(1.+.03*sin(uT*1.6)), br = .62;
    float capf = sqrt(max(1.-pow(tt*2.,2.)*.78,.05));
    vec3 c0 = uHero + vec3(-2.5, .1+.12*sin(uT*.8), 0.);
    vec3 base = c0 + ax*tt*bl*.94 + nn*side*br*capf;
    vec3 od = normalize(nn*side + ax*tt*.7 + .55*vec3(sin(uT*1.4+ph*9.),cos(uT*1.2+ph*7.),.3*sin(ph*5.)));
    dir = od; p = base + od*sz*.5; al=uRope.z*.85;
  } else {
    float k = typ-4.;
    float spd = k<.5?uSpd.x:(k<1.5?uSpd.y:uSpd.z);
    float cpt = mix(.86, k<.5?.32:(k<1.5?.6:1.02), uDiff);
    float uu = fract(u + uT*spd*.05);
    p = strP(uu,k);
    al *= smoothstep(6., 16., length(p-uCam)); vec3 p2=strP(uu+.004,k); dir=normalize(p2-p);
    float fade = 1. - smoothstep(cpt*.78, cpt, uu);
    al = uSVis.x * smoothstep(0.,.06,uu) * fade;
    col = aC * (1. + .3*fade);
  }
}`,
scfa: `
uniform float uScfa;
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float ph=aP.w, seed=aP.z;
  float u = fract(ph + uT*.11*(.6+seed*.8));
  p = aH0 + aH1*u*3.4 + vec3(sin(u*9.+ph*20.), cos(u*7.+ph*11.), sin(u*5.))*.25;
  float life = smoothstep(0.,.14,u)*(1.-smoothstep(.72,1.,u));
  sz = aP.x*life; rad=0.; al = uScfa*life; col=aC*(1.15+.3*sin(uT*3.+ph*30.)); dir=vec3(1.,0.,0.);
}`,
dust: `
uniform float uDust; uniform vec3 uDustCol;
void place(out vec3 p,out float sz,out float rad,out float al,out vec3 col,out vec3 dir){
  float ph=aP.w, seed=aP.z;
  vec3 h = aH0 + vec3(sin(uT*.05+ph*9.)*3., uT*(.12+.18*seed), cos(uT*.04+ph*5.)*3.);
  p = uCam + (mod(h - uCam, vec3(28.,20.,28.)) - vec3(14.,10.,14.));
  sz = aP.x; rad=0.; al = uDust*(.25+.75*aQ.x); col = mix(aC,uDustCol,.65); dir=vec3(1.,0.,0.);
}`,
};

// ── shared varying + main ──────────────────────────────────────────────────
function orbVS(name) {
  return HEAD + PLACE[name] + `
out vec2 vUV; out vec3 vCol; out float vCoc; out float vA; out float vFog;
void main(){
  vec3 p; float sz, rad, al; vec3 col; vec3 dir;
  place(p,sz,rad,al,col,dir);
  vec4 vc = uV*vec4(p,1.);
  float dist = max(-vc.z,.05);
  float coc = clamp(abs(1./dist - 1./uFocus)*uAper,0.,1.);
  al *= smoothstep(.35,1.6,dist) * uVis;
  float s = sz*(1.+coc*1.4);
  if(al<.003 || sz<=.0001 || vc.z>-.2){ gl_Position=vec4(2.,2.,2.,1.); vUV=vec2(0.); vCol=col; vCoc=0.; vA=0.; vFog=0.; return; }
  gl_Position = uP*(vc+vec4(aQuad*s,0.,0.));
  vUV=aQuad; vCol=col; vCoc=coc; vA=al; vFog=1.-exp(-dist*uFogD);
}`;
}
function rodVS(name) {
  return HEAD + PLACE[name] + `
out vec2 vPix; flat out vec2 vPA; flat out vec2 vPB; flat out float vRad; flat out float vSoft;
out vec3 vCol; out float vCoc; out float vA; out float vFog;
void main(){
  vec3 p; float sz, rad, al; vec3 col; vec3 dir;
  place(p,sz,rad,al,col,dir);
  vec3 a = p - dir*sz*.5, b = p + dir*sz*.5;
  vec4 va = uV*vec4(a,1.), vb = uV*vec4(b,1.);
  float dist = max(-(va.z+vb.z)*.5,.05);
  float coc = clamp(abs(1./dist - 1./uFocus)*uAper,0.,1.);
  al *= smoothstep(.35,1.6,dist) * uVis;
  if(al<.003 || sz<=.0001 || va.z>-.15 || vb.z>-.15){ gl_Position=vec4(2.,2.,2.,1.); vPix=vec2(0.);vPA=vec2(0.);vPB=vec2(1.);vRad=1.;vSoft=1.;vCol=col;vCoc=0.;vA=0.;vFog=0.; return; }
  vec4 ca = uP*va, cb = uP*vb;
  vec2 pa = (ca.xy/ca.w*.5+.5)*uRes, pb = (cb.xy/cb.w*.5+.5)*uRes;
  float rpx = max(rad*uP[1][1]*.5*uRes.y/dist, .7);
  float soft = rpx*coc*1.7 + 1.2;
  vec2 ax = pb-pa; float L = length(ax);
  vec2 t = L>1e-3 ? ax/L : vec2(1.,0.);
  vec2 n = vec2(-t.y,t.x);
  float ext = rpx+soft;
  vec2 base = aQuad.x<0. ? pa : pb;
  vec2 pix = base + t*aQuad.x*ext + n*aQuad.y*ext;
  gl_Position = vec4(pix/uRes*2.-1., 0., 1.);
  vPix=pix; vPA=pa; vPB=pb; vRad=rpx; vSoft=soft; vCol=col; vCoc=coc; vA=al; vFog=1.-exp(-dist*uFogD);
}`;
}

const FS_COMMON = `#version 300 es
precision highp float;
uniform vec3 uFog; uniform vec3 uLight; uniform float uGlow; uniform float uExpo; uniform float uRim;
out vec4 o;
vec3 shade(vec3 base, vec3 n, float coc, float fog, float rimK){
  vec3 L = normalize(uLight);
  float ndl = dot(n,L);
  float dif = clamp(ndl*.55+.45,0.,1.);
  float ndv = clamp(n.z,0.,1.);
  float rim = pow(1.-ndv,2.4);
  float spec = pow(clamp(dot(reflect(-L,n),vec3(0.,0.,1.)),0.,1.),22.)*.55;
  vec3 c = base*(.32+.9*dif*dif) + spec*vec3(1.,.96,.9) + rim*rimK*uRim*mix(base,vec3(1.,.9,.75),.5);
  c = mix(c, base*(.9+uGlow*.5)+ .25*uGlow*base, coc*.6);
  c *= uExpo;
  return mix(c, uFog, fog*.88);
}
`;
const orbFS = FS_COMMON + `
in vec2 vUV; in vec3 vCol; in float vCoc; in float vA; in float vFog;
void main(){
  float r2 = dot(vUV,vUV);
  if(r2>1.) discard;
  float r = sqrt(r2);
  vec3 n = vec3(vUV, sqrt(1.-r2));
  float edge = 1. - smoothstep(1.-.03-vCoc*.97, 1., r);
  vec3 c = shade(vCol, n, vCoc, vFog, 1.0);
  c += vCoc*.09*smoothstep(.55,1.,r)*vCol;
  float a = vA*edge*(1.-.5*vCoc)*(1.-vFog*.35);
  o = vec4(c*a, a);
}`;
const rodFS = FS_COMMON + `
in vec2 vPix; flat in vec2 vPA; flat in vec2 vPB; flat in float vRad; flat in float vSoft;
in vec3 vCol; in float vCoc; in float vA; in float vFog;
uniform float uChain;                              // 1: capsules laid end over end read as one smooth strand
void main(){
  vec2 ba = vPB-vPA;
  float h = clamp(dot(vPix-vPA,ba)/max(dot(ba,ba),1e-4),0.,1.);
  vec2 d = vPix-(vPA+ba*h);
  float dl = length(d);
  float edge = 1. - smoothstep(vRad-.6, vRad+vSoft, dl);
  if(edge<=.002) discard;
  vec2 axn = ba/max(length(ba),1e-3);
  vec2 v = (d - axn*dot(d,axn)*uChain)/max(vRad,.6);   // in a chain, ignore the rounded ends
  float rr = min(dot(v,v),1.);
  vec3 n = vec3(v.x,-v.y, sqrt(1.-rr));
  vec3 c = shade(vCol, n, vCoc, vFog, 1.0);
  c += vCoc*.08*smoothstep(.5,1.,sqrt(rr))*vCol;
  float a = vA*edge*(1.-.45*vCoc)*(1.-vFog*.3);
  o = vec4(c*a, a);
}`;

// ── special programs ───────────────────────────────────────────────────────
const bgVS = `#version 300 es
precision highp float;
out vec2 vUV;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const bgFS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec3 uTop; uniform vec3 uBot; uniform vec3 uGlowC; uniform vec3 uGlowP; uniform float uAsp; uniform float uVig; uniform float uHole;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 c = mix(uBot,uTop,smoothstep(0.,1.,vUV.y));
  vec2 g = (vUV-uGlowP.xy)*vec2(uAsp,1.);
  float gl = exp(-dot(g,g)*2.4)*uGlowP.z;
  c += uGlowC*gl;
  vec2 q=(vUV-.5)*vec2(uAsp,1.);
  c *= 1.-uVig*smoothstep(.35,1.05,length(q));
  c += (hash(gl_FragCoord.xy)-.5)/255.;
  float a = 1.-uHole;
  o = vec4(c*a,a);
}`;

const discVS = `#version 300 es
precision highp float;
in vec2 aQuad;
uniform mat4 uV; uniform mat4 uP; uniform float uR;
out vec2 vQ;
void main(){ vQ=aQuad; gl_Position = uP*(uV*vec4(aQuad.x*uR,0.,aQuad.y*uR,1.)); }`;
const discFS = `#version 300 es
precision highp float;
in vec2 vQ; out vec4 o;
uniform float uVis; uniform float uK;
void main(){
  float r = length(vQ)*1.32;
  vec3 ivory = vec3(.985,.965,.925);
  float well = smoothstep(.86,.78,r);
  vec3 c = ivory*(1.-.06*well*(1.-smoothstep(0.,.8,r)*.6));
  c = mix(c, vec3(1.,.99,.96), smoothstep(.9,.96,r)*(1.-smoothstep(.96,1.,r)));
  c *= 1. - .05*smoothstep(.98,1.,r)*(1.-smoothstep(1.,1.03,r));
  float plate = 1.-smoothstep(.985,1.,r);
  float sh = .34*(1.-smoothstep(.98,1.32,r))*(1.-plate);
  vec3 sc = vec3(.42,.27,.17);
  float a = uVis*(plate + sh);
  vec3 col = mix(sc, c, plate);
  o = vec4(col*a, a);
}`;

const kiwiVS = `#version 300 es
precision highp float;
in vec2 aQuad;
uniform mat4 uV; uniform mat4 uP; uniform vec3 uPos; uniform float uS;
out vec2 vUV;
void main(){ vUV=aQuad; vec4 vc = uV*vec4(uPos,1.); gl_Position = uP*(vc+vec4(aQuad*uS,0.,0.)); }`;
const kiwiFS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec3 uA; uniform vec3 uB; uniform float uVis; uniform float uRot; uniform vec3 uFog; uniform float uFogK;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec2 uv = vUV; float cr=cos(uRot), sr=sin(uRot);
  uv = mat2(cr,-sr,sr,cr)*uv;
  uv.x *= .92;
  float r = length(uv);
  if(r>1.) discard;
  float ang = atan(uv.y,uv.x);
  float streak = .5+.5*sin(ang*46.+sin(ang*7.)*2.);
  float fl = smoothstep(.2,.92,r);
  vec3 flesh = mix(uA,uB,fl);
  flesh *= .86+.22*streak*smoothstep(.22,.7,r);
  float skin = smoothstep(.92,.965,r);
  flesh = mix(flesh, vec3(.33,.23,.13), skin);
  float sr2 = length(vec2(uv.x*.9,uv.y*1.05));
  float seeds = 0.;
  float sang = ang*22.;
  float cell = floor(sang);
  float sc = fract(sang)-.5;
  float ring = smoothstep(.055,.0,abs(sr2-.4-.02*sin(cell*3.)))*smoothstep(.34,.0,abs(sc));
  seeds = ring;
  flesh = mix(flesh, vec3(.05,.04,.03), seeds*.95);
  float core = smoothstep(.24,.1,length(vec2(uv.x*.75,uv.y*1.25)));
  flesh = mix(flesh, vec3(.98,.95,.82), core*.9);
  float lit = .84 + .3*(.5-uv.y*.5);
  flesh *= lit;
  flesh += .05*(hash(gl_FragCoord.xy)-.5);
  float edge = 1.-smoothstep(.985,1.,r);
  flesh = mix(flesh, uFog, uFogK);
  float a = uVis*edge;
  o = vec4(flesh*a, a);
}`;


const tubeVS = `#version 300 es
precision highp float;
uniform mat4 uV; uniform mat4 uP; uniform float uWall;
out vec3 vW; out vec3 vN; out float vFade; out vec2 vTZ; out float vRidge;
vec3 cl(float z){ return vec3(${f(TUN.A)}*sin(z*.041), ${f(TUN.Y0)}+${f(TUN.B)}*sin(z*.027+.7), z); }
${RAD}
vec3 surf(float th,float z){ float R = tubeR(z,th); return cl(z) + vec3(cos(th)*R, sin(th)*R*.92, 0.); }
void main(){
  // far rings first: nearer folds then paint over what lies behind them
  int ring = ${TUN.SEG - 1} - gl_InstanceID + (gl_VertexID & 1);
  int ti = gl_VertexID >> 1;
  float z = ${f4(TUN.ZS)} - float(ring)*${f(TUN.DZ)};
  float th = float(ti)/56.*6.28318531;
  vec3 p = surf(th,z);
  vN = cross(surf(th+.03,z)-p, surf(th,z-.08)-p);
  vW = p; vTZ = vec2(th, z); vRidge = ridge(z,th);
  vFade = uWall;
  gl_Position = uP*(uV*vec4(p,1.));
}`;
const tubeFS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in float vFade; in vec2 vTZ; in float vRidge; out vec4 o;
uniform vec3 uCam; uniform vec3 uFog; uniform float uFogD; uniform float uT; uniform vec3 uEnd; uniform float uExit; uniform float uAmb;
uniform mediump sampler3D uN;                     // baked noise: slope in rgb, value in a (see noiseVolume in gl.js)
const mat3 R1 = mat3(.36,.48,-.8, -.8,.6,0., .48,.64,.6);   // off-axis, so the wall never shows a grid
void main(){
  vec3 toC = uCam - vW; float d = length(toC); vec3 V = toC/d;
  vec3 gn = normalize(vN);                        // points into the tube
  if(dot(gn,V)<0.) discard;                       // seen from outside: let the inside show through
  // soft, wet tissue: one fetch gives the swelling and its slope
  vec4 t = texture(uN, (R1*vW)*.143);
  float f0 = t.a, near = 1.-smoothstep(14.,64.,d);
  vec3 gw = (t.rgb-.5)*R1; gw -= gn*dot(gw,gn);
  vec3 n = normalize(gn - gw*(.32+.52*near));
  vec3 ns = normalize(mix(gn,n,.3));              // calmer surface for the broad light from the opening
  float ndv = clamp(dot(n,V),0.,1.);
  float att = 1./(1.+.0075*d*d);

  vec3 base = mix(vec3(.80,.27,.30), vec3(1.,.62,.52), smoothstep(.2,.8,f0));
  float vein = smoothstep(.035,0.,abs(texture(uN, vW.zxy*.047+.31).a-.5));
  base = mix(base, vec3(.52,.09,.18), vein*.42);
  float ao = mix(.42, 1., vRidge)*(.8+.2*smoothstep(.25,.7,f0));   // folds and hollows sit in shade

  vec3 Le = uEnd - vW; float de = length(Le); Le /= de;
  float ke = uExit/(1.+.011*de*de);               // how much daylight from the way out reaches this spot
  vec3 c = base*(.09 + uAmb*.62 + 1.3*clamp(ndv*.7+.3,0.,1.)*att*(1.-.55*ke))*ao;   // uAmb: daylight near the mouth
  // light scattering inside the tissue, strongest where the wall turns away
  float fr = 1.-ndv;
  c += vec3(1.,.34,.30)*fr*sqrt(fr)*(.08+.4*att)*ao;
  // wet highlights (the light travels with the camera)
  float s2 = ndv*ndv, s8 = s2*s2*s2*s2, s46 = s8*s8*s8*s8*s8*s2*s2*s2;
  c += vec3(1.,.9,.84)*s46*att*.85*(1.-.6*ke);
  // daylight coming in from the way out
  c += base*vec3(1.25,1.02,.8)*clamp(dot(ns,Le)*.6+.4,0.,1.)*ke*1.05*mix(.6,1.,vRidge);
  float sl = clamp(dot(reflect(-Le,ns),V),0.,1.); sl *= sl; sl *= sl; sl = sl*sl*sl;
  c += vec3(1.,.84,.62)*sl*ke*.35;
  // depth: deep red haze, warmed by the opening
  float fog = 1.-exp(-d*uFogD*.8);
  vec3 haze = mix(uFog + vec3(.24,.045,.07), vec3(.95,.6,.43), clamp(uExit*2./(1.+.02*de*de),0.,.6));
  c = mix(c, haze, clamp(fog,0.,1.));
  c = 1.-exp(-c*1.2);
  c += (fract(sin(dot(gl_FragCoord.xy,vec2(127.1,311.7)))*43758.5453)-.5)/255.;
  o = vec4(c*vFade, vFade);
}`;

// Mouth, gullet and stomach: the same wall as the tube, wrapped round the way in and welded to the
// first ring of the tube so there is no seam.
const GUL = { N: Math.ceil((TR.LA + TR.LB - TR.LIP) / 0.5), DS: 0.5 };
const gulletVS = `#version 300 es
precision highp float;
uniform mat4 uV; uniform mat4 uP; uniform float uWall; uniform float uT;
out vec3 vW; out vec3 vN; out float vFade; out vec2 vTZ; out float vRidge;
${RAD}
${TRACT}
float squeeze(float s){ return pow(.5+.5*sin(s*1.5-uT*1.3),3.)*smoothstep(${f(TR.LIP + 2)},${f(TR.LIP + 6)},s); }
vec3 surf(float th,float s){
  vec3 c, e2; tract(s,c,e2);
  float w = smoothstep(TLA+TLB-6.,TLA+TLB,s);
  float R = mix(tractR(s) - .3*squeeze(s), tubeR(TZS,-th), w);
  return c + (vec3(1.,0.,0.)*cos(th) + e2*sin(th)*mix(1.,.92,w))*R;
}
void main(){
  int ring = ${GUL.N - 1} - gl_InstanceID + (gl_VertexID & 1);
  int ti = gl_VertexID >> 1;
  float s = min(${f(TR.LIP)} + float(ring)*${f(GUL.DS)}, TLA+TLB);
  float th = float(ti)/56.*6.28318531;
  vec3 p = surf(th,s);
  vN = cross(surf(th,s+.08)-p, surf(th+.03,s)-p);
  vW = p; vTZ = vec2(th, s); vRidge = max(squeeze(s), .35);
  vFade = uWall;
  gl_Position = uP*(uV*vec4(p,1.));
}`;

// Nutrient beads: a clear shell over a soft coloured core, like drops of glass.
const pearlFS = FS_COMMON + `
in vec2 vUV; in vec3 vCol; in float vCoc; in float vA; in float vFog;
void main(){
  float r2 = dot(vUV,vUV);
  if(r2>1.) discard;
  float r = sqrt(r2);
  vec3 n = vec3(vUV, sqrt(1.-r2));
  vec3 L = normalize(uLight);
  float ndl = dot(n,L), fres = pow(1.-n.z,2.4);
  float lit = clamp(ndl*.5+.5,0.,1.);
  vec3 core = vCol*(.5+.62*lit*lit);
  core += vCol*.3*pow(clamp(.5-ndl*.5,0.,1.),2.);          // light coming through the far side
  vec3 c = mix(core, vec3(1.,.985,.95), fres*.72);          // the shell picks up the room
  float s1 = clamp(dot(reflect(-L,n),vec3(0.,0.,1.)),0.,1.); s1 *= s1; s1 *= s1; s1 *= s1; s1 *= s1; s1 *= s1*s1;
  float s2 = clamp(dot(reflect(-normalize(vec3(.55,-.45,.6)),n),vec3(0.,0.,1.)),0.,1.); s2 *= s2; s2 *= s2; s2 *= s2;
  c += vec3(1.,.98,.94)*(s1*.9 + s2*.16);
  c = mix(c, vCol*1.05+.08, vCoc*.5);                       // out of focus: a soft coloured disc
  c = mix(c, uFog, vFog*.7);
  float edge = 1. - smoothstep(1.-.035-vCoc*.96, 1., r);
  float a = vA*edge*(.74+.26*fres)*(1.-.45*vCoc);
  o = vec4(c*a, a);
}`;

// Light from the tunnel mouth: a halo over the rim and soft rays. Added on top, never covers the film.
const glowFS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec3 uMouth; uniform float uAsp; uniform float uK; uniform float uIn; uniform float uFlash; uniform float uT;
uniform mediump sampler3D uN;
void main(){
  vec2 d = (vUV-uMouth.xy)*vec2(uAsp,1.);
  float len = length(d), x = len/max(uMouth.z,1e-4);
  vec2 dir = d/max(len,1e-5);                     // rays depend on direction only: no seam, no atan
  float inside = 1.-smoothstep(.72,1.02,x);
  float halo = exp(-max(x-.86,0.)*1.5);
  float rays = texture(uN, vec3(dir*.36, uT*.012)).a*.65 + texture(uN, vec3(dir*.83+.4, .5-uT*.017)).a*.35;
  rays = smoothstep(.42,.74,rays)*exp(-max(x-1.,0.)*.42)*(1.-inside);
  float g = uK*(halo*.3*(1.-inside*uIn) + rays*.3)*(1.-smoothstep(6.,8.8,x));   // dies out before the scissor box
  vec3 c = vec3(1.,.84,.62)*g + vec3(1.,.93,.82)*uFlash;
  o = vec4(max(c,0.), 0.);
}`;

export const GULLET = GUL;
export const SRC = {
  tube: [tubeVS, tubeFS],
  gullet: [gulletVS, tubeFS],
  foodRod: [rodVS('food'), rodFS], foodOrb: [orbVS('food'), pearlFS],
  wall: [rodVS('wall'), rodFS],
  microRod: [rodVS('micro'), rodFS], microOrb: [orbVS('micro'), orbFS],
  strand: [rodVS('strand'), rodFS],
  scfa: [orbVS('scfa'), orbFS],
  dust: [orbVS('dust'), orbFS],
  bg: [bgVS, bgFS], glow: [bgVS, glowFS], disc: [discVS, discFS], kiwi: [kiwiVS, kiwiFS],
};
