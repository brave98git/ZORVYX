import type {Db} from './index'
import type {GameState} from '../../../packages/game/src/index'

// Keep signaling separate from movement revisions. No audio passes through D1.
const initialized=new WeakSet<Db>()
type Signal={session:string;target?:string;destination?:string;kind:string;sdp?:string;call?:string;muted?:boolean}
const valid=(id:unknown)=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
export async function voiceRequest(db:Db,state:GameState,id:string,msg:Signal,ice?:string){
 const {session,kind,target,destination,call,sdp}=msg
 if(!valid(session))throw Error('Invalid voice session')
 const {code}=state,now=Date.now()
 const sql=(query:string,...values:unknown[])=>db.prepare(query).bind(...values)
 if(!initialized.has(db)){
  await sql(`CREATE TABLE IF NOT EXISTS room_voice(
   code TEXT,sender TEXT,target TEXT,session TEXT,destination TEXT,payload TEXT,expires INTEGER,
   PRIMARY KEY(code,sender,target))`).run()
  initialized.add(db)
 }
 if(kind==='leave'){
  await sql('DELETE FROM room_voice WHERE code=? AND ((sender=? AND session=?) OR (target=? AND destination=?))',code,id,session,id,session).run()
  return {}
 }
 if(kind==='join'){
  await sql('DELETE FROM room_voice WHERE expires<=?',now).run()
  await sql("INSERT OR REPLACE INTO room_voice VALUES (?,?,'',?,'',?,?)",code,id,session,JSON.stringify({muted:!!msg.muted}),now+24000).run()
  return {iceServers:ice?JSON.parse(ice):[{urls:'stun:stun.cloudflare.com:3478'}]}
 }
 const member=await sql("SELECT expires FROM room_voice WHERE code=? AND sender=? AND target='' AND session=? AND expires>?",code,id,session,now).first<{expires:number}>()
 if(!member)throw Error('Voice session expired')
 if(kind==='offer'||kind==='answer'){
  if(!valid(call)||!valid(destination)||!target||id===target||!state.players.some(p=>p.id===target&&!p.bot)||
    typeof sdp!=='string'||sdp.length>14000||!sdp.startsWith('v=0')||!sdp.includes('m=audio ')||/m=(video|application) /.test(sdp))
    throw Error('Invalid voice signal')
  const peer=await sql("SELECT sender FROM room_voice WHERE code=? AND sender=? AND target='' AND session=? AND expires>?",code,target,destination,now).first()
  if(!peer)throw Error('Player left voice')
  await sql('INSERT OR REPLACE INTO room_voice VALUES (?,?,?,?,?,?,?)',code,id,target,session,destination,JSON.stringify({kind,call,sdp}),now+30000).run()
  return {}
 }
 if(kind!=='sync'&&kind!=='mute')throw Error('Invalid voice action')
 if(kind==='mute'||member.expires-now<16000){
  await sql("UPDATE room_voice SET expires=?,payload=? WHERE code=? AND sender=? AND session=? AND target=''",now+24000,JSON.stringify({muted:!!msg.muted}),code,id,session).run()
 }
 const rows=await sql(`SELECT json_group_array(json_object('id',p.sender,'session',p.session,'info',p.payload,'signal',s.payload)) AS peers
  FROM room_voice p LEFT JOIN room_voice s ON s.code=p.code AND s.sender=p.sender AND s.session=p.session
  AND s.target=? AND s.destination=? AND s.expires>?
  WHERE p.code=? AND p.target='' AND p.sender!=? AND p.expires>?`,id,session,now,code,id,now).first<{peers:string}>()
 const peers=JSON.parse(rows?.peers??'[]') as {id:string;session:string;info:string;signal:string|null}[]
 return {peers:peers.flatMap(p=>{
  const player=state.players.find(a=>a.id===p.id&&!a.bot)
  return player?[{id:p.id,session:p.session,name:player.name,muted:JSON.parse(p.info).muted,signal:p.signal?JSON.parse(p.signal):null}]:[]
 })}
}
