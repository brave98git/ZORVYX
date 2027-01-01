import {plans,tile,names,dirs,stairs,lower,opening,doors,lifts,bend,size as S,type Pos} from '../../../packages/game/src/manor.ts'

type Box={x:number,z:number,w:number,d:number,h:number,base:number,color:string,door?:number}
type Label={x:number,z:number,text:string,color:string,rank:number}
const half=S/2
export function floorModel(f:number){
 const slabs:Box[]=[],blocks:Box[]=[],labels:Label[]=[]
 const rooms=new Map<string,{x:number,z:number}[]>()
 const box=(x:number,z:number,w:number,d:number,h:number,color:string,base=0)=>({x,z,w,d,h,color,base})
 plans[f].forEach((row,j)=>[...row].forEach((c,i)=>{
   if(c==='.')return
   const x=S*i+half,z=S*j+half,out='CVE'.includes(c)
   const color=c==='J'?'#96599f':out?'#357862':c==='G'?'#38756c':stairs(c)?'#76502b':({A:'#436782',H:'#745450',L:'#48655c',F:'#486578',X:'#826247',D:'#764754',M:'#685977'} as Record<string,string>)[c]??'#485873'
   slabs.push(box(x,z,S,S,.82,color,-.82))
   if(stairs(c)){
     for(let n=0;n<24;n++){
       const u=(n+.5)/24
       blocks.push(box(x+(c==='^'?bend(x,u):0),z+half-u*S,4,S/24,2.5*(n+1)/24,n%2?'#ffc665':'#cb9044'))
     }
     labels.push({x,z,text:f===lower(c)?'↑ Up':'↓ Down',color:'#ffe3a2',rank:2})
   }else{
     if(!rooms.has(c))rooms.set(c,[])
     rooms.get(c)!.push({x,z})
   }
   for(const [dx,dz] of dirs){
     const next=tile(f,i+dx,j+dz)
     if(next!=='.'&&(dx<0||dz<0))continue
     const gap=opening(f,i,j,dx,dz)
     if(gap===S)continue
     const rail=out&&next==='.',h=rail?.85:2.25
     const len=gap?(S-gap)/2:S
     for(const sign of gap?[-1,1]:[0]){
       const offset=sign*(S+gap)/4
       const bx=x+dx*half+dz*offset,bz=z+dz*half+dx*offset
       blocks.push(box(bx,bz,dx?.38:len,dz?.38:len,h,rail?'#9cceb4':'#c9beaa'))
       if(gap)blocks.push(box(x+dx*half+dz*sign*(gap+.48)/2,z+dz*half+dx*sign*(gap+.48)/2,.48,.48,h+.23,'#ffe2aa'))
     }
   }
 }))
 for(const [c,cells] of rooms){
   const cx=cells.reduce((s,p)=>s+p.x,0)/cells.length,cz=cells.reduce((s,p)=>s+p.z,0)/cells.length
   const score=(p:{x:number,z:number})=>Math.hypot(p.x-cx,p.z-cz)
   const p=cells.sort((a,b)=>score(a)-score(b))[0]
   labels.push({...p,text:names[c],color:c==='J'?'#f6caff':'#fff9eb',rank:c==='J'?3:1})
 }
 for(const {x,z} of lifts){
   blocks.push(box(x,z,2.45,2.45,1.45,'#38bdf8'))
   labels.push({x,z,text:'↕',color:'#76e1ff',rank:5})
 }
 doors.forEach(({x,z,floor},i)=>{
   if(floor!==f)return
   const vertical=x%S===0,width=i<3?1.8:3
   blocks.push({...box(x,z,vertical?.46:width,vertical?width:.46,2.55,'#ff742b'),door:i})
 })
 return {slabs,blocks,labels:labels.sort((a,b)=>b.rank-a.rank)}
}

