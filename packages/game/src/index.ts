import {nearbyDoor,nearbyLift,walk,cell,plans,stairs,lower,room,dirs,elevation,type Pos} from './manor.ts'
export const FACES = ['smile','wink','silly','cool','surprised'] as const;
export const SUIT_COLORS = ['sunny','pink','mint','blue','purple'] as const;
export const OUTFITS = ['casual','formal','red-check','striped','street','mustard','gym','summer'] as const;
export type Face = typeof FACES[number];
export type SuitColor = typeof SUIT_COLORS[number];
export type Outfit = typeof OUTFITS[number];

type Player=Pos & {moveId?:string;look:number[];ride?:{end:number,to:number};id:string;token:string;name:string;bot:boolean;face:Face;suitColor:SuitColor;outfit:Outfit;cursed:boolean;caught:boolean;lastMove:number}
export type ChatLine={seq:number;sender:string;name:string;text:string;at:number;nonce:string}
export type GameState={map?:'manor'|'city';chat?:ChatLine[];broken:number[];layoutVersion:number;code:string;host:string;phase:'lobby'|'active'|'ended';players:Player[];winner:string|null;startedAt:number;updatedAt:number;tick:number}
export function makePlayer(id:string,token:string,name:string,now:number,bot=false,face:Face='smile',suitColor:SuitColor='sunny',outfit:Outfit='casual',look:unknown=[]):Player{
 return {look:[0,1,2,3,4].map(i=>Array.isArray(look)&&[0,1,2].includes(look[i])?look[i]:0),id,token,name,bot,face,suitColor,outfit,x:31.5,z:38.5,floor:0,cursed:false,caught:false,lastMove:now}
}
export function createRoom(code:string,p:Player,now:number,map:'manor'|'city'='manor'):GameState{
 return {map,broken:[],layoutVersion:4,code,host:p.id,players:[p],phase:'lobby',startedAt:0,updatedAt:now,tick:now,winner:null}
}
export function publicState(s:GameState,viewer:string,revision=0){
 const {chat,...room}=s
 return {...room,chatSeq:chat?.at(-1)?.seq??0,players:s.players.map(({token,lastMove,moveId,...p})=>p),revision,selfId:viewer,isHost:s.host===viewer,serverTime:Date.now()}
}
const distance=(a:Pos,b:Pos)=>Math.hypot(a.x-b.x,a.z-b.z,elevation(a)-elevation(b))
const key=(p:Pos)=>p.floor*100+cell(p.z)*10+cell(p.x)
const nodes=new Map<number,Pos>(),edges=new Map<number,number[]>()
plans.forEach((rows,floor)=>rows.forEach((row,j)=>[...row].forEach((c,i)=>{
 if(c==='.'||stairs(c)&&floor!==lower(c))return
 const p={x:i*7+3.5,z:j*7+3.5,floor};nodes.set(key(p),p)
})))
for(const [id,p] of nodes){
 const links:number[]=[]
 for(const [dx,dz] of dirs){
 const q=walk(p,p.x+7*dx,p.z+7*dz)
 if(q)links.push(key(q))
 }
 edges.set(id,links)
}
type Agent=Pick<Player,'id'|'x'|'z'|'floor'|'cursed'|'bot'|'caught'>
// Share movement only. Catch decisions and door changes remain server-side.
export function stepBots(players:Agent[],dt:number,broken:number[],released:boolean,preview=false){
 const beast=players.find(p=>p.cursed)
 if(!beast)return
 const reserved=new Map<number,number>()
 for(const p of players)if(p.bot&&!p.caught&&(!p.cursed||released)){
   botStep(p,players,beast,dt,broken,reserved,preview)
 }
}
function botStep(p:Agent,players:Agent[],beast:Agent,dt:number,broken:number[],reserved:Map<number,number>,preview:boolean){
 const id=key(p),centre=nodes.get(id)!
 let dest:Pos=centre
 if(p.cursed){
 const targets=players.filter(a=>!a.caught&&!a.cursed)
 const next=new Map<number,number>(),queue=targets.map(key)
 for(const k of queue)next.set(k,k)
 for(const k of queue)for(const n of edges.get(k)??[])if(!next.has(n)){next.set(n,k);queue.push(n)}
 const target=targets.find(t=>key(t)===id)
 dest=target??nodes.get(next.get(id)??id)!
 }else{
 const options=[...(edges.get(id)??[]),id]
 // Prefer a different exit when it is comparably safe. Keep the same
 // ordering each tick so equal choices do not cause random direction changes.
 let best=-Infinity,choice=id
 for(const n of options){
   const score=distance(nodes.get(n)!,beast)-Math.min(6,(reserved.get(n)??0)*4)
   if(score>best){best=score;choice=n}
 }
 reserved.set(choice,(reserved.get(choice)??0)+1)
 dest=nodes.get(choice)!
 }
 const step=(to:Pos)=>{
 const t=Math.min(1,dt*(p.cursed?4.1:3.65)/Math.max(.001,Math.hypot(to.x-p.x,to.z-p.z)))
 const x=p.x+(to.x-p.x)*t,z=p.z+(to.z-p.z)*t
 let q=walk(p,x,z,broken)
 if(!preview&&!q&&walk(p,x,z)){
   const i=nearbyDoor(p,broken)
   if(i>=0){broken.push(i);q=walk(p,x,z,broken)}
 }
 return q
 }
 // Return to the centre line before turning into a narrow doorway.
 if(dest!==centre&&key(dest)!==id&&Math.abs((dest.x-centre.x)*(p.z-centre.z)-(dest.z-centre.z)*(p.x-centre.x))>5)dest=centre
 const q=step(dest)??step(centre)
 if(!q)return
 if(!p.cursed&&!stairs(room(p))&&p.floor===q.floor){
   // Sidestep instead of stacking at a shared exit. Never push another actor.
   const near=players.filter(a=>a!==p&&a.bot&&!a.cursed&&!a.caught&&a.floor===p.floor&&Math.hypot(p.x-a.x,p.z-a.z)<1.5)
   if(near.length){
     const gap=(v:Pos)=>Math.min(...near.map(a=>Math.hypot(v.x-a.x,v.z-a.z)))
     if(gap(q)<.92){
       let best=gap(q),pick=q
       const heading=Math.atan2(q.z-p.z,q.x-p.x)
       for(const angle of [1.05,-1.05,1.57,-1.57]){
         const side=walk(p,p.x+dt*3.65*Math.cos(heading+angle),p.z+dt*3.65*Math.sin(heading+angle),broken)
         if(side&&side.floor===p.floor&&!stairs(room(side))&&gap(side)>best+.01){best=gap(side);pick=side}
       }
       Object.assign(p,pick);return
     }
   }
 }
 Object.assign(p,q)
}
function resolve(s:GameState,now:number){
 const beast=s.players.find(p=>p.cursed)
 if(!beast||now>=s.startedAt+120000)s.winner='Survivors'
 else if(now>=s.startedAt+8000){
 for(const p of s.players)if(!p.cursed&&!p.ride&&!beast.ride&&distance(beast,p)<1.65&&walk(beast,p.x,p.z,s.broken))p.caught=true
 if(s.players.every(p=>p.cursed||p.caught))s.winner='Beast'
 }
 if(s.winner)s.phase='ended'
}
export function advance(s:GameState,now:number,beforeBots?:(time:number)=>void){
 if(s.phase!=='active')return
 for(let t=Math.max(s.tick,now-1000);t<now&&s.phase==='active';t+=100){
 beforeBots?.(Math.min(now,t+100))
 for(const p of s.players)if(p.ride&&p.ride.end<=now){p.floor=p.ride.to;delete p.ride;p.lastMove=now}
 stepBots(s.players,Math.min(100,now-t)/1000,s.broken,t>=s.startedAt+8000)
 resolve(s,Math.min(now,t+100))
 }
 s.tick=now
}
export function act(s:GameState,id:string,a:{kind:string;x?:number;z?:number;via?:unknown},now:number){
 const p=s.players.find(q=>q.id===id&&!q.bot)
 if(!p)throw Error('Player not available')
 if(a.kind==='leave'){
 s.players=s.players.filter(q=>q!==p)
 if(s.host===id)s.host=s.players.find(q=>!q.bot)?.id??''
 if(s.phase==='active')resolve(s,now)
 if(!s.host)s.phase='ended'
 return
 }
 if(s.phase==='ended')return
 if(s.phase==='lobby'){
 if(id!==s.host)throw Error('Only the host can start or add players')
 if(a.kind==='add-bot'&&s.players.length<12){
 const n=s.players.length
 s.players.push(makePlayer(crypto.randomUUID(),'','Scout '+n,now,true,'smile','mint',OUTFITS[n%8]));return
 }
 if(a.kind!=='start'||s.players.length<5)throw Error('Start with 5 to 12 players')
 const chosen=Math.floor(Math.random()*s.players.length)
 s.phase='active';s.startedAt=s.tick=now
 s.players.forEach((q,i)=>{q.cursed=i===chosen;q.lastMove=now;q.x=q.cursed?31.5:[24.5,38.5,31.5,29,34,26,37,24.5,38.5,31.5,29,34][i];q.z=q.cursed?3.5:31.5+Math.floor(i/7)*2})
 return
 }

 if(p.caught||p.cursed&&now<s.startedAt+8000)return
 if(p.ride)return
 if(a.kind==='break'){
 const i=nearbyDoor(p,s.broken)
 if(i<0)throw Error('Move closer to a door')
 s.broken.push(i);return
 }
 if(a.kind==='up'||a.kind==='down'){
 const to=p.floor+(a.kind==='up'?1:-1),l=nearbyLift(p)
 if(!l||to<0||to>2)throw Error('Step on the lift and choose an available floor')
 p.x=l.x;p.z=l.z;p.ride={to,end:now+1700};return
 }
 if(a.kind!=='move')throw Error('Unknown action')
 const path=validatedPath(s,p,a,now)
 Object.assign(p,path[path.length-1].pos);p.lastMove=now;resolve(s,now)
}

