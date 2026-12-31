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
