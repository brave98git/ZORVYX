export const names:Record<string,string>={
 C:'Rear courtyard',G:'Conservatory',B:'Billiard room',S:'Stage',D:'Dining hall',K:'Kitchen',L:'Library',H:'Grand foyer',A:'Ballroom',P:'Portico',M:'Master suite',W:'Dressing room',U:'Upper library',F:'Gallery',T:'Trophy room',I:'Private study',R:'Guest suite',r:'Guest suite II',b:'Guest suite III',d:'Guest suite IV',V:'Balcony',O:'Observatory',Q:'Clock tower',X:'Archives',Y:'Servants’ quarters',Z:'Infirmary',E:'Roof walk',N:'Smoking lounge',J:'Secret passage','^':'Grand stairs','+':'Service stairs'
}
export const plans=[
 ['CCCCCCCCC','CCCGGGCBB','SACLLLNJB','AAH^H^HKK','AAHHHHHDD','AAHHPPHDD'],
 ['.........','...VVV...','WW+UUU+RR','MMF^F^FJr','MMIFFFTbb','MMIVVVTdd'],
 ['.........','.QQEEEJYY','.O+XXX+YY','.OOXXXEJZ','.EEXXXEZZ','.........']
]
export const height=4.6, size=7
export type Pos={x:number,z:number,floor:number}
export const tile=(f:number,x:number,z:number)=>plans[f]?.[z]?.[x]??'.'
export const cell=(v:number)=>Math.floor(v/size)
export const stairs=(c:string)=>c==='^'||c==='+'
export const lower=(c:string)=>c==='^'?0:1
export const room=(p:Pos)=>tile(p.floor,cell(p.x),cell(p.z))
export const elevation=(p:Pos)=>{const c=room(p);return height*(stairs(c)?lower(c)+1-p.z%size/size:p.floor)}
// Width of a passage through a cell edge. Stair tiles occupy the same opening on both levels.
export function opening(f:number,x:number,z:number,dx:number,dz:number):number{
 const a=tile(f,x,z),b=tile(f,x+dx,z+dz)
 if(a==='.'||b==='.')return 0
 if(stairs(a)&&stairs(b))return 0
 if(stairs(b))return opening(f,x+dx,z+dz,-dx,-dz)
 if(stairs(a))return dz===(f===lower(a)?1:-1)?4:0
 return a===b||('CG'.includes(a)&&'CG'.includes(b))?7:a==='J'||b==='J'?1.8:3
}
export const furniture='BDKLMIURrbdTXZY'
// Circular segment with a 7 m chord, mirrored about the foyer.
export function bend(x:number,t:number){
 return (x<31.5?-1:1)*(Math.sqrt(5.5**2-((t-.5)*7)**2)-Math.sqrt(18))
}
export const doors=[
 {floor:0,x:52.5,z:21},{floor:1,x:56,z:24.5},{floor:2,x:49,z:24.5},
 {floor:1,x:59.5,z:28},{floor:0,x:14,z:31.5}
]
export const lifts=[{x:50.8,z:17.5},{x:8.8,z:17.5}]
export const nearbyLift=(p:Pos)=>lifts.find(l=>!stairs(room(p))&&Math.hypot(p.x-l.x,p.z-l.z)<1.38)
export const nearbyDoor=(p:Pos,broken:number[])=>doors.findIndex((d,i)=>!broken.includes(i)&&p.floor===d.floor&&Math.hypot(p.x-d.x,p.z-d.z)<2.3)
export function clear(p:Pos,broken?:number[]){
 const x=cell(p.x),z=cell(p.z),u=p.x%7-3.5,v=p.z%7-3.5,c=room(p)
 if(c==='.'||!Number.isFinite(u+v))return false
 if(broken&&doors.some((d,i)=>!broken.includes(i)&&d.floor===p.floor&&Math.abs(p.x-d.x)<(d.x%7===0?.35:1.55)&&Math.abs(p.z-d.z)<(d.z%7===0?.35:1.55)))return false
 if(stairs(c))return Math.abs(u-(c==='^'?bend(p.x,v/7+.5):0))<1.72
 if('CV'.includes(c)&&Math.hypot(u-2,v-2)<(c==='C'&&x===1&&z===0?1.29:.55))return false
 if(c==='C'&&x%2===0&&Math.abs(u)<1.22&&Math.abs(v)>2.31&&tile(p.floor,x,z+Math.sign(v))==='.')return false
 if((c==='O'||c==='Q')&&Math.hypot(u+2,v+2)<1.24)return false
 if(furniture.includes(c)&&u>1.22&&u<3.26&&Math.abs(v+1.92)<1.55)return false
 for(const [dx,dz] of dirs){
   if(u*dx+v*dz<3.1)continue
   const w=opening(p.floor,x,z,dx,dz)
   if(w<7&&Math.abs(u*dz+v*dx)>w/2-.35)return false
 }
 return true
}
export const dirs=[[1,0],[-1,0],[0,1],[0,-1]]
export function walk(p:Pos,x:number,z:number,broken?:number[]){
 const d=Math.hypot(x-p.x,z-p.z),q={...p}
 if(!Number.isFinite(d)||d>12)return null
 const n=Math.max(1,Math.ceil(d/.1))
 for(let i=1;i<=n;i++){
   const prev=room(q),row=cell(q.z)
   q.x=p.x+(x-p.x)*i/n;q.z=p.z+(z-p.z)*i/n
   const c=room(q)
   if(stairs(prev)&&row!==cell(q.z))q.floor=lower(prev)+Number(cell(q.z)<row)
   else if(stairs(c)&&!stairs(prev)){
     if(row===cell(q.z)||q.floor!==lower(c)+Number(row<cell(q.z)))return null
   }
   if(stairs(c))q.floor=lower(c)
   if(!clear(q,broken))return null
 }
 return q
}