type Move={x?:number;z?:number;via?:unknown}
function validatedPath(s:GameState,p:Player,a:Move,now:number){
 const path=[{pos:{x:p.x,z:p.z,floor:p.floor},distance:0}]
 // Replay from the authoritative position. Never trust a client floor or starting point.
 const via=a.via===undefined?[]:a.via
 if(!Array.isArray(via)||via.length>71)throw Error('Invalid path')
 const budget=Math.min(12,Math.max(1,(now-p.lastMove)*.008))
 let distance=0
 let cursor:Pos={x:p.x,z:p.z,floor:p.floor}
 for(const point of [...via,[a.x,a.z]]){
   if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))throw Error('Invalid path')
   const [x,z]=point
   distance+=Math.hypot(x-cursor.x,z-cursor.z)
   if(distance>budget+1e-8)throw Error('Too fast')
   const step=walk(cursor,x,z,s.broken)
   if(!step)throw Error('Blocked')
   cursor=step
   path.push({pos:cursor,distance})
 }
 return path
}

// In a one-human chase, replay the verified route alongside bot ticks. Never
// rewind a committed tick or use client-supplied times for catch decisions.
export function advanceRunner(s:GameState,id:string,a:Move,now:number){
 const p=s.players.find(q=>q.id===id)
 if(!p||s.phase!=='active'||p.cursed||p.caught||p.ride||s.players.some(q=>!q.bot&&q!==p))return false
 const start=Math.max(s.tick,now-1000)
 if(now<=start)return false
 const path=validatedPath(s,p,a,now)
 const total=path[path.length-1].distance
 // Do not compress older movement into an implausibly fast run.
 if(total>(now-start)*.008+1e-8)return false
 let i=1
 advance(s,now,time=>{
   if(p.caught)return
   const at=total*(time-start)/(now-start)
   while(i<path.length-1&&path[i].distance<at)i++
   const from=path[i-1],to=path[i]
   const t=to.distance===from.distance?1:(at-from.distance)/(to.distance-from.distance)
   const point=time===now?path[path.length-1].pos:walk(from.pos,
     from.pos.x+(to.pos.x-from.pos.x)*t,from.pos.z+(to.pos.z-from.pos.z)*t,s.broken)
   if(!point)throw Error('Blocked')
   Object.assign(p,point)
 })
 p.lastMove=now
 return true
}
