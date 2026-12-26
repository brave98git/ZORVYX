import * as THREE from 'three';
import { STATIONS, type Card, type StationId } from '../../../packages/game/src/index';
import { paintingCanvas } from './paintings';

export const FLOOR_HEIGHT=4.35;
type MansionState={roomCards:Record<StationId,Card[]>};

export function buildMansion(world:THREE.Scene){
  const levels=[new THREE.Group(),new THREE.Group()];
  for(const level of levels)world.add(level);
  const mat=(color:number,roughness=.78,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const limestone=mat(0xd3c6aa),plaster=mat(0xe4dac5),oak=mat(0x654a35),darkOak=mat(0x372b24),brass=mat(0xb6975b,.34,.65);
  const marble=mat(0xc9c2ad,.4),velvet=mat(0x765b5e,.92),leaf=mat(0x496e55),glass=new THREE.MeshStandardMaterial({color:0xabc7bd,roughness:.22,metalness:.16,transparent:true,opacity:.55});
  const boxGeo=new THREE.BoxGeometry(1,1,1);
  const box=(parent:THREE.Group,x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material)=>{
    const mesh=new THREE.Mesh(boxGeo,material);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
  };
  const cylinder=(parent:THREE.Group,x:number,y:number,z:number,rTop:number,rBottom:number,h:number,material:THREE.Material,sides=12)=>{
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(rTop,rBottom,h,sides),material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  };
  const sphere=(parent:THREE.Group,x:number,y:number,z:number,r:number,material:THREE.Material)=>{
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,12,8),material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  };
  const plaque=(parent:THREE.Group,text:string,x:number,y:number,z:number,w=3.7)=>{
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=112;const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#4a392e';ctx.fillRect(4,4,504,104);ctx.strokeStyle='#bca270';ctx.lineWidth=5;ctx.strokeRect(7,7,498,98);
    ctx.fillStyle='#f6e9cf';ctx.font='700 39px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text.toUpperCase(),256,57,474);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,.8),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));mesh.position.set(x,y,z);parent.add(mesh);
  };
  const signMap=new Map<StationId,{canvas:HTMLCanvasElement;texture:THREE.CanvasTexture;count:number}>();
  const lowerShell=new THREE.Group();world.add(lowerShell);
  box(lowerShell,0,1.85,-5,50.4,3.7,20.4,limestone);
  for(const x of [-22,-12,-2,8,18]){
    box(lowerShell,x,2.05,5.27,2.8,2.65,.12,darkOak);
    box(lowerShell,x,2.05,5.36,2.45,2.35,.08,glass);
    box(lowerShell,x,2.05,5.42,.12,2.4,.08,oak);
    box(lowerShell,x,2.05,5.42,2.5,.1,.08,oak);
  }
  for(const x of [-25.1,-15,-5,5,15,25.1])box(lowerShell,x,3.85,5.45,.24,.25,.32,brass);
  // Only the active floor is rendered. This cutaway leaves the mansion rooms visible from above.
  for(let floor=0;floor<2;floor++){
    const group=levels[floor],base=floor*FLOOR_HEIGHT;
    const wallpaper=mat(floor?0xd7d1c2:0xd7ccb9);
    box(group,0,base-.34,-5,51,.68,21,limestone);
    box(group,0,base-.006,-5,49.6,.025,20.2,marble);
    // Continuous oak strips make the indoor floor read as parquet, without coplanar surfaces.
    for(let x=-24.3;x<25;x+=1.45)box(group,x,base+.012,-9.4,.035,.018,10.6,oak);
    for(let z=-14.2;z< -4;z+=1.45)box(group,0,base+.013,z,49,.018,.035,oak);
    box(group,0,base+.019,.3,48,.025,6.2,mat(0xb8ad98));
    box(group,0,base+.034,.3,43,.022,2.7,mat(floor?0x636a69:0x7f554c));
    for(const x of [-22,-12,-2,8,18]){
      box(group,x,base+.049,.3,.07,.012,2.6,brass);
    }
    // The outer shell and hall wall give the cutaway a clear closed-building silhouette.
    box(group,0,base+1.95,-15.15,50.4,3.9,.55,limestone);
    box(group,-25.15,base+1.95,-5, .55,3.9,20.7,limestone);
    box(group,25.15,base+1.95,-5,.55,3.9,20.7,limestone);
    // The front facade is cut at waist height so the camera can see inside.
    box(group,0,base+.45,5.2,50.4,.9,.5,limestone);
    box(group,0,base+.93,5.2,50.4,.12,.6,brass);
    for(const x of [-25.1,-15,-5,5,15,25.1]){
      box(group,x,base+1.85,-9.5,.28,3.7,11.3,wallpaper);
      box(group,x,base+.24,-9.5,.38,.34,11.3,darkOak);
      box(group,x,base+3.73,-9.5,.34,.17,11.3,plaster);
    }
    for(const x of [-20,-10,0,10,20]){
      const station=STATIONS.find(item=>item.floor===floor&&item.x===x)!;
      const accent=mat(station.color,.9);
      box(group,x-3.24,base+1.9,-3.25,3.52,3.8,.3,wallpaper);
      box(group,x+3.24,base+1.9,-3.25,3.52,3.8,.3,wallpaper);
      box(group,x,base+3.47,-3.25,3.06,.67,.34,wallpaper);
      box(group,x-1.51,base+1.55,-3.03,.13,3.05,.24,oak);
      box(group,x+1.51,base+1.55,-3.03,.13,3.05,.24,oak);
      box(group,x,base+3.06,-3.02,3.12,.14,.26,darkOak);
      plaque(group,station.name,x,base+3.45,-3.01,3);
      box(group,x,base+.055,-9.7,7.5,.055,8.6,accent);
      box(group,x,base+.072,-9.7,6.9,.035,8,mat(0xc9bba6));
      box(group,x,base+.09,-9.7,6.45,.02,7.55,accent);
      // Picture hangs on the far wall, facing the room entrance.
      box(group,x,base+2.1,-14.77,3.45,2.65,.2,darkOak);
      box(group,x,base+2.1,-14.63,3.2,2.4,.1,brass);
      const picture=new THREE.Mesh(new THREE.PlaneGeometry(3.03,2.23),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(paintingCanvas(station.id)),side:THREE.DoubleSide}));
      picture.position.set(x,base+2.1,-14.56);group.add(picture);
      box(group,x,base+.41,-14.35,2.3,.78,.52,darkOak);
      box(group,x,base+.82,-14.35,2.15,.08,.6,marble);
      // A real card table sits to the right of each room's clear central path.
      box(group,x+2.65,base+.68,-9.8,1.75,.13,1.28,oak);
      for(const dx of [-.72,.72])for(const dz of [-.48,.48])box(group,x+2.65+dx,base+.35,-9.8+dz,.11,.65,.11,darkOak);
      for(let i=0;i<3;i++)box(group,x+2.34+i*.17,base+.78+i*.012,-9.85,.54,.026,.36,mat(0xe2d0aa));
      const halo=new THREE.Mesh(new THREE.RingGeometry(.82,.94,32),new THREE.MeshBasicMaterial({color:0xf4d697,side:THREE.DoubleSide,transparent:true,opacity:.88,depthWrite:false}));
      halo.rotation.x=-Math.PI/2;halo.position.set(x+2.65,base+.1,-9.8);group.add(halo);
      const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=256;
      const signTexture=new THREE.CanvasTexture(signCanvas);signTexture.colorSpace=THREE.SRGBColorSpace;
      const sign=new THREE.Sprite(new THREE.SpriteMaterial({map:signTexture,transparent:true,depthWrite:false}));sign.scale.set(3,1.5,1);sign.position.set(x+2.65,base+2.1,-9.8);group.add(sign);
      signMap.set(station.id,{canvas:signCanvas,texture:signTexture,count:-1});
      // Bay windows, shutters and warm sconces make the rooms feel inhabited.
      for(const side of [-1,1]){
        const wx=x+side*3.4;
        box(group,wx,base+2.35,-14.79,.8,1.3,.11,oak);
        box(group,wx,base+2.35,-14.69,.63,1.11,.05,glass);
        box(group,wx,base+2.35,-14.62,.045,1.11,.06,oak);
        box(group,wx,base+2.35,-14.61,.63,.045,.06,oak);
        box(group,x+side*4.1,base+2,-5.6,.12,.9,.14,brass);
        sphere(group,x+side*4.1,base+2.5,-5.6,.22,mat(0xffe0ac,.2));
      }
      furnish(group,station.id,x,base,{box,cylinder,sphere,mat,oak,darkOak,brass,velvet,leaf,marble});
    }
    for(const x of [-22,-11,11,22]){
      cylinder(group,x,base+1.9,3.7,.28,.32,3.8,marble,16);
      box(group,x,base+3.82,3.7,.82,.25,.82,brass);
      sphere(group,x,base+3.65,1.2,.2,mat(0xffd89b,.15));
    }
    for(const x of [-15,15]){
      cylinder(group,x,base+3.47,.25,.45,.12,.18,brass,16);
      cylinder(group,x,base+3.17,.25,.78,.78,.15,brass,20);
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4;
        sphere(group,x+Math.cos(angle)*.64,base+3.12,.25+Math.sin(angle)*.64,.14,mat(0xffe7bb,.25));
      }
    }
    for(const z of [-15.1,5.1])box(group,0,base+3.95,z,50.7,.22,.72,limestone);
    for(const x of [-25.1,25.1])box(group,x,base+3.95,-5,.72,.22,20.7,limestone);
    if(floor===0){
      for(let step=0;step<10;step++){
        const h=(step+1)*FLOOR_HEIGHT/10;
        box(group,0,base+h/2,.5+step*.4,3.2,h,.39,oak);
        box(group,0,base+h,.5+step*.4,3.2,.1,.42,marble);
      }
      for(const x of [-1.85,1.85]){
        box(group,x,base+1.75,2.3,.1,3.5,4.2,brass);
        for(let z=.4;z<4.5;z+=.7)cylinder(group,x,base+1.2,z,.05,.05,2.3,brass,8);
      }
    }else{
      box(group,0,base+.08,2.1,4.1,.16,4.8,darkOak);
      for(const x of [-2.2,2.2])box(group,x,base+.65,2.1,.12,1.3,4.7,brass);
    }
    plaque(group,floor===0?'Ground Floor · Grand Hall':'First Floor · Gallery',0,base+2.85,4.91,8);
  }
  // Dark grounds and a stone plinth frame the complete mansion in the overview.
  const grounds=mat(0x384637);
  const exterior=new THREE.Group();world.add(exterior);
  box(exterior,0,-.82,-5,68,.9,34,grounds);
  box(exterior,0,-.34,-5,52,.2,22,limestone);
  const updateSigns=(state:MansionState)=>{
    for(const station of STATIONS){
      const entry=signMap.get(station.id)!,count=state.roomCards[station.id]?.length??0;
      if(entry.count===count)continue;entry.count=count;
      const ctx=entry.canvas.getContext('2d')!;ctx.clearRect(0,0,512,256);
      ctx.fillStyle='#2f3d39';ctx.fillRect(18,24,476,208);
      ctx.strokeStyle=count?'#d8b878':'#818884';ctx.lineWidth=11;ctx.strokeRect(18,24,476,208);
      ctx.fillStyle='#fff3d9';ctx.textAlign='center';ctx.font='700 43px Georgia';ctx.fillText(count?'CARDS HERE':'NO CARDS',256,112);
      ctx.font='700 48px Georgia';ctx.fillText(count?`${count}  •  PRESS E`:'TRY ANOTHER ROOM',256,184);
      entry.texture.needsUpdate=true;
    }
  };
  return {
    setFloor(floor:number,overview=false){levels[0].visible=floor===0;levels[1].visible=floor===1;lowerShell.visible=floor===1&&overview;},
    updateSigns,
    dispose(){signMap.forEach(entry=>entry.texture.dispose());}
  };
}

