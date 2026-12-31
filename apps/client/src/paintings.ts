type StationId='arcade'|'market'|'garden'|'studio'|'hotel'|'tram'|'homes'|'radio'|'gate'|'terrace'

const canvases = new Map<StationId,HTMLCanvasElement>();
const urls = new Map<StationId,string>();
const palettes:Record<StationId,[string,string,string,string]> = {
  arcade:['#f7c178','#e47f75','#5c668e','#293e61'],
  market:['#f5d58f','#e69263','#ad5c5d','#4b6068'],
  garden:['#a4c9b8','#5b9a86','#447d76','#294954'],
  studio:['#d0abd2','#886dba','#504f8e','#2d3867'],
  hotel:['#a9d4dc','#72a9cb','#5482ac','#3a567d'],
  tram:['#f5d99a','#d8a367','#9d716b','#505c65'],
  homes:['#f2b49f','#d9857c','#b36976','#604f72'],
  radio:['#a6d4cf','#65a8a5','#4b7c91','#355670'],
  gate:['#f3c9a0','#d98e76','#9f6875','#425c74'],
  terrace:['#b7d6dc','#79b6cd','#568cad','#3e6486']
};

function polygon(ctx:CanvasRenderingContext2D,points:[number,number][],fill:string){
  ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(...points[0]);points.slice(1).forEach(point=>ctx.lineTo(...point));ctx.closePath();ctx.fill();
}
export function paintingCanvas(id:StationId):HTMLCanvasElement {
  const old=canvases.get(id);if(old)return old;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext('2d')!,[sky,haze,mid,dark]=palettes[id];
  const gradient=ctx.createLinearGradient(0,0,0,512);gradient.addColorStop(0,sky);gradient.addColorStop(.55,haze);gradient.addColorStop(1,dark);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512);
  ctx.fillStyle='#ffe6b5bb';ctx.beginPath();ctx.arc(id==='studio'?390:365,125,id==='terrace'?65:48,0,Math.PI*2);ctx.fill();
  polygon(ctx,[[0,300],[92,238],[171,290],[264,235],[372,300],[512,235],[512,512],[0,512]],mid);
  polygon(ctx,[[0,365],[92,316],[182,362],[290,301],[410,363],[512,320],[512,512],[0,512]],dark);
  const building=(x:number,y:number,w:number,h:number,fill:string)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);ctx.fillStyle='#ffe6bc91';for(let wx=x+12;wx<x+w-8;wx+=23)for(let wy=y+18;wy<y+h-7;wy+=28)ctx.fillRect(wx,wy,7,10);};
  if(['arcade','market','studio','hotel','homes'].includes(id)){
    building(20,262,100,250,dark);building(128,222,105,290,mid);building(250,277,89,235,dark);building(358,240,120,272,mid);
  }
  if(id==='market'){
    for(const [x,color] of [[42,'#f7d281'],[174,'#bf6273'],[319,'#e5a55c']] as const){ctx.fillStyle=color;ctx.fillRect(x,355,112,12);polygon(ctx,[[x,355],[x+15,312],[x+97,312],[x+112,355]],color);}
  }
  if(id==='garden'||id==='homes'){
    ctx.fillStyle='#cdbba0';ctx.fillRect(210,340,110,172);
    for(const x of [50,145,360,445]){ctx.strokeStyle='#304f51';ctx.lineWidth=15;ctx.beginPath();ctx.moveTo(x,512);ctx.lineTo(x-12,320);ctx.stroke();ctx.fillStyle='#77a78a';ctx.beginPath();ctx.arc(x-12,305,50,0,Math.PI*2);ctx.fill();}
  }
  if(id==='tram'){
    ctx.fillStyle='#e7c489';ctx.fillRect(78,294,360,145);ctx.fillStyle='#34516b';for(let x=103;x<408;x+=72)ctx.fillRect(x,312,49,57);ctx.fillStyle='#302f3a';ctx.beginPath();ctx.arc(145,444,28,0,Math.PI*2);ctx.arc(371,444,28,0,Math.PI*2);ctx.fill();
  }
  if(id==='radio'||id==='terrace'){
    ctx.strokeStyle='#e8e1c9';ctx.lineWidth=20;ctx.beginPath();ctx.moveTo(252,470);ctx.lineTo(252,190);ctx.stroke();ctx.lineWidth=6;for(const y of [230,280,330]){ctx.beginPath();ctx.moveTo(190,y);ctx.lineTo(315,y);ctx.stroke();}
    if(id==='terrace'){ctx.fillStyle='#f2e4c5';ctx.fillRect(219,248,66,170);ctx.fillRect(201,225,102,37);}
  }
  if(id==='gate'){
    ctx.strokeStyle='#e4b38c';ctx.lineWidth=25;ctx.beginPath();ctx.moveTo(40,370);ctx.quadraticCurveTo(256,190,472,370);ctx.stroke();ctx.fillStyle='#668ba1';ctx.fillRect(0,390,512,122);
  }
  if(id==='arcade'){ctx.fillStyle='#e4b789';ctx.fillRect(15,340,482,25);ctx.strokeStyle='#f4d1a2';ctx.lineWidth=7;for(let x=45;x<490;x+=90){ctx.beginPath();ctx.arc(x,339,31,Math.PI,0);ctx.stroke();}}
  if(id==='studio'){ctx.strokeStyle='#f1c3d2';ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(75,250);ctx.lineTo(235,135);ctx.lineTo(380,250);ctx.stroke();}
  if(id==='hotel'){ctx.fillStyle='#e2d2b1';for(let y=270;y<470;y+=58){ctx.fillRect(142,y,230,9);ctx.fillRect(150,y+10,10,45);ctx.fillRect(355,y+10,10,45);}}
  ctx.strokeStyle='#f4e9d2a1';ctx.lineWidth=7;ctx.strokeRect(12,12,488,488);
  canvases.set(id,canvas);return canvas;
}
export function paintingUrl(id:StationId):string{
  const old=urls.get(id);if(old)return old;
  const url=paintingCanvas(id).toDataURL('image/png');urls.set(id,url);return url;
}
