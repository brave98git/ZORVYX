import * as THREE from 'three';
import { build as buildOutfit } from './wardrobe.js';

type OutfitSpec={name:string;shirt:string;pants:string;shoes:string;sleeve?:string;shorts?:boolean;pattern?:string;accent?:string;buttons?:boolean;collar?:boolean;belt?:boolean};
const color=(THREE:any,value:number|string,roughness=.7,metalness=0)=>new THREE.MeshStandardMaterial({color:new THREE.Color(value),roughness,metalness});

/** Adds authored hair strands, skin variation and a small accessory to the existing wardrobe body. */
export function buildHeroCharacter(T:Object,outfit:OutfitSpec,variant:number){
  const THREE:any=T;const group=buildOutfit(THREE,outfit as {name:string});const hairColors=[0x2a1c18,0x1b2931,0xb8c3d0,0x17191d,0xd9b26c,0x754333,0x8f6aa9,0x17151b];
  const hair=color(THREE,hairColors[variant%hairColors.length],.78);const accent=color(THREE,[0xb86445,0x6f9ca2,0xc6a45b,0x71926b][variant%4],.62,.05);
  const strandGeo=new THREE.CapsuleGeometry(.017,.061,3,6);
  for(let i=0;i<12;i++){const strand=new THREE.Mesh(strandGeo,hair);const a=(i/12)*Math.PI*2;strand.position.set(Math.cos(a)*.055,1.784+Math.sin(i*2.2)*.018,.015+Math.sin(a)*.045);strand.rotation.z=(i%2?-.25:.25);group.add(strand);}
  // Fine facial pores/freckles are tiny warm points rather than a flat texture.
  const pore=color(THREE,0x8d503c,.9);for(let i=0;i<7;i++){const mark=new THREE.Mesh(new THREE.SphereGeometry(.004,5,4),pore);mark.position.set(-.045+i*.015,1.635+(i%3)*.012,.101);group.add(mark);}
  if(variant%4===0){const plume=new THREE.Mesh(new THREE.ConeGeometry(.021,.07,7),accent);plume.position.set(.02,1.848,.01);plume.rotation.z=-.25;group.add(plume);}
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
  glow.emissive.setHex(0xff3902);glow.emissiveIntensity=2.8
  plate.color.setHex(0x323545);plate.metalness=.48;plate.roughness=.34
  const scale=new THREE.DodecahedronGeometry(1,0)
  const tusk=new THREE.ConeGeometry(1,1,9)
  add(scale,dark,0,3.09,.35,.4,.17,.34)
  add(scale,plate,0,3.24,.39,.35,.16,.31)
  add(scale,plate,0,2.94,.36,.32,.12,.3)
  add(scale,glow,0,2.28,.68,.064,.53,.06)
  for(const s of [-1,1]){
    for(let k=0;k<12;k++){
      const a=k*.188
      add(new THREE.CylinderGeometry(.163-.012*k,.177-.012*k,.145,9),horn,s*(.295+.49*Math.sin(a)),3.38+.36*(1-Math.cos(a)),-.16*a).rotation.z=s*(a-1.57)
    }
    add(scale,glow,s*.205,3.32,.424,.095,.029,.055).rotation.z=s*.35
    add(scale,plate,s*.24,3.42,.34,.315,.085,.177).rotation.z=s*.42
    for(let k=0;k<5;k++)add(tusk,horn,s*(.04+.057*k),3.09,.637-.027*k,.033,k===3?.18:.106,.03).rotation.z=Math.PI
    add(scale,plate,s*.89,2.67,0,.56,.49,.62)
    for(let k=0;k<4;k++)add(tusk,plate,s*(.63+.21*k),3.04-.062*k,-.04,.16,.73,.19).rotation.z=-s*(.29+.21*k)
    add(scale,plate,s*1.139,1.58,0,.33,.69,.39).rotation.z=s*.12
    add(scale,plate,s*1.19,1,.04,.27,.34,.24)
    for(let k=0;k<4;k++)add(tusk,horn,s*(1+.118*k),.71,.12,.069,.46,.09).rotation.z=Math.PI+s*.17
    for(let k=0;k<5;k++){
      const w=.55-.068*k
      add(scale,plate,s*w,2.53-.26*k,.51,w,.32,.24).rotation.z=s*.24
      add(scale,glow,s*w,2.38-.26*k,.586,w*.81,.04,.108).rotation.z=s*.28
    }
    add(scale,plate,s*.43,.54,.019,.4,.81,.445)
    add(scale,plate,s*.46,-.14,0,.29,.54,.31)
    add(scale,dark,s*.49,-.56,.105,.33,.19,.43)
    for(let k=-1;k<=1;k++)add(tusk,horn,s*.49+k*.15,-.615,.492,.081,.28,.084).rotation.x=1.74
  }
  for(let i=0;i<7;i++){const spike=add(new THREE.ConeGeometry(.15,.45,6),plate,0,2.55-i*.28,-.52-i*.02,1,1,1);spike.rotation.x=-Math.PI/2;}
  for(let i=0;i<9;i++){const angle=i*.25;const segment=add(new THREE.SphereGeometry(.27-i*.018,12,8),plate,Math.sin(angle)*.25,1.05-i*.04,-.72-i*.28);segment.scale.z=1.45;}
  group.scale.setScalar(1.05);group.userData={isMonster:true};return group;
}
