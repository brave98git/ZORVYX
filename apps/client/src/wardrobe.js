/* One character, many outfits. Works in the browser and in Node. Units: metres. */

const SKIN='#b97a56', HAIR='#1c1310';
const OUTFITS=[
 {name:'Classic Casual', shirt:'#f1efe9', pants:'#2f4a6d', shoes:'#e8e6e0', sleeve:'short'},
 {name:'Office Formal',  shirt:'#a9c4e2', pants:'#2b2d33', shoes:'#3a2316', sleeve:'long', buttons:true, collar:true, belt:true},
 {name:'Red Check',      shirt:'#a82a2e', pants:'#4a6488', shoes:'#6b4426', sleeve:'long', pattern:'check', buttons:true, collar:true},
 {name:'Striped Tee',    shirt:'#e9e4d8', accent:'#1f3b63', pants:'#b59a70', shoes:'#f2f2f2', sleeve:'short', pattern:'stripe'},
 {name:'Black Street',   shirt:'#17181b', pants:'#56603f', shoes:'#d8d8d8', sleeve:'short'},
 {name:'Mustard Sweat',  shirt:'#cf9a1d', pants:'#34363c', shoes:'#202020', sleeve:'long'},
 {name:'Gym Fit',        shirt:'#12806f', pants:'#1d1f24', shoes:'#e4512f', sleeve:'none', shorts:true},
 {name:'Summer Look',    shirt:'#e98b7a', pants:'#e6dcc4', shoes:'#8a5a36', sleeve:'short', shorts:true, buttons:true, collar:true}
];

