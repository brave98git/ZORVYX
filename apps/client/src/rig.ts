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
   const skin=p.material==='skin'&&name==='head'
   const cloth=['cloth','sleeve','pants','trim','leather','hide'].includes(p.material)
   const armoured=['scale','bone','ridge','muscle'].includes(p.material)
   let at=p.offset
   for(let j=0;j<p.count;j++){
    const i=(start+j)*3
    positions[i]=view.getInt16(at,true)/7900-x
    positions[i+1]=view.getInt16(at+2,true)/7900-y
    positions[i+2]=view.getInt16(at+4,true)/7900-z
    at+=6
    for(let axis=0;axis<3;axis++)normals[i+axis]=view.getInt8(at++)
    const u=positions[i]+x,v=positions[i+1]+y,w=positions[i+2]+z
    // Warm the bridge and cheeks, shade the eye sockets and hairline, and
    // vary the leather, seam edges and chitin without adding texture requests.
    const grain=Math.sin(u*416+v*181+w*67)
    let shade=.944-.056*grain,blush=0
    if(skin&&w>0){
     const relief=(a:number,b:number,s:number,h:number)=>Math.exp(-(((Math.abs(u)-a)/s)**2+((v-b)/h)**2))
     blush=.23*relief(.041,1.647,.026,.016)+.18*relief(.004,1.634,.012,.013)
     shade-=.24*relief(.031,1.677,.023,.011)+.19*relief(.011,1.621,.014,.009)+.12*relief(.05,1.72,.032,.026)
    }
    if(cloth)shade+=.055*Math.sin(87*v+23*w)+.043*Math.sin(131*u-36*v)
    if(armoured)shade+=.142*Math.cos(49*u-19*v)*Math.sin(w*38)+normals[i+1]*.0012
    paint[i]=Math.min(255,Math.round(color.r*255*(shade+blush*.24)))
    paint[i+1]=Math.min(255,Math.round(color.g*255*(shade-blush)))
    paint[i+2]=Math.min(255,Math.round(color.b*255*(shade-blush*.65)))
   }
   for(let j=0;j<p.length;j++,at+=2)indices[index++]=start+view.getUint16(at,true)
   start+=p.count
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(new T.BufferAttribute(indices,1))
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setAttribute('normal',new T.BufferAttribute(normals,3,true))
  geo.setAttribute('color',new T.BufferAttribute(paint,3,true))
  const material=beast
    ?new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:finish==='metal'?42:10,
      specular:finish==='metal'?0x555555:0x151515,emissive:finish==='ember'?0xff4004:0,emissiveIntensity:2.1})
    :new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:finish==='metal'?.39:finish==='glass'?.24:.68,metalness:finish==='metal'?.54:.035,emissive:finish==='ember'?0xff4004:0,emissiveIntensity:2.1})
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
// One double-support walking cycle. Solve the planted ankle first, then the two leg links.
function walkFrame(t:number,heavy:boolean):Pose{
 const phase=2*Math.PI*t,twist=Math.cos(phase),sway=Math.sin(phase)
 const dy=(heavy?-.058:-.028)-.022*Math.cos(phase*2)
 const pose:Record<string,Vec>={
  pelvis:[0,-.095*twist,.044*sway],
  chest:[heavy?.073:.046,.205*twist,-.066*sway],
  head:[-.045,-.109*twist,.022*sway]
 }
 for(const side of [-1,1]){
  const u=(t+(side===1?0:.5))%1
  const swing=Math.max(0,(u-.59)/.41),arc=Math.sin(swing*Math.PI)
  const stride=heavy?1.8:1.38
  const z=stride*(u<.59?.295-u:-.295*Math.cos(Math.PI*swing)-.045*Math.sin(2*Math.PI*swing))
  const lift=(heavy?.175:.135)*arc**2
  const a=heavy?.415:.405,b=heavy?.576:.4,down=a+b+dy-lift
  const knee=Math.acos(T.MathUtils.clamp((down**2+z*z-a*a-b*b)/(2*a*b),-1,1))
  const hip=-Math.atan2(z,down)-Math.atan2(b*Math.sin(knee),a+b*Math.cos(knee))
  const upper=heavy?.273:.025,lower=heavy?.258:.045
  pose['thigh'+side]=[hip+upper,0,.012*side]
  pose['shin'+side]=[knee-upper-lower,0,0]
  pose['foot'+side]=[-hip-knee+lower+(heavy?.15:.43)*arc*arc*Math.cos(swing*Math.PI),0,0]
  const arm=Math.cos(2*Math.PI*(u-.04))
  pose['arm'+side]=[(heavy?.25:.39)*arm+.06,-.1*side,.077*side]
  pose['forearm'+side]=[-.31+.15*arm,.07*side,0]
 }
 if(heavy)for(let i=0;i<6;i++)pose['tail'+i]=[.011*Math.sin(phase*2-.57*i),.055*Math.sin(phase-.55*i),0]
 return [dy+(heavy?.039:.012),pose]
}
export function runClip(root:T.Group,walk=false){
 const heavy=root.name==='Krothar'
 const frames=walk?Array.from({length:30},(_,i)=>walkFrame(i/30,heavy)):source.cycles[Number(heavy)]
 const tracks:T.KeyframeTrack[]=[],times=Array.from({length:frames.length+1},(_,i)=>i/30)
 const pelvis=root.getObjectByName('pelvis')!
 const positions:number[]=[]
 for(const name of Object.keys(frames[0][1])){
  const values:number[]=[]
  for(let i=0;i<=frames.length;i++){
   const [dy,pose]=frames[i%frames.length]
   const [x,y,z]=pose[name]
   values.push(...new T.Quaternion().setFromEuler(new T.Euler(x,y,z)).toArray())
   if(name==='pelvis')positions.push(walk?.031*Math.sin(2*Math.PI*(i%frames.length)/frames.length):0,pelvis.position.y+dy,0)
  }
  tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',times,values))
 }
 tracks.push(new T.VectorKeyframeTrack('pelvis.position',times,positions))
 return new T.AnimationClip(walk?'Walk':'Run',-1,tracks)
}

