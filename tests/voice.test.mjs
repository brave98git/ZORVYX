import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {voiceRequest} from '../apps/worker/src/voice.ts'

test('voice signaling is scoped to active sessions and intended recipients',async()=>{
 const sqlite=new DatabaseSync(':memory:')
 const db={prepare:sql=>({bind:(...args)=>({
  first:()=>sqlite.prepare(sql).get(...args),
  run:()=>sqlite.prepare(sql).run(...args)
 })})}
 const state={code:'ABCDEF',players:['a','b','c'].map(id=>({id,name:id}))}
 const sessions={a:crypto.randomUUID(),b:crypto.randomUUID(),c:crypto.randomUUID()}
 const voice=(id,kind,other={})=>voiceRequest(db,state,id,{session:sessions[id],kind,...other})
 for(const id of ['a','b','c'])await voice(id,'join')
 const offer={call:crypto.randomUUID(),sdp:'v=0\r\nm=audio 9 RTP/AVP 0\r\n',target:'b',destination:sessions.b}
 await voice('a','offer',offer)
 assert.equal((await voice('b','sync')).peers.find(p=>p.id==='a').signal.sdp,offer.sdp)
 assert.ok((await voice('c','sync')).peers.every(p=>p.signal===null))
 await assert.rejects(voice('a','offer',{...offer,sdp:offer.sdp+'m=video 9 RTP/AVP 0'}))
 await voice('a','mute',{muted:true})
 assert.equal((await voice('b','sync')).peers.find(p=>p.id==='a').muted,true)
 await voice('b','leave')
 await assert.rejects(voice('a','offer',offer))
 await assert.rejects(voice('b','sync'))
 assert.equal((await voice('a','sync')).peers.length,1)
 sqlite.close()
})
