import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {finishes,materialLibrary,detailPlanes} from './finishes'
import {bend,lifts,doors,plans,tile,opening,stairs,lower,height,names,furniture} from '../../../packages/game/src/manor'
export function buildMansion(scene:T.Scene){
 const groups=plans.map(()=>new T.Group())
 const cube=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,16),orb=new T.SphereGeometry(1,12,8)
 const bevel=new RoundedBoxGeometry(1,1,1,1,.064)
 const ceiling=cube.clone(),trim=new RoundedBoxGeometry(1,1,1,1,.135)
 const light=0xffcc80,wood=0x492c21,oak=0x875339,gold=0xc49752,stone=0xc4b293,black=0x161d22
 const decks:T.Mesh[]=[]
 const palette:Record<string,number>={A:0x405c66,L:0x476354,H:0x654440,M:0x745569,O:0x293854,X:0x654432,G:0x457562,C:0x426046,D:0x883d39,F:0x48636c,P:0x64615a}
 const material=materialLibrary(Object.values(palette))
 const board=new RoundedBoxGeometry(1,1,1,1,.034)
 const gates=doors.map(({x,z,floor},i)=>{
 const gate=new T.Group(),width=i<3?1.8:3
 gate.position.set(x,floor*height,z);if(x%7===0)gate.rotation.y=Math.PI/2
 const plank=(x:number,y:number,w:number,h:number,d:number,color:number)=>{
 const m=new T.Mesh(board,material(color));m.scale.set(w,h,d);m.userData.original=h
 m.position.set(x,y,0);gate.add(m);return m
 }
 for(let k=0;k<8;k++)plank(width*((k+.5)/8-.5),1.75,width/8-.01,3.5,.12,k%2?wood:oak)
 for(const y of [.4,3])plank(0,y,width,.14,.16,black)
 for(const side of [-1,1])plank(0,1.68,.16,Math.hypot(width-.25,2.1),.22,0xb6773d).rotation.z=side*Math.atan((width-.25)/2.1)
 groups[floor].add(gate);return gate
 })
 const casters:T.Mesh[][]=plans.map(()=>[])
 const cull:((floor:number,frustum:T.Frustum,eye:T.Vector3,refresh:boolean)=>void)[]=[]
 plans.forEach((rows,f)=>{
 const g=groups[f];g.position.y=f*height;scene.add(g)
 const decals=detailPlanes(g)
 const batches=new Map<T.BufferGeometry,Map<number,T.Matrix4[]>>()
 const tmp=new T.Object3D()
 function box(x:number,y:number,z:number,w:number,h:number,d:number,col:number,geo:T.BufferGeometry=cube,ry=0,rx=0){
 if(geo===cube&&y>4.1)geo=ceiling
 tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,0);tmp.updateMatrix()
 if(!batches.has(geo))batches.set(geo,new Map())
 const b=batches.get(geo)!
 if(!b.has(col))b.set(col,[])
 b.get(col)!.push(tmp.matrix.clone())
 }
 // A single instanced pool of warm light beneath the chandeliers.
 const shade=document.createElement('canvas');shade.width=shade.height=128
 const wash=shade.getContext('2d')!,gradient=wash.createRadialGradient(64,64,1,64,64,64)
 gradient.addColorStop(0,'#ffb65e40');gradient.addColorStop(1,'#ff8e3400')
 wash.fillStyle=gradient;wash.fillRect(0,0,128,128)
 const pools=new T.InstancedMesh(new T.PlaneGeometry(6.9,6.9),new T.MeshBasicMaterial({map:new T.CanvasTexture(shade),transparent:true,depthWrite:false,blending:T.AdditiveBlending}),54)
 pools.count=0;g.add(pools)
 const signs=new Set<string>()
 rows.forEach((row,j)=>[...row].forEach((c,i)=>{
 if(c==='.')return
 const x=i*7+3.5,z=j*7+3.5,color=palette[c]??0x746253
 const outside='CVE'.includes(c)
 if(!stairs(c)){
 const lift=lifts.find(l=>l.x>x-3.5&&l.x<x+3.5&&l.z===z)
 const slab=(y:number,h:number,col:number)=>{
 if(!lift){box(x,y,z,7,h,7,col);return}
 box(x+1.55,y,z,3.9,h,7,col);box(x-3.15,y,z,.7,h,7,col)
 for(const side of [-1,1])box(lift.x,y,z+side*2.3,2.2,h,2.4,col)
 }
 slab(-.09,.18,c==='C'?finishes.lawn:outside?finishes.slate:f===2?wood:finishes.floor)
 if(lift){
 for(const side of [-1,1])for(const a of [-1,1])box(lift.x+a*1.08,2.3,z+side*1.08,.075,4.6,.075,gold,round)
 const deck=new T.Mesh(new T.CylinderGeometry(1.17,1.17,.09,32),new T.MeshStandardMaterial({color:0x288e98,emissive:0x124650}))
 deck.position.set(lift.x,-.015,z);g.add(deck);decks.push(deck)
 const rim=new T.Mesh(new T.TorusGeometry(1.04,.033,8,40),new T.MeshBasicMaterial({color:0x7dffff}))
 rim.rotation.x=Math.PI/2;rim.position.y=.06;deck.add(rim)
 if(f===2)box(lift.x,4.407,z,2.2,.028,2.2,wood)
 }
 if(!outside){
 if(!lift)decals.scuff(x-1,.044,z+.43,1.25,1.7,i+j*2)
 slab(4.407,.028,c==='G'?0x6c9ca2:0x483831)
 for(const n of [-3.38,3.38]){
 box(x+n,4.31,z,.24,.24,7,wood);box(x,4.31,z+n,6.76,.24,.24,wood)
 box(x+n,4.17,z,.18,.04,7,gold)
 }
 if(!lift)box(x,.012,z,5.8,.018,5.8,'HFMART'.includes(c)?finishes.rug:color)
 if(!lift)for(const n of [-2.74,2.74]){
 box(x+n,.026,z,.04,.01,5.5,gold);box(x,.026,z+n,5.5,.01,.04,gold)
 }
 if(!lift)pools.setMatrixAt(pools.count++,new T.Matrix4().makeRotationX(-Math.PI/2).setPosition(x,.038,z))
 if('AHF'.includes(c)){
 for(let k=0;k<12;k++){
 const a=k*Math.PI/6,cs=Math.cos(a),sn=Math.sin(a)
 box(x+cs*.78,3.44,z+sn*.78,.37,.038,.038,gold,cube,-a)
 box(x+cs*.95,3.53,z+sn*.95,.046,.23,.046,stone,round)
 box(x+cs*.95,3.69,z+sn*.95,.044,.093,.044,light,orb)
 box(x+cs*.69,3.28,z+sn*.69,.047,.17,.047,0x98c8d9,orb)
 }
 }
 box(x,4,z,.036,.95,.036,gold)
 box(x,3.51,z,.66,.1,.66,gold,round)
 for(let k=0;k<6;k++)box(x+.54*Math.cos(k*1.047),3.68,z+.54*Math.sin(k*1.047),.084,.19,.084,light,orb)
 }else{
 if(c==='C'){
 box(x,.012,z,7,.02,2,finishes.slate)
 for(const s of [-1,1])box(x,.012,z+s*2.25,2,.02,2.5,finishes.slate)
 }
 decals.debris(x-1.6,.032,z+1.6,2.1,2.5,i+j)
 if(c==='C'||c==='V'){
  const u=x+2,v=z+2
  decals.contact(u,.031,v,3.35,3.35)
  if(c==='V'||((i+j)%3===1&&!(j===0&&i===1))){
   for(const [r,y,h] of [[.32,.12,.24],[.2,.33,.23],[.12,.5,.21],[.069,1.62,2.28],[.155,2.73,.16],[.29,2.86,.09],[.28,3.45,.09],[.17,3.55,.13],[.077,3.7,.23]])box(u,y,v,r,h,r,black,round)
   box(u,3.15,v,.34,.53,.34,light,bevel)
   for(const a of [-1,1])for(const b of [-1,1])box(u+.18*a,3.15,v+.18*b,.033,.56,.033,black)
   decals.glow(u,.033,v,4,4)
  }
 }
 if(c==='C'){
 if((j!==0||i!==1)&&(i+j)%3!==1){
   box(x+2,1.13,z+2,.18,2.26,.18,wood,round)
   for(let k=0;k<7;k++)box(x+2+.46*Math.sin(k*4),2.01+.26*k,z+2+.46*Math.cos(k*4),.89,1.03,.92,k%2?0x224635:0x365637,orb)
  }
 }
 }
 if(furniture.includes(c)){
 decals.contact(x+2.24,.046,z-1.92,2.9,4.4)
 for(const a of [-1,1])for(const b of [-1,1])box(x+2.24+a*.52,.38,z-1.92+b*1.05,.072,.76,.072,oak,round)
 for(const y of [.14,.44,.72]){
  box(x+1.62,y,z-1.92,.077,.047,2.38,oak,bevel)
  if(y>.2)for(const k of [-1,1])box(x+1.559,y-.124,z-1.92+.55*k,.049,.045,.075,gold,orb)
 }
 const bed='RrbdMZ'.includes(c),shelf='LUX'.includes(c)
 box(x+2.24,.38,z-1.92,1.25,.75,2.38,wood)
 box(x+2.24,.83,z-1.92,1.38,.15,2.48,bed?stone:c==='B'?0x175648:oak,bevel)
 if(bed){
  box(x+2.24,.96,z-2.74,1,.16,.55,0xe6daca,trim)
  box(x+2.24,.946,z-1.51,1.42,.126,1.61,color,bevel)
  box(x+2.24,1.019,z-2.13,1.42,.046,.13,stone,bevel)
  box(x+2.24,1.06,z-3.09,1.44,.67,.12,wood,bevel)
  for(const a of [-1,1])box(x+2.24+a*.63,1.46,z-3.09,.076,.11,.076,gold,orb)
 }
 if(shelf){
  for(const a of [-1,1])box(x+2.75,1.96,z-1.92+a*1.21,.59,2.42,.092,wood,bevel)
  box(x+3.016,1.96,z-1.92,.072,2.42,2.4,wood)
  box(x+2.75,3.18,z-1.92,.66,.15,2.65,oak,bevel)
  for(let k=0;k<3;k++)box(x+1.95,.954+k*.079,z-2.61,.445,.076,.381,[color,wood,0x244838][k],bevel,.22*k)
 }
 if('IYU'.includes(c)){
  const u=x+1.89,v=z-1.19
  box(u,.95,v,.16,.06,.16,gold,round)
  box(u,1.17,v,.028,.46,.028,gold,round)
  box(u,1.42,v,.24,.27,.24,light,round)
  for(const y of [1.29,1.55])box(u,y,v,.25,.031,.25,gold,round)
 }
 if(c==='B')for(const a of [-1,1]){
  box(x+2.24+.646*a,.944,z-1.92,.08,.12,2.45,oak,bevel)
  box(x+2.24,.944,z-1.92+1.18*a,1.3,.12,.08,oak,bevel)
 }
 if(shelf)for(let n=0;n<4;n++){
 box(x+2.75,1+n*.59,z-1.92,.49,.08,2.4,oak)
 for(let k=0;k<12;k++)box(x+2.75,1.28+n*.59,z-1.92-1+k*.18,.39,.42+.07*Math.sin(k),.155,[color,wood,0x672b29,0x244838][k%4])
 }
 }
 if(c==='C'&&j===0&&i===1){
 for(const [r,y] of [[1.12,.19],[.43,.43],[.24,.86],[.55,1.27],[.13,1.56]]){
 box(x+2,y,z+2,r,.19,r,stone,round)
 box(x+2,y+.1,z+2,r*.9,.038,r*.9,0x469598,round)
 }
 }
 if(c==='D'||c==='K')for(const u of [-.62,0,.62]){
 box(x+2.26,.934,z-1.92+u,.22,.04,.22,stone,round)
 box(x+2.66,1,z-1.92+u,.06,.2,.06,gold,round)
 }
 if(c==='T')for(const u of [-.62,0,.62]){
 box(x+2.24,1.04,z-1.92+u,.17,.25,.17,black,round)
 box(x+2.24,1.32,z-1.92+u,.17,.26,.17,gold,orb)
 }
 if(c==='B')for(let n=0;n<6;n++)box(x+2.24+.19*Math.sin(n*2),.98,z-2.42+n*.18,.075,.075,.075,[stone,black,gold][n%3],orb)
 if(c==='S')for(let n=0;n<20;n++)box(x-3.18+n*.33,3.7,z-3.1,.18,.6,.18,0x76232b,round)
 if(c==='G')for(let n=-3;n<=3;n++)box(x+n,4.33,z,.065,.12,7,black)
 if(c==='O'||c==='Q'){
 box(x-2,1,z-2,.12,2,.12,gold,round)
 if(c==='O'){
 for(const t of [-1,-.5,0,.5,1])box(x-2,2+.39*t,z-2-.92*t,.25+.06*t,.55,.25+.06*t,t%1?gold:0x182941,round,0,-1.17)
 }else box(x-2,2,z-2,1,.99,.99,gold,orb)
 box(x-2,2,z-2,1.03,.06,1.03,gold,round,0,.4)
 }
 }else if(lower(c)===f){
 box(x,-.09,z,7,.18,7,oak)
 if(c==='^')for(const side of [-1,1]){
 box(x+side*2.1,.61,z+3.3,.19,1.22,.19,wood,round)
 for(const y of [.19,1.01,1.12])box(x+side*2.1,y,z+3.3,.203,.061,.203,gold,round)
 box(x+side*2.1,1.34,z+3.3,.204,.204,.204,light,orb)
 }
 for(let n=0;n<24;n++){
 const y=(n+1)*height/24,b=z+3.5-(n+.5)*7/24
 const path=(k:number)=>c==='^'?bend(x,k/24):0
 const start=path(n),end=path(n+1),mid=x+(start+end)/2
 const run=7/24,angle=-Math.atan2(end-start,run)
 // Each tread spans the arc at its own height. Rails meet at the tread boundaries.
 box(mid,y/2,b,4,y,run+.002,wood)
 box(mid,y,b,4,.04,run,oak,bevel);box(mid,y+.025,b,2.85,.024,run,0x822f31)
 box(mid,y+.035,b+.134,3.95,.025,.026,gold)
 for(const side of [-1,1]){
 box(mid+side*1.91,y+.44,b,.043,.9,.043,gold,round)
 for(const h of [.16,.73])box(mid+side*1.91,y+h,b,.077,.091,.077,oak,orb)
 box(mid+side*1.91,y+.91-height/48,b,.105,.12,Math.hypot(run,end-start,height/24)+.035,oak,cube,angle,Math.atan2(height/24,Math.hypot(run,end-start)))
 }
 }
 }else box(x,4.407,z,7,.028,7,wood)

 for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
 const neighbour=tile(f,i+dx,j+dz),w=opening(f,i,j,dx,dz)
 if(w===7)continue
 if(f===0&&(c==='^'||neighbour==='^')&&(dx!==0||w===4)){
 if(c==='^'&&dx!==0){
 box(x+dx*3.44,.29,z,.12,.58,7,wood)
 box(x+dx*3.44,.59,z,.15,.04,7,gold)
 }
 continue
 }
 const wall=(u:number,y:number,len:number,h:number,d:number,col:number,inset=0)=>box(x+dx*(3.5-inset)+dz*u,y,z+dz*(3.5-inset)+dx*u,dx?d:len,h,dx?len:d,col)
 const exterior=neighbour==='.'
 if(exterior&&outside){
 wall(0,.36,7,.72,.25,stone);wall(0,1.14,7,.09,.32,oak)
 for(let n=-8;n<=8;n++)wall(n*.4,.93,.068,.49,.09,black)
 if(c==='C'&&dx===0&&i%2===0){
  for(const a of [-1,1])wall(.71*a,.23,.1,.45,.55,black,.59)
  for(let k=0;k<4;k++){
   wall(0,.49,1.93,.085,.122,oak,.365+.135*k)
   wall(0,.61+k*.136,1.94,.11,.072,oak,.32)
  }
  decals.contact(x,.033,z+dz*2.91,3.22,1.57)
 }
 continue
 }
 if(exterior||dx+dz>0){
 if(!w)wall(0,2.3,7,4.6,.24,stone)
 else{
 for(const s of [-1,1])wall(s*(7+w)/4,2.3,(7-w)/2,4.6,.24,stone)
 wall(0,4.05,w,1.1,.24,stone)
 }
 }
 for(const s of [-1,1]){
 const u=s*(7+w)/4,len=(7-w)/2
 decals.edge(x+dx*2.94+dz*u,.039,z+dz*2.94+dx*u,len,1.04,Math.atan2(-dx,-dz))
 wall(u,.125,len,.24,.115,oak,.18)
 for(const a of [-1,1]){
  const m=u+a*len*.244
  for(const y of [.31,.92])wall(m,y,len*.43,.043,.08,oak,.194)
  for(const t of [-1,1])wall(m+t*len*.208,.62,.046,.62,.08,oak,.194)
 }
 wall(u,.54,len,1.08,.065,wood,.15);wall(u,1.08,len,.06,.1,gold,.16)
 wall(u,2.7,len,3.12,.035,color,.14)
 for(const yy of [1.36,3.95])wall(u,yy,len-.48,.026,.038,gold,.17)
 for(const edge of [-1,1])wall(u+edge*(len/2-.24),2.655,.026,2.59,.038,gold,.17)
 if(!exterior&&len>1.95){
 decals.glow(x+dx*3.28+dz*u,2.98,z+dz*3.28+dx*u,1.94,2.59,Math.atan2(-dx,-dz),true)
 wall(u,3.19,.31,.052,.33,black,.36)
 for(const a of [-1,1])wall(u+a*.115,2.99,.025,.41,.285,gold,.371)
 wall(u,2.68,.12,.78,.19,gold,.27)
 wall(u,2.99,.24,.37,.26,light,.36)
 wall(u,2.79,.28,.056,.31,black,.36)
 }
 wall(s*(w/2+.12),1.85,.21,3.7,.18,wood,.21)
 wall(s*3.27,2.16,.26,4.32,.18,oak,.21)
 for(const y of [.29,3.34]){
  wall(s*(w/2+.12),y,.32,.135,.239,oak,.211)
  wall(s*(w/2+.12),y+.084,.33,.03,.248,gold,.211)
 }
 if(w)wall(s*(w/2+.12),1.85,.042,2.86,.055,gold,.302)
 }
 if(w){
 wall(0,3.57,w+.55,.22,.15,oak,.2)
 if(!signs.has(c)&&!stairs(c)){
 signs.add(c)
 const cv=document.createElement('canvas');cv.width=512;cv.height=96
 const ctx=cv.getContext('2d')!;ctx.fillStyle='#201911';ctx.fillRect(0,0,512,96);ctx.strokeStyle='#e4be79';ctx.lineWidth=5;ctx.strokeRect(4,4,504,88);ctx.fillStyle='#ffe5ae';ctx.font='bold 42px Georgia';ctx.textAlign='center';ctx.fillText(names[c],256,62,478)
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace
 const sign=new T.Mesh(new T.PlaneGeometry(2.84,.53),new T.MeshBasicMaterial({map}))
 sign.position.set(x+dx*3.81,3.97,z+dz*3.81);sign.rotation.y=Math.atan2(dx,dz);g.add(sign)
 }
 }else if(exterior){
 wall(0,2.58,2.6,2.87,.11,wood,.24);wall(0,2.58,2.36,2.64,.08,0x6289a1,.35)
 wall(0,1.19,2.93,.12,.34,stone,.32)
 for(const a of [-1,1]){
  for(let n=0;n<5;n++)wall(a*(1.2+n*.093),2.64-.07*n,.114,2.95+.14*n,.14+n%2*.08,0x76232b,.45)
  wall(a*1.36,1.83,.55,.08,.234,gold,.45)
  wall(a*.59,2.58,.038,2.65,.075,black,.42)
 }
 wall(0,2.58,.08,2.64,.08,black,.42);wall(0,2.58,2.36,.08,.08,black,.42)
 }
 }
 }))
 for(const [geo,b] of batches)for(const [col,matrices] of b){
 const mesh=new T.InstancedMesh(geo,material(col),matrices.length)
 // Cull whole 7 m modules instead of submitting every repeated detail on a floor.
 // Shadow refreshes still need all of the active storey's off-screen casters.
 if(matrices.length>24){
  const cells=new Map<number,T.Matrix4[]>()
  for(const m of matrices){
   const key=Math.floor(m.elements[12]/7)+16*Math.floor(m.elements[14]/7)
   if(!cells.has(key))cells.set(key,[])
   cells.get(key)!.push(m)
  }
  const clusters=Array.from(cells,([key,items])=>{
   const x=(key%16)*7+3.5,z=Math.floor(key/16)*7+3.5
   const bounds=new T.Sphere(new T.Vector3(x,f*height+2.3,z),8.2)
   return {bounds,items}
  })
  mesh.frustumCulled=false
  cull.push((floor,frustum,eye,refresh)=>{
   if(Math.abs(f-floor)>1)return
   let count=0
   for(const cluster of clusters){
    if(!(refresh&&mesh.castShadow)&&(!frustum.intersectsSphere(cluster.bounds)||cluster.bounds.center.distanceToSquared(eye)>42*42))continue
    for(const m of cluster.items)mesh.setMatrixAt(count++,m)
   }
   mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true
  })
 }
 mesh.receiveShadow=true
 if(geo!==ceiling&&col!==light&&col!==finishes.rug&&col!==finishes.floor)casters[f].push(mesh)
 matrices.forEach((m,n)=>mesh.setMatrixAt(n,m));g.add(mesh)
 }
 })
 let lastFloor=-1,dirty=true,lastFov=0
 const frustum=new T.Frustum(),pv=new T.Matrix4(),eye=new T.Vector3(),rotation=new T.Quaternion()
 let lastAspect=0
 return (f:number,broken:number[],camera:T.PerspectiveCamera,liftX?:number,dy=0)=>{
 const refresh=lastFloor!==f
 if(lastFloor!==f){
  casters.forEach((set,i)=>set.forEach(m=>m.castShadow=f===i))
  lastFloor=f
 }
 groups.forEach((g,i)=>g.visible=Math.abs(i-f)<=1)
 if(dirty||refresh||lastFov!==camera.fov||lastAspect!==camera.aspect||eye.distanceToSquared(camera.position)>.5||rotation.angleTo(camera.quaternion)>.05){
  camera.updateMatrixWorld()
  pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  frustum.setFromProjectionMatrix(pv)
  eye.copy(camera.position);rotation.copy(camera.quaternion);lastFov=camera.fov;lastAspect=camera.aspect
  for(const visit of cull)visit(f,frustum,eye,refresh)
  dirty=refresh
 }
 decks.forEach(d=>{
 const shaft=d.position.x===liftX,here=d.parent===groups[f]
 d.visible=!shaft||here
 d.position.y=(shaft&&here?dy:0)-.015
 })
 gates.forEach((gate,i)=>{
 if(!broken.includes(i)||!gate.visible)return
 gate.userData.start??=performance.now()
 const t=Math.min(1,(performance.now()-gate.userData.start)/510)
 gate.children.forEach((m,k)=>{
 m.rotation.x=(k%2?1:-1)*t*1.47
 m.position.z=(k%2?1:-1)*t*(1.1+.2*(k%4))
 m.position.y=(k<8?1.75:k===8?.4:k===9?3:1.68)*(1-t*t)
 m.scale.y=m.userData.original*(1-t*.68)
 })
 gate.visible=t<1
 })
 }
}