function build(THREE, o){
  const C=h=>new THREE.Color(h);
  const mat=(color,rough,extra)=>new THREE.MeshStandardMaterial(Object.assign({color:C(color),roughness:rough,metalness:0},extra));
  const skin=mat(SKIN,.55), hair=mat(HAIR,.65), shoe=mat(o.shoes,.45), sole=mat('#cfc8bb',.8);
  const cloth=mat(o.shirt,.88), pants=mat(o.pants,.92);
  const g=new THREE.Group(); g.name=o.name;
  const add=(geo,m,x=0,y=0,z=0,sx=1,sy=1,sz=1)=>{const k=new THREE.Mesh(geo,m);k.position.set(x,y,z);k.scale.set(sx,sy,sz);k.castShadow=k.receiveShadow=true;g.add(k);return k;};
  const ball=(r,m,x,y,z,sx,sy,sz)=>add(new THREE.SphereGeometry(r,16,12),m,x,y,z,sx,sy,sz);

  /* smooth skin through elliptical rings [x,y,z,rx,rz] */
  function loft(rings, m, paint, folds=0){
    const curve=a=>new THREE.CatmullRomCurve3(a,false,'centripetal');
    const c=curve(rings.map(r=>new THREE.Vector3(r[0],r[1],r[2])));
    const s=curve(rings.map((r,i)=>new THREE.Vector3(r[3],r[4],i)));
    const N=paint?48:24, S=24, pos=[], col=[], idx=[];
    for(let i=0;i<=N;i++){
      const p=c.getPoint(i/N), q=s.getPoint(i/N);
      for(let j=0;j<=S;j++){
        const a=j/S*Math.PI*2, w=1+folds*Math.sin(p.y*85+3*Math.sin(a*3))*Math.sin(a*2+p.y*20);
        const x=p.x+Math.cos(a)*q.x*w, z=p.z+Math.sin(a)*q.y*w;
        pos.push(x,p.y,z);
        if(paint){const k=paint(x,p.y,z);col.push(k.r,k.g,k.b);}
      }
    }
    for(let i=0;i<N;i++)for(let j=0;j<S;j++){
      const a=i*(S+1)+j, b=a+S+1;
      if(rings[0][1]<rings[rings.length-1][1]) idx.push(a,b,a+1, b,b+1,a+1); else idx.push(a,a+1,b, b,a+1,b+1);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    if(paint) geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return add(geo,m);
  }

  let paint=null, top=cloth;
  if(o.pattern){
    const base=C(o.shirt), dark=base.clone().multiplyScalar(.35), acc=C(o.accent||'#f0d9c0');
    paint=o.pattern==='stripe' ? (x,y)=>((y*22)%1<.4?acc:base)
      : (x,y,z)=>{const h=(y*18)%1<.3, v=(((x+z)*18+40)%1)<.3; return h&&v?dark:(h||v)?base.clone().lerp(dark,.5):base;};
    top=mat('#ffffff',.9,{vertexColors:true});
  }

  /* torso, hips, neck */
  loft([[0,.93,0,.150,.100],[0,1.0,0,.140,.094],[0,1.08,0,.134,.092],[0,1.22,.005,.158,.108],[0,1.34,.005,.180,.112],[0,1.42,0,.185,.098],[0,1.465,-.005,.140,.080],[0,1.50,-.005,.055,.052]],top,paint,.012);
  loft([[0,.83,0,.050,.050],[0,.87,0,.128,.092],[0,.93,0,.152,.104],[0,.99,0,.138,.094]],pants);
  loft([[0,1.47,-.005,.052,.052],[0,1.54,0,.046,.047],[0,1.60,.005,.050,.050]],skin);

  for(const s of [-1,1]){
    /* legs */
    const leg=[[s*.078,.94,0,.080,.090],[s*.090,.78,0,.074,.078],[s*.096,.55,.005,.054,.056],[s*.100,.42,-.004,.056,.058],[s*.104,.14,-.008,.042,.044]];
    if(o.shorts){
      loft(leg.slice(0,3).concat([[s*.097,.52,.004,.060,.062]]),pants,null,.018);
      loft([[s*.096,.56,.004,.050,.052],[s*.099,.45,.004,.049,.050],[s*.101,.37,-.012,.053,.057],[s*.103,.22,-.008,.034,.035],[s*.104,.08,-.008,.033,.034]],skin);
    } else loft(leg.concat([[s*.105,.085,-.008,.047,.050]]),pants,null,.02);
    /* shoes */
    loft([[s*.106,.025,.035,.056,.128],[s*.106,.058,.033,.055,.122],[s*.105,.090,.004,.047,.078],[s*.105,.115,-.012,.038,.047]],shoe);
    loft([[s*.106,0,.035,.055,.128],[s*.106,.012,.035,.061,.135],[s*.106,.028,.035,.058,.130]],sole);
    /* arms */
    const arm=[[s*.160,1.43,-.005,.050,.056],[s*.205,1.37,-.005,.052,.055],[s*.238,1.24,-.008,.042,.043],[s*.258,1.14,-.010,.034,.034],[s*.275,1.04,0,.037,.034],[s*.298,.87,.015,.024,.020]];
    loft(arm,skin); ball(.052,o.sleeve==='none'?skin:cloth,s*.168,1.418,-.005,1,.85,1);
    if(o.sleeve!=='none'){
      const n=o.sleeve==='long'?6:3;
      loft(arm.slice(0,n).map(r=>[r[0],r[1],r[2],r[3]+.007,r[4]+.007]),top,paint,o.sleeve==='long'?.025:.01);
    }
    /* hands */
    ball(.030,skin,s*.304,.832,.018,.7,1.25,1.05);
    for(let f=0;f<4;f++) add(new THREE.CapsuleGeometry(.0085,.045,4,10),skin,s*(.308-f*.001),.775+Math.abs(f-1.3)*.004,.040-f*.016);
    add(new THREE.CapsuleGeometry(.010,.032,4,10),skin,s*.290,.815,.050).rotation.x=-.55;
  }

  /* head */
  loft([[0,1.555,.030,.010,.012],[0,1.57,.024,.046,.052],[0,1.60,.014,.066,.074],[0,1.645,.006,.078,.088],[0,1.70,0,.082,.096],[0,1.75,-.004,.076,.090],[0,1.785,-.006,.052,.064],[0,1.80,-.006,.004,.004]],skin);
  const white=mat('#eee9e2',.3), iris=mat('#2a170d',.15), lip=mat('#94524a',.45);
  for(const s of [-1,1]){
    ball(.012,white,s*.030,1.673,.083,1.25,.7,.55);
    ball(.0062,iris,s*.030,1.673,.0895,1,1,.55);
    add(new THREE.CapsuleGeometry(.0042,.030,4,8),hair,s*.032,1.696,.091).rotation.z=Math.PI/2-s*.08;
    ball(.022,skin,s*.083,1.660,-.004,.45,1.15,.8);
  }
  loft([[0,1.683,.087,.007,.006],[0,1.655,.097,.009,.010],[0,1.635,.098,.017,.013],[0,1.627,.089,.006,.005]],skin);
  ball(.022,lip,0,1.604,.0825,1.05,.17,.35); ball(.020,lip,0,1.596,.081,1,.22,.38);
  /* hair: back and top caps plus swept front */
  const cap=(t,m)=>add(new THREE.SphereGeometry(1,24,16,0,Math.PI*2,0,t),m,0,1.70,-.008,.088,.110,.104);
  cap(1.12,hair).rotation.x=-.42; cap(1.75,hair).rotation.x=-1.05;
  ball(.05,hair,.010,1.782,.038,1.5,.55,1.05).rotation.z=-.16;

  /* clothing details */
  const trim=mat(o.shirt,.8); trim.color.multiplyScalar(.82);
  if(o.collar) for(const s of [-1,1]){
    const k=add(new THREE.ConeGeometry(.028,.075,3),trim,s*.038,1.462,.070,1,1,.25);
    k.rotation.set(-.55,0,s*2.45);
  } else { const k=add(new THREE.TorusGeometry(.054,.008,10,48),trim,0,1.497,-.004); k.rotation.x=Math.PI/2+.12; }
  if(o.buttons) [[1.40,.108],[1.32,.118],[1.24,.115],[1.16,.106],[1.08,.096]].forEach(b=>ball(.008,mat('#f4f1ea',.35),0,b[0],b[1],1,1,.5));
  if(o.belt){
    loft([[0,.965,0,.151,.106],[0,1.0,0,.147,.101]],mat('#3a2316',.4));
    add(new THREE.BoxGeometry(.045,.033,.012),mat('#c9b37a',.3,{metalness:.9}),0,.983,.106);
  }
  return g;
}
export { OUTFITS, build };
