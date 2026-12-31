import {gait,runClip} from './rig'
import {animateCharacterGlb,CHARACTER_GLBS,createCharacterGlbInstance,disposeCharacterGlbInstance,type CharacterGlbStats} from './character-glb'
import * as T from 'three'
import {useEffect,useRef,useState} from 'react'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {asset,catalog} from './catalog'
import {plans,stairs,opening,dirs} from '../../../packages/game/src/manor'

export type LightPreset='studio'|'rim'|'day'|'night'
export type ModelInfo={tris:number;rigged:boolean;clips:string[];width:number;height:number;depth:number;isGlb:boolean}

function dispose(model:T.Object3D){
 if(model.userData.isGlb){disposeCharacterGlbInstance(model as T.Group);return}
 model.traverse(m=>{if(m instanceof T.Mesh){m.geometry.dispose();const mats=Array.isArray(m.material)?m.material:[m.material];mats.forEach(x=>x.dispose())}})
}
function countTris(root:T.Object3D):number{
 let total=0
 root.traverse(m=>{if(m instanceof T.Mesh){const g=m.geometry;if(g.index)total+=g.index.count/3;else if(g.attributes.position)total+=g.attributes.position.count/3}})
 return Math.round(total)
}
export async function download(id:number,look?:number[]){
 if(CHARACTER_GLBS[id]){
  const link=document.createElement('a')
  link.href=CHARACTER_GLBS[id].url;link.download=catalog[id]+'.glb';link.click();return
 }
 const model=asset(id,look)
 try{
  const data=await new GLTFExporter().parseAsync(model,{binary:true,animations:id<=8?[runClip(model,true),runClip(model)]:[]}) as ArrayBuffer
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}))
  link.download=catalog[id]+'.glb';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
 }catch{alert('Export failed. Please try again.')}finally{dispose(model)}
}
export function cutaway(){
 const model=new T.Group()
 plans.forEach((rows,f)=>rows.forEach((row,j)=>[...row].forEach((c,i)=>{
  if(c==='.')return
  const add=(x:number,y:number,z:number,w:number,h:number,d:number,col:number)=>{
   const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:col}))
   m.position.set(i-4+x,(f-1)*2.32+y,j-2.5+z);model.add(m)
  }
  if(stairs(c)){
   for(let k=0;k<8;k++)add(0,.045*k,.43-k*.12,.68,.06,.13,0xff802d)
  }else add(0,0,0,1,.08,1,'CVG'.includes(c)?0x467866:c==='J'?0x9869bb:0x426482)
  for(const [dx,dz] of dirs){
   const gap=opening(f,i,j,dx,dz)/7
   if(gap===1)continue
   for(const side of [-1,1]){
    const len=.5-gap/2,u=side*(.5-len/2)
    add(dx*.48+dz*u,.16,dz*.48+dx*u,dx?.04:len,.3,dz?.04:len,0xd8c4a0)
   }
  }
 })))
 const roof=new T.Group()
 function piece(x:number,y:number,z:number,w:number,h:number,d:number,color:number,geometry:T.BufferGeometry=new T.BoxGeometry()){
  const part=new T.Mesh(geometry,new T.MeshStandardMaterial({color}))
  part.position.set(x,y,z);part.scale.set(w,h,d);roof.add(part);return part
 }
 const slate=0x303c50,ashlar=0xb69a74
 piece(0,0,0,8.9,.09,4.15,ashlar)
 for(let k=0;k<12;k++)piece(0,.04+k*.058,0,8.88-k*.103,.06,4.12-k*.102,slate)
 for(const side of [-1,1]){
  for(const x of [-3.55,-1.8,1.8,3.55]){
   piece(x,.27,side*1.94,.46,.48,.36,ashlar)
   piece(x,.32,side*2.14,.28,.32,.03,0x374957)
   piece(x,.62,side*1.94,.43,.37,.43,slate,new T.ConeGeometry(1,1,4)).rotation.y=Math.PI/4
  }
  for(const x of [-3.87,3.87]){
   piece(x,.8,side*1.32,.28,.86,.3,0x783d2d)
   piece(x,1.23,side*1.32,.36,.09,.37,ashlar)
  }
 }
 piece(0,.62,1.78,1,1.3,.91,ashlar)
 piece(0,1.64,1.78,.84,.88,.84,slate,new T.ConeGeometry(1,1,4)).rotation.y=Math.PI/4
 piece(0,.84,2.26,.313,.08,.313,0xffdda0,new T.CylinderGeometry(1,1,1,24)).rotation.x=Math.PI/2
 piece(0,.94,2.31,.027,.21,.025,slate)
 piece(.064,.8,2.31,.16,.028,.025,slate).rotation.z=-.48
 roof.position.y=4.18;model.add(roof)
 model.rotation.x=.36;model.rotation.y=-.45;return model
}
function create(host:HTMLElement,onInfo?:(info:ModelInfo)=>void){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));host.append(renderer.domElement)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(35,1,.01,100)
 const controls=new OrbitControls(cam,renderer.domElement)
 controls.enablePan=false;controls.enableDamping=true;controls.autoRotateSpeed=.65
 controls.minDistance=1.2;controls.maxDistance=12
 const key=new T.DirectionalLight(0xffeed9,3.2);key.position.set(4,6,4)
 const fill=new T.DirectionalLight(0x7cc4ff,3.4);fill.position.set(-4,2.5,-4)
 const rim=new T.DirectionalLight(0xff5a1a,2.6);rim.position.set(3,-1,-2)
 const hemi=new T.HemisphereLight(0xe4eeff,0x4a3b38,1.35)
 scene.add(key,fill,rim,hemi)
 const grid=new T.GridHelper(6,12,0x4b5568,0x252d3d)
 grid.position.y=-.94;grid.visible=true;scene.add(grid)
 let skel:T.SkeletonHelper|undefined
 let model:T.Group|undefined,zoom=0,active=false,turn=false,wire=false,showSkel=false
 let moving=0,speedMult=1,loadToken=0
 let animate:((dt:number,mps:number,mult?:number)=>void)|undefined
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 const target=new T.Vector3(0,0,4)
 function applyLight(preset:LightPreset){
  if(preset==='day'){
   key.color.setHex(0xfff5e4);key.intensity=3.4;fill.color.setHex(0xb8dcff);fill.intensity=2.1;rim.color.setHex(0xffd2a1);rim.intensity=1.4;hemi.color.setHex(0xffffff);hemi.groundColor.setHex(0x8e8373);hemi.intensity=1.8;renderer.toneMappingExposure=1.18
  }else if(preset==='night'){
   key.color.setHex(0x9cbcff);key.intensity=1.8;fill.color.setHex(0x3a64b8);fill.intensity=2.5;rim.color.setHex(0xff4f1a);rim.intensity=3.4;hemi.color.setHex(0x4b6391);hemi.groundColor.setHex(0x16121b);hemi.intensity=1.0;renderer.toneMappingExposure=1.05
  }else if(preset==='rim'){
   key.color.setHex(0xffe1c4);key.intensity=2.1;fill.color.setHex(0x4fc3ff);fill.intensity=4.4;rim.color.setHex(0xff5214);rim.intensity=4.8;hemi.color.setHex(0x9cb6db);hemi.groundColor.setHex(0x281f24);hemi.intensity=1.0;renderer.toneMappingExposure=1.15
  }else{
   key.color.setHex(0xffeed9);key.intensity=3.2;fill.color.setHex(0x7cc4ff);fill.intensity=3.4;rim.color.setHex(0xff5a1a);rim.intensity=2.6;hemi.color.setHex(0xe4eeff);hemi.groundColor.setHex(0x4a3b38);hemi.intensity=1.35;renderer.toneMappingExposure=1.2
  }
 }
 function size(){
  if(!host.clientWidth||!host.clientHeight)return
  cam.aspect=host.clientWidth/Math.max(1,host.clientHeight);cam.updateProjectionMatrix()
  renderer.setSize(host.clientWidth,host.clientHeight)
  target.z=4/Math.min(cam.aspect,1)
 }
 const ro=new ResizeObserver(size);ro.observe(host);size()
 const io=new IntersectionObserver(([e])=>active=e.isIntersecting);io.observe(host)
 let last=performance.now()
 renderer.setAnimationLoop(now=>{
  if(!active||!host.clientWidth)return
  const dt=Math.min(.1,(now-last)/1000);last=now
  if(zoom>0){cam.position.lerp(target,reduced?1:1-Math.exp(-10*dt));zoom-=dt}
  animate?.(dt,moving,speedMult)
  controls.autoRotate=turn;controls.update(dt);renderer.render(scene,cam)
 })
 controls.addEventListener('start',()=>zoom=0)
 function setWire(v:boolean){wire=v;model?.traverse(m=>{if(m instanceof T.Mesh){const mats=Array.isArray(m.material)?m.material:[m.material];mats.forEach(mat=>{mat.wireframe=v})}})}
 function resetView(){cam.position.set(.85,.22,target.z*1.12);controls.target.set(0,0,0);zoom=1}
 function attachBody(body:T.Group,isAnim:boolean,isGlb=false,heavy=false){
  if(skel){scene.remove(skel);skel.dispose();skel=undefined}
  if(model){scene.remove(model);dispose(model)}
  model=new T.Group()
  if(isGlb)model.userData.isGlb=true
  animate=isGlb?animateCharacterGlb(body,heavy):isAnim?(dt:number,mps:number,mult=1)=>gaitFn?.(dt*mult,mps):undefined
  const gaitFn=!isGlb&&isAnim?gait(body):undefined
  const b=new T.Box3().setFromObject(body)
  const sz=b.getSize(new T.Vector3())
  const scaleFactor=isGlb?1.66/Math.max(sz.y,0.001):2.05/Math.max(sz.x,sz.y,sz.z)
  body.position.sub(b.getCenter(new T.Vector3()))
  model.add(body);model.scale.setScalar(scaleFactor)
  scene.add(model);setWire(wire)
  grid.position.y=-(sz.y*scaleFactor)/2
  const stats=body.userData.stats as CharacterGlbStats|undefined
  if(stats?.rigged){
   skel=new T.SkeletonHelper(body);skel.visible=showSkel;scene.add(skel)
  }
  onInfo?.({
   tris:stats?.tris??countTris(body),
   rigged:Boolean(stats?.rigged||(!isGlb&&isAnim)),
   clips:stats?.clips??(!isGlb&&isAnim?['Idle','Walk','Run']:[]),
   width:stats?.width??Number(sz.x.toFixed(2)),
   height:stats?.height??Number(sz.y.toFixed(2)),
   depth:stats?.depth??Number(sz.z.toFixed(2)),
   isGlb,
  })
  resetView()
 }
 return {load(id:number,look?:number[]){
  const token=++loadToken
  if(CHARACTER_GLBS[id]){
   void createCharacterGlbInstance(id).then(body=>{
    if(token!==loadToken){disposeCharacterGlbInstance(body);return}
    attachBody(body,true,true,id===0)
   }).catch(()=>{
    if(token!==loadToken)return
    attachBody(asset(id,look),true,false,id===0)
   })
   return
  }
  const body=id===-1?cutaway():asset(id,look)
  attachBody(body,id>=0&&id<=8,false,id===0)
 },setWire,setGrid:(v:boolean)=>{grid.visible=v},setSkel:(v:boolean)=>{showSkel=v;if(skel)skel.visible=v},setLight:applyLight,setSpeed:(v:number)=>{speedMult=v},resetView,run:(v:number)=>{moving=v},rotate:(v:boolean)=>{turn=v},destroy(){
  loadToken++
  io.disconnect();ro.disconnect();renderer.setAnimationLoop(null);controls.dispose();if(skel){skel.dispose();skel=undefined}if(model)dispose(model);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
 }}
}
export function Viewer({id,look,rotate=false,wire=false,grid=true,skeleton=false,running=0,speed=1,lightPreset='studio',resetKey=0,onInfo}:{id:number,look?:number[],rotate?:boolean,wire?:boolean,grid?:boolean,skeleton?:boolean,running?:number,speed?:number,lightPreset?:LightPreset,resetKey?:number,onInfo?:(info:ModelInfo)=>void}){
 const ref=useRef<HTMLDivElement>(null),view=useRef<ReturnType<typeof create>|null>(null)
 const [error,failed]=useState(false)
 const infoRef=useRef(onInfo);infoRef.current=onInfo
 useEffect(()=>{try{view.current=create(ref.current!,info=>infoRef.current?.(info))}catch{failed(true)}
 return ()=>view.current?.destroy()},[])
 useEffect(()=>view.current?.load(id,look),[id,look])
 useEffect(()=>view.current?.run(running),[running])
 useEffect(()=>view.current?.setSpeed(speed),[speed])
 useEffect(()=>view.current?.rotate(rotate),[rotate])
 useEffect(()=>view.current?.setWire(wire),[wire,id])
 useEffect(()=>view.current?.setGrid(grid),[grid])
 useEffect(()=>view.current?.setSkel(skeleton),[skeleton])
 useEffect(()=>view.current?.setLight(lightPreset),[lightPreset])
 useEffect(()=>{if(resetKey>0)view.current?.resetView()},[resetKey])
 return <div className="stage" ref={ref}>{error&&'Enable WebGL to view this model.'}</div>
}
export function previews(){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
 renderer.setSize(480,320)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1.5,.1,10)
 cam.position.set(0,0,4)
 const light=new T.DirectionalLight(0xffdfbf,3);light.position.set(-2,3,4)
 scene.add(light,new T.HemisphereLight(0xffffff,0x99caff,2))
 const images=catalog.slice(9).map((_,i)=>{
  const g=asset(i+9),pivot=new T.Group()
  g.position.sub(new T.Box3().setFromObject(g).getCenter(new T.Vector3()))
  pivot.add(g);pivot.rotation.set(.12,-.3,-.8)
  const box=new T.Box3().setFromObject(pivot)
  pivot.scale.setScalar(1.86/box.getSize(new T.Vector3()).y)
  scene.add(pivot);renderer.render(scene,cam)
  const url=renderer.domElement.toDataURL();scene.remove(pivot);dispose(g);return url
 })
 renderer.dispose();return images
}
