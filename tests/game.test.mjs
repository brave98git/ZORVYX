import test from 'node:test'
import assert from 'node:assert/strict'
import {makePlayer,createRoom,act,advance,publicState} from '../packages/game/src/index.ts'
import {walk,room,dirs,plans,stairs,lower,elevation} from '../packages/game/src/manor.ts'
function round(){
 const s=createRoom('ABC234',makePlayer('host','secret','Sam',0),0)
 for(let i=1;i<5;i++)s.players.push(makePlayer('p'+i,'token','Scout '+i,0))
 act(s,'host',{kind:'start'},0)
 return s
}
test('all rooms including roof and garden are connected to portico',()=>{
 const q=[{x:31.5,z:38.5,floor:0}],seen=new Set()
 const key=p=>[p.floor,p.x,p.z].join()
 for(const p of q){
 if(seen.has(key(p)))continue
 seen.add(key(p))
 for(const [x,z] of dirs){const n=walk(p,p.x+x*7,p.z+z*7);if(n)q.push(n)}
 }
 plans.forEach((rows,floor)=>rows.forEach((row,j)=>[...row].forEach((c,i)=>{
 if(c!=='.'&&(!stairs(c)||floor===lower(c)))assert.ok(seen.has(key({floor,x:i*7+3.5,z:j*7+3.5})),[floor,c,i,j].join())
 })))
})
for(const [x,z,floor] of [[24.5,31.5,0],[38.5,31.5,0],[17.5,24.5,1],[45.5,24.5,1]])test('walk both ways on stairs '+x,()=>{
 let p={x,z,floor}
 for(const dir of [-1,1]){
 for(let n=0;n<56;n++){
 const next=walk(p,x,p.z+dir*.25)
 assert.ok(next);assert.ok(Math.abs(elevation(next)-elevation(p))<.18);p=next
 }
 assert.equal(p.floor,floor+Number(dir<0))
 }
})
test('beast waits then catches nearby survivors',()=>{
 const s=round(),b=s.players.find(p=>p.cursed)
 act(s,b.id,{kind:'move',x:30,z:3.5},3000);assert.equal(b.x,31.5)
 for(const p of s.players){p.x=b.x;p.z=b.z}
 advance(s,7999);assert.equal(s.phase,'active')
 advance(s,8100);assert.equal(s.winner,'Beast')
})
test('timer ends and caught players cannot move',()=>{
 const s=round(),p=s.players.find(p=>!p.cursed)
 p.caught=true;const x=p.x
 act(s,p.id,{kind:'move',x:x+1,z:p.z},10000);assert.equal(p.x,x)
 advance(s,120000);assert.equal(s.winner,'Survivors')
})
test('computer beast finds the foyer',()=>{
 const s=round(),b=s.players.find(p=>p.cursed);b.bot=true
 for(let t=200;t<=30000;t+=200)advance(s,t)
 assert.ok(s.players.some(p=>p.caught))
})
test('movement blocked at walls and outside manor',()=>{
 assert.equal(walk({x:12,z:22,floor:0},15,22),null)
 assert.equal(walk({x:2,z:2,floor:0},-1,2),null)
})
test('host migration and privacy',()=>{
 const s=round();act(s,'host',{kind:'leave'},1000)
 assert.equal(s.host,'p1');assert.ok(!('token' in publicState(s,'p1').players[0]))
})
test('shared doors block passage until broken from close range',()=>{
 const s=round(),p=s.players.find(p=>!p.cursed)
 assert.throws(()=>act(s,p.id,{kind:'break'},9000))
 Object.assign(p,{floor:0,x:52.5,z:20})
 assert.equal(walk(p,p.x,22,s.broken),null)
 act(s,p.id,{kind:'break'},9200)
 assert.deepEqual(publicState(s,'host').broken,[0])
 assert.ok(walk(p,p.x,22,s.broken))
})
test('a lift completes each trip after travel time and cannot skip floors',()=>{
 const s=round(),p=s.players.find(p=>!p.cursed)
 assert.throws(()=>act(s,p.id,{kind:'up'},8500))
 Object.assign(p,{floor:0,x:50.8,z:17.5})
 let now=9000
 for(const to of [1,2,1,0]){
 const from=p.floor
 act(s,p.id,{kind:to>from?'up':'down'},now)
 advance(s,now+1000);assert.equal(p.floor,from)
 advance(s,now+1700);assert.equal(p.floor,to);assert.ok(!p.ride)
 now+=2000
 }
 assert.throws(()=>act(s,p.id,{kind:'down'},now))
})

import {MoveTrail,correct} from '../apps/client/src/movement.ts'

