import * as THREE from './vendor/three.module.min.js';

// A tabletop teaching model. All pieces stay under one pickable parent so
// the stand, enamel inlays and shell lift together when a visitor taps it.
export function buildExhibit(parent, {M, sp, cy, plane, label, brass, hd}) {
  const porcelain = M('#faedcf', {roughness:.32});
  const enamel = colour => M(colour, {roughness:.37});
  const jade = enamel('#173b38'), coral = enamel('#e27461');
  const vermilion = enamel('#b92d36'), apricot = enamel('#ffa477');
  const pearl = enamel('#ffe0ad'), bronze = M('#b9884d',{metalness:.53,roughness:.36});
  function oval(x,y,z,w,h,d,mat,roll=0) {
    const part = sp(parent,.1,[x,y,z],mat);
    part.scale.set(w*10,h*10,d*10);
    part.rotation.z = roll;
  }
  // Draw the contours in the frontal plane, with rounded edges that catch
  // the kitchen lights. Each piece has its own relief above the dark lining.
  function relief(path,z,depth,bevel,material) {
    const shape = new THREE.Shape();
    shape.moveTo(...path[0]);
    for (const segment of path.slice(1)) shape.bezierCurveTo(...segment);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel,
      bevelSegments:hd ? 4 : 2, curveSegments:hd ? 12 : 6,
    });
    const mesh = new THREE.Mesh(geo,material);
    mesh.position.z = z;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
  function curve(points,r,mat) {
    const line = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(line,points.length*4,r,6),mat);
    parent.add(mesh);
  }

  // Turned plinth, brass collars and an inset identification plate.
  cy(parent,[.43,.462,.064],[0,0,0],jade);
  cy(parent,[.419,.43,.022],[0,.064,0],bronze);
  cy(parent,[.299,.355,.374],[0,.086,0],jade);
  cy(parent,[.335,.317,.027],[0,.46,0],bronze);
  cy(parent,[.339,.34,.044],[0,.487,0],porcelain);
  cy(parent,[.052,.07,.37],[0,.531,0],brass);
  cy(parent,[.108,.106,.042],[0,.546,0],bronze);
  plane(parent,[.43,.139],[0,.272,.34],new THREE.MeshBasicMaterial({
    map:label('ABSORB',512,160,'#143530','#ffe2ac',70),toneMapped:false,
  }));

  relief([[-.22,.76],[-.33,.82,-.253,1.03,-.28,1.14],
    [-.317,1.31,-.428,1.53,-.362,1.65],[-.32,1.72,-.164,1.699,-.106,1.79],
    [-.065,1.837,.065,1.837,.106,1.79],[.164,1.699,.32,1.72,.362,1.65],
    [.428,1.53,.317,1.31,.28,1.14],[.253,1.03,.33,.82,.22,.76],
    [.122,.714,-.122,.714,-.22,.76]],-.148,.207,.036,porcelain);
  relief([[0,.792],[-.34,.77,-.176,1.04,-.277,1.329],
    [-.389,1.698,-.201,1.69,0,1.702],[.201,1.69,.389,1.698,.277,1.329],
    [.176,1.04,.34,.77,0,.792]],.096,.018,.014,jade);
  // A lightly sculpted display bust with a narrower jaw and neck.
  cy(parent,[.096,.119,.195],[0,1.724,-.031],porcelain);
  // Elliptic sections give the brow, jaw and chin one continuous surface.
  const profile = [
    [1.84,.046,.052,.046],[1.867,.086,.088,.042],[1.946,.142,.138,.013],
    [2.013,.156,.153,0],[2.073,.162,.164,-.014],[2.136,.152,.157,-.016],
    [2.194,.114,.119,-.016],[2.226,.065,.075,-.015],[2.239,0,0,-.014],
  ];
  const vertices=[], faces=[], n=24;
  profile.forEach(([y,w,d,z],i)=>{
    for(let j=0;j<n;j++) {
      const a=j*2*Math.PI/n, k=i*n+j, next=i*n+(j+1)%n;
      const nose = (i===3 ? .037 : i===4 ? .01 : 0)*Math.max(0,Math.cos(a))**60;
      vertices.push(w*Math.sin(a),y,z+d*Math.cos(a)+nose);
      if (i) faces.push(k-n,next-n,k, k,next-n,next);
    }
  });
  const head = new THREE.BufferGeometry();
  head.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  head.setIndex(faces);
  head.computeVertexNormals();
  parent.add(new THREE.Mesh(head,porcelain));
  for (const side of [-1,1]) {
    oval(side*.163,2.009,-.011,.021,.047,.034,porcelain);
    oval(side*.372,1.536,-.043,.083,.163,.122,porcelain,side*.105);
    curve([[side*.02,1.704,.111],[side*.14,1.748,.093],[side*.271,1.713,.071]],.014,porcelain);
    // Each lung curves around the central airways.
    const contour = [[.05,1.53],[.05,1.731,.172,1.737,.249,1.555],
      [.349,1.326,.191,1.42,.067,1.39],[.029,1.397,.05,1.475,.05,1.53]];
    relief(contour.map(row=>row.map((v,i)=>i%2 ? v : side*v)),.126,.037,.018,coral);
    curve([[0,1.62,.19],[side*.084,1.557,.19],[side*.15,1.511,.188]],.013,pearl);
    curve([[side*.098,1.545,.189],[side*.15,1.564,.189],[side*.18,1.602,.18]],.008,pearl);
  }
  cy(parent,[.021,.022,.158],[0,1.614,.187],pearl);
  for(let i=0;i<5;i++) cy(parent,[.024,.024,.009],[0,1.65+i*.026,.187],porcelain);
  curve([[.051,1.531,.215],[.097,1.61,.215],[.024,1.627,.219],[.019,1.562,.22]],.019,vermilion);
  relief([[.087,1.368],[-.039,1.428,-.055,1.563,.019,1.553],
    [.151,1.592,.137,1.423,.087,1.368]],.19,.048,.013,vermilion);
  relief([[-.23,1.23],[-.294,1.351,-.161,1.391,.051,1.352],
    [.101,1.316,-.009,1.294,-.067,1.272],[-.14,1.242,-.193,1.197,-.23,1.23]],.15,.056,.014,enamel('#a44930'));
  relief([[.082,1.323],[.14,1.334,.199,1.414,.223,1.312],
    [.257,1.193,.115,1.183,.005,1.21],[-.028,1.256,.144,1.212,.082,1.323]],.137,.055,.013,apricot);
  curve([[-.19,.902,.174],[-.212,1.025,.174],[-.191,1.158,.174],[-.055,1.143,.174],
    [.078,1.152,.174],[.189,1.16,.174],[.198,.93,.174],[.047,.877,.174],[.019,.822,.174]],.033,coral);
  curve([[-.118,1.082,.176],[-.021,1.066,.176],[.119,1.079,.176],[.126,1.023,.176],
    [-.126,1.007,.176],[-.115,.949,.176],[.064,.96,.176],[.117,.914,.176]],.025,pearl);
}
