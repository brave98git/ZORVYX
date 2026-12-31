import {gait,runClip} from './rig'
import * as T from 'three'
import {useEffect,useRef,useState} from 'react'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {asset,catalog} from './catalog'
import {plans,stairs,opening,dirs} from '../../../packages/game/src/manor'
function dispose(model:T.Object3D){
 model.traverse(m=>{if(m instanceof T.Mesh){m.geometry.dispose();m.material.dispose()}})
}
export async function download(id:number,look?:number[]){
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
 // Exploded mansard roof with paired dormers, chimneys and central clock.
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
function create(host:HTMLElement){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));host.append(renderer.domElement)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(35,1,.01,100)
 const controls=new OrbitControls(cam,renderer.domElement)
 controls.enablePan=false;controls.enableDamping=true;controls.autoRotateSpeed=.65
 const light=(x:number,y:number,z:number,c:number,k:number)=>{
 const l=new T.DirectionalLight(c,k);l.position.set(x,y,z);scene.add(l)
 }
 light(4,6,3,0xffecd2,3);light(-4,2,-4,0x61bbff,5);light(3,-1,-1,0xff5b17,3)
 scene.add(new T.HemisphereLight(0xdceaff,0x997576,1.75))
 let model:T.Group|undefined,zoom=0,active=false,turn=false,wire=false
 let moving=0,animate:ReturnType<typeof gait>|undefined
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 const target=new T.Vector3(0,0,4)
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
 animate?.(dt,moving)
 controls.autoRotate=turn;controls.update(dt);renderer.render(scene,cam)
 })
 controls.addEventListener('start',()=>zoom=0)
 function setWire(v:boolean){wire=v;model?.traverse(m=>{if(m instanceof T.Mesh)m.material.wireframe=v})}
 return {load(id:number,look?:number[]){
 if(model){scene.remove(model);dispose(model)}
 model=new T.Group()
 const body=id===-1?cutaway():asset(id,look)
 animate=id>=0&&id<=8?gait(body):undefined
 const b=new T.Box3().setFromObject(body)
 body.position.sub(b.getCenter(new T.Vector3()))
 model.add(body);model.scale.setScalar(2.1/Math.max(...b.getSize(new T.Vector3()).toArray()))
 scene.add(model);setWire(wire)
 cam.position.set(.8,.17,target.z*1.34);controls.target.set(0,0,0);zoom=1
 },setWire,run:(v:number)=>{moving=v},rotate:(v:boolean)=>{turn=v},destroy(){
 io.disconnect();ro.disconnect();renderer.setAnimationLoop(null);controls.dispose();if(model)dispose(model);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
 }}
}
export function Viewer({id,look,rotate=false,wire=false,running=0}:{id:number,look?:number[],rotate?:boolean,wire?:boolean,running?:number}){
 const ref=useRef<HTMLDivElement>(null),view=useRef<ReturnType<typeof create>|null>(null)
 const [error,failed]=useState(false)
 useEffect(()=>{try{view.current=create(ref.current!)}catch{failed(true)}
 return ()=>view.current?.destroy()},[])
 useEffect(()=>view.current?.load(id,look),[id,look])
 useEffect(()=>view.current?.run(running),[running])
 useEffect(()=>view.current?.rotate(rotate),[rotate])
 useEffect(()=>view.current?.setWire(wire),[wire,id])
 return <div className="stage" ref={ref}>{error&&'Enable WebGL to view this model.'}</div>
}
// Render all previews with one temporary context, then release the GPU resources.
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