type DecorTools={
  box:(p:THREE.Group,x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material)=>THREE.Mesh;
  cylinder:(p:THREE.Group,x:number,y:number,z:number,rt:number,rb:number,h:number,m:THREE.Material,s?:number)=>THREE.Mesh;
  sphere:(p:THREE.Group,x:number,y:number,z:number,r:number,m:THREE.Material)=>THREE.Mesh;
  mat:(color:number,roughness?:number,metalness?:number)=>THREE.MeshStandardMaterial;
  oak:THREE.Material;darkOak:THREE.Material;brass:THREE.Material;velvet:THREE.Material;leaf:THREE.Material;marble:THREE.Material;
};
function furnish(p:THREE.Group,id:StationId,x:number,y:number,t:DecorTools){
  const {box,cylinder,sphere,mat,oak,darkOak,brass,velvet,leaf,marble}=t;
  const planter=(px:number,pz:number)=>{cylinder(p,px,y+.35,pz,.32,.23,.7,marble);cylinder(p,px,y+.83,pz,.09,.09,.4,darkOak);sphere(p,px,y+1.25,pz,.54,leaf);};
  const bench=(px:number,pz:number,m:THREE.Material)=>{box(p,px,y+.58,pz,1.7,.28,.68,m);box(p,px,y+1.04,pz+.31,1.7,.72,.16,m);for(const dx of [-.68,.68])box(p,px+dx,y+.27,pz,.12,.54,.54,darkOak);};
  if(id==='arcade'){
    for(const dx of [-3.1,3.1]){cylinder(p,x+dx,y+.55,-12.3,.4,.48,1.1,marble);sphere(p,x+dx,y+1.28,-12.3,.35,brass);}
    bench(x-2.4,-6.6,velvet);
  }else if(id==='market'){
    box(p,x-1.7,y+.8,-10,1.35,.14,4,oak);for(const dz of [-1.6,1.6])cylinder(p,x-1.7,y+.42,-10+dz,.1,.1,.75,darkOak);
    for(const dz of [-1.2,0,1.2]){box(p,x-2.75,y+.48,-10+dz,.68,.18,.62,velvet);box(p,x-3.05,y+.92,-10+dz,.14,.9,.62,darkOak);}
    cylinder(p,x-1.7,y+.94,-10,.24,.24,.06,brass);
  }else if(id==='garden'){
    planter(x-3,-12.2);planter(x+3,-12.2);planter(x-3,-6.2);
    box(p,x-2.4,y+.68,-9.1,1.3,.15,1.3,marble);cylinder(p,x-2.4,y+.34,-9.1,.12,.19,.65,brass);
  }else if(id==='studio'){
    bench(x-2.35,-11.4,velvet);bench(x-2.35,-7.2,velvet);
    box(p,x-2.4,y+.46,-9.3,1.15,.24,1.2,marble);sphere(p,x-2.4,y+.7,-9.3,.23,brass);
  }else if(id==='hotel'){
    bench(x-2.4,-10.9,mat(0x687d8b));
    box(p,x-2.5,y+.64,-7.8,1.35,.1,.8,oak);cylinder(p,x-2.5,y+.95,-7.8,.28,.28,.5,brass);
    planter(x-3.1,-12.7);
  }else if(id==='tram'){
    for(const zz of [-12.6,-10.2,-7.8]){
      box(p,x-3.4,y+1.4,zz,.45,2.75,1.8,darkOak);
      for(let j=0;j<3;j++){box(p,x-3.12,y+.48+j*.8,zz,.17,.08,1.7,oak);for(let k=0;k<5;k++)box(p,x-3.1,y+.7+j*.8,zz-.65+k*.32,.2,.4,.18,mat([0x7b5141,0x68766c,0x968056][(j+k)%3]));}
    }
    bench(x-2,-6.3,velvet);
  }else if(id==='homes'){
    box(p,x-2.15,y+.45,-10.7,2.4,.46,3.35,oak);box(p,x-2.15,y+.72,-10.7,2.3,.2,3.1,mat(0xe5d8c5));
    box(p,x-2.15,y+.89,-9.55,2.2,.12,.7,mat(0xa5a0a1));
    box(p,x-2.15,y+1.12,-12.35,2.5,1.2,.2,velvet);
    box(p,x-3.55,y+.72,-7.1,.75,1.4,.7,oak);
  }else if(id==='radio'){
    box(p,x-2.2,y+.65,-10.2,1.8,.16,2.1,darkOak);
    box(p,x-2.2,y+.88,-9.27,1.8,.3,.16,darkOak);
    for(let i=0;i<8;i++)box(p,x-2.87+i*.19,y+.76,-9.2,.12,.035,.32,mat(0xe9e0cc));
    bench(x-2.1,-7.4,velvet);
  }else if(id==='gate'){
    box(p,x-2.15,y+.7,-9.4,2.3,.16,1.3,oak);
    box(p,x-2.15,y+.81,-9.4,1.9,.04,1.05,mat(0xb9af92));
    for(let i=0;i<4;i++)box(p,x-3.4,y+.6,-11.3+i*.7,.65,1.2,.35,darkOak);
  }else{
    cylinder(p,x-2.7,y+.92,-9.8,.28,.36,1.85,brass);cylinder(p,x-2.7,y+1.95,-9.8,.55,.55,.16,darkOak);
    planter(x-3.1,-12.5);bench(x-2.4,-6.4,mat(0x627f8a));
  }
}
