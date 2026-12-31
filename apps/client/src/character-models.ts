import * as THREE from 'three';
import { build as buildOutfit } from './wardrobe.js';

type OutfitSpec={name:string;shirt:string;pants:string;shoes:string;sleeve?:string;shorts?:boolean;pattern?:string;accent?:string;buttons?:boolean;collar?:boolean;belt?:boolean};
const color=(THREE:any,value:number|string,roughness=.7,metalness=0)=>new THREE.MeshStandardMaterial({color:new THREE.Color(value),roughness,metalness});

/** Adds authored hair strands, skin variation and a small accessory to the existing wardrobe body. */
export function buildHeroCharacter(T:Object,outfit:OutfitSpec,variant:number){
  const THREE:any=T;const group=buildOutfit(THREE,outfit as {name:string});const hairColors=[0x2a1c18,0x1b2931,0xb8c3d0,0x17191d,0xd9b26c,0x754333,0x8f6aa9,0x17151b];
  const hair=color(THREE,hairColors[variant%hairColors.length],.78);const accent=color(THREE,[0xb86445,0x6f9ca2,0xc6a45b,0x71926b][variant%4],.62,.05);
  const strandGeo=new THREE.CapsuleGeometry(.012,.15,3,6);
  for(let i=0;i<12;i++){const strand=new THREE.Mesh(strandGeo,hair);const a=(i/12)*Math.PI*2;strand.position.set(Math.cos(a)*.055,1.82+Math.sin(i*2.2)*.018,.015+Math.sin(a)*.045);strand.rotation.z=(i%2?-.25:.25);group.add(strand);}
  // Fine facial pores/freckles are tiny warm points rather than a flat texture.
  const pore=color(THREE,0x8d503c,.9);for(let i=0;i<7;i++){const mark=new THREE.Mesh(new THREE.SphereGeometry(.004,5,4),pore);mark.position.set(-.045+i*.015,1.635+(i%3)*.012,.101);group.add(mark);}
  if(variant%4===0){const plume=new THREE.Mesh(new THREE.ConeGeometry(.035,.2,7),accent);plume.position.set(.02,1.94,.01);plume.rotation.z=-.25;group.add(plume);}
  if(variant%4===1){const scarf=new THREE.Mesh(new THREE.TorusGeometry(.105,.018,8,16),accent);scarf.rotation.x=Math.PI/2;scarf.position.set(0,1.55,.01);group.add(scarf);}
  if(variant%4===2){const circlet=new THREE.Mesh(new THREE.TorusGeometry(.09,.012,8,18),accent);circlet.rotation.x=Math.PI/2;circlet.position.set(0,1.82,.01);group.add(circlet);}
  group.traverse((node:any)=>{if(node instanceof THREE.Mesh){node.castShadow=true;node.receiveShadow=true;const material=Array.isArray(node.material)?node.material[0]:node.material;if(material instanceof THREE.MeshStandardMaterial){material.roughness=Math.min(.94,material.roughness+.08);material.envMapIntensity=1.08;}}});
  return group;
}

/** Procedural Krothar-style biomechanical beast: plated torso, horns, dorsal spikes and a segmented tail. */
export function buildMonsterCharacter(T:Object){
  const THREE:any=T,group=new THREE.Group();const plate=color(THREE,0x3e4b49,.58,.12),dark=color(THREE,0x1d2527,.86),flesh=color(THREE,0x5b6452,.72),horn=color(THREE,0xb7a47b,.7),glow=color(THREE,0xff6c35,.3);
  const add=(geometry:any,material:any,x:number,y:number,z:number,sx=1,sy=1,sz=1)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;};
  add(new THREE.SphereGeometry(1,20,14),plate,0,2.05,0,1.12,1.35,.68);add(new THREE.SphereGeometry(.62,18,12),flesh,0,1.25,0,.95,.75,.58);add(new THREE.SphereGeometry(.52,18,12),plate,0,3.15,.02,.9,.82,.7);
  add(new THREE.SphereGeometry(.16,10,8),glow,0,2.18,.62,.55,.8,.22);
  for(const side of [-1,1]){add(new THREE.CapsuleGeometry(.16,.9,6,10),plate,side*.78,2.05,0,.85,1,1);add(new THREE.CapsuleGeometry(.14,.72,6,10),flesh,side*1.03,1.28,0,.9,1,1);add(new THREE.ConeGeometry(.16,.4,8),dark,side*1.08,.84,.02,1,1,1);}
  for(const side of [-1,1]){add(new THREE.CapsuleGeometry(.24,1.05,6,10),plate,side*.4,.55,0,.95,1,1);add(new THREE.CapsuleGeometry(.18,.78,6,10),flesh,side*.48,-.12,.02,1,1,1);add(new THREE.ConeGeometry(.14,.32,8),horn,side*.5,-.56,.04,1,1,1);}
  // Crown horns and jaw.
  for(const side of [-1,1]){const h=add(new THREE.ConeGeometry(.16,.82,8),horn,side*.3,3.78,.02,1,1,1);h.rotation.z=side*.42;}
  add(new THREE.ConeGeometry(.3,.22,8),dark,0,2.91,.46,1,1,.55);add(new THREE.ConeGeometry(.08,.24,6),horn,-.18,2.98,.58);add(new THREE.ConeGeometry(.08,.24,6),horn,.18,2.98,.58);
  for(let i=0;i<7;i++){const spike=add(new THREE.ConeGeometry(.15,.45,6),plate,0,2.55-i*.28,-.52-i*.02,1,1,1);spike.rotation.x=-Math.PI/2;}
  for(let i=0;i<9;i++){const angle=i*.25;const segment=add(new THREE.SphereGeometry(.27-i*.018,12,8),plate,Math.sin(angle)*.25,1.05-i*.04,-.72-i*.28);segment.scale.z=1.45;}
  group.scale.setScalar(1.05);group.userData={isMonster:true};return group;
}
