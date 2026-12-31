export const names:Record<string,string>={
 C:'Rear courtyard',G:'Conservatory',B:'Billiard room',S:'Stage',D:'Dining hall',K:'Kitchen',L:'Library',H:'Grand foyer',A:'Ballroom',P:'Portico',M:'Master suite',W:'Dressing room',U:'Upper library',F:'Gallery',T:'Trophy room',I:'Private study',R:'Guest suite',V:'Balcony',O:'Observatory',Q:'Clock tower',X:'Archives',Y:'Servants’ quarters',Z:'Infirmary',E:'Roof walk',N:'Smoking lounge',J:'Secret passage','^':'Grand stairs','+':'Service stairs'
}
export const plans=[
 ['CCCCCCCCC','CCCGGGGBB','SSCLLLNBB','AAH^H^HKK','AAHHHHHDD','AAHHPPHDD'],
 ['.........','...VVV...','WW+UUU+RR','MMF^F^FRR','MMIFFFTRR','MMIVVVTRR'],
 ['.........','.QQEEEJYY','.O+XXX+YY','.OOXXXEZZ','.EEXXXEZZ','.........']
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
export const furniture='BDKLMIURTXZY'
export function clear(p:Pos){
 const x=cell(p.x),z=cell(p.z),u=p.x%7-3.5,v=p.z%7-3.5,c=room(p)
 if(c==='.'||!Number.isFinite(u+v))return false
 if(stairs(c))return Math.abs(u)<1.72
 if(c==='C'&&Math.hypot(u-2,v-2)<.55)return false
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
export function walk(p:Pos,x:number,z:number){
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
   if(!clear(q))return null
 }
 return q
}
