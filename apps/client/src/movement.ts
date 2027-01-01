import type { publicState } from '../../../packages/game/src/index'
import {walk,stairs,room,type Pos} from '../../../packages/game/src/manor.ts'

// Retain corners while combining consecutive straight steps only if the shared
// collision check also accepts the combined segment.
export class MoveTrail {
  points:Pos[]=[]
  start:Pos|null=null
  clear(){this.points=[];this.start=null}
  distance(){
    let prev=this.start,total=0
    for(const p of this.points){
      if(prev)total+=Math.hypot(p.x-prev.x,p.z-prev.z)
      prev=p
    }
    return total
  }
  record(from:Pos,to:Pos,broken:number[]){
    if(from.x===to.x&&from.z===to.z)return
    this.start??={...from}
    const n=this.points.length
    const base=this.points[n-2]??this.start
    const dx=from.x-base.x,dz=from.z-base.z,ex=to.x-from.x,ez=to.z-from.z
    if(n && dx*ex+dz*ez>0 && Math.abs(dx*ez-dz*ex)<1e-10 &&
       walk(base,to.x,to.z,broken)?.floor===to.floor)this.points.pop()
    this.points.push({...to})
  }
  reject(batch:{origin:Pos;steps:Pos[]}){
    const back=[batch.origin,...batch.steps,...this.points]
    this.clear()
    return back
  }
  take(){
    const origin=this.start
    if(!origin||!this.points.length)return null
    const steps=this.points.splice(0,72)
    const end=steps[steps.length-1]
    this.start=this.points.length?end:null
    return {origin,steps,action:{kind:'move',x:end.x,z:end.z,via:steps.slice(0,-1).map(p=>[p.x,p.z])}}
  }
}

// Walk back along the accepted local trail. Do not animate through a new obstacle.
export function correct(p:Pos,back:Pos[],budget:number,broken:number[]){
  while(back.length){
    const goal=back[back.length-1],d=Math.hypot(goal.x-p.x,goal.z-p.z)
    const t=d?Math.min(1,budget/d):1
    const q=walk(p,p.x+(goal.x-p.x)*t,p.z+(goal.z-p.z)*t,broken)
    if(!q || (t===1&&q.floor!==goal.floor)){
      Object.assign(p,back[0]);back.length=0;return
    }
    Object.assign(p,t===1?goal:q)
    if(t<1)return
    budget-=d;back.pop()
  }
}
type View=ReturnType<typeof publicState>
type Row=[string,number,number,number,boolean,View['players'][number]['ride']|null]
type Packet=View|(Omit<View,'players'> & {compact:1;players:Row[]})

export function unpackMove(packet:Packet,current:View):View {
  if(!('compact' in packet))return packet
  const {compact,players,...state}=packet
  return {...state,players:players.map(([id,x,z,floor,caught,ride])=>{
    const player=current.players.find(p=>p.id===id)
    if(!player)throw Error('Refresh roster')
    return {...player,x,z,floor,caught,ride:ride??undefined}
  })}
}

// Never jump across a room on a single delayed update.
export function remoteStep(dist:number,dt:number,speed:number){
  return Math.min(dist*(1-Math.exp(-22*dt)),Math.min(dt,.05)*Math.min(10,Math.max(speed,dist*8)))
}

