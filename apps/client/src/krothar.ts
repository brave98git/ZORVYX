import * as T from 'three'

type Ring=[number,number,number,number,number]
type Point=[number,number,number]
export function buildMonsterCharacter(){
 const beast=new T.Group()
 const mat=(color:number,roughness=.64,metalness=.14)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide})
 const hide=mat(0x382f32),bone=mat(0xb19a78,.52),plate=mat(0x374151,.46,.43),ridge=mat(0x596271,.45,.48),black=mat(0x120d12),lava=mat(0xff8333)
 lava.emissive.setHex(0xff3700);lava.emissiveIntensity=2.4
 let part='body'
 function add(geo:T.BufferGeometry,m:T.Material){
  const mesh=new T.Mesh(geo,m);mesh.name=part;beast.add(mesh);return mesh
 }
 // Rings define the changing cross section along each limb, from foot to hip.
 function form(m:T.Material,rings:Ring[],side=1){
  const p=[],index=[],N=24
  for(const [k,[x,y,z,w,d]] of rings.entries()){
   for(let j=0;j<N;j++){
    const a=j*2*Math.PI/N,f=1+.034*Math.cos(6*a+k*.4)
    p.push(side*x+w*Math.cos(a)*f,y,z+d*Math.sin(a)*f)
    const l=k*N+j,r=k*N+(j+1)%N
    if(k)index.push(l-N,l,r-N,r-N,l,r)
   }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(index);geo.computeVertexNormals()
  add(geo,m)
 }
 function spike(m:T.Material,points:Point[],radius:number,tip=.002){
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
  const geo=new T.TubeGeometry(curve,12,1,8,false)
  const pos=geo.attributes.position
  for(let i=0;i<=12;i++){
   const center=curve.getPointAt(i/12),r=T.MathUtils.lerp(radius,tip,i/12)*(1+.042*Math.sin(i*4))
   for(let j=0;j<9;j++){
    const k=i*9+j
    const v=new T.Vector3().fromBufferAttribute(pos,k).sub(center).multiplyScalar(r).add(center)
    pos.setXYZ(k,v.x,v.y,v.z)
   }
  }
  geo.computeVertexNormals();add(geo,m)
 }
 const shell=(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,roll=0)=>{
  const part=add(new T.IcosahedronGeometry(1,1),m)
  part.position.set(x,y,z);part.scale.set(w,h,d);part.rotation.z=roll
  return part
 }
 form(hide,[[0,.76,0,.12,.18],[0,1.1,0,.51,.38],[0,1.53,0,.43,.34],[0,1.89,0,.61,.4],[0,2.3,0,.86,.48],[0,2.56,-.04,.83,.48],[0,2.8,-.04,.63,.42],[0,3.07,.14,.35,.31],[0,3.22,.18,.03,.03]])
 // Forward swept skull, recessed mouth and lower jaw.
 shell(plate,0,2.97,.42,.41,.38,.43)
 shell(black,0,2.775,.809,.256,.15,.23)
 shell(plate,0,2.89,.82,.258,.118,.27)
 shell(plate,0,2.65,.789,.24,.087,.26)
 spike(ridge,[[0,2.68,1],[0,2.56,.964],[0,2.48,.87]],.081)
 spike(ridge,[[0,2.93,.95],[0,3.21,.67],[0,3.47,.33]],.122)
 for(const s of [-1,1]){
  const point=(x:number,y:number,z:number):Point=>[x*s,y,z]
  part='body'
  spike(bone,[point(.24,3.17,.38),point(.51,3.35,.22),point(.626,3.55,.119),point(.46,3.83,.135)],.151)
  spike(plate,[point(.25,2.86,.63),point(.48,2.97,.4),point(.59,3.18,.17)],.13)
  spike(plate,[point(.04,3.01,.863),point(.28,3.127,.72),point(.52,3.24,.49)],.101)
  shell(lava,s*.176,2.986,.833,.091,.022,.039,s*.36)
  shell(black,s*.11,2.922,1.046,.041,.021,.035,-s*.35)
  for(let n=0;n<5;n++){
   const x=.026+n*.047,z=1.055-x*x*2.4
   spike(bone,[point(x,2.847,z),point(x,2.798,z+.009),point(x,2.753-(n===3?.055:0),z-.014)],.028)
   spike(bone,[point(x,2.674,z-.038),point(x,2.715,z-.015),point(x,2.748,z-.002)],.023)
  }
  for(let n=0;n<5;n++){
   const x=.36-.042*n,y=2.38-.244*n,z=.373-.026*n
   shell(plate,s*x,y,z,x*1.08,n===0?.237:.177,.17,s*.28)
   spike(lava,[point(.008,y-.142,z+.107),point(x*.93,y-.143,z+.106),point(x*1.71,y-.033,z+.055)],.019)
   spike(ridge,[point(x*1.43,y-.07,z+.09),point(x*1.9,y+.02,z-.021),point(x*2.04,y+.09,z-.13)],.048)
  }
  shell(plate,s*.853,2.543,-.008,.481,.38,.484,s*-.43)
  for(let i=0;i<4;i++){
   const x=.674+i*.148,y=2.77-.069*i
   spike(i===1?bone:ridge,[point(x,y,.026),point(x+.115,y+.165,-.088),point(x+.186,y+.425-i*.034,-.24)],.121)
  }
  part='arm'+s
  form(hide,[[1.18,.88,.23,.065,.042],[1.18,1.08,.2,.151,.156],[1.185,1.29,.089,.139,.14],[1.121,1.668,-.055,.237,.226],[1.068,1.834,-.08,.167,.168],[.989,2.1,.002,.254,.24],[.856,2.48,0,.267,.288],[.81,2.65,0,.078,.09]],s)
  shell(plate,s*1.198,1.544,.024,.227,.391,.214,s*.157)
  for(let i=0;i<3;i++)spike(plate,[point(1.288,1.36+.164*i,0),point(1.42,1.46+.164*i,-.046),point(1.485,1.69+.164*i,-.14)],.089)
  for(let i=0;i<4;i++){
   const x=1.056+.084*i
   spike(plate,[point(x,1.13,.236),point(x+.034,.943,.314),point(x+.023,.852,.366)],.064,.039)
   spike(bone,[point(x+.023,.854,.366),point(x,.764,.407),point(x-.032,.732,.507)],.046)
  }
  part='thigh'+s
  form(hide,[[.553,.025,.096,.194,.292],[.547,.155,.09,.183,.291],[.536,.336,-.115,.114,.142],[.48,.512,-.111,.184,.205],[.51,.72,.115,.191,.224],[.405,.982,.034,.29,.291],[.325,1.256,-.024,.24,.23],[.293,1.34,0,.036,.036]],s)
  shell(plate,s*.494,.998,.101,.221,.361,.237,s*.366)
  shell(ridge,s*.517,.697,.212,.183,.176,.155)
  shell(plate,s*.544,.419,.027,.133,.236,.137).rotation.x=.44
  for(let k=-1;k<=1;k++)spike(bone,[point(.55+.119*k,.142,.265),point(.55+.126*k,.112,.458),point(.55+.14*k,.014,.588)],.074)
 }
 part='body'
 spike(lava,[[0,2.56,.5],[0,2.225,.511],[0,2.06,.516],[0,1.52,.381]],.042)
 spike(hide,[[0,1.13,-.173],[.06,.72,-.824],[.163,.19,-1.56],[.341,.118,-2.423],[.118,.22,-3.14]],.3)
 for(let k=0;k<8;k++)spike(plate,[[0,2.94-k*.215,-.28],[0,3.077-k*.215,-.507],[0,3.142-k*.215,-.799]],.14)
 return beast
}
