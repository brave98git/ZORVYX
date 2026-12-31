import * as THREE from 'three';
import { build as buildOutfit } from './wardrobe.js';

type OutfitSpec={name:string;shirt:string;pants:string;shoes:string;sleeve?:string;shorts?:boolean;pattern?:string;accent?:string;buttons?:boolean;collar?:boolean;belt?:boolean};
const color=(THREE:any,value:number|string,roughness=.7,metalness=0)=>new THREE.MeshStandardMaterial({color:new THREE.Color(value),roughness,metalness});

/** Adds authored hair strands, skin variation and a small accessory to the existing wardrobe body. */
export function buildHeroCharacter(T:Object,outfit:OutfitSpec,variant:number){
  const THREE:any=T
  const group=buildOutfit(THREE,outfit as {name:string})
  const tone=[0x513221,0x183239,0xbfcbd9,0x191a22,0xdbb469,0x803f28,0xb7a2d8,0x1b1823][variant]
  const hair=color(THREE,tone,.64)
  // Curved tapered locks follow the scalp from the crown towards the temples.
  for(let i=0;i<36;i++){
    const a=i*2.39996, front=Math.max(0,Math.sin(a)),side=Math.cos(a)
    const length=.172-.095*front+.017*Math.sin(i*7)
    const lock=new THREE.Mesh(new THREE.SphereGeometry(1,9,7),hair)
    lock.position.set(side*.069,1.794-length*.42,Math.sin(a)*.079-.005)
    lock.scale.set(.025,length*.66,.027)
    lock.rotation.set(-Math.sin(a)*.49,0,.45*side+.18)
    group.add(lock)
  }
  group.traverse((node:any)=>{if(node instanceof THREE.Mesh){node.castShadow=true;node.receiveShadow=true;const material=Array.isArray(node.material)?node.material[0]:node.material;if(material instanceof THREE.MeshStandardMaterial){material.roughness=Math.min(.94,material.roughness+.08);material.envMapIntensity=1.08;}}});
  return group;
}