export function gait(root:T.Group){
 const heavy=root.name==='Krothar',mixer=new T.AnimationMixer(root)
 const run=mixer.clipAction(runClip(root)),walk=mixer.clipAction(runClip(root,true))
 walk.setEffectiveWeight(0).play()
 run.setEffectiveWeight(0).play()
 const chest=root.getObjectByName('chest')!
 const neck=root.getObjectByName('head')!
 const chestY=chest.position.y,neckZ=neck.position.z
 let speed=0,phase=0,clock=root.id%17
 return (dt:number,metresPerSecond:number)=>{
  speed=T.MathUtils.damp(speed,metresPerSecond,metresPerSecond>speed?14:11,dt)
  const strideScale=root.children[0].scale.z*root.scale.z
  const fast=T.MathUtils.smoothstep(speed,heavy?2.05:1.8,heavy?3.4:2.85)
  const weight=T.MathUtils.smoothstep(speed,0,.95)
  const stride=T.MathUtils.lerp(heavy?1.8:1.38,heavy?2.925:2.34,fast)*strideScale
  phase=(phase+dt*speed/stride)%1
  // Phase lock both clips so the same foot stays planted during a transition.
  for(const [action,mix] of [[walk,1-fast],[run,fast]] as const){
   action.time=phase*action.getClip().duration
   action.setEffectiveWeight(mix*weight)
  }
  mixer.update(0)
  clock+=dt
  const breath=Math.sin(clock*(heavy?2.56:1.82))*(1-weight)
  chest.position.y=chestY+breath*(heavy?.021:.007)
  chest.scale.z=1+.012*breath
  neck.position.z=neckZ+.004*breath
 }
}