for(const [label,z,broken] of [['open doorway',38.5,[]],['broken door',31.5,[4]]]){
 test('600 ms delayed turn around a corner through '+label,()=>{
   const s=round(),p=s.players.find(p=>!p.cursed)
   const start={x:13.5,z:z-1.5,floor:0}
   Object.assign(p,start);s.broken=broken
   const trail=new MoveTrail()
   let local=start
   // The previous request is outstanding for 36 frames at 60 Hz.
   for(let frame=1;frame<=36;frame++){
     const q=walk(local,start.x+Math.max(0,frame-18)/12,start.z+Math.min(18,frame)/12,broken)
     assert.ok(q)
     trail.record(local,q,broken);local=q
   }
   const batch=trail.take()
   assert.deepEqual(batch.action.via,[[13.5,z]])
   const before={...p}
   // Version 33's straight chord clips the doorway edge.
   assert.throws(()=>act(s,p.id,{...batch.action,via:[]},600),/Blocked/)
   assert.deepEqual(p,before)
   if(broken.length){
     s.broken=[]
     assert.throws(()=>act(s,p.id,batch.action,600),/Blocked/)
     assert.deepEqual(p,before)
     s.broken=broken
   }
   assert.throws(()=>act(s,p.id,batch.action,300),/Too fast/)
   assert.deepEqual(p,before)
   act(s,p.id,JSON.parse(JSON.stringify(batch.action)),600)
   assert.equal(p.x,15);assert.equal(p.z,z)
   assert.equal(trail.take(),null)
   const queued=walk(local,local.x+.1,local.z,broken)
   trail.record(local,queued,broken)
   local=queued
   const back=trail.reject(batch)
   assert.equal(trail.take(),null,'a rejected route must also discard queued steps')
   correct(local,back,.3,broken)
   assert.ok(local.x<15&&local.x>13.5)
   for(let i=0;i<12;i++)correct(local,back,.3,broken)
   assert.deepEqual(local,start);assert.equal(back.length,0)
 })
}

test('running with jitter recovers a 600 ms batch without relaxing collision checks',async()=>{
 const {deliverMove,MoveTrail}=await import('../apps/client/src/movement.ts')
 const s=round(),p=s.players.find(p=>!p.cursed)
 Object.assign(p,{x:29,z:31.5,floor:0,lastMove:600})
 const trail=new MoveTrail()
 trail.record(p,{x:32,z:31.5,floor:0},[])
 assert.equal(trail.distance(),3)
 const {action}=trail.take()
 let now=700,attempts=0
 await deliverMove(async()=>{attempts++;act(s,p.id,action,now)},()=>true,async ms=>{now+=ms})
 assert.equal(p.x,32)
 assert.equal(attempts,3)
 let blocked=0
 await assert.rejects(deliverMove(async()=>{blocked++;throw Error('Blocked')},()=>true),/Blocked/)
 assert.equal(blocked,1)
})

test('solo bot chase checks a runner along the route, not at a stale position',async()=>{
 const {advanceRunner}=await import('../packages/game/src/index.ts')
 const p=makePlayer('runner','t','Runner',0)
 const s=createRoom('ABC234',p,0)
 const bot=makePlayer('beast','','Beast',0,true)
 Object.assign(s,{phase:'active',startedAt:0,tick:9000})
 Object.assign(p,{x:30,z:31.5,lastMove:9000})
 Object.assign(bot,{cursed:true,x:28.1,z:31.5})
 s.players.push(bot)
 const stale=structuredClone(s),stationary=structuredClone(s),multi=structuredClone(s)
 advance(stale,9700)
 assert.equal(stale.players[0].caught,true)
 assert.ok(advanceRunner(s,p.id,{x:33.5,z:31.5},9700))
 assert.equal(p.caught,false)
 assert.equal(p.x,33.5)
 assert.ok(advanceRunner(stationary,p.id,{x:30,z:31.5},9700))
 assert.equal(stationary.players[0].caught,true)
 multi.players[1].bot=false
 assert.equal(advanceRunner(multi,p.id,{x:33.5,z:31.5},9700),false)
})

test('five overlapping runners spread out without exceeding speed or crossing walls',async()=>{
 const {stepBots}=await import('../packages/game/src/index.ts')
 const beast=Object.assign(makePlayer('b','','Beast',0,true),{x:31.5,z:3.5,cursed:true})
 const runners=Array.from({length:5},(_,i)=>Object.assign(makePlayer(String(i),'','Scout',0,true),{x:31.5,z:31.5}))
 const broken=[]
 for(let tick=0;tick<60;tick++){
   const prev=runners.map(p=>({...p}))
   stepBots([beast,...runners],.1,broken,false)
   runners.forEach((p,i)=>{
     assert.ok(Math.hypot(p.x-prev[i].x,p.z-prev[i].z)<=.365001)
     assert.ok(walk(prev[i],p.x,p.z,broken))
   })
 }
 assert.ok(Math.max(...runners.map(p=>p.x))-Math.min(...runners.map(p=>p.x))>10)
 for(let i=0;i<5;i++)for(let j=0;j<i;j++)
   assert.ok(Math.hypot(runners[i].x-runners[j].x,runners[i].z-runners[j].z)>.6)
})

test('visual bot simulation cannot break a closed door',async()=>{
 const {stepBots}=await import('../packages/game/src/index.ts')
 const beast=Object.assign(makePlayer('b','','Beast',0,true),{x:13.5,z:31.5,cursed:true})
 const human=Object.assign(makePlayer('h','','Runner',0),{x:17,z:31.5})
 const broken=[]
 for(let i=0;i<8;i++)stepBots([beast,human],.1,broken,true,true)
 assert.deepEqual(broken,[])
 assert.ok(beast.x<14)
})
