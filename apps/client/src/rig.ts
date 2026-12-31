import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function armour(g:T.Group,variant:number,plate:boolean,cloth:string){
 const metal=new T.MeshStandardMaterial({color:0x525967,metalness:.58,roughness:.39})
 const brass=new T.MeshStandardMaterial({color:0xbe9456,metalness:.52,roughness:.45})
 const hide=new T.MeshStandardMaterial({color:0x422c26,roughness:.7})
 const leather=new T.MeshStandardMaterial({color:0x211d22,roughness:.62})
 const textile=new T.MeshStandardMaterial({color:cloth,roughness:.89})
 function fit(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number){
  const mesh=new T.Mesh(geo,m);mesh.position.set(x,y,z);g.add(mesh);return mesh
 }
 // Elliptical armour sections with a raised central ridge.
 function shell(m:T.Material,rings:number[][],tilt=0){
  const positions=[],indices=[]
  for(const [j,[y,rx,rz]] of rings.entries())for(let i=0;i<32;i++){
   const a=i*Math.PI/16,x=rx*Math.cos(a),front=Math.max(0,Math.sin(a))**9
   positions.push(x,y+tilt*x-.025*front,rz*Math.sin(a)+.014*front)
   if(j){
    const a=(j-1)*32+i,b=(j-1)*32+(i+1)%32
    indices.push(a,a+32,b,b,a+32,b+32)
   }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals()
  fit(geometry,m,0,0,0)
 }
 const coat=plate?metal:variant===3?leather:textile
 shell(coat,[[1,.151,.103],[1.14,.153,.107],[1.27,.19,.128],[1.37,.202,.14],[1.445,.181,.111],[1.499,.086,.079]])
 shell(plate?metal:hide,[[1.448,.174,.126],[1.516,.112,.099],[1.535,.087,.082]])
 shell(brass,[[1.51,.122,.106],[1.522,.107,.098]])
 for(let i=0;i<3;i++){
  const y=1.039+i*.065,r=.158+i*.009
  shell(plate?metal:leather,[[y,r,.119+i*.006],[y+.067,r-.005,.115+i*.006]])
  shell(plate?brass:hide,[[y,r+.001,.12+i*.006],[y+.008,r+.001,.12+i*.006]])
 }
 shell(hide,[[.947,.175,.122],[1.028,.164,.119]],.12)
 for(const side of [-1,1]){
  const strap=fit(new T.BoxGeometry(.046,.421,.022),hide,side*.045,1.298,.156)
  strap.rotation.z=side*.57
  for(let k=0;k<4;k++)fit(new T.SphereGeometry(.0055,6,4),brass,side*(.097-.024*k),1.22+.036*k,.17)
  const pouch=fit(new T.BoxGeometry(.088,.105,.057),hide,side*.134,.933,.094)
  pouch.rotation.y=side*.45
  fit(new T.BoxGeometry(.087,.033,.061),leather,side*.134,.969,.1).rotation.y=side*.45
  fit(new T.SphereGeometry(.009,8,6),brass,side*.14,.96,.13)
  if(plate){
   for(let j=0;j<3;j++){
    const cap=fit(new T.SphereGeometry(1,20,9,0,Math.PI*2,0,1.65),j===1?brass:metal,side*(.191+j*.01),1.407-j*.029,0)
    cap.name='arm'+side;cap.scale.set(.103-j*.005,.087,.113-j*.006);cap.rotation.z=-side*.32
   }
  }
 }
 fit(new T.BoxGeometry(.068,.055,.022),brass,0,.968,.145)
 fit(new T.BoxGeometry(.047,.033,.023),leather,0,.968,.146)
}

export function rig(g:T.Group,monster:boolean){
 const joints=new Map<string,T.Group>()
 function joint(name:string,x:number,y:number,parent=g){
  const j=new T.Group();j.name=name;j.position.set(x,y,0);parent.add(j);joints.set(name,j);return j
 }
 const original=[...g.children]
 for(const s of [-1,1]){
  const hip=joint('thigh'+s,s*(monster?.43:.08),monster?1.13:.91)
  const arm=joint('arm'+s,s*(monster?.84:.175),monster?2.46:1.415)
  if(!monster){
   joint('shin'+s,s*.017,-.4,hip)
   joint('forearm'+s,s*.075,-.27,arm)
  }
 }
 for(const m of original){
  if(!(m instanceof T.Mesh))continue
  const j=joints.get(m.name)
  if(j)j.attach(m)
 }
 // Combine fixed surfaces per joint and material to keep draw calls down.
 for(const node of [g,...joints.values()]){
  const batches=new Map<T.Material,T.Mesh[]>()
  for(const mesh of node.children)if(mesh instanceof T.Mesh&&!mesh.geometry.attributes.color){
   if(!batches.has(mesh.material))batches.set(mesh.material,[])
   batches.get(mesh.material)!.push(mesh)
  }
  for(const [material,list] of batches){
   if(list.length<2)continue
   const parts=list.map(m=>{
    m.updateMatrix()
    const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()
    geo.deleteAttribute('uv')
    return geo.applyMatrix4(m.matrix)
   })
   const joined=mergeGeometries(parts)
   if(joined){node.remove(...list);node.add(new T.Mesh(joined,material))}
   parts.forEach(p=>p.dispose())
  }
 }
}
export function gait(root:T.Group){
 const sides=[-1,1].map(s=>({s,hip:root.getObjectByName('thigh'+s)!,knee:root.getObjectByName('shin'+s),arm:root.getObjectByName('arm'+s)!,elbow:root.getObjectByName('forearm'+s)}))
 const heavy=root.name==="Krothar"
 let phase=0,weight=0
 return (dt:number,speed:number,time:number)=>{
  weight=T.MathUtils.damp(weight,Math.min(1,speed*.33),10,dt)
  phase+=dt*(heavy?.72:1)*(7+Math.min(6,speed))
  const swing=Math.sin(phase)*weight
  for(const {s,hip,knee,arm,elbow} of sides){
   hip.rotation.x=-s*swing*(heavy?.35:.52)-.075*weight
   if(knee)knee.rotation.x=weight*(.14+.65*Math.max(0,s*Math.cos(phase)))
   arm.rotation.x=s*swing*(heavy?.32:.46)+(heavy?-.085:.095)
   arm.rotation.z=s*(.012+.027*weight)
   if(elbow)elbow.rotation.x=-.22-weight*.6
  }
  root.position.y=.041*Math.abs(swing)+.002*Math.sin(time*2)
  root.rotation.x=(heavy?.052:.12)*weight
 }
}
