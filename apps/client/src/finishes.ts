import * as T from 'three'

// Repeatable wear, so all clients see the same marks and grain.
export function randomStream(seed=5703){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
export function canvas(w=512,h=w){
 const el=document.createElement('canvas')
 el.width=w;el.height=h
 return el.getContext('2d')!
}
export function texture(c:CanvasRenderingContext2D,colour=true){
 const t=new T.CanvasTexture(c.canvas)
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=2
 if(colour)t.colorSpace=T.SRGBColorSpace
 return t
}
type Finish='timber'|'stone'|'rug'|'fabric'|'brass'|'slate'|'wall'|'lawn'
let sharedField:Float32Array|undefined
function surface(kind:Finish){
 const c=canvas(),rand=randomStream(4813)
 c.fillStyle='#e6daca';c.fillRect(0,0,512,512)
 function line(x:number,y:number,x2:number,y2:number,width:number,ink:string){
  c.strokeStyle=ink;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke()
 }
 if(kind==='timber'){
  for(let i=0;i<8;i++){
   const x=i*64
   const y=Math.floor(rand()*486)
   c.fillStyle='rgba(71,27,4,'+rand()*.24+')';c.fillRect(x,0,64,512)
   line(x,0,x,512,2,'#38291b');line(x+2,0,x+2,512,1,'#ffeecf')
   line(x,y,x+64,y,1.6,'#584332')
   for(let k=0;k<108;k++){
    const a=x+rand()*64,b=rand()*512
    c.strokeStyle=k%3?'#32100020':'#fff7de56';c.lineWidth=.2+rand()*1.4;c.beginPath()
    c.moveTo(a,b);c.bezierCurveTo(a+4,b+32,a-5,b+57,a,b+rand()*220);c.stroke()
   }
  }
 }else if(kind==='slate'){
  c.fillStyle='#584f48';c.fillRect(0,0,512,512)
  for(let j=0;j<6;j++)for(let i=-1;i<4;i++){
   const x=i*128+j%2*64,y=j*512/6
   c.fillStyle='hsl(37 11% '+(61+rand()*25)+'%)'
   c.beginPath();c.roundRect(x+1,y+1,126,83,5);c.fill()
   line(x+5,y+2,x+120,y+2,2,'#fff2d47b')
  }
 }else if(kind==='wall'||kind==='rug'){
  const rug=kind==='rug'
  c.fillStyle=rug?'#732627':'#eee6dc';c.fillRect(0,0,512,512)
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
   c.save();c.translate(i*64,j*64)
   c.strokeStyle=rug?'#d9ae6787':'#51352d31';c.lineWidth=1.35
   for(let k=0;k<4;k++){
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(22,10,5,17,0,32);c.bezierCurveTo(-5,17,-22,10,0,0);c.stroke()
    c.rotate(Math.PI/2)
   }
   c.restore()
  }
  if(rug){
   for(const n of [4,9,14,22,36,40,46]){
    c.strokeStyle=n===22?'#332626':'#e3b066';c.lineWidth=n===22?14:2;c.strokeRect(n,n,512-2*n,512-2*n)
   }
   c.translate(256,256)
   for(let k=0;k<16;k++){
    c.rotate(Math.PI/8);c.fillStyle=k%2?'#cca773':'#422f31';c.strokeStyle='#eece8c'
    c.beginPath();c.moveTo(0,0);c.lineTo(22,82);c.lineTo(0,k%2?111:147);c.lineTo(-22,82);c.closePath();c.fill();c.stroke()
   }
   c.resetTransform()
  }
 }
 // Multiscale patina and abrasion with an independent linear roughness channel.
 const pixels=c.getImageData(0,0,512,512),rough=canvas(),r=rough.createImageData(512,512)
 if(!sharedField){
 const field=new Float32Array(512*512)
 for(let n=4;n<=256;n*=4){
  const noise=Float32Array.from({length:n*n},()=>rand()-.5)
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
   const u=x*n/512,v=y*n/512,i=u|0,j=v|0,a=u-i,b=v-j,x1=(i+1)%n,y1=(j+1)%n
   field[y*512+x]+=((noise[j*n+i]*(1-a)+noise[j*n+x1]*a)*(1-b)+(noise[y1*n+i]*(1-a)+noise[y1*n+x1]*a)*b)
  }
 }
 sharedField=field
 }
 const field=sharedField
 for(let j=0;j<field.length;j++){
  const i=j*4,n=field[j],fibre=(kind==='fabric'||kind==='rug')?(j%2?8:-8):0
  const stain=kind==='lawn'?56:kind==='brass'?31:21
  const v=n*stain+(rand()-.5)*(kind==='lawn'?98:23)+fibre
  for(let k=0;k<3;k++)pixels.data[i+k]+=v
  const d=kind==='brass'?164:kind==='timber'?175:224
  r.data[i]=r.data[i+1]=r.data[i+2]=d-v*1.7;r.data[i+3]=255
 }
 c.putImageData(pixels,0,0);rough.putImageData(r,0,0)
 return {map:texture(c),roughnessMap:texture(rough,false)}
}
export const finishes={floor:0x92613f,rug:0xfdddb5,slate:0x948b82,lawn:0x405c34}
export function materialLibrary(palette:number[]){
 const stock=new Map<string,T.MeshStandardMaterial>()
 const maps=new Map<Finish,ReturnType<typeof surface>>()
 function get(kind:Finish){
  if(!maps.has(kind))maps.set(kind,surface(kind))
  return maps.get(kind)!
 }
 return (color:number)=>{
  const key=String(color)
  if(stock.has(key))return stock.get(key)!
  const kind:Finish|undefined=color===finishes.rug?'rug':color===finishes.lawn?'lawn':color===finishes.slate?'slate':
    [0x492c21,0x875339,finishes.floor,0x483831].includes(color)?'timber':
    color===0xc49752?'brass':color===0xc4b293?'stone':palette.includes(color)?'wall':color===0x822f31?'fabric':undefined
  const maps=kind?get(kind):undefined
  const lamp=color===0xffcc80,window=color===0x6289a1
  const mat=new T.MeshStandardMaterial({color,...maps,bumpMap:maps?.map,bumpScale:kind==='slate'?.036:kind==='timber'?.018:.009,
    roughness:kind==='brass'?.55:kind==='timber'?.68:.91,metalness:kind==='brass'?.63:color===0x161d22?.43:0,
    emissive:lamp?0xffac46:window?0x3e607b:0,emissiveIntensity:lamp?3:.58})
  stock.set(key,mat)
  return mat
 }
}


