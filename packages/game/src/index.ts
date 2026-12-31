import {walk,cell,plans,stairs,lower,room,dirs,elevation,type Pos} from './manor.ts'
export const FACES = ['smile','wink','silly','cool','surprised'] as const;
export const SUIT_COLORS = ['sunny','pink','mint','blue','purple'] as const;
export const OUTFITS = ['casual','formal','red-check','striped','street','mustard','gym','summer'] as const;
export type Face = typeof FACES[number];
export type SuitColor = typeof SUIT_COLORS[number];
export type Outfit = typeof OUTFITS[number];

type Player=Pos & {id:string;token:string;name:string;bot:boolean;face:Face;suitColor:SuitColor;outfit:Outfit;cursed:boolean;caught:boolean;lastMove:number}
export type GameState={layoutVersion:number;code:string;host:string;phase:'lobby'|'active'|'ended';players:Player[];winner:string|null;startedAt:number;updatedAt:number;tick:number}
export function makePlayer(id:string,token:string,name:string,now:number,bot=false,face:Face='smile',suitColor:SuitColor='sunny',outfit:Outfit='casual'):Player{
 return {id,token,name,bot,face,suitColor,outfit,x:31.5,z:38.5,floor:0,cursed:false,caught:false,lastMove:now}
}
export function createRoom(code:string,p:Player,now:number):GameState{
 return {layoutVersion:3,code,host:p.id,players:[p],phase:'lobby',startedAt:0,updatedAt:now,tick:now,winner:null}
}
export function publicState(s:GameState,viewer:string,revision=0){
 return {...s,players:s.players.map(({token,lastMove,...p})=>p),revision,selfId:viewer,isHost:s.host===viewer,serverTime:Date.now()}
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
function botStep(p:Player,targets:Player[],dt:number){
 const next=new Map<number,number>(),queue=targets.map(key)
 for(const k of queue)next.set(k,k)
 if(p.cursed)for(const k of queue)for(const n of edges.get(k)??[])if(!next.has(n)){next.set(n,k);queue.push(n)}
 const id=key(p),centre=nodes.get(id)!
 let dest:Pos=centre
 if(p.cursed){
 const target=targets.find(t=>key(t)===id)
 dest=target??nodes.get(next.get(id)??id)!
 }else{
 const options=[...(edges.get(id)??[]),id]
 const score=(n:number)=>distance(nodes.get(n)!,targets[0])
 dest=nodes.get(options.sort((a,b)=>score(b)-score(a))[0])!
 }
 const step=(to:Pos)=>{
 const t=Math.min(1,dt*(p.cursed?4.1:3.65)/Math.max(.001,Math.hypot(to.x-p.x,to.z-p.z)))
 return walk(p,p.x+(to.x-p.x)*t,p.z+(to.z-p.z)*t)
 }
 // Return to the centre line before turning into a narrow doorway.
 if(dest!==centre&&key(dest)!==id&&Math.abs((dest.x-centre.x)*(p.z-centre.z)-(dest.z-centre.z)*(p.x-centre.x))>5)dest=centre
 Object.assign(p,step(dest)??step(centre)??{})
}
function resolve(s:GameState,now:number){
 const beast=s.players.find(p=>p.cursed)
 if(!beast||now>=s.startedAt+120000)s.winner='Survivors'
 else if(now>=s.startedAt+8000){
 for(const p of s.players)if(!p.cursed&&distance(beast,p)<1.65&&walk(beast,p.x,p.z))p.caught=true
 if(s.players.every(p=>p.cursed||p.caught))s.winner='Beast'
 }
 if(s.winner)s.phase='ended'
}
export function advance(s:GameState,now:number){
 if(s.phase!=='active')return
 const beast=s.players.find(p=>p.cursed)!
 for(let t=Math.max(s.tick,now-1000);t<now&&s.phase==='active';t+=100){
 for(const p of s.players)if(p.bot&&!p.caught&&(!p.cursed||t>=s.startedAt+8000)){
 botStep(p,p.cursed?s.players.filter(a=>!a.caught&&!a.cursed):[beast],Math.min(100,now-t)/1000)
 }
 resolve(s,Math.min(now,t+100))
 }
 s.tick=now
}
export function act(s:GameState,id:string,a:{kind:string;x?:number;z?:number},now:number){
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
 if(a.kind!=='move')throw Error('Unknown action')
 if(p.caught||p.cursed&&now<s.startedAt+8000)return
 const x=Number(a.x),z=Number(a.z)
 if(Math.hypot(p.x-x,p.z-z)>Math.max(1,(now-p.lastMove)*.008))throw Error('Too fast')
 const q=walk(p,x,z)
 if(!q)throw Error('Blocked')
 Object.assign(p,q);p.lastMove=now;resolve(s,now)
}
