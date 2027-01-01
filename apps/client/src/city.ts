import * as T from 'three'
import {plans,stairs,height,opening,furniture} from '../../../packages/game/src/manor'

// The district follows the shared collision grid. The three levels are streets,
// interiors and connected rooftops, so multiplayer movement stays authoritative.
export function buildCity(scene:T.Scene){
 const groups=plans.map(()=>new T.Group())
 const asphalt=new T.MeshStandardMaterial({color:0x29343a,roughness:.94})
 const walls=[0x60574e,0x56636a,0x725e54,0x485f61].map(color=>new T.MeshStandardMaterial({color,roughness:.88}))
 const trim=new T.MeshStandardMaterial({color:0xc39260,roughness:.7})
 const box=new T.BoxGeometry(1,1,1)
 const add=(g:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material)=>{
  const mesh=new T.Mesh(box,m);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh)
 }
 plans.forEach((rows,f)=>{
  const g=groups[f];g.position.y=f*height;scene.add(g)
  rows.forEach((row,z)=>[...row].forEach((cell,x)=>{
   if(cell==='.')return
   const cx=x*7+3.5,cz=z*7+3.5
   add(g,cx,-.16,cz,7,.3,7,asphalt)
   if(stairs(cell)){
    for(let i=0;i<7;i++)add(g,cx, i*.58+.15,cz+3.1-i,3.1,.24,.9,trim)
    return
   }
   if('CHPFEXV'.includes(cell))return
   const mat=walls[(x+z+f)%walls.length]
   if(furniture.includes(cell))add(g,cx+2.15,.52,cz-1.92,1.6,1,2,mat)
   // Facades follow the server's wall openings, including narrow passages.
   for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
    const gap=opening(f,x,z,dx,dz)
    if(gap>=7)continue
    const span=(7-gap)/2
    if(dx){
     for(const side of [-1,1])add(g,cx+dx*3.48,1.45,cz+side*(gap/2+span/2),.16,2.9,span,mat)
    }else{
     for(const side of [-1,1])add(g,cx+side*(gap/2+span/2),1.45,cz+dz*3.48,span,2.9,.16,mat)
    }
   }
   if(f>0)add(g,cx,3.14,cz,6.7,.23,6.7,mat)
   add(g,cx,2.75,cz-3.48,3,.17,.19,trim)
   const glass=new T.MeshStandardMaterial({color:0x83a7b3,metalness:.35,roughness:.3,emissive:0x203642})
   for(const side of [-1,1])add(g,cx+side*1.6,1.9,cz-3.6,.8,.85,.04,glass)
  }))
 })
 const towers=new T.Group();scene.add(towers)
 const facade=new T.MeshStandardMaterial({color:0x394b53,roughness:.93})
 for(let i=0;i<34;i++){
  const angle=i*2.399, radius=72+(i%4)*8
  const tall=8+(i*11%19)
  add(towers,31+Math.cos(angle)*radius,tall/2-1,21+Math.sin(angle)*radius,6+i%3,tall,6+i%5,facade)
 }
 return (floor:number)=>groups.forEach((g,i)=>{g.visible=i===floor})
}
