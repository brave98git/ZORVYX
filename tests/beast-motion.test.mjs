import test from 'node:test'
import assert from 'node:assert/strict'
import {BeastMotion,remoteStep} from '../apps/client/src/movement.ts'
import {walk} from '../packages/game/src/manor.ts'

test('600 ms updates cannot send the beast several units ahead or steer toward local input',()=>{
 const motion=new BeastMotion(),a={x:28,z:31.5,floor:0},b={x:30.46,z:31.5,floor:0}
 motion.update(a,9000,0,4.1);motion.update(b,9600,600,4.1)
 const left=motion.target(b,{x:1,z:1,floor:0},1200,[],false)
 const right=motion.target(b,{x:60,z:38,floor:0},1200,[],false)
 assert.deepEqual(left,right)
 assert.ok(Math.abs(left.x-b.x-.615)<1e-6)
 assert.deepEqual(left,motion.target(b,{x:60,z:38,floor:0},5000,[],false))
 const close={x:33,z:31.5,floor:0}
 assert.deepEqual(motion.target(b,close,1200,[],false),b)
})

test('stopped and reversed snapshots replace the prediction immediately without changing authoritative positions',()=>{
 const motion=new BeastMotion(),a={x:30,z:31.5,floor:0},b={x:31,z:31.5,floor:0}
 motion.update(a,1000,0,4.1);motion.update(b,1600,600,4.1)
 motion.update(b,2200,1200,4.1)
 assert.deepEqual(motion.target(b,{x:1,z:1,floor:0},1800,[],false),b)
 motion.update(a,2800,1800,4.1)
 assert.ok(motion.target(a,{x:1,z:1,floor:0},2000,[],false).x<a.x)
 assert.equal(a.x,30);assert.equal(b.x,31)
})

test('prediction respects doors and renderer corrections remain bounded per frame',()=>{
 const motion=new BeastMotion(),a={x:12.6,z:31.5,floor:0},b={x:13.5,z:31.5,floor:0}
 motion.update(a,1000,0,4.1);motion.update(b,1300,300,4.1)
 const target=motion.target(b,{x:60,z:38,floor:0},900,[],false)
 assert.ok(walk(b,target.x,target.z,[]))
 assert.ok(target.x<14)
 assert.deepEqual(motion.target(b,{x:60,z:38,floor:0},900,[],true),b)
 assert.ok(remoteStep(4.1,1/60,4.1)<=1/6)
})
