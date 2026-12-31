import * as T from 'three'
import {plans,tile,opening,stairs,lower,height,names,furniture} from '../../../packages/game/src/manor'
export function buildMansion(scene:T.Scene){
 const groups=plans.map(()=>new T.Group())
 const cube=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,16),orb=new T.SphereGeometry(1,12,8)
 const light=0xffcc80,wood=0x492c21,oak=0x875339,gold=0xc49752,stone=0xc4b293,black=0x161d22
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
 const signs=new Set<string>()
 rows.forEach((row,j)=>[...row].forEach((c,i)=>{
 if(c==='.')return
 const x=i*7+3.5,z=j*7+3.5,color=palette[c]??0x746253
 const outside='CVE'.includes(c)
 if(!stairs(c)){
 box(x,-.09,z,7,.18,7,outside?color:f===2?wood:oak)
 if(!outside){
 for(let n=-3;n<=3;n++)box(x+n,.003,z,.014,.006,7,wood)
 box(x,4.5,z,7,.2,7,c==='G'?0x6c9ca2:0x483831)
 for(const n of [-3.38,3.38]){
 box(x+n,4.31,z,.24,.24,7,wood);box(x,4.31,z+n,6.76,.24,.24,wood)
 box(x+n,4.17,z,.18,.04,7,gold)
 }
 box(x,.012,z,5.8,.018,5.8,color)
 for(const n of [-2.74,2.74]){
 box(x+n,.026,z,.04,.01,5.5,gold);box(x,.026,z+n,5.5,.01,.04,gold)
 }
 box(x,4,z,.036,.95,.036,gold)
 box(x,3.51,z,.66,.1,.66,gold,round)
 for(let k=0;k<6;k++)box(x+.54*Math.cos(k*1.047),3.68,z+.54*Math.sin(k*1.047),.084,.19,.084,light,orb)
 }else{
 box(x,.012,z,7,.02,2,stone);box(x,.014,z,2,.022,7,stone)
 if(c==='C'){
 box(x+2,.55,z+2,.16,1.1,.16,wood,round)
 box(x+2,1.6,z+2,.87,1.4,.87,0x224635,orb)
 }
 }
 if(furniture.includes(c)){
 const bed='RMZ'.includes(c),shelf='LUX'.includes(c)
 box(x+2.24,.38,z-1.92,1.25,.75,2.38,wood)
 box(x+2.24,.83,z-1.92,1.38,.15,2.48,bed?stone:c==='B'?0x175648:oak)
 if(bed)box(x+2.24,.96,z-1.92-.82,1,.16,.55,0xe6daca)
 if(shelf)for(let n=0;n<4;n++){
 box(x+2.75,1+n*.59,z-1.92,.49,.08,2.4,oak)
 for(let k=0;k<12;k++)box(x+2.75,1.28+n*.59,z-1.92-1+k*.18,.39,.42+.07*Math.sin(k),.155,[color,wood,0x672b29,0x244838][k%4])
 }
 }
 if(c==='B')for(let n=0;n<6;n++)box(x+2.24+.19*Math.sin(n*2),.98,z-2.42+n*.18,.075,.075,.075,[stone,black,gold][n%3],orb)
 if(c==='S')for(let n=0;n<20;n++)box(x-3.18+n*.33,3.7,z-3.1,.18,.6,.18,0x76232b,round)
 if(c==='G')for(let n=-3;n<=3;n++)box(x+n,4.36,z,.065,.12,7,black)
 if(c==='O'||c==='Q'){
 box(x-2,1,z-2,.12,2,.12,gold,round)
 box(x-2,2,z-2,1,.99,.99,c==='O'?0x37637e:gold,orb)
 box(x-2,2,z-2,1.03,.06,1.03,gold,round,0,.4)
 }
 }else if(lower(c)===f){
 for(let n=0;n<24;n++){
 const y=(n+1)*height/24,b=z+3.5-(n+.5)*7/24
 box(x,y/2,b,4,y,7/24,wood)
 box(x,y,b,3.99,.04,.30,oak);box(x,y+.025,b,2.85,.024,.30,0x822f31)
 box(x,y+.035,b+.134,3.95,.025,.026,gold)
 for(const side of [-1,1])box(x+side*1.91,y+.44,b,.06,.9,.06,gold,round)
 }
 for(const side of [-1,1])box(x+side*1.91,height/2+1,z,.12,.13,Math.hypot(height,7),oak,cube,0,Math.atan(height/7))
 }else box(x,4.5,z,7,.2,7,wood)

 for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
 const neighbour=tile(f,i+dx,j+dz),w=opening(f,i,j,dx,dz)
 if(w===7)continue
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
 if(!materials.has(col))materials.set(col,new T.MeshStandardMaterial({color:col,roughness:col===gold?.34:.78,metalness:col===gold?.52:0,emissive:col===light?0xffad48:col===0x6289a1?0x284d66:0,emissiveIntensity:col===light?3:.65}))
 const mesh=new T.InstancedMesh(geo,materials.get(col)!,matrices.length)
 matrices.forEach((m,n)=>mesh.setMatrixAt(n,m));g.add(mesh)
 }
 })
 return (f:number)=>groups.forEach((g,i)=>g.visible=Math.abs(i-f)<=1)
}