export type Camera={angle:number,pitch:number,zoom:number,x:number,y:number}
export function home(stacked:boolean):Camera{return {angle:-.32,pitch:stacked?.48:.94,zoom:1,x:0,y:0}}
export function mount(host:HTMLElement,floor:number,levels:string[],cam:Camera){
 const all=floor===-1
 const models=(all?[0,1,2]:[floor]).map(f=>({f,...floorModel(f)}))
 const canvas=document.createElement('canvas')
 canvas.tabIndex=0
 canvas.setAttribute('aria-label','3D manor. Drag to rotate, scroll or pinch to zoom, Shift-drag or use two fingers to pan. Arrow keys rotate.')
 const ctx=canvas.getContext('2d')!
 const tools=document.createElement('div')
 tools.className='model-tools'
 tools.innerHTML='<button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button aria-label="Reset map view">⟲</button>'
 host.replaceChildren(canvas,tools)
 let frame=0,closed=false,player:Pos|undefined,broken:number[]=[],w=0,h=0
 const pointers=new Map<number,{x:number,y:number}>()
 function schedule(){if(!closed&&!frame)frame=requestAnimationFrame(draw)}
 function draw(){
   frame=0
   if(closed||!w||!h)return
   const ratio=Math.min(devicePixelRatio||1,1.6)
   const cw=Math.round(w*ratio),ch=Math.round(h*ratio)
   if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
   ctx.setTransform(ratio,0,0,ratio,0,0)
   ctx.clearRect(0,0,w,h)
   const ca=Math.cos(cam.angle),sa=Math.sin(cam.angle),sp=Math.sin(cam.pitch),cp=Math.cos(cam.pitch)
   const spanX=63*Math.abs(ca)+42*Math.abs(sa),spanZ=42*Math.abs(ca)+63*Math.abs(sa)
   const gap=spanZ*sp+7
   const scale=Math.min((w-36)/spanX,(h-30)/(spanZ*sp+4+(all?2*gap:0)))*cam.zoom
   const depth=(b:Box)=>sa*b.x+ca*b.z
   const order=(a:Box,b:Box)=>depth(a)-depth(b)
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
   for(const {f,slabs,blocks,labels} of models){
     const cy=h/2+cam.y+scale*((all?1-f:0)*gap+cp)
     const project=(x:number,z:number,y:number)=>[w/2+cam.x+scale*((x-31.5)*ca-(z-21)*sa),cy+scale*(((x-31.5)*sa+(z-21)*ca)*sp-y*cp)]
     function face(points:number[][],color:string,shade=0){
       ctx.beginPath()
       for(const [x,y] of points)ctx.lineTo(x,y)
       ctx.closePath();ctx.fillStyle=color;ctx.fill()
       if(shade){ctx.fillStyle='rgba(6,12,24,'+shade+')';ctx.fill()}
       ctx.strokeStyle='rgba(7,15,24,.27)';ctx.lineWidth=.55;ctx.stroke()
     }
     function block(b:Box){
       if(b.door!==undefined&&broken.includes(b.door))return
       const {x,z,w:width,d,base,h:height,color}=b
       const a=x-width/2,r=x+width/2,t=z-d/2,l=z+d/2,y=base+height
       const corners=[[a,t],[r,t],[r,l],[a,l]]
       const top=corners.map(([x,z])=>project(x,z,y))
       for(const i of [ca>0?2:0,sa>0?1:3]){
         const j=(i+1)%4
         face([top[i],top[j],project(corners[j][0],corners[j][1],base),project(corners[i][0],corners[i][1],base)],color,i%2?.45:.28)
       }
       face(top,color)
     }
     slabs.sort(order).forEach(block);blocks.sort(order).forEach(block)
     const used:number[][]=[]
     if(player?.floor===f){
       const [x,y]=project(player.x,player.z,0)
       ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fillStyle='white';ctx.fill()
       ctx.lineWidth=3;ctx.strokeStyle='#ff681e';ctx.stroke()
       used.push([x,y,10,10])
     }
     for(const b of blocks){
       if(b.door===undefined||broken.includes(b.door))continue
       const [x,y]=project(b.x,b.z,1.4)
       ctx.fillStyle='#ff742b';ctx.fillRect(x-3,y-3,6,6)
       used.push([x,y,4,4])
     }
     const font=Math.min(13,Math.max(10,scale*1.24))
     ctx.font='600 '+font+'px Arial'
     for(const label of labels){
       const [anchorX,anchorY]=project(label.x,label.z,label.rank===5?1.5:.65)
       const lines=label.text.length>8?label.text.split(/ (?=[^ ]+$)/):[label.text]
       const rx=Math.max(...lines.map(s=>ctx.measureText(s).width))/2+4,ry=lines.length*(font+1)/2+2
       if(all&&scale<5&&label.rank<5)continue
       const offsets=[[0,0],[0,-ry-11],[0,ry+11],[rx+10,0],[-rx-10,0],[rx,-ry-8],[-rx,-ry-8],[rx,ry+8],[-rx,ry+8]]
       const chosen=offsets.find(([dx,dy],i)=>{
         if(i&&(label.rank===5||scale<4))return false
         const x=anchorX+dx,y=anchorY+dy
         return x>=rx&&x<w-rx&&y>=ry&&y<h-ry&&!used.some(([u,v,a,b])=>Math.abs(x-u)<rx+a&&Math.abs(y-v)<ry+b)
       })
       if(!chosen)continue
       const x=anchorX+chosen[0],y=anchorY+chosen[1]
       if(x!==anchorX||y!==anchorY){
         ctx.strokeStyle='#fff5d9a6';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(anchorX,anchorY);ctx.lineTo(x,y);ctx.stroke()
       }
       used.push([x,y,rx,ry])
       ctx.fillStyle='rgba(9,16,26,.81)';ctx.beginPath();ctx.roundRect(x-rx,y-ry,rx*2,ry*2,4);ctx.fill()
       ctx.fillStyle=label.color
       lines.forEach((s,i)=>ctx.fillText(s,x,y+(i-(lines.length-1)/2)*(font+1)))
     }
     if(all){ctx.textAlign='left';ctx.fillStyle='#ffd7a6';ctx.font='bold 11px Arial';ctx.fillText(levels[f].toUpperCase(),12,cy-spanZ*sp*scale/2);ctx.textAlign='center'}
   }
 }
 function zoom(factor:number,x=0,y=0){
   const prev=cam.zoom
   cam.zoom=Math.max(.65,Math.min(5,prev*factor))
   cam.x=x+(cam.x-x)*cam.zoom/prev;cam.y=y+(cam.y-y)*cam.zoom/prev;schedule()
 }
 function rotate(dx:number,dy:number){
   cam.angle+=dx*.009;cam.pitch=Math.max(.24,Math.min(1.48,cam.pitch+dy*.008));schedule()
 }
 const buttons=tools.querySelectorAll('button')
 buttons[0].onclick=()=>zoom(1.3);buttons[1].onclick=()=>zoom(1/1.3)
 buttons[2].onclick=()=>{Object.assign(cam,home(all));schedule()}
 canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),e.offsetX-w/2,e.offsetY-h/2)}
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})}
 canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>{pointers.delete(e.pointerId)}
 canvas.onpointermove=e=>{
   const prev=pointers.get(e.pointerId)
   if(!prev)return
   const x=e.offsetX,y=e.offsetY,dx=x-prev.x,dy=y-prev.y
   const other=[...pointers.values()].find(p=>p!==prev)
   if(other){
     zoom(Math.hypot(x-other.x,y-other.y)/Math.max(1,Math.hypot(prev.x-other.x,prev.y-other.y)),(x+other.x)/2-w/2,(y+other.y)/2-h/2)
     cam.x+=dx/2;cam.y+=dy/2
   }else if(e.shiftKey||e.button===1){cam.x+=dx;cam.y+=dy;schedule()}
   else rotate(dx,dy)
   pointers.set(e.pointerId,{x,y})
 }
 canvas.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   if(e.key==='+'||e.key==='-')zoom(e.key==='+'?1.2:1/1.2)
   else rotate(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,e.key==='ArrowUp'?12:e.key==='ArrowDown'?-12:0)
 }
 const observer=new ResizeObserver(()=>{w=canvas.clientWidth;h=canvas.clientHeight;schedule()})
 observer.observe(host)
 return {
   update(p:Pos,removed:number[]){
     if(player&&p.x===player.x&&p.z===player.z&&p.floor===player.floor&&removed.length===broken.length&&removed.every((v,i)=>v===broken[i]))return
     player={x:p.x,z:p.z,floor:p.floor};broken=[...removed];schedule()
   },
   destroy(){closed=true;observer.disconnect();cancelAnimationFrame(frame);pointers.clear();canvas.remove();tools.remove()}
 }
}
