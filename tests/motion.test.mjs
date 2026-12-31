import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {clear} from '../packages/game/src/manor.ts'

const lib=await build({
 stdin:{contents:`export {character,gait,runClip} from './apps/client/src/rig.ts'
 export {Box3} from 'three'`,resolveDir:process.cwd()},
 loader:{'.bin':'binary'},bundle:true,write:false,platform:'node',format:'cjs'
})
const mod={exports:{}}
new Function('module',lib.outputFiles[0].text)(mod)
const {character,gait,runClip,Box3}=mod.exports
test('all characters have distinct closed walk and run clips with valid joint bindings',()=>{
 for(let i=0;i<=8;i++){
  const figure=character(i)
  const walk=runClip(figure,true),run=runClip(figure)
  assert.ok(walk.duration>run.duration)
  for(const clip of [walk,run]){
   assert.ok(clip.validate())
   for(const track of clip.tracks){
    assert.ok(figure.getObjectByName(track.name.split('.')[0]))
    const n=track.getValueSize()
    assert.deepEqual(track.values.slice(0,n),track.values.slice(-n))
   }
  }
  const move=gait(figure),foot=figure.getObjectByName('foot1')
  const idle=foot.quaternion.clone()
  for(const speed of [1.55,4,0]){
   for(let n=0;n<48;n++)move(.03,speed)
   const y=new Box3().setFromObject(figure,true).min.y
   assert.ok(y>-.07&&y<.22,figure.name+' foot height '+y)
   assert.equal(foot.quaternion.angleTo(idle)>.001,speed>0)
  }
 }
})
test('garden furniture leaves routes clear but blocks walking through solid props',()=>{
 const open=(x,z,floor=0)=>clear({x,z,floor})
 assert.equal(open(3.5,.75),false)
 assert.equal(open(3.5,1.5),true)
 assert.equal(open(11.5,5.5),false)
 assert.equal(open(10.5,3.5),true)
 assert.equal(open(26.5,12.5,1),false)
})

test('remote movement converges smoothly and compact replies preserve looks by ID',async()=>{
  const {remoteStep,unpackMove}=await import('../apps/client/src/movement.ts')
  let distance=1
  for(let i=0;i<30;i++){
    const step=remoteStep(distance,1/60,5)
    assert.ok(step>0&&step<distance)
    distance-=step
  }
  assert.ok(distance<.01)
  assert.ok(remoteStep(4,1/60,5)>0 && remoteStep(4,1/60,5)<.18)
  const current={players:[{id:'a'},{id:'b',look:[2],ride:{to:1,end:2}}]}
  const next=unpackMove({compact:1,players:[['b',2,3,1,true,null]]},current)
  assert.deepEqual(next.players,[{id:'b',look:[2],x:2,z:3,floor:1,caught:true,ride:undefined}])
  assert.ok(current.players[1].ride)
})

test('continuous running across two overlapping movement intervals at 60 fps',async()=>{
  const {PredictionWindow}=await import('../apps/client/src/movement.ts')
  for(const speed of [5,6])for(const delays of [[350],[500],[600],[700],[600,700,500,700]]){
    const window=new PredictionWindow()
    let sent=0,queued=0,due=0,n=0,last=-9,delay=0
    for(let frame=0;frame<600;frame++){
      if(sent&&frame===due){window.observe(delay);sent=0}
      const step=window.step(speed/60,sent+queued)
      assert.equal(step,speed/60,'unexpected slowdown at '+delays+' ms, frame '+frame)
      queued+=step
      if(!sent&&frame-last>=9){
        last=frame;delay=delays[n++%delays.length];due=frame+Math.round(delay*.06)
        sent=queued;queued=0
      }
    }
  }
})
test('a stalled request slows prediction gradually and cannot grow the route indefinitely',async()=>{
  const {PredictionWindow}=await import('../apps/client/src/movement.ts')
  const w=new PredictionWindow()
  for(let i=0;i<50;i++)w.observe(100)
  assert.ok(w.step(.1,5)<.1)
  w.observe(700)
  assert.equal(w.step(.1,5),.1)
  let distance=0,slowFrames=0
  for(let frame=0;frame<600;frame++){
    const step=w.step(.1,distance)
    if(step>0.001&&step<.099)slowFrames++
    distance+=step
  }
  assert.ok(slowFrames>10)
  assert.ok(distance<12)
  assert.equal(w.step(.1,0),.1)
})

test('jitter after fast updates leaves room for the next run and limits beast jumps',async()=>{
 const {PredictionWindow,remoteStep}=await import('../apps/client/src/movement.ts')
 const w=new PredictionWindow()
 for(let i=0;i<50;i++)w.observe(140)
 assert.equal(w.step(5/60,6.4,3.2),5/60)
 assert.equal(w.step(5/60,13.5,7),0)
 let gap=4.1
 for(let frame=0;frame<40;frame++){
   const step=remoteStep(gap,1/60,4.1)
   assert.ok(step<=10/60)
   gap-=step
 }
 assert.ok(gap<.1)
})

test('700 ms chase preview keeps bots moving and matches authoritative steps without changing snapshots',async()=>{
 const {BotPreview}=await import('../apps/client/src/movement.ts')
 const {makePlayer,publicState,createRoom,advance}=await import('../packages/game/src/index.ts')
 const human=Object.assign(makePlayer('h','t','Human',0),{x:34,z:31.5})
 const beast=Object.assign(makePlayer('b','','Beast',0,true),{x:28.5,z:31.5,cursed:true})
 const runner=Object.assign(makePlayer('r','','Runner',0,true),{x:38,z:31.5})
 const s=createRoom('ABC234',human,0)
 s.players.push(beast,runner)
 Object.assign(s,{phase:'active',tick:9000})
 const view=publicState(s,'h'),saved=structuredClone(view),preview=new BotPreview()
 preview.reset(view,0)
 const last=view.players.map(p=>({...p}))
 for(let frame=1;frame<=42;frame++){
   const fraction=preview.sample(frame*1000/60,'h',human)
   for(const i of [1,2]){
     const q=preview.target(view.players[i],fraction)
     const step=Math.hypot(q.x-last[i].x,q.z-last[i].z)
     assert.ok(step>.01&&step<.07)
     last[i]=q
   }
 }
 advance(s,9700)
 for(const i of [1,2]){
   assert.ok(Math.hypot(last[i].x-s.players[i].x,last[i].z-s.players[i].z)<1e-6)
 }
 assert.deepEqual(view,saved)
})
