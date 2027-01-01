import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

const out=await build({stdin:{contents:`export * from './apps/client/src/game-character.ts'; export * from './apps/client/src/character-glb.ts'; export * as T from 'three'`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false})
const mod={exports:{}}
new Function('module',out.outputFiles[0].text)(mod)
const {T,prepareGameCharacter,poseInterval,animateCharacterGlb,disposeCharacterGlbInstance}=mod.exports

test('gameplay beast retains geometry, texture detail, glow and two-sided spines',()=>{
 const root=new T.Group(),texture=new T.Texture(),normal=new T.Texture()
 const material=new T.MeshStandardMaterial({map:texture,normalMap:normal,emissive:0xff4000,emissiveMap:texture,emissiveIntensity:2.6,side:T.DoubleSide})
 const geometry=new T.BoxGeometry(),mesh=new T.Mesh(geometry,material)
 root.add(mesh)
 let textureDisposed=false,geometryDisposed=false
 texture.addEventListener('dispose',()=>textureDisposed=true)
 geometry.addEventListener('dispose',()=>geometryDisposed=true)
 prepareGameCharacter(root,true)
 assert.ok(mesh.material.isMeshPhongMaterial)
 assert.equal(mesh.geometry,geometry)
 assert.equal(mesh.material.normalMap,normal)
 assert.equal(mesh.material.map,texture)
 assert.equal(mesh.material.emissiveIntensity,2.6)
 assert.equal(mesh.material.side,T.DoubleSide)
 assert.equal(mesh.castShadow,false)
 disposeCharacterGlbInstance(root)
 assert.equal(textureDisposed,false);assert.equal(geometryDisposed,false)
})

test('pose throttling retains elapsed time and leaves positions independent',()=>{
 for(const [distance,visible,max] of [[3,true,31],[16,true,25],[3,false,9]]){
   let time=0,updates=0,total=0
   for(let i=0;i<120;i++){
     time+=1/120
     if(time+1e-9>=poseInterval(distance,visible)){total+=time;time=0;updates++}
   }
   assert.ok(updates<=max)
   assert.ok(Math.abs(total+time-1)<1e-8)
 }
})

test('repeated animation transitions return to the correct full-weight pose',()=>{
 const root=new T.Group(),bone=new T.Object3D();bone.name='testbone';root.add(bone)
 root.userData.stats={rigged:true}
 root.userData.animations=['idle','walk','run','attack'].map((name,i)=>new T.AnimationClip(name,1,[new T.NumberKeyframeTrack('testbone.position[x]',[0,.5,1],[i,i,i])]))
 const update=animateCharacterGlb(root,true)
 for(let cycle=0;cycle<10;cycle++)for(const [speed,expected] of [[0,0],[1,1],[5,2],[-1,3],[5,2]]){
   for(let frame=0;frame<30;frame++)update(1/30,speed)
   assert.ok(Math.abs(bone.position.x-expected)<1e-6)
 }
})
