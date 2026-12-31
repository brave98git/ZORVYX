import * as T from 'three'
import bytes from '../assets/roster.bin'
import raw from '../assets/roster.json'

type Vec=[number,number,number]
type Pose=[number,Record<string,Vec>]
type Manifest={
 entries:[string,string,string,number,number][]
 joints:Record<string,[string,...Vec]>[]
 cycles:Pose[][]
 roster:{name:string,height:number,selected:string[],colors:Record<string,string>}[]
 palette:Record<string,string>
}
const source=raw as unknown as Manifest
const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
let cursor=0
const sections=source.entries.map(([slot,joint,material,count,length])=>{
 const offset=cursor;cursor+=9*count+2*length
 return {slot,joint,material,count,length,offset}
})
if(cursor!==bytes.length)throw Error('Character mesh and manifest differ')

export function character(id:number,look:number[]=[]){
 const model=source.roster[id],beast=id===0
 const [hair=0,suit=0,accessory=0,dye=0,expression=0]=look
 const slots=new Set(model.selected)
 const colors={...source.palette,...model.colors}
 if(!beast){
  if(hair){slots.delete(model.selected[1]);slots.add(hair===1?'long':'bun')}
  if(suit){
   for(const k of ['guard','mantle','strap','coat','mail','tunic','sash'])slots.delete(k)
   for(const k of suit===1?['mail','tunic']:['coat','mantle'])slots.add(k)
  }
  if(accessory)slots.add(accessory===1?'circlet':'scarf')
  if(dye){
   const shade=dye===1?'952f36':'22679d'
   if(colors.sleeve===colors.cloth)colors.sleeve=shade
   colors.cloth=shade;colors.trim=dye===1?'642130':'123a67'
  }
  slots.delete('brow0');slots.delete('lips0')
  slots.add('brow'+expression);slots.add('lips'+expression)
 }
 const root=new T.Group(),body=new T.Group()
 root.name=model.name;root.add(body)
 const rig=source.joints[Number(beast)],nodes=new Map<string,T.Group>([['',body]])
 for(const [name,[parent,x,y,z]] of Object.entries(rig)){
  const joint=new T.Group();joint.name=name
  if(name==='head'&&!beast)joint.scale.set([1.03,.955,.98,1.08,.96,.95,.94,.965][id-1],[1.02,.96,1.04,1,.98,1.02,.96,1][id-1],1)
  joint.position.set(x,y,z)
  if(parent){const [,a,b,c]=rig[parent];joint.position.sub(new T.Vector3(a,b,c))}
  nodes.get(parent)!.add(joint);nodes.set(name,joint)
 }
 // Batch by joint and surface finish. All colours are linear in the GPU buffers.
 const groups=new Map<string,typeof sections>()
 for(const part of sections){
  if(!slots.has(part.slot))continue
  const m=part.material
  const finish=m==='ember'?'ember':['iron','steel','gold','ridge'].includes(m)?'metal':m==='eye'||m==='iris'||m==='gem'?'glass':'matte'
  const key=part.joint+':'+finish
  if(!groups.has(key))groups.set(key,[])
  groups.get(key)!.push(part)
 }
 for(const [key,parts] of groups){
  const [name,finish]=key.split(':'),[,x,y,z]=rig[name]
  const n=parts.reduce((sum,p)=>sum+p.count,0)
  const positions=new Float32Array(3*n),normals=new Int8Array(3*n),paint=new Uint8Array(3*n)
  const indices=new Uint16Array(parts.reduce((sum,p)=>sum+p.length,0))
  let start=0,index=0
  for(const p of parts){
   const color=new T.Color('#'+colors[p.material])
   let at=p.offset
   for(let j=0;j<p.count;j++){
    const i=(start+j)*3
    positions[i]=view.getInt16(at,true)/7900-x
    positions[i+1]=view.getInt16(at+2,true)/7900-y
    positions[i+2]=view.getInt16(at+4,true)/7900-z
    at+=6
    for(let axis=0;axis<3;axis++)normals[i+axis]=view.getInt8(at++)
    const shade=1-.115*(.5+.5*Math.sin(positions[i]*416+positions[i+1]*181+positions[i+2]*67))
    paint[i]=Math.round(color.r*255*shade);paint[i+1]=Math.round(color.g*255*shade);paint[i+2]=Math.round(color.b*255*shade)
   }
   for(let j=0;j<p.length;j++,at+=2)indices[index++]=start+view.getUint16(at,true)
   start+=p.count
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(new T.BufferAttribute(indices,1))
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setAttribute('normal',new T.BufferAttribute(normals,3,true))
  geo.setAttribute('color',new T.BufferAttribute(paint,3,true))
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:finish==='metal'?.39:finish==='glass'?.24:.68,metalness:finish==='metal'?.54:.035,emissive:finish==='ember'?0xff4004:0,emissiveIntensity:2.1})
  const mesh=new T.Mesh(geo,material);mesh.name=key;nodes.get(name)!.add(mesh)
 }
 const bounds=new T.Box3().setFromObject(body,true)
 const size=bounds.getSize(new T.Vector3())
 if(beast)body.scale.set(2.9/size.x,model.height/size.y,4.2/size.z)
 else body.scale.setScalar(model.height/size.y)
 body.position.y=-bounds.min.y*body.scale.y
 return root
}

// The saved Blender loop and the real-time animation share the same local joint poses.
export function runClip(root:T.Group){
 const heavy=root.name==='Krothar',frames=source.cycles[Number(heavy)]
 const tracks:T.KeyframeTrack[]=[],times=Array.from({length:frames.length+1},(_,i)=>i/30)
 const pelvis=root.getObjectByName('pelvis')!
 const positions:number[]=[]
 for(const name of Object.keys(frames[0][1])){
  const values:number[]=[]
  for(let i=0;i<=frames.length;i++){
   const [dy,pose]=frames[i%frames.length]
   const [x,y,z]=pose[name]
   values.push(...new T.Quaternion().setFromEuler(new T.Euler(x,y,z)).toArray())
   if(name==='pelvis')positions.push(0,pelvis.position.y+dy,0)
  }
  tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',times,values))
 }
 tracks.push(new T.VectorKeyframeTrack('pelvis.position',times,positions))
 return new T.AnimationClip('Run',-1,tracks)
}

export function gait(root:T.Group){
 const heavy=root.name==='Krothar',mixer=new T.AnimationMixer(root)
 const clip=runClip(root),run=mixer.clipAction(clip)
 run.setEffectiveWeight(0).play()
 let speed=0
 return (dt:number,metresPerSecond:number)=>{
  speed=T.MathUtils.damp(speed,metresPerSecond,metresPerSecond>speed?14:9,dt)
  const stride=(heavy?2.925:2.34)*root.children[0].scale.z
  run.setEffectiveWeight(T.MathUtils.smoothstep(speed,0,heavy?3:2.3))
  run.setEffectiveTimeScale(Math.min(1.58,Math.max(.44,speed*clip.duration/stride)))
  mixer.update(dt)
 }
}
