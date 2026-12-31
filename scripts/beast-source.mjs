import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
const {outputFiles}=await build({entryPoints:['apps/client/src/krothar.ts'],format:'cjs',bundle:true,write:false})
const mod={exports:{}}
new Function('module',outputFiles[0].text)(mod)
const group=mod.exports.buildMonsterCharacter()
const palette={'382f32':'muscle','b19a78':'fang','374151':'scale','596271':'ridge','120d12':'black','ff8333':'ember'}
const source=group.children.map(obj=>{
 obj.updateMatrix()
 const g=obj.geometry.clone().applyMatrix4(obj.matrix)
 return [obj.name,palette[obj.material.color.getHexString()],Array.from(g.attributes.position.array),Array.from(g.index?.array??Array.from({length:g.attributes.position.count},(_,i)=>i))]
})
await mkdir('outputs',{recursive:true})
await writeFile('outputs/beast.json',JSON.stringify(source))
