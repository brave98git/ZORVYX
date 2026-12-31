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
  assert.equal(remoteStep(4,1/60,5),4)
  const current={players:[{id:'a'},{id:'b',look:[2],ride:{to:1,end:2}}]}
  const next=unpackMove({compact:1,players:[['b',2,3,1,true,null]]},current)
  assert.deepEqual(next.players,[{id:'b',look:[2],x:2,z:3,floor:1,caught:true,ride:undefined}])
  assert.ok(current.players[1].ride)
})
