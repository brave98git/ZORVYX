import test from 'node:test'
import assert from 'node:assert/strict'
import {floorModel,mount,home} from '../apps/client/src/manor-map.ts'
import {plans,doors,lifts,names,stairs,opening,dirs,size as S} from '../packages/game/src/manor.ts'
import worker from '../dist/server/index.js'

test('3D map loads as a separate module and carries no player roster',async()=>{
 const get=async path=>(await worker.fetch(new Request('http://localhost/'+path),{})).text()
 const client=await get('app.js'),map=await get('manor-map.js')
 assert.match(client,/manor-map\.js/)
 assert.ok(!client.includes('Reset map view'))
 assert.match(map,/Reset map view/)
 assert.ok(!map.includes('players')&&!map.includes('/api/'))
 assert.ok(map.length<15000)
})

test('every room, wall gap, lift and breakable door matches the playable manor',()=>{
 plans.forEach((rows,f)=>{
   const {blocks,slabs,labels}=floorModel(f)
   assert.equal(slabs.length,rows.join('').replaceAll('.','').length)
   for(const l of lifts)assert.ok(blocks.some(b=>b.x===l.x&&b.z===l.z&&b.color==='#38bdf8'))
   for(const [i,d] of doors.entries())assert.equal(blocks.some(b=>b.door===i&&b.x===d.x&&b.z===d.z),d.floor===f)
   rows.forEach((row,j)=>[...row].forEach((c,i)=>{
     if(c==='.')return
     if(!stairs(c))assert.ok(labels.some(l=>l.text===names[c]))
     else assert.ok(labels.some(l=>l.x===i*S+S/2&&l.z===j*S+S/2&&l.rank===2))
     for(const [dx,dz] of dirs){
       const x=(i+.5+dx*.5)*S,z=(j+.5+dz*.5)*S
       const pieces=blocks.filter(b=>dx?b.w===.38&&b.x===x&&Math.abs(b.z-z)<S/2:b.d===.38&&b.z===z&&Math.abs(b.x-x)<S/2)
       const gap=S-pieces.reduce((sum,b)=>sum+(dx?b.d:b.w),0)
       assert.ok(Math.abs(gap-opening(f,i,j,dx,dz))<1e-6)
     }
   }))
 })
})

test('pinch, rotate, live door removal, marker visibility and render cancellation',()=>{
 let pending,detached=false,markers=0,gates=0,draws=0
 const ctx=new Proxy({measureText:t=>({width:t.length*6}),arc(){markers++},fillRect(){gates++},clearRect(){draws++}},{get:(o,k)=>o[k]??(()=>{})})
 const canvas={clientWidth:720,clientHeight:500,setAttribute(){},getContext:()=>ctx,setPointerCapture(){},remove(){}}
 const buttons=[{},{},{}]
 const host={replaceChildren(){}}
 Object.assign(globalThis,{
  devicePixelRatio:1,document:{createElement:t=>t==='canvas'?canvas:{querySelectorAll:()=>buttons,remove(){}}},
  ResizeObserver:class{constructor(cb){this.observe=cb}disconnect(){detached=true}},
  requestAnimationFrame:fn=>{pending=fn;return 1},cancelAnimationFrame:()=>{pending=undefined}
 })
 function flush(){const cb=pending;pending=undefined;cb()}
 const cam=home(false),map=mount(host,0,['Ground','Upper','Attic'],cam)
 const p={x:30,z:31.5,floor:0}
 map.update(p,[]);flush()
 assert.equal(markers,1);assert.equal(gates,2)
 map.update(p,[]);assert.equal(pending,undefined)
 map.update({...p,floor:1},[4]);flush()
 assert.equal(markers,1);assert.equal(gates,3)
 const e=(pointerId,offsetX)=>({pointerId,offsetX,offsetY:100,pointerType:'touch'})
 canvas.onpointerdown(e(1,90));canvas.onpointermove(e(1,100))
 assert.notEqual(cam.angle,home(false).angle)
 canvas.onpointerdown(e(2,200));canvas.onpointermove(e(2,250))
 assert.equal(cam.zoom,1.5);flush()
 buttons[2].onclick();assert.equal(cam.zoom,1)
 map.destroy();assert.ok(detached);assert.equal(pending,undefined);assert.equal(draws,3)
})
