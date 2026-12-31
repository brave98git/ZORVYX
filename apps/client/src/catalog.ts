import {character} from './rig'
import * as T from 'three'
export const heroes=['Reid','Kai','Valerius','Zane','Elena','Lyra','Seraphina','Chloe']
export const roles=['Warrior','Rogue','Mage','Brawler','Knight','Archer','Healer','Assassin']
export const heights=[182,175,186,190,170,168,162,158]
export const items=['Longsword','Twin daggers','Arcane staff','War hammer','Aegis shield','Recurve bow','Sun sceptre','Shadow katana','Quiver','Grimoire','Manor key']
export const catalog=['Krothar',...heroes,...items]
export const options={Hair:['Signature','Long','Topknot'],Outfit:['Classic','Plate','Cloak'],Accessory:['None','Crown','Scarf'],Dye:['Original','Crimson','Azure'],Expression:['Calm','Angry','Surprised']}
const steel=0x9daec5,gold=0xe6ae51,oak=0x603420,onyx=0x222635,ice=0x4edffe
function tools(g:T.Group){
 function add(geo:T.BufferGeometry,c:number,x:number,y:number,z=0){
 const material=new T.MeshStandardMaterial({color:c,metalness:[steel,gold].includes(c)?.55:.15,roughness:.42,emissive:c===ice?0x128fbf:0})
 const mesh=new T.Mesh(geo,material);mesh.position.set(x,y,z);g.add(mesh);return mesh
 }
 return {add,box:(c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>add(new T.BoxGeometry(w,h,d),c,x,y,z),
 ring:(x:number,y:number,r:number,d:number)=>add(new T.TorusGeometry(r,d,10,40),gold,x,y)}
}
function weapon(i:number){
 const g=new T.Group(),{add,box,ring}=tools(g)
 const rod=(x:number,y:number,h:number,r:number,c=oak)=>add(new T.CylinderGeometry(r,r,h,12),c,x,y)
 if([0,1,7].includes(i)){
 for(const side of i===1?[-1,1]:[0]){
 const x=side*.24,len=i===1?.56:1.28,w=i===7?.033:.075
 rod(x,-.17,.36,.038,onyx)
 for(let j=0;j<6;j++)rod(x,-.05*j-.055,.012,.04,gold)
 box(gold,x,0,0,.41,.052,.09)
 add(new T.OctahedronGeometry(.078),ice,x,0,.035)
 const blade=new T.Shape()
 blade.moveTo(-w,0);blade.lineTo(-w,len*.82);blade.lineTo(i===7?w:0,len);blade.lineTo(w,len*.82);blade.lineTo(w,0)
 add(new T.ExtrudeGeometry(blade,{depth:.018,bevelSize:.012,bevelThickness:.012,bevelSegments:1}),steel,x,0,-.01)
 box(ice,x,len*.4,.023,.01,len*.73,.005)
 }
 }else if(i===4){
 for(const [r,c,z] of [[.61,gold,0],[.56,onyx,.06],[.23,gold,.13],[.18,steel,.18]])add(new T.CylinderGeometry(r,r,.09,8),c,0,0,z).rotation.x=Math.PI/2
 for(let k=0;k<8;k++)add(new T.OctahedronGeometry(.052),ice,.42*Math.sin(k*Math.PI/4),.42*Math.cos(k*Math.PI/4),.13)
 }else if(i===5){
 const pts=[-.9,-.73,-.43,0,.43,.73,.9].map((y,k)=>new T.Vector3([0,.08,.31,.38,.31,.08,0][k],y,0))
 add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),48,.03,10),oak,0,0)
 rod(0,0,1.8,.005,steel);rod(.38,0,.27,.041,gold)
 }else if(i===8){
 rod(0,-.2,.98,.18);for(const y of [.28,-.68])rod(0,y,.07,.19,gold)
 for(let j=-2;j<=2;j++){rod(j*.065,.44,.63,.014);add(new T.ConeGeometry(.051,.24,4),steel,j*.065,.71)}
 }else if(i===9){
 box(0xe1c898,0,0,0,.7,.94,.19)
 for(const z of [-.12,.12])box(0x53233a,0,0,z,.78,1,.06)
 for(const y of [-.45,.45])box(gold,0,y,.16,.78,.05,.02)
 box(gold,-.35,0,0,.08,1,.33);ring(0,0,.19,.023).position.z=.17;add(new T.OctahedronGeometry(.14),ice,0,0,.18)
 }else{
 rod(0,0,1.3,.035,i===10?gold:oak)
 for(const y of [-.63,-.36,.5,.61])rod(0,y,.047,.056,gold)
 if(i===3){box(steel,0,.63,0,.78,.32,.29);for(const x of [-.32,.32])box(gold,x,.63,0,.06,.36,.32)}
 else{ring(0,.84,.205,.035)
 if(i===10){for(const y of [-.6,-.46])box(gold,.09,y,0,.21,.077,.07)}
 else{add(new T.OctahedronGeometry(.133),ice,0,.84).scale.y=1.5
 if(i===6)for(let k=0;k<12;k++)add(new T.ConeGeometry(.04,.16,5),gold,.29*Math.sin(k*Math.PI/6),.84+.29*Math.cos(k*Math.PI/6)).rotation.z=-k*Math.PI/6}
 }
 }
 return g
}
export function asset(id:number,look:number[]=[]):T.Group{
 return id>8?weapon(id-9):character(id,look)
}
