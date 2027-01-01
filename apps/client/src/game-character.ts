import * as T from 'three'

// Gameplay uses the original mesh, textures and rig with simpler lighting.
// The character showcase retains its original materials.
export function prepareGameCharacter(root:T.Group,beast:boolean){
  root.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    node.castShadow=false
    node.receiveShadow=false
    if(!beast)return
    const convert=(m:T.Material)=>{
      if(!(m instanceof T.MeshStandardMaterial))return m
      const next=new T.MeshPhongMaterial({
        name:m.name,color:m.color,map:m.map,normalMap:m.normalMap,normalScale:m.normalScale,
        emissive:m.emissive,emissiveMap:m.emissiveMap,emissiveIntensity:m.emissiveIntensity,
        aoMap:m.aoMap,aoMapIntensity:m.aoMapIntensity,alphaMap:m.alphaMap,
        side:m.side,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,
        shininess:Math.max(4,40*(1-m.roughness)),specular:0x333333,
        vertexColors:m.vertexColors,depthWrite:m.depthWrite
      })
      m.dispose()
      return next
    }
    node.material=Array.isArray(node.material)?node.material.map(convert):convert(node.material)
  })
}

export function poseInterval(distance:number,visible:boolean){
  return !visible?1/8:distance>12?1/24:1/30
}
