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