// A short continuation of confirmed motion, never a speculative chase toward
// the local player's unconfirmed position. No extra lead near capture range.
export class BeastMotion {
  private point:Pos|undefined
  private tick=0
  private arrival=0
  private vx=0
  private vz=0
  update(p:Pos,tick:number,now:number,maxSpeed:number){
    if(this.point&&tick<=this.tick)return
    const elapsed=(tick-this.tick)/1000
    if(this.point&&elapsed>0&&p.floor===this.point.floor){
      this.vx=(p.x-this.point.x)/elapsed;this.vz=(p.z-this.point.z)/elapsed
      const speed=Math.hypot(this.vx,this.vz)
      if(speed>maxSpeed){this.vx*=maxSpeed/speed;this.vz*=maxSpeed/speed}
    }else this.vx=this.vz=0
    this.point={x:p.x,z:p.z,floor:p.floor};this.tick=tick;this.arrival=now
  }
  target(p:Pos,player:Pos,now:number,broken:number[],ride:boolean):Pos{
    if(!this.point||ride||stairs(room(p))||p.floor!==this.point.floor)return p
    if(p.floor===player.floor&&Math.hypot(p.x-player.x,p.z-player.z)<4)return p
    const lead=Math.min(.15,Math.max(0,(now-this.arrival)/1000))
    const q=walk(p,p.x+this.vx*lead,p.z+this.vz*lead,broken)
    return q&&q.floor===p.floor&&!stairs(room(q))?q:p
  }
}

// Keep one logical move in flight, even when a reply is lost.
export async function deliverMove<T>(send:()=>Promise<T>,active:()=>boolean,
  wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))){
  for(let attempt=0;;attempt++){
    try{return await send()}
    catch(error){
      const reason=error instanceof Error?error.message:''
      const transient=error instanceof TypeError || (error instanceof Error &&
        (['TimeoutError','AbortError'].includes(error.name)||['Too fast','Room is busy; retry','Temporary server failure'].includes(reason)))
      if(!transient||attempt>=2||!active())throw error
      await wait(attempt===0?180:420)
      if(!active())throw error
    }
  }
}

// While one route travels to the server, the next route is already forming.
// Budget for both at the fastest legal running speed, with room for jitter.
export class PredictionWindow {
  private seconds=.7
  observe(ms:number){
    const sample=Math.min(1,Math.max(0,ms/1000))
    // Increase promptly on slow replies, decay slowly when service improves.
    this.seconds=Math.max(sample,.9*this.seconds+.1*sample)
  }
  step(requested:number,outstanding:number,inFlight=0){
    const limit=Math.min(11.5,Math.max(5,2*6*this.seconds+2))
    // Already submitted movement is not part of the next route. Allow it
    // separately while keeping the total prediction and next payload bounded.
    const remaining=Math.max(0,Math.min(13.5-outstanding,limit-(outstanding-inFlight)))
    // Ease off over the last 1.5 units. Keep below the server's 12-unit ceiling.
    return Math.min(remaining,requested*Math.min(1,remaining/1.5))
  }
}

import {stepBots} from '../../../packages/game/src/index.ts'

// Predict at the server's 100 ms cadence on private copies. Between ticks,
// the renderer follows the route rather than one frozen network position.
export class BotPreview {
  private tick=-1
  private received=0
  private index=0
  private actors:View['players']=[]
  private previous=new Map<string,Pos>()
  private broken:number[]=[]
  private release=0
  reset(view:View,now:number){
    if(view.tick===this.tick)return
    this.tick=view.tick
    this.received=now
    this.release=view.startedAt+8000
    this.index=0
    this.broken=[...view.broken]
    this.actors=view.players.map(p=>({...p}))
    this.previous.clear()
  }
  sample(now:number,selfId:string,local:Pos){
    const elapsed=Math.max(0,Math.min(800,now-this.received))
    while(this.index*100<elapsed){
      for(const a of this.actors){
        if(a.id===selfId)Object.assign(a,{x:local.x,z:local.z,floor:local.floor})
        if(a.bot&&!a.caught)this.previous.set(a.id,{x:a.x,z:a.z,floor:a.floor})
      }
      stepBots(this.actors,.1,this.broken,this.tick+this.index*100>=this.release,true)
      this.index++
    }
    return Math.max(0,Math.min(1,elapsed/100-this.index+1))
  }
  target(other:View['players'][number],fraction:number):Pos{
    const a=this.previous.get(other.id),b=this.actors.find(p=>p.id===other.id)
    if(!a||!b||a.floor!==other.floor||b.floor!==other.floor)return other
    return {x:a.x+(b.x-a.x)*fraction,z:a.z+(b.z-a.z)*fraction,floor:a.floor}
  }
}
