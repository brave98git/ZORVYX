import * as T from 'three'
import {bend,lifts,doors,plans,tile,opening,stairs,lower,height,names,furniture} from '../../../packages/game/src/manor'
export function buildMansion(scene:T.Scene){
 const groups=plans.map(()=>new T.Group())
 const cube=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,16),orb=new T.SphereGeometry(1,12,8)
 const light=0xffcc80,wood=0x492c21,oak=0x875339,gold=0xc49752,stone=0xc4b293,black=0x161d22
 const decks:T.Mesh[]=[]
 const gates=doors.map(({x,z,floor},i)=>{
 const gate=new T.Group(),width=i<3?1.8:3
 gate.position.set(x,floor*height,z);if(x%7===0)gate.rotation.y=Math.PI/2
 const plank=(x:number,y:number,w:number,h:number,d:number,color:number)=>{
 const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}))
 m.position.set(x,y,0);gate.add(m);return m
 }
 for(let k=0;k<8;k++)plank(width*((k+.5)/8-.5),1.75,width/8-.01,3.5,.12,k%2?wood:oak)
 for(const y of [.4,3])plank(0,y,width,.14,.16,black)
 for(const side of [-1,1])plank(0,1.68,.16,Math.hypot(width-.25,2.1),.22,0xb6773d).rotation.z=side*Math.atan((width-.25)/2.1)
 groups[floor].add(gate);return gate
 })
 const grain=document.createElement('canvas');grain.width=grain.height=256
 const ctx=grain.getContext('2d')!
 ctx.fillStyle='#dfd6c9';ctx.fillRect(0,0,256,256)
 for(let i=0;i<6000;i++){
 ctx.fillStyle=i%2?'#572a1118':'#ffffff26'
 const x=Math.random()*256,y=Math.random()*256
 ctx.fillRect(x,y,.8,Math.random()*28)
 }
 const grainMap=new T.CanvasTexture(grain)
 const materials=new Map<number,T.Material>()
 const palette:Record<string,number>={A:0x405c66,L:0x476354,H:0x906653,M:0x745569,O:0x293854,X:0x654432,G:0x457562,C:0x426046,D:0x883d39,F:0x48636c,P:0x64615a}
 plans.forEach((rows,f)=>{
 const g=groups[f];g.position.y=f*height;scene.add(g)
 const batches=new Map<T.BufferGeometry,Map<number,T.Matrix4[]>>()
 const tmp=new T.Object3D()
 function box(x:number,y:number,z:number,w:number,h:number,d:number,col:number,geo:T.BufferGeometry=cube,ry=0,rx=0){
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
 slab(-.09,.18,outside?color:f===2?wood:oak)
 if(lift){
 for(const side of [-1,1])for(const a of [-1,1])box(lift.x+a*1.08,2.3,z+side*1.08,.075,4.6,.075,gold,round)
 const deck=new T.Mesh(new T.CylinderGeometry(1.17,1.17,.09,32),new T.MeshStandardMaterial({color:0x288e98,emissive:0x124650}))
 deck.position.set(lift.x,-.015,z);g.add(deck);decks.push(deck)
 const rim=new T.Mesh(new T.TorusGeometry(1.04,.033,8,40),new T.MeshBasicMaterial({color:0x7dffff}))
 rim.rotation.x=Math.PI/2;rim.position.y=.06;deck.add(rim)
 if(f===2)box(lift.x,4.45,z,2.2,.2,2.2,wood)
 }
 if(!outside){
 if(!lift)for(let n=-3;n<=3;n++)box(x+n,.003,z,.014,.006,7,wood)
 slab(4.5,.2,c==='G'?0x6c9ca2:0x483831)
 for(const n of [-3.38,3.38]){
 box(x+n,4.31,z,.24,.24,7,wood);box(x,4.31,z+n,6.76,.24,.24,wood)
 box(x+n,4.17,z,.18,.04,7,gold)
 }
 if(!lift)box(x,.012,z,5.8,.018,5.8,color)
 for(const n of [-2.74,2.74]){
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
 box(x,.012,z,7,.02,2,stone);box(x,.014,z,2,.022,7,stone)
 if(c==='C'){
 if(j!==0||i!==1){box(x+2,.55,z+2,.16,1.1,.16,wood,round)
 box(x+2,1.6,z+2,.87,1.4,.87,0x224635,orb)}
 }
 }
 if(furniture.includes(c)){
 const bed='RrbdMZ'.includes(c),shelf='LUX'.includes(c)
 box(x+2.24,.38,z-1.92,1.25,.75,2.38,wood)
 box(x+2.24,.83,z-1.92,1.38,.15,2.48,bed?stone:c==='B'?0x175648:oak)
 if(bed)box(x+2.24,.96,z-1.92-.82,1,.16,.55,0xe6daca)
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
 if(c==='G')for(let n=-3;n<=3;n++)box(x+n,4.36,z,.065,.12,7,black)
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
 box(x+side*2.1,1.27,z+3.3,.21,.21,.21,light,orb)
 }
 for(let n=0;n<24;n++){
 const y=(n+1)*height/24,b=z+3.5-(n+.5)*7/24
 const path=(k:number)=>c==='^'?bend(x,k/24):0
 const start=path(n),end=path(n+1),mid=x+(start+end)/2
 const run=7/24,angle=-Math.atan2(end-start,run)
 // Each tread spans the arc at its own height. Rails meet at the tread boundaries.
 box(mid,y/2,b,4,y,run+.002,wood)
 box(mid,y,b,4,.04,run,oak);box(mid,y+.025,b,2.85,.024,run,0x822f31)
 box(mid,y+.035,b+.134,3.95,.025,.026,gold)
 for(const side of [-1,1]){
 box(mid+side*1.91,y+.44,b,.055,.9,.055,gold,round)
 box(mid+side*1.91,y+.91-height/48,b,.105,.12,Math.hypot(run,end-start,height/24)+.035,oak,cube,angle,Math.atan2(height/24,Math.hypot(run,end-start)))
 }
 }
 }else box(x,4.5,z,7,.2,7,wood)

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
 wall(0,.56,7,1.12,.25,stone);wall(0,1.14,7,.08,.32,gold);continue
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
 wall(u,.54,len,1.08,.065,wood,.15);wall(u,1.08,len,.06,.1,gold,.16)
 wall(u,2.7,len,3.12,.035,color,.14)
 for(const yy of [1.36,3.95])wall(u,yy,len-.48,.026,.038,gold,.17)
 for(const edge of [-1,1])wall(u+edge*(len/2-.24),2.655,.026,2.59,.038,gold,.17)
 if(!exterior&&len>1.95){
 wall(u,2.68,.12,.78,.19,gold,.27)
 wall(u,2.99,.24,.37,.26,light,.36)
 wall(u,2.79,.28,.056,.31,black,.36)
 }
 wall(s*(w/2+.12),1.85,.21,3.7,.18,wood,.21)
 wall(s*3.27,2.16,.26,4.32,.18,oak,.21)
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
 wall(0,2.58,.08,2.64,.08,black,.42);wall(0,2.58,2.36,.08,.08,black,.42)
 }
 }
 }))
 for(const [geo,b] of batches)for(const [col,matrices] of b){
 if(!materials.has(col))materials.set(col,new T.MeshStandardMaterial({color:col,...([wood,oak,stone].includes(col)?{map:grainMap,bumpMap:grainMap,bumpScale:.024}:{}),roughness:col===gold?.34:.78,metalness:col===gold?.52:0,emissive:col===light?0xffad48:col===0x6289a1?0x284d66:0,emissiveIntensity:col===light?3:.65}))
 const mesh=new T.InstancedMesh(geo,materials.get(col)!,matrices.length)
 matrices.forEach((m,n)=>mesh.setMatrixAt(n,m));g.add(mesh)
 }
 })
 return (f:number,broken:number[],liftX?:number,dy=0)=>{
 groups.forEach((g,i)=>g.visible=Math.abs(i-f)<=1)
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
 m.scale.y=1-t*.68
 })
 gate.visible=t<1
 })
 }
}
