import * as THREE from 'three';
import {FACES,OUTFITS,SUIT_COLORS,type Face,type SuitColor,type publicState} from '../../../packages/game/src/index'
import {walk,room,plans,names,dirs,opening,stairs,lower,elevation,type Pos} from '../../../packages/game/src/manor'
import {buildMansion} from './mansion'
type View=ReturnType<typeof publicState>
let mapOpen=false,paused=false
import { OUTFITS as wardrobeOutfits } from './wardrobe.js';
import css from './style.css';
import { playSound, setSoundEnabled, soundEnabled } from './audio';
import { buildHeroCharacter, buildMonsterCharacter } from './character-models';

const style=document.createElement('style');style.textContent=css;document.head.append(style);
const app=document.querySelector<HTMLDivElement>('#app')!;
let view:View|null=null,scene:ReturnType<typeof makeScene>|null=null;
let code=sessionStorage.getItem('zorvyx-code')??'',token=sessionStorage.getItem('zorvyx-token')??'',playerName=sessionStorage.getItem('zorvyx-name')??'';
// Keep the chosen face/badge across rooms. The lobby only shows the badge and
// name, but the same face is sent to the server and used by every player model.
const savedFace=sessionStorage.getItem('zorvyx-face') as Face;
const savedSuitColor=sessionStorage.getItem('zorvyx-suit') as SuitColor;
const selectedFace:Face=FACES.includes(savedFace)?savedFace:'smile';
const selectedSuitColor:SuitColor=SUIT_COLORS.includes(savedSuitColor)?savedSuitColor:'sunny';
let lightMode: 'day' | 'night' = localStorage.getItem('zorvyx-light') === 'night' ? 'night' : 'day';
let busy=false,lastMove=0,moveBusy=false,moveQueued=false,reconcileOnNext=false,lastPhase='';
let confirmedPosition:{x:number;z:number;floor:number}|null=null;
let predictedPosition:{x:number;z:number;floor:number}|null=null;
const keys=new Set<string>();
const faceLabel:Record<Face,string>={smile:'Happy',wink:'Wink',silly:'Silly',cool:'Cool',surprised:'Wow'};
const suitHex:Record<SuitColor,number>={sunny:0xffc44d,pink:0xff70aa,mint:0x53e2af,blue:0x66b9ff,purple:0xb397ff};
function escape(value:unknown){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function faceBadge(face:Face){return `<span class="face-portrait face-${face}" role="img" aria-label="${faceLabel[face]} face"><i></i><i></i><b></b></span>`;}
function self(){return view?.players.find(player=>player.id===view?.selfId);}
function toast(message:string){document.querySelector('.toast')?.remove();const node=document.createElement('div');node.className='toast';node.textContent=message;document.body.append(node);setTimeout(()=>node.remove(),4000);}
function setLightMode(mode:'day'|'night'){lightMode=mode;localStorage.setItem('zorvyx-light',mode);scene?.setLighting(mode);document.querySelectorAll('[data-light]').forEach(node=>{const selected=(node as HTMLElement).dataset.light===mode;node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected));});}
function togglePause(){if(view?.phase!=='active')return;paused=!paused;keys.clear();if(paused){sendMove();mapOpen=false;}playSound('click');renderHud();}
async function api(path:string,method='GET',payload?:unknown){
  const response=await fetch(path,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:payload?JSON.stringify(payload):undefined});
  const data=await response.json();if(!response.ok)throw new Error(data.error??'Please try again');return data;
}

