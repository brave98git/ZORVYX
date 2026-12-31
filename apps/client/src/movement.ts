import type { publicState } from '../../../packages/game/src/index'
import {walk,type Pos} from '../../../packages/game/src/manor.ts'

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

// Ease into confirmed positions. Large corrections still snap immediately.
export function remoteStep(dist:number,dt:number,speed:number){
  return dist>3?dist:Math.min(dist*(1-Math.exp(-22*dt)),dt*Math.max(speed,dist*8))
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