// A distant estate beyond the playable walls. Keep the horizon at world height
// while the player climbs, with separate haze bands across the valley.
export function skyline(world:T.Scene){
 // A foreground tree line gives real parallax on the walkways.
 const seed=randomStream(642),branch=new T.Object3D()
 const pine=canvas(384,768)
 function twig(x:number,y:number,direction:number,len:number,depth:number){
  const dx=Math.cos(direction)*len,dy=Math.sin(direction)*len
  pine.lineWidth=depth*1.35+1
  pine.strokeStyle=depth===3?'#392e21':seed()>.63?'#3a5745':'#1e3b34'
  pine.beginPath();pine.moveTo(x,y);pine.quadraticCurveTo(x+dx*.43,y+dy*.58+len*.15,x+dx,y+dy);pine.stroke()
  if(depth===0)return
  for(let i=0;i<7;i++){
   const t=.18+i*.13
   twig(x+dx*t,y+dy*t+len*.07*Math.sin(t*Math.PI),direction+(.38+seed()*.73)*(i%2?1:-1),len*(.22+.29*seed())*(1-t*.56),depth-1)
  }
 }
 pine.fillStyle='#302d25';pine.fillRect(187,57,10,711)
 for(let i=0;i<132;i++){
  const t=i/132
  twig(192,24+t*644,(i%2?0:Math.PI)+(i%2?1:-1)*(.62*seed()-.3),(.1+t**.74)*(.52+.53*seed())*128,2)
 }
 const grove=new T.InstancedMesh(new T.PlaneGeometry(1,1),
  new T.MeshLambertMaterial({map:texture(pine),side:T.DoubleSide,alphaTest:.28}),96)
 grove.count=0
 for(let i=0;i<96;i++){
  const angle=i*Math.PI/48,h=8+seed()*13,radius=43+seed()*10
  branch.position.set(31+radius*Math.sin(angle),h/2-1,21+radius*Math.cos(angle))
  branch.scale.set(h*(.4+seed()*.3),h,1);branch.rotation.set(0,angle+Math.PI,seed()*.12-.06)
  branch.updateMatrix();grove.setMatrixAt(grove.count++,branch.matrix)
 }
 world.add(grove)
 const c=canvas(4096,1024)
 const map=texture(c)
 const sky=new T.Mesh(new T.CylinderGeometry(96,96,142,80,1,true),
  new T.MeshBasicMaterial({map,side:T.BackSide,fog:false,toneMapped:false,depthWrite:false}))
 sky.position.set(31,7,21);sky.renderOrder=-5;world.add(sky)
 return (night:boolean)=>{
  const rand=randomStream(761)
  const gradient=c.createLinearGradient(0,180,0,610)
  gradient.addColorStop(0,night?'#080e20':'#49779a')
  gradient.addColorStop(.57,night?'#182d4b':'#aac6d2')
  gradient.addColorStop(.79,night?'#526582':'#fbd4ad')
  gradient.addColorStop(1,night?'#0c151f':'#303e43')
  c.fillStyle=gradient;c.fillRect(0,0,4096,1024)
  for(let i=0;i<1800;i++){
   const x=rand()*4096,y=rand()*460
   c.fillStyle=night?'#ffffe78c':'#fff8ec23'
   c.beginPath();c.ellipse(x,y,night?rand()*1.3:rand()*87,night?.8:rand()*4,0,0,Math.PI*2);c.fill()
  }
  for(let layer=0;layer<5;layer++){
   const paint=(night?['#344960','#2a4055','#213448','#172637','#101c2a']:['#9caaae','#819898','#667e7b','#405956','#293f41'])[layer]
   for(let x=0;x<4096;x+=3){
    const a=x*Math.PI/2048
    const y=419+layer*31+Math.sin(6*a+layer)*26+Math.sin(13*a+layer)*11+Math.cos(41*a)*4+rand()*5
    c.fillStyle=paint;c.fillRect(x,y,4,1024-y)
    if(layer<2)continue
    if(layer===2&&rand()<.012){
     const h=30+rand()*48
     c.fillRect(x,y-h,24,h+14)
     c.fillRect(x-2,y-h,28,4)
     c.fillRect(x+11,y-h-54,1,24)
     c.fillRect(x+24,y-h+27,38,h)
     c.fillRect(x+53,y-h+14,8,24)
     c.beginPath();c.moveTo(x+20,y-h+27);c.lineTo(x+40,y-h+7);c.lineTo(x+63,y-h+27);c.fill()
     c.beginPath();c.moveTo(x-4,y-h);c.lineTo(x+12,y-h-41);c.lineTo(x+28,y-h);c.fill()
     for(let j=0;j<4;j++)for(let i=0;i<3;i++){
      c.fillStyle=night&&rand()>.46?'#ffc774':'#293842';c.fillRect(x+4+i*6,y-h+5+j*9,2,5)
     }
    }else{
     const h=(.34+rand())*layer*19
     for(let k=0;k<7;k++){
      const l=h*(.04+k*.018),b=y-h+h*k*.124
      c.beginPath();c.moveTo(x,b)
      for(let q=0;q<9;q++)c.lineTo(x-l*(.72+rand()*.47)*q/8,b+h*q*.034)
      for(let q=8;q>=0;q--)c.lineTo(x+l*(.72+rand()*.47)*q/8,b+h*q*.034)
      c.fill()
     }
    }
   }
  }
  map.needsUpdate=true
 }
}

