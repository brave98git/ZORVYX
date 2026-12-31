import type { publicState } from '../../../packages/game/src/index'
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