function acceptState(next:View){
 if(view&&next.revision<view.revision)return
 const me=next.players.find(p=>p.id===next.selfId)
 if(!me)return leave()
 offset=next.serverTime-Date.now()
 confirmedPosition=next.phase==='active'?{x:me.x,z:me.z,floor:me.floor}:null
 if(!predictedPosition||!confirmedPosition||reconcileOnNext||me.caught)predictedPosition=confirmedPosition&&{...confirmedPosition}
 reconcileOnNext=false
 const prev=view;view=next
 if(prev?.phase==='ended'&&next.phase==='ended')return
 if(scene&&next.phase==='active'){scene.update(next);if(!prev?.players.find(p=>p.id===next.selfId)?.caught&&me.caught)renderHud();return}
 if(prev?.phase==='lobby'&&next.phase==='lobby'&&prev.revision===next.revision)return
 render()
}
async function action(kind:string,extra:Record<string,unknown>={}){
  if(!view||busy)return;busy=true;
  const actionCode=code,actionToken=token;
  try{const next=await api('/api/action','POST',{code,action:{kind,...extra}});if(code===actionCode&&token===actionToken){acceptState(next);playSound("click");}}
  catch(error){if(code===actionCode&&token===actionToken)toast((error as Error).message);}
  finally{busy=false;}
}
function sendMove(){
  const me=predictedPosition;if(!me||view?.phase!=='active')return;
  if(moveBusy){moveQueued=true;return;}
  if(confirmedPosition&&confirmedPosition.floor===me.floor&&Math.hypot(me.x-confirmedPosition.x,me.z-confirmedPosition.z)<.03)return;
  const moveCode=code,moveToken=token,moveFloor=confirmedPosition?.floor,x=me.x,z=me.z;
  lastMove=performance.now();moveBusy=true;
  void api('/api/action','POST',{code,action:{kind:'move',x,z}}).then((next:View)=>{
    if(code===moveCode&&token===moveToken&&view?.phase==='active'){if(next.players.find(player=>player.id===next.selfId)?.floor!==moveFloor)playSound('stairs');acceptState(next);}
  }).catch(()=>{if(code===moveCode&&token===moveToken){reconcileOnNext=true;void poll();}}).finally(()=>{
    moveBusy=false;if(!reconcileOnNext&&moveQueued){moveQueued=false;sendMove();}
  });
}
async function enter(mode:'create'|'join'){
  playSound('click');
  const name=(document.querySelector<HTMLInputElement>('#player-name')?.value??'').trim();
  const room=(document.querySelector<HTMLInputElement>('#room-code')?.value??'').trim().toUpperCase();
  if(name.length<2){toast('Please enter at least 2 letters for your name.');return;}
  try{
    const appearance={outfit:document.querySelector<HTMLSelectElement>("#outfit")?.value,face:selectedFace,suitColor:selectedSuitColor};
    const data=await api(mode==='create'?'/api/rooms':'/api/rooms/join','POST',mode==='create'?{name,...appearance}:{name,code:room,...appearance});
    code=data.code;token=data.token;playerName=name;
    sessionStorage.setItem('zorvyx-code',code);sessionStorage.setItem('zorvyx-token',token);sessionStorage.setItem('zorvyx-name',name);sessionStorage.setItem('zorvyx-face',selectedFace);sessionStorage.setItem('zorvyx-suit',selectedSuitColor);
    acceptState(data.state);
  }catch(error){toast((error as Error).message);}
}
function leave(){code='';token='';view=null;confirmedPosition=null;predictedPosition=null;mapOpen=false;moveQueued=false;paused=false;keys.clear();scene?.destroy();scene=null;sessionStorage.removeItem('zorvyx-code');sessionStorage.removeItem('zorvyx-token');render();}
function exitGame(){
  const leavingCode=code,leavingToken=token;
  leave();
  if(leavingCode&&leavingToken)void fetch('/api/action',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${leavingToken}`},body:JSON.stringify({code:leavingCode,action:{kind:'leave'}}),keepalive:true}).catch(()=>{});
}
function copyCode(){navigator.clipboard?.writeText(code).then(()=>toast('Room code copied. Send it to your friends.')).catch(()=>toast(`Your room code is ${code}`));}
function renderHome(){
  app.innerHTML=`<div class="shell home-shell horror-home-shell">
    <header class="site-header home-nav"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><nav aria-label="Main navigation"><a href="#how-it-works">HOW IT WORKS</a><a href="#survive">SURVIVE THE NIGHT</a></nav><span class="header-status"><i></i>LIVE / MULTIPLAYER</span></header>
    <main class="horror-home">
      <section class="horror-hero">
        <div class="hero-copy horror-copy">
          <div class="eyebrow"><span class="line"></span>ASYMMETRIC HORROR / 5–12 PLAYERS</div>
          <h1>ONE OF YOU<br><em>IS CURSED.</em></h1>
          <p class="hero-lede">A beast is inside the mansion. One player is chosen in secret. The rest must move, hide, and keep each other alive for two minutes.</p>
          <div class="hero-actions"><a class="primary hero-cta" href="#play">ENTER THE MANSION <span>↗</span></a><span class="hero-note"><b>NO INSTALL</b><br>Play in your browser</span></div>
          <div class="threat-line"><span class="pulse-dot"></span><span>THE CURSE IS RANDOMISED EVERY ROUND</span><span class="line-fill"></span></div>
        </div>
        <div class="hero-visual">
          <div class="visual-bezel"><div class="visual-core"><h2>Grand Oakwood Manor</h2>${chart(0)}<div class="visual-readout">GROUND FLOOR · 3 LEVELS · 2 MINUTES</div></div></div>
          <div class="orbit orbit-a"></div><div class="orbit orbit-b"></div>
        </div>
      </section>
      <section class="bento-strip" id="how-it-works">${[['Run','You have eight seconds before the beast moves.'],['Hide','Climb the twin stairs or take the service stairs to the attic.'],['Survive','The beast catches you by getting close. One survivor at the end wins for the team.']].map(([title,copy])=>`<article class="bento-card"><h2>${title}</h2><p>${copy}</p></article>`).join('')}</section>
      <section class="play-zone" id="play"><div class="play-heading"><div class="eyebrow">MAKE A ROOM / JOIN A CREW</div><h2>READY TO RUN?</h2><p>Choose your lighting, enter a name, and bring your friends into the mansion.</p></div><section class="access-card"><div class="card-top"><span>YOUR ENTRY PASS</span><span><i class="pulse-dot"></i> GAME LIVE</span></div><h3>Start a round</h3><p>Host a room or join one with a six-character code. Computer players are available for practice.</p>
        <div class="home-preferences"><div><b>LIGHTING</b><div class="segmented"><button data-light="day" aria-pressed="${lightMode==='day'}" class="${lightMode==='day'?'selected':''}">DAY</button><button data-light="night" aria-pressed="${lightMode==='night'}" class="${lightMode==='night'?'selected':''}">NIGHT</button></div></div><div><b>SOUND</b><button id="home-sound" class="setting-toggle">${soundEnabled()?'ON':'OFF'}</button></div></div>
        <label>OUTFIT <select id="outfit">${OUTFITS.map((o,i)=>`<option value="${o}">${wardrobeOutfits[i].name}</option>`).join("")}</select></label><label>YOUR NAME<input id="player-name" maxlength="20" placeholder="Enter your name" value="${escape(playerName)}" autocomplete="nickname"></label>
        <div class="entry-actions"><button id="create" class="primary">CREATE A ROOM <span>↗</span></button><div class="divider">OR JOIN A FRIEND</div><div class="join-row"><input id="room-code" maxlength="6" placeholder="6 LETTER CODE" aria-label="Room code"><button id="join" class="secondary">JOIN <span>↗</span></button></div></div><small>5 to 12 players · First person view · Free to play</small>
      </section></section>
    </main><footer class="site-footer"><span>PROJECT ZORVYX / NIGHT SHIFT</span><span id="survive">EXPLORE · HIDE · ESCAPE</span></footer>
  </div>`;
  document.querySelector('#create')?.addEventListener('click',()=>enter('create'));
  document.querySelector('#join')?.addEventListener('click',()=>enter('join'));
  document.querySelectorAll<HTMLButtonElement>('.home-preferences [data-light]').forEach(button=>button.addEventListener('click',()=>{setLightMode(button.dataset.light as 'day'|'night');playSound('click');}));
  document.querySelector('#home-sound')?.addEventListener('click',()=>{setSoundEnabled(!soundEnabled());const button=document.querySelector('#home-sound');if(button)button.textContent=soundEnabled()?'ON':'OFF';});
}
function renderLobby(){
  const state=view!;
  app.innerHTML=`<div class="shell lobby-shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i>ROOM LOBBY</span><button id="leave" class="text-button">LEAVE ROOM</button></header><main class="lobby"><div class="lobby-head"><div class="lobby-intro"><div class="eyebrow"><span class="line"></span>THE MANSION / PRIVATE ROOM</div><h1>BRING YOUR<br><em>CREW IN.</em></h1><p>Share this room code, then start the hunt together. One player becomes the beast.</p><div class="lobby-stat-row"><span><b>120</b> seconds</span><span><b>3</b> floors</span><span><b>1</b> beast</span></div></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>TAP TO COPY</small><i>⧉</i></button></div><div class="lobby-grid"><section class="panel player-panel"><div class="panel-heading"><div><span class="panel-kicker">READY CHECK</span><h2>PLAYERS IN THIS ROOM</h2></div><strong>${state.players.length} <small>/ 12</small></strong></div><div class="roster">${state.players.map(player=>`<div class="roster-row"><span class="avatar" style="--avatar-color:#${suitHex[player.suitColor].toString(16).padStart(6,'0')}">${faceBadge(player.face)}</span><b class="roster-name">${escape(player.name)}</b><small>${player.bot?'COMPUTER':player.id===state.host?'HOST':'PLAYER'}</small><i></i></div>`).join('')}</div><div class="panel-bottom"><p><span class="status-dot"></span>${state.players.length<5?'Need 5 players to start':'Everyone is ready'}</p>${state.isHost?'<button id="add-bot" class="secondary">ADD COMPUTER</button><button id="start" class="primary">START HUNT</button>':'<span>Waiting for the host…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><div><span class="panel-kicker">YOUR MISSION</span><h2>HOW TO WIN</h2></div><strong>3 <small>FLOORS</small></strong></div><h3>Grand Oakwood Manor</h3>${chart(0)}<p>Run for two minutes. The beast wins by catching everyone. Press V to see the stairs.</p></section></div></main></div>`;
  document.querySelector('#leave')?.addEventListener('click',exitGame);document.querySelector('#copy')?.addEventListener('click',copyCode);
  document.querySelector('#add-bot')?.addEventListener('click',()=>action('add-bot'));document.querySelector('#start')?.addEventListener('click',()=>action('start'));
}
function renderEnded(){
  app.innerHTML=`<div class="result-screen"><div class="result-inner"><div class="eyebrow">ROUND OVER</div><div class="result-symbol">✦</div><h1>${escape(view?.winner)}</h1><p>Won the hunt at Grand Oakwood Manor.</p><button id="leave" class="primary">BACK TO HOME</button></div></div>`;
  document.querySelector('#leave')?.addEventListener('click',exitGame);
}
function chart(f:number){
 const labels=new Set<string>()
 const squares=plans[f].map((row,j)=>[...row].map((c,i)=>{
 if(c==='.')return ''
 const label=!labels.has(c)||stairs(c);labels.add(c)
 const lines=dirs.map(([dx,dz])=>{
 const w=opening(f,i,j,dx,dz)
 if(w===7)return ''
 const x=35+35*dx,y=35+35*dz,d=35-5*w
 return [-1,1].map(s=>`<path stroke="#bda887" stroke-width="2" d="M${x+s*35*dz} ${y+s*35*dx}l${-s*d*dz} ${-s*d*dx}"/>`).join('')
 }).join('')
 return `<g transform="translate(${70*i} ${70*j})"><rect width="70" height="70" fill="${stairs(c)?'#98603a':'CEVG'.includes(c)?'#24463c':c==='J'?'#604663':'#233540'}"/>${lines}${label?`<text fill="#fff5db" font-size="13" text-anchor="middle" x="35" y="31">${(stairs(c)?(f===lower(c)?'Up':'Down'):names[c]).split(' ').map(t=>`<tspan x="35" dy="14" textLength="${Math.min(64,8*t.length)}" lengthAdjust="spacingAndGlyphs">${t}</tspan>`).join('')}</text>`:''}</g>`
 }).join('')).join('')
 return `<svg viewBox="-2 -2 634 424" aria-label="Oakwood floor plan">${squares}<circle id="locator" r="9" fill="#ffbe71" stroke="white" stroke-width="3"/></svg>`
}
const levels=['Ground floor','Upper floor','Attic']
let mapped=0,offset=0
function elapsed(){return Date.now()+offset-(view?.startedAt??0)}
function renderHud(){
 const hud=document.querySelector<HTMLElement>('#hud')!
 const me=self()!
 hud.innerHTML=`<div class="oakbar"><strong>${me.caught?'Caught · watching':me.cursed?'You are the beast':'Survivor'}</strong><span id="place"></span><b id="clock"></b><button id="map">Map [V]</button><button id="menu">Menu [Esc]</button></div>
 <div class="oakfoot"><span id="goal"></span><span>WASD · Drag to look · Walk onto stairs</span></div>
 <div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div>
 ${paused||mapOpen?`<div class="game-modal"><div class="modal-card pause-card"><button id="back" class="secondary">Resume</button>
 ${mapOpen?`<h2>Oakwood Manor</h2>${levels.map((l,i)=>`<button class="setting-toggle" data-level="${i}">${l}</button>`).join('')}<div id="plan"></div><p>Gold dot = you. Walk north to climb and south to go down.</p>`:`<h2>Menu</h2><p>Room ${escape(code)} · The round keeps running.</p><p>Move with WASD. Drag to look. The beast catches players by getting close. Stay safe until time runs out.</p><div class="pause-links"><button id="sound">Sound ${soundEnabled()?'on':'off'}</button><button id="light">${lightMode} lighting</button><button id="photo">Save photo</button><button id="fov">FOV ${scene?.fov()}°</button></div>`}
 <button id="quit" class="pause-leave">Leave game</button></div></div>`:''}`
 const bind=(id:string,fn:()=>void)=>hud.querySelector('#'+id)?.addEventListener('click',fn)
 bind('menu',togglePause);bind('map',toggleMap);bind('back',()=>{paused=mapOpen=false;renderHud()});bind('quit',exitGame)
 bind('photo',savePhoto);bind('sound',()=>{setSoundEnabled(!soundEnabled());renderHud()})
 bind('light',()=>{setLightMode(lightMode==='day'?'night':'day');renderHud()})
 bind('fov',()=>{scene?.cycleFov();renderHud()})
 const draw=()=>{hud.querySelector('#plan')!.innerHTML='<p>'+levels[mapped]+'</p>'+chart(mapped)}
 if(mapOpen)draw()
 hud.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b=>b.onclick=()=>{mapped=Number(b.dataset.level);draw()})
 hud.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>{b.onpointerdown=()=>keys.add(b.dataset.key!);b.onpointerup=b.onpointerleave=b.onpointercancel=()=>keys.delete(b.dataset.key!)})
}
function toggleMap(){mapped=predictedPosition?.floor??0;mapOpen=!mapOpen;paused=false;keys.clear();renderHud()}
function updateHud(p:Pos){
 const me=self()!,t=elapsed(),left=Math.max(0,Math.ceil(120-t/1000))
 const write=(id:string,value:string)=>{const e=document.getElementById(id);if(e&&e.textContent!==value)e.textContent=value}
 write('place',names[room(p)]+' · '+levels[p.floor])
 write('clock',Math.floor(left/60)+':'+String(left%60).padStart(2,'0'))
 write('goal',me.caught?'You were caught':t<8000?'Beast released in '+Math.ceil(8-t/1000)+'s':(me.cursed?'Catch the survivors':'Avoid the beast')+' · '+view!.players.filter(q=>!q.cursed&&!q.caught).length+' left')
 const dot=document.querySelector('#locator')
 if(dot){dot.setAttribute('visibility',mapped===p.floor?'visible':'hidden');dot.setAttribute('cx',String(p.x*10));dot.setAttribute('cy',String(p.z*10))}
}
function renderGame(){
  if(!scene){app.innerHTML='<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="aim-dot" aria-hidden="true"></div><div class="game-hud" id="hud"></div></div>';scene=makeScene(document.querySelector<HTMLElement>('#scene')!);}
  scene.update(view!);renderHud();
}
function render(){
  const phase=view?.phase??'home';
  if(phase!==lastPhase){window.scrollTo(0,0);keys.clear();if(scene){scene.destroy();scene=null;mapOpen=false;paused=false;}}
  lastPhase=phase;
  if(phase==='home')renderHome();else if(phase==='lobby')renderLobby();else if(phase==='ended')renderEnded();else renderGame();
}
async function savePhoto(){
  const image=await scene?.capture();if(!image){toast('Could not take the photo.');return;}
  if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Game photo saved.':'Could not save the photo.');return;}
  const url=URL.createObjectURL(image),link=document.createElement('a');link.href=url;link.download='zorvyx-mansion.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function makeScene(container:HTMLElement){
  const world=new THREE.Scene();world.background=new THREE.Color(0x81949a);world.fog=new THREE.FogExp2(0x81949a,.003);
  const camera=new THREE.PerspectiveCamera(75,1,.1,200);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;renderer.shadowMap.enabled=false;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.style.touchAction='none';renderer.domElement.style.cursor='grab';container.append(renderer.domElement);
  let yaw=0,pitch=0,dragging=false,pointerX=0,pointerY=0,stepDistance=0;
  const down=(event:PointerEvent)=>{if(event.button!==0&&event.pointerType==='mouse')return;dragging=true;pointerX=event.clientX;pointerY=event.clientY;renderer.domElement.setPointerCapture(event.pointerId);renderer.domElement.style.cursor='grabbing';};
  const move=(event:PointerEvent)=>{if(!dragging)return;yaw-=(event.clientX-pointerX)*.0045;pitch=THREE.MathUtils.clamp(pitch-(event.clientY-pointerY)*.003,-1.1,1.1);pointerX=event.clientX;pointerY=event.clientY;};
  const up=(event:PointerEvent)=>{dragging=false;if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);renderer.domElement.style.cursor='grab';};
  renderer.domElement.addEventListener('pointerdown',down)
  renderer.domElement.addEventListener('pointermove',move)
  renderer.domElement.addEventListener('pointerup',up)
  renderer.domElement.addEventListener('pointercancel',up)
  yaw=self()?.cursed?Math.PI:0
  const setFloor=buildMansion(world)
  const ambient=new THREE.HemisphereLight(0xffeedb,0x8295ab,1.45)
  const sun=new THREE.DirectionalLight(0xffdfbc,1.75);sun.position.set(-9,20,8)
  const lantern=new THREE.PointLight(0xffc079,19,13)
  world.add(ambient,sun,lantern)
  function setLighting(mode:string){
    const night=mode==='night'
    world.background=new THREE.Color(night?0x101e31:0x9ebace)
    world.fog=new THREE.FogExp2(night?0x101e31:0x897964,night?.051:.021)
    ambient.intensity=night?.46:1.4;sun.intensity=night?.28:1.85
  }
  setLighting(lightMode)
  const meshes=new Map<string,THREE.Group>()
  let previous=performance.now()
  function update(next:View){
    for(const p of next.players){
      if(p.id===next.selfId||meshes.has(p.id))continue
      const n=OUTFITS.indexOf(p.outfit)
      const model=p.cursed?buildMonsterCharacter(THREE):buildHeroCharacter(THREE,wardrobeOutfits[n] as any,n)
      if(p.cursed){model.scale.setScalar(.69);model.position.y=.5}
      model.rotation.y=Math.PI
      const mesh=new THREE.Group();mesh.add(model);world.add(mesh);meshes.set(p.id,mesh)
      mesh.position.set(p.x,elevation(p),p.z)
    }
    for(const [id,m] of meshes)m.visible=next.players.some(p=>p.id===id&&!p.caught)
  }
  function frame(now:number){
    const dt=Math.min(.05,(now-previous)/1000);previous=now
    const p=predictedPosition,me=self()
    if(!p||!me||!view)return
    const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
    const u=down('d','arrowright')-down('a','arrowleft'),v=down('s','arrowdown')-down('w','arrowup')
    if(!paused&&!mapOpen&&!me.caught&&(!me.cursed||elapsed()>8000)&&(u||v)){
      const d=dt*(stairs(room(p))?3.1:me.cursed?6:5)/Math.hypot(u,v)
      const x=p.x+d*(u*Math.cos(yaw)+v*Math.sin(yaw)),z=p.z+d*(v*Math.cos(yaw)-u*Math.sin(yaw))
      const q=walk(p,x,z)??walk(p,p.x,z)??walk(p,x,p.z)
      if(q){
        stepDistance+=Math.hypot(q.x-p.x,q.z-p.z)
        if(stepDistance>(stairs(room(q))?.32:.82)){stepDistance=0;playSound('step')}
        Object.assign(p,q)
      }
      if(now-lastMove>140)sendMove()
    }
    for(const other of view.players){
      const mesh=meshes.get(other.id);if(!mesh)continue
      mesh.visible=!other.caught&&Math.abs(elevation(other)-elevation(p))<4.5&&Math.hypot(other.x-p.x,other.z-p.z)<25
      if(!mesh.visible){mesh.position.set(other.x,elevation(other),other.z);continue}
      const dx=other.x-mesh.position.x,dz=other.z-mesh.position.z
      if(Math.hypot(dx,dz)>.05)mesh.rotation.y=Math.atan2(-dx,-dz)
      mesh.position.lerp(new THREE.Vector3(other.x,elevation(other),other.z),1-Math.exp(-12*dt))
    }
    setFloor(p.floor)
    camera.position.set(p.x,elevation(p)+(me.cursed?2.38:1.67),p.z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    lantern.position.copy(camera.position);updateHud(p)
    renderer.render(world,camera)
  }
  const resize=()=>{renderer.setSize(container.clientWidth,container.clientHeight,false);camera.aspect=container.clientWidth/container.clientHeight;camera.updateProjectionMatrix()}
  const observer=new ResizeObserver(resize);observer.observe(container);resize()
  renderer.setAnimationLoop(frame)
  return {update,setLighting,fov:()=>camera.fov,cycleFov(){camera.fov=camera.fov===85?65:camera.fov+10;camera.updateProjectionMatrix()},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.9))},
    destroy(){observer.disconnect();renderer.setAnimationLoop(null)
      world.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose()}})
      renderer.dispose();container.remove()
    }}
}
document.addEventListener('keydown',e=>{
 if(view?.phase!=='active'||e.repeat)return
 const k=e.key.toLowerCase()
 if(k==='escape'){if(mapOpen)toggleMap();else togglePause();return}
 if(k==='v')return toggleMap()
 if(!paused&&!mapOpen)keys.add(k)
})
window.addEventListener('blur',()=>{keys.clear();sendMove()})
document.addEventListener('keyup',event=>{const key=event.key.toLowerCase();keys.delete(key);if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key))sendMove();});
async function poll(){if(code&&token){const pollingCode=code,pollingToken=token;try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;if(code===pollingCode&&token===pollingToken)acceptState(next);}catch(error){if(code!==pollingCode||token!==pollingToken)return;const message=(error as Error).message;if(message.includes('old game')||message.includes('old map')||message.includes('Session')){leave();toast('Please make a new room for the mansion game.');}else if(!view)toast(message);}}}
poll();setInterval(()=>{if(view?.phase!=='ended')void poll()},350);render();