export function detailPlanes(group:T.Group){
 const rand=randomStream(176)
 const plane=new T.PlaneGeometry(1,1)
 function layer(draw:(ctx:CanvasRenderingContext2D)=>void,add=false){
  const ctx=canvas(256)
  draw(ctx)
  const decals=new T.InstancedMesh(plane,new T.MeshBasicMaterial({map:texture(ctx),transparent:true,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending}),1024)
  decals.count=0;group.add(decals)
  const temp=new T.Object3D()
  return (x:number,y:number,z:number,w:number,h:number,angle=0,vertical=false)=>{
   temp.position.set(x,y,z);temp.scale.set(w,h,1)
   temp.rotation.set(vertical?0:-Math.PI/2,angle,0,'YXZ');temp.updateMatrix()
   decals.setMatrixAt(decals.count++,temp.matrix)
  }
 }
 const contact=layer(c=>{
  const v=c.createRadialGradient(128,128,0,128,128,128)
  v.addColorStop(0,'#120900d6');v.addColorStop(.47,'#10070498');v.addColorStop(1,'#10080000')
  c.fillStyle=v;c.fillRect(0,0,256,256)
 })
 const glow=layer(c=>{
  const v=c.createRadialGradient(128,128,0,128,128,128)
  v.addColorStop(0,'#ffac53b0');v.addColorStop(.22,'#ff9c4250');v.addColorStop(1,'#ff651000')
  c.fillStyle=v;c.fillRect(0,0,256,256)
 },true)
 const edge=layer(c=>{
  const v=c.createLinearGradient(0,0,0,256)
  v.addColorStop(0,'#120901c9');v.addColorStop(.23,'#20110a4a');v.addColorStop(1,'#20100800')
  c.fillStyle=v;c.fillRect(0,0,256,256)
 })
 const debris=layer(c=>{
  for(let i=0;i<64;i++){
   c.fillStyle=['#a44422bc','#8b5e2ed7','#70401ab0','#b59e4bca'][i%4]
   c.beginPath();c.ellipse(rand()*244+6,rand()*244+6,1+rand()*2,2+rand()*5,rand()*4,0,Math.PI*2);c.fill()
  }
 })
 const scuff=layer(c=>{
  for(let i=0;i<90;i++){
   const x=rand()*199,y=rand()*234
   c.strokeStyle=i%3?'#24160749':'#cfb38638';c.lineWidth=rand()*3
   c.beginPath();c.moveTo(x,y);c.lineTo(x+rand()*55,y+rand()*21);c.stroke()
  }
 })
 return {contact,glow,edge,debris,scuff}
}
