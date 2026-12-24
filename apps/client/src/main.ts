import * as THREE from 'three';
import { STATIONS, canMove } from '../../../packages/game/src/index';
import css from './style.css';

const style = document.createElement('style'); style.textContent = css; document.head.append(style);
type ViewPlayer = { id:string; name:string; x:number; z:number; alive:boolean; bot:boolean; voted:boolean; faction?:string; role?:string };
type View = { code:string; host:string; phase:string; players:ViewPlayer[]; tasks:string[]; sabotaged:string|null; meetingEnds:number; votes:Record<string,boolean>; messages:{id:string;by:string;text:string;at:number}[]; winner:string|null; event:string|null; selfId:string; isHost:boolean; cooldown:number };
const app = document.querySelector<HTMLDivElement>('#app')!;
let view: View | null = null;
let code = sessionStorage.getItem('zorvyx-code') ?? '';
let token = sessionStorage.getItem('zorvyx-token') ?? '';
let playerName = sessionStorage.getItem('zorvyx-name') ?? '';
let busy = false; let message = ''; let scene: ReturnType<typeof makeScene> | null = null;
let lastPhase = ''; let lastPoll = 0; let lastMove = 0; let moveBusy = false;
let uiSignature = '';
let meetingSignature = '';
let reconcileOnNext = false;
const keys = new Set<string>();

async function api(path:string, method='GET', payload?:unknown) {
  const response = await fetch(path, { method, headers: { 'content-type':'application/json', ...(token ? {authorization:`Bearer ${token}`} : {}) }, body: payload ? JSON.stringify(payload) : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}
function toast(text:string) { message = text; document.querySelector('.toast')?.remove(); const node=document.createElement('div');node.className='toast';node.textContent=text;document.body.append(node);setTimeout(() => { if (message === text) { message=''; node.remove(); } }, 4000); }
function escape(text:unknown) { return String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!)); }
function self() { return view?.players.find(p => p.id === view?.selfId); }
function acceptState(next:View) {
  const local = self();
  const incoming = next.players.find(p => p.id === next.selfId);
  if (!reconcileOnNext && view?.phase === 'active' && next.phase === 'active' && local && incoming && Math.hypot(local.x-incoming.x,local.z-incoming.z) < 2.6) {
    incoming.x = local.x; incoming.z = local.z;
  }
  reconcileOnNext = false;
  view = next;
  render();
}
function action(kind:string, extra:Record<string,unknown>={}) {
  if (!view || busy) return;
  busy = true;
  api('/api/action','POST',{code,action:{kind,...extra}}).then((next:View) => acceptState(next)).catch(e=>toast(e.message)).finally(()=>busy=false);
}
async function enter(mode:'create'|'join') {
  const name = (document.querySelector<HTMLInputElement>('#player-name')?.value ?? '').trim();
  const room = (document.querySelector<HTMLInputElement>('#room-code')?.value ?? '').trim().toUpperCase();
  if (name.length < 2) { toast('Enter a name of at least two characters.'); return; }
  try {
    const data = await api(mode === 'create' ? '/api/rooms' : '/api/rooms/join','POST',mode === 'create' ? {name} : {name,code:room});
    code = data.code; token = data.token; playerName = name; view = data.state;
    sessionStorage.setItem('zorvyx-code',code); sessionStorage.setItem('zorvyx-token',token); sessionStorage.setItem('zorvyx-name',name);
    render();
  } catch(e) { toast((e as Error).message); }
}
function leave() { code='';token='';view=null;scene?.destroy();scene=null;sessionStorage.removeItem('zorvyx-code');sessionStorage.removeItem('zorvyx-token');render(); }
function copyCode() { navigator.clipboard?.writeText(code).then(()=>toast('Room code copied.')).catch(()=>toast(`Room code: ${code}`)); }
function render() {
  const phase = view?.phase ?? 'home';
  const previousPhase = lastPhase;
  if (phase !== lastPhase && scene) { scene.destroy(); scene=null; }
  lastPhase = phase;
  if (phase === 'meeting' && view) {
    const signature = [view.messages.map(m=>m.id).join(','),Object.keys(view.votes).join(','),view.players.map(p=>p.alive).join(',')].join('|');
    if (previousPhase === 'meeting' && signature === meetingSignature) {
      const timer=document.querySelector('.meeting-top b');
      if(timer) timer.textContent=`${Math.max(0,Math.ceil((view.meetingEnds-Date.now())/1000))}s`;
      scene?.update(view); return;
    }
    meetingSignature=signature;
    if (scene) {scene.destroy();scene=null;}
  }
  if (phase === 'active' && view && scene) {
    const me = self(); const nearStation = STATIONS.find(s=>me&&Math.hypot(me.x-s.x,me.z-s.z)<4);
    const nearPlayer = view.players.find(p=>p.id!==me?.id&&p.alive&&me&&Math.hypot(p.x-me.x,p.z-me.z)<2.5);
    const signature = [nearStation?.id,nearPlayer?.id,view.tasks.join(','),view.event,me?.alive].join('|');
    if (signature === uiSignature) { scene.update(view); updateMinimap(); return; }
  }
  if (!view) {
    app.innerHTML = `<div class="shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i> NEXUS-09 // YEAR 2189</span></header><main class="hero"><div class="hero-copy"><div class="eyebrow">INCOMING TRANSMISSION <span class="line"></span> ALPHA BUILD</div><h1>TRUST NO ONE.<br><em>SURVIVE EVERYONE.</em></h1><p>Something aboard NEXUS-09 is wearing a familiar face. Explore the station, complete your assignment, and decide who leaves the airlock.</p><figure class="game-preview"><img src="/game-preview.jpg" alt="Actual gameplay view of the NEXUS-09 research station" width="1033" height="794"><figcaption><span>ACTUAL GAMEPLAY CAPTURE</span><b>NEXUS-09 / RESEARCH SECTOR</b></figcaption></figure><div class="feature-row"><span><strong>01</strong> EXPLORE</span><span><strong>02</strong> INVESTIGATE</span><span><strong>03</strong> SURVIVE</span></div></div><div class="access-card"><div class="card-top"><span>CREW ACCESS</span><span>● LIVE</span></div><h2>Enter the station</h2><p>Use a guest callsign to create a room or join your crew.</p><label>CALLSIGN<input id="player-name" maxlength="20" placeholder="Your name" value="${escape(playerName)}" autocomplete="nickname"></label><div class="entry-actions"><button id="create" class="primary">CREATE ROOM</button><div class="divider">OR JOIN A CREW</div><div class="join-row"><input id="room-code" maxlength="6" placeholder="ROOM CODE" aria-label="Room code"><button id="join" class="secondary">JOIN</button></div></div><small>5–12 players per match · Training agents available</small></div></main><footer class="site-footer"><span>PROJECT ZORVYX / NEXUS-09</span><span>3D SOCIAL DEDUCTION PROTOTYPE</span></footer></div>`;
    document.querySelector('#create')?.addEventListener('click',()=>enter('create'));
    document.querySelector('#join')?.addEventListener('click',()=>enter('join'));
    return;
  }
  if (phase === 'lobby') {
    app.innerHTML = `<div class="shell lobby-shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><button id="leave" class="text-button">LEAVE ROOM</button></header><main class="lobby"><div class="lobby-head"><div><div class="eyebrow">PRE-MISSION // NEXUS-09</div><h1>ASSEMBLE YOUR CREW</h1><p>Share this code with friends. The host can add training agents to fill a match.</p></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>CLICK TO COPY</small></button></div><div class="lobby-grid"><section class="panel"><div class="panel-heading"><h2>CREW MANIFEST</h2><span>${view.players.length} / 12</span></div><div class="roster">${view.players.map((p,i)=>`<div class="roster-row"><span class="avatar">${String(i+1).padStart(2,'0')}</span><b>${escape(p.name)}</b>${p.bot ? '<small>TRAINING UNIT</small>' : p.id === view!.host ? '<small>HOST</small>' : '<small>CREW</small>'}<i></i></div>`).join('')}</div><div class="panel-bottom"><p>Minimum five players required to launch.</p>${view.isHost ? '<button id="add-bot" class="secondary">ADD TRAINING UNIT</button><button id="start" class="primary">LAUNCH MISSION</button>' : '<span>Waiting for host to launch…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><h2>MISSION BRIEF</h2><span>CLASSIFIED</span></div><div class="brief-art"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="planet"></div><span>NEXUS—09</span></div><p>The crew must restore all ten station systems or identify every infiltrator. Infiltrators can sabotage and eliminate. Other roles have their own objectives.</p><div class="rule-line"><span>MAP</span><b>NEXUS-09</b></div><div class="rule-line"><span>MODE</span><b>SOCIAL DEDUCTION</b></div><div class="rule-line"><span>PLAYERS</span><b>5–12</b></div></section></div></main></div>`;
    document.querySelector('#leave')?.addEventListener('click',leave); document.querySelector('#copy')?.addEventListener('click',copyCode);
    document.querySelector('#add-bot')?.addEventListener('click',()=>action('add-bot')); document.querySelector('#start')?.addEventListener('click',()=>action('start'));
    return;
  }
  if (phase === 'ended') {
    const won = view.winner === 'Crew' ? self()?.faction === 'crew' : self()?.faction === 'infiltrator';
    app.innerHTML = `<div class="result-screen"><div class="result-inner"><div class="eyebrow">MISSION TERMINATED // NEXUS-09</div><div class="result-symbol">${won ? '✦' : '◇'}</div><h1>${escape(view.winner)} VICTORY</h1><p>${won ? 'You survived the signal.' : 'The station has chosen its fate.'}</p><div class="result-stats"><div><span>SYSTEMS RESTORED</span><b>${view.tasks.length} / 10</b></div><div><span>YOUR ROLE</span><b>${escape(self()?.role)}</b></div><div><span>CREW SURVIVING</span><b>${view.players.filter(p=>p.alive).length} / ${view.players.length}</b></div></div><button id="leave" class="primary">RETURN TO ACCESS</button></div></div>`;
    document.querySelector('#leave')?.addEventListener('click',leave); return;
  }
  const me = self(); const station = STATIONS.find(s => me && Math.hypot(me.x-s.x,me.z-s.z) < 4);
  const nearby = view.players.find(p => p.id !== me?.id && p.alive && me && Math.hypot(p.x-me.x,p.z-me.z) < 2.5);
  const isMeeting = phase === 'meeting';
  uiSignature = [station?.id,nearby?.id,view.tasks.join(','),view.event,me?.alive].join('|');
  const sceneElement = scene && phase === 'active' ? document.querySelector<HTMLElement>('#scene') : null;
  sceneElement?.remove();
  app.innerHTML = `<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="game-hud"><div class="game-top"><div class="brand"><span class="brand-mark">Z</span><span>NEXUS-09</span></div><div class="top-center"><span class="status-dot"></span>${escape(view.event ?? (isMeeting ? 'EMERGENCY MEETING' : 'STATION ONLINE'))}</div><div class="top-actions"><button id="overview" class="room-chip" title="Toggle full station overview">${scene?.isOverview()?'FOLLOW PLAYER':'MAP VIEW'}</button><button id="capture" class="room-chip" title="Download a gameplay screenshot">SNAPSHOT</button><button id="room" class="room-chip">ROOM ${escape(code)}</button></div></div><div class="game-left"><div class="hud-box"><div class="hud-heading">STATION MAP <span>09 // NEXUS</span></div><div id="minimap"></div></div><div class="hud-box role-box"><div class="hud-heading">CLASSIFIED ASSIGNMENT</div><strong>${escape(me?.role ?? 'UNKNOWN')}</strong><span>${escape(me?.faction?.toUpperCase() ?? '')}</span><p>${roleDescription(me?.faction)}</p></div></div><div class="game-right"><div class="hud-box objectives"><div class="hud-heading">SYSTEM OBJECTIVES <span>${view.tasks.length}/10</span></div><div class="progress"><i style="width:${view.tasks.length*10}%"></i></div>${STATIONS.map(s=>`<div class="task-row ${view!.tasks.includes(s.id)?'done':''}"><i></i><span>${escape(s.name)}</span>${view!.sabotaged===s.id?'<b>FAULT</b>':''}</div>`).join('')}</div></div><div class="game-bottom"><div class="controls-hint"><b>W A S D</b> MOVE <span>•</span> <b>DRAG</b> LOOK <span>•</span> <b>SCROLL</b> ZOOM <span>•</span> <b>V</b> MAP</div><div class="action-bar">${station && !isMeeting && me?.alive ? `<button id="interact" class="action-button primary">${me.faction==='infiltrator'||me.faction==='rogue-ai'?'SABOTAGE':'COMPLETE TASK'}<small>${escape(station.name)}</small></button>`:''}${nearby && me?.faction==='infiltrator' && !isMeeting ? `<button id="eliminate" class="action-button danger">ELIMINATE<small>${escape(nearby.name)}</small></button>`:''}<button id="meeting" class="action-button secondary" ${isMeeting||!me?.alive?'disabled':''}>CALL MEETING<small>EMERGENCY CHANNEL</small></button></div></div><div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div></div>${isMeeting ? meetingHtml(view) : ''}</div>`;
  if (sceneElement) document.querySelector('#scene')?.replaceWith(sceneElement);
  if (!scene) scene = makeScene(document.querySelector('#scene') as HTMLElement); scene.update(view);
  updateMinimap();
  document.querySelector('#room')?.addEventListener('click',copyCode);
  document.querySelector('#overview')?.addEventListener('click',()=>{scene?.toggleOverview();const button=document.querySelector('#overview');if(button)button.textContent=scene?.isOverview()?'FOLLOW PLAYER':'MAP VIEW';});
  document.querySelector('#capture')?.addEventListener('click',async()=>{const image=await scene?.capture();if(!image){toast('Could not capture this frame.');return;}if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Gameplay image saved.':'Could not save gameplay image.');return;}const url=URL.createObjectURL(image);const link=document.createElement('a');link.href=url;link.download='zorvyx-gameplay.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  document.querySelector('#interact')?.addEventListener('click',()=>station&&action(me?.faction==='infiltrator'||me?.faction==='rogue-ai'?'sabotage':'task',{station:station.id}));
  document.querySelector('#eliminate')?.addEventListener('click',()=>nearby&&action('eliminate',{target:nearby.id}));
  document.querySelector('#meeting')?.addEventListener('click',()=>action('meeting'));
  document.querySelectorAll<HTMLButtonElement>('[data-vote]').forEach(el=>el.addEventListener('click',()=>action('vote',{target:el.dataset.vote})));
  document.querySelector<HTMLFormElement>('#chat-form')?.addEventListener('submit',e=>{e.preventDefault();const input=document.querySelector<HTMLInputElement>('#chat-input');if(input?.value.trim()){action('chat',{text:input.value});input.value='';}});
  document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(el=>{const key=el.dataset.key!;el.onpointerdown=()=>keys.add(key);el.onpointerup=()=>keys.delete(key);el.onpointerleave=()=>keys.delete(key);});
}
function roleDescription(faction?:string) { return faction === 'crew' ? 'Restore the station. Identify every infiltrator.' : faction === 'infiltrator' ? 'Blend in. Sabotage the station and eliminate the crew.' : faction === 'rogue-ai' ? 'Manipulate station systems and survive the signal.' : 'Survive until the match ends. Choose your alliances carefully.'; }
function meetingHtml(v:View) {
  const remaining = Math.max(0,Math.ceil((v.meetingEnds-Date.now())/1000));
  return `<div class="meeting-overlay"><div class="meeting-card"><div class="meeting-top"><span class="eyebrow">EMERGENCY PROTOCOL</span><b>${remaining}s</b></div><h2>WHO CAN YOU TRUST?</h2><p>Discuss what you saw, then cast your vote. A tie or skip keeps everyone aboard.</p><div class="meeting-grid"><div class="vote-list"><div class="hud-heading">CAST YOUR VOTE</div>${v.players.filter(p=>p.alive).map(p=>`<button data-vote="${p.id}" ${self()?.voted?'disabled':''}><span class="vote-avatar">${escape(p.name.slice(0,2).toUpperCase())}</span><span>${escape(p.name)}</span>${v.votes[p.id]?'<small>VOTED</small>':''}</button>`).join('')}<button data-vote="skip" ${self()?.voted?'disabled':''} class="skip">SKIP VOTE</button></div><div class="meeting-chat"><div class="hud-heading">DISCUSSION CHANNEL</div><div class="messages">${v.messages.map(m=>`<p><b>${escape(m.by)}</b> ${escape(m.text)}</p>`).join('')}</div><form id="chat-form"><input id="chat-input" maxlength="240" placeholder="Send a message…" ${!self()?.alive?'disabled':''}><button type="submit">SEND</button></form></div></div></div></div>`;
}
function updateMinimap() {
  const map=document.querySelector('#minimap'); if(!map||!view)return;
  map.innerHTML=`<div class="mini-hall"></div>${STATIONS.map(s=>`<div class="mini-room ${view!.tasks.includes(s.id)?'complete':''}" style="left:${((s.x+24)/48)*100}%;top:${((s.z+15)/30)*100}%" title="${escape(s.name)}"></div>`).join('')}${view.players.filter(p=>p.alive).map(p=>`<div class="mini-player ${p.id===view!.selfId?'self':''}" style="left:${((p.x+24)/48)*100}%;top:${((p.z+15)/30)*100}%"></div>`).join('')}`;
}

function makeScene(container:HTMLElement) {
  const world = new THREE.Scene(); world.background = new THREE.Color(0x101d28); world.fog = new THREE.FogExp2(0x152532,0.009);
  const camera = new THREE.PerspectiveCamera(56,1,0.1,180);
  const renderer = new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25)); renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.55;
  container.append(renderer.domElement);
  renderer.domElement.style.touchAction='none';
  renderer.domElement.style.cursor='grab';
  let yaw=0, pitch=.72, orbitDistance=16, overview=false;
  let savedOrbit={yaw,pitch,distance:orbitDistance};
  let dragging=false, pointerX=0, pointerY=0;
  const onPointerDown=(event:PointerEvent)=>{if(event.button!==0 && event.pointerType==='mouse')return;dragging=true;pointerX=event.clientX;pointerY=event.clientY;renderer.domElement.setPointerCapture(event.pointerId);renderer.domElement.style.cursor='grabbing';};
  const onPointerMove=(event:PointerEvent)=>{if(!dragging)return;const dx=event.clientX-pointerX,dy=event.clientY-pointerY;pointerX=event.clientX;pointerY=event.clientY;yaw-=dx*.006;pitch=THREE.MathUtils.clamp(pitch+dy*.004,.18,1.48);};
  const onPointerUp=(event:PointerEvent)=>{dragging=false;if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);renderer.domElement.style.cursor='grab';};
  const onWheel=(event:WheelEvent)=>{event.preventDefault();orbitDistance=THREE.MathUtils.clamp(orbitDistance+Math.sign(event.deltaY)*Math.max(1.2,orbitDistance*.11),7,85);};
  renderer.domElement.addEventListener('pointerdown',onPointerDown);
  renderer.domElement.addEventListener('pointermove',onPointerMove);
  renderer.domElement.addEventListener('pointerup',onPointerUp);
  renderer.domElement.addEventListener('pointercancel',onPointerUp);
  renderer.domElement.addEventListener('wheel',onWheel,{passive:false});
  world.add(new THREE.HemisphereLight(0xdcebf3,0x32404a,2.4));
  const dir = new THREE.DirectionalLight(0xffe1bf,2.8);dir.position.set(-4,18,10);world.add(dir);
  const fill = new THREE.DirectionalLight(0x9ad8ef,1.4);fill.position.set(12,9,-8);world.add(fill);
  const mat=(color:number,metalness=.35)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.62});
  const floor=mat(0x4a5b65,.5), roomFloor=mat(0x596873,.4), wall=mat(0x82919a,.42), dark=mat(0x2c414d,.55);
  const nearWall=new THREE.MeshStandardMaterial({color:0x90acb8,metalness:.28,roughness:.38,transparent:true,opacity:.24,depthWrite:false,side:THREE.DoubleSide});
  const trim=new THREE.MeshStandardMaterial({color:0xe7aa61,emissive:0x9c4d17,emissiveIntensity:.9,metalness:.45,roughness:.38});
  const cyan=new THREE.MeshStandardMaterial({color:0x79deea,emissive:0x29869d,emissiveIntensity:.9,metalness:.35});
  const geometry=new THREE.BoxGeometry(1,1,1);
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material)=>{const mesh=new THREE.Mesh(geometry,m);mesh.scale.set(w,h,d);mesh.position.set(x,y,z);world.add(mesh);return mesh;};
  box(0,-.35,0,49,.7,7,floor);
  box(0,-.12,-2.85,48,.045,.12,trim);box(0,-.12,2.85,48,.045,.12,trim);
  for(let x=-23;x<=23;x+=4){box(x,-.04,0,.08,.04,5.4,dark);box(x,-.02,-2.7,1.8,.045,.08,cyan);box(x,-.02,2.7,1.8,.045,.08,cyan);}
  STATIONS.forEach(s=>{
    const side=Math.sign(s.z); const z=s.z;
    box(s.x,-.34,z,9,.65,21,roomFloor);
    box(s.x,-.02,z,7.4,.04,16,dark);
    box(s.x,0,z,4.5,.05,5.5,mat(0x425d69,.25));
    box(s.x-4.5,1.8,z,.25,3.6,20,side>0?nearWall:wall);box(s.x+4.5,1.8,z,.25,3.6,20,side>0?nearWall:wall);
    box(s.x,1.8,z+side*10,9,3.6,.3,wall);
    box(s.x-3.25,1.8,side*3,2.5,3.6,.3,side>0?nearWall:wall);box(s.x+3.25,1.8,side*3,2.5,3.6,.3,side>0?nearWall:wall);
    const accent= new THREE.MeshStandardMaterial({color:s.color,emissive:s.color,emissiveIntensity:.7,metalness:.42,roughness:.35});
    box(s.x,2.9,z+side*9.7,4.5,.18,.12,accent);
    box(s.x-3.2,.05,z, .12,.06,14,accent);box(s.x+3.2,.05,z,.12,.06,14,accent);
    box(s.x,.45,z,2.5,.9,2.3,wall);box(s.x,1.02,z,2,.14,1.8,dark);box(s.x,1.1,z,1.7,.045,1.5,accent);
    box(s.x,2.35,z+side*8.9,5.8,.28,.22,dark);
    box(s.x,2.36,z+side*8.7,4.8,.09,.08,cyan);
    const back=z+side*6.7;
    if (s.id==='reactor') {
      for(const offset of [-2.5,2.5]){const coil=new THREE.Mesh(new THREE.CylinderGeometry(.65,.65,2.1,12),dark);coil.position.set(s.x+offset,1.05,back);world.add(coil);box(s.x+offset,1.05,back,.9,1.5,.1,accent);}
    } else if(s.id==='medical') {
      for(const offset of [-2.5,2.5]){box(s.x+offset,.35,back,1.4,.35,2.7,wall);box(s.x+offset,.58,back,1.25,.08,2.3,mat(0xd7e8e4,.15));}
    } else if(s.id==='quarters') {
      for(const offset of [-2.7,2.7]){box(s.x+offset,.45,back,1.5,.28,2.8,wall);box(s.x+offset,.67,back,1.25,.12,2.3,mat(0x92a8b3,.1));}
    } else if(s.id==='airlock') {
      for(let stripe=-2;stripe<=2;stripe++){box(s.x+stripe*.8,.01,back, .28,.04,3.2,trim);}
      box(s.x,1.8,z+side*9.5,3.4,2.8,.16,dark);
    } else if(s.id==='observation') {
      box(s.x,1.9,z+side*9.4,6.5,2.2,.14,mat(0x102638,.25));
      box(s.x,3,z+side*9.2,6.8,.15,.14,accent);
    } else if(s.id==='engineering') {
      for(const offset of [-2.8,2.8]){box(s.x+offset,1.5,back,.55,2.8,.55,wall);box(s.x+offset,2.8,back,.8,.18,.8,trim);}
    } else if(s.id==='comms') {
      const dish=new THREE.Mesh(new THREE.TorusGeometry(1.1,.12,8,24),accent);dish.position.set(s.x,1.8,back);dish.rotation.y=.4;world.add(dish);
    } else {
      for(const offset of [-2.5,0,2.5]){box(s.x+offset,1.75,back+side*2,1.7,1.15,.12,dark);box(s.x+offset,1.75,back+side*1.9,1.45,.84,.08,accent);}
    }
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.65,.05,6,24),accent);ring.rotation.x=-Math.PI/2;ring.position.set(s.x,.08,z);world.add(ring);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const cx=canvas.getContext('2d')!;cx.clearRect(0,0,512,128);cx.fillStyle='#bceaff';cx.font='bold 34px Arial';cx.textAlign='center';cx.fillText(s.name.toUpperCase(),256,76);
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));label.position.set(s.x,3.6,z+side*7);label.scale.set(5.5,1.4,1);world.add(label);
  });
  const starPositions=new Float32Array(240*3);
  for(let i=0;i<240;i++){starPositions[i*3]=(Math.random()-.5)*150;starPositions[i*3+1]=Math.random()*45+7;starPositions[i*3+2]=(Math.random()-.5)*150;}
  const starGeometry=new THREE.BufferGeometry();starGeometry.setAttribute('position',new THREE.BufferAttribute(starPositions,3));
  world.add(new THREE.Points(starGeometry,new THREE.PointsMaterial({color:0xb6dfff,size:.16,sizeAttenuation:true})));
  const playerMeshes=new Map<string,THREE.Group>();
  const limbGeometry=new THREE.CylinderGeometry(1,1,1,8), headGeometry=new THREE.SphereGeometry(1,12,10);
  function makePlayer(p:ViewPlayer,isSelf:boolean) {
    const group=new THREE.Group();
    const color=isSelf?0xf4ad58:p.bot?0xc4d9dd:0x7bbbd1;
    const suit=new THREE.MeshStandardMaterial({color,metalness:.28,roughness:.48,emissive:color,emissiveIntensity:.12});
    const joint=(radius:number,x:number,y:number,z:number,parent:THREE.Group)=>{const mesh=new THREE.Mesh(headGeometry,suit);mesh.scale.setScalar(radius);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
    const rod=(radius:number,length:number,y:number,parent:THREE.Group)=>{const mesh=new THREE.Mesh(limbGeometry,suit);mesh.scale.set(radius,length,radius);mesh.position.y=y;parent.add(mesh);return mesh;};
    joint(.34,0,2.18,0,group);
    rod(.105,.78,1.47,group);joint(.15,0,1.83,0,group);joint(.14,0,1.07,0,group);
    const face=new THREE.Mesh(new THREE.BoxGeometry(.36,.12,.035),dark);face.position.set(0,2.18,-.32);group.add(face);
    const leftArm=new THREE.Group(),rightArm=new THREE.Group(),leftLeg=new THREE.Group(),rightLeg=new THREE.Group();
    for(const [arm,side] of [[leftArm,-1],[rightArm,1]] as const){arm.position.set(side*.2,1.76,0);rod(.075,.72,-.36,arm);joint(.09,0,-.72,0,arm);arm.rotation.z=side*.2;group.add(arm);}
    for(const [leg,side] of [[leftLeg,-1],[rightLeg,1]] as const){leg.position.set(side*.13,1.04,0);rod(.09,.84,-.42,leg);joint(.11,0,-.83,0,leg);group.add(leg);}
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.48,16),new THREE.MeshBasicMaterial({color:0x08121c,transparent:true,opacity:.32,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;group.add(shadow);
    group.userData={leftArm,rightArm,leftLeg,rightLeg,lastX:p.x,lastZ:p.z,walkBlend:0};
    world.add(group);return group;
  }
  let current:View|null=null; let disposed=false; let previous=performance.now();
  const cameraFocus=new THREE.Vector3(),targetFocus=new THREE.Vector3(),desiredCamera=new THREE.Vector3();
  const resize=()=>{const w=container.clientWidth,h=container.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function frame(now:number){
    if(disposed)return;
    const dt=Math.min((now-previous)/1000,.05);previous=now;
    const me=current?.players.find(p=>p.id===current?.selfId);
    if(me&&current?.phase==='active'&&me.alive){
      let inputX=0,inputZ=0;
      if(keys.has('a')||keys.has('arrowleft'))inputX-=1;
      if(keys.has('d')||keys.has('arrowright'))inputX+=1;
      if(keys.has('w')||keys.has('arrowup'))inputZ-=1;
      if(keys.has('s')||keys.has('arrowdown'))inputZ+=1;
      if(inputX||inputZ){
        const length=Math.hypot(inputX,inputZ);
        const dx=(inputX*Math.cos(yaw)+inputZ*Math.sin(yaw))/length;
        const dz=(-inputX*Math.sin(yaw)+inputZ*Math.cos(yaw))/length;
        const nx=me.x+dx*5*dt,nz=me.z+dz*5*dt;
        if(canMove(me,{x:nx,z:nz})){me.x=nx;me.z=nz;}
        if(now-lastMove>270&&!moveBusy){
          lastMove=now;moveBusy=true;
          api('/api/action','POST',{code,action:{kind:'move',x:me.x,z:me.z}})
            .then((next:View)=>{if(view?.phase==='active')acceptState(next);})
            .catch(()=>{reconcileOnNext=true;poll();})
            .finally(()=>moveBusy=false);
        }
      }
    }
    if(current){
      for(const p of current.players){
        let mesh=playerMeshes.get(p.id);
        if(!mesh){mesh=makePlayer(p,p.id===current.selfId);playerMeshes.set(p.id,mesh);mesh.position.set(p.x,0,p.z);}
        mesh.visible=p.alive;
        const dx=p.x-mesh.position.x,dz=p.z-mesh.position.z;
        const blend=p.id===current.selfId?1:Math.min(1,dt*9);
        mesh.position.x+=dx*blend;mesh.position.z+=dz*blend;
        const animation=mesh.userData;
        const moving=Math.hypot(dx,dz)>.015;
        animation.walkBlend+=(Number(moving)-animation.walkBlend)*Math.min(1,dt*10);
        const swing=Math.sin(now*.012)*.55*animation.walkBlend;
        animation.leftArm.rotation.x=swing;animation.rightArm.rotation.x=-swing;
        animation.leftLeg.rotation.x=-swing;animation.rightLeg.rotation.x=swing;
        if(moving){const facing=Math.atan2(-dx,-dz);const turn=Math.atan2(Math.sin(facing-mesh.rotation.y),Math.cos(facing-mesh.rotation.y));mesh.rotation.y+=turn*Math.min(1,dt*12);}
      }
      if(me){
        targetFocus.set(overview?0:me.x,overview ? .6 : .8,overview?0:me.z);
        cameraFocus.lerp(targetFocus,Math.min(1,dt*7));
        const horizontal=Math.cos(pitch)*orbitDistance;
        desiredCamera.set(cameraFocus.x+Math.sin(yaw)*horizontal,cameraFocus.y+Math.sin(pitch)*orbitDistance,cameraFocus.z+Math.cos(yaw)*horizontal);
        camera.position.lerp(desiredCamera,Math.min(1,dt*9));camera.lookAt(cameraFocus);
      }
    }
    renderer.render(world,camera);
  }
  renderer.setAnimationLoop(frame);
  return {
    update(next:View){const first=!current;current=next;if(first){const me=next.players.find(p=>p.id===next.selfId);if(me){cameraFocus.set(me.x,.8,me.z);camera.position.set(me.x,11.3,me.z+11.5);camera.lookAt(cameraFocus);}}},
    toggleOverview(){if(overview){overview=false;({yaw,pitch,distance:orbitDistance}=savedOrbit);}else{savedOrbit={yaw,pitch,distance:orbitDistance};overview=true;yaw=0;pitch=1.32;orbitDistance=68;}},
    isOverview(){return overview;},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.88));},
    destroy(){disposed=true;observer.disconnect();renderer.setAnimationLoop(null);renderer.domElement.removeEventListener('pointerdown',onPointerDown);renderer.domElement.removeEventListener('pointermove',onPointerMove);renderer.domElement.removeEventListener('pointerup',onPointerUp);renderer.domElement.removeEventListener('pointercancel',onPointerUp);renderer.domElement.removeEventListener('wheel',onWheel);const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();world.traverse(item=>{if(item instanceof THREE.Mesh || item instanceof THREE.Points || item instanceof THREE.Sprite){if(item instanceof THREE.Mesh || item instanceof THREE.Points)geometries.add(item.geometry);const list=Array.isArray(item.material)?item.material:[item.material];list.forEach(material=>materials.add(material));}});geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());renderer.dispose();container.remove();}
  };
}

document.addEventListener('keydown',e=>{const target=e.target as HTMLElement;if(target?.tagName==='INPUT')return;keys.add(e.key.toLowerCase());if(e.key.toLowerCase()==='e'){const me=self();const s=STATIONS.find(s=>me&&Math.hypot(me.x-s.x,me.z-s.z)<4);if(s)action(me?.faction==='infiltrator'||me?.faction==='rogue-ai'?'sabotage':'task',{station:s.id});}if(e.key.toLowerCase()==='m'&&view?.phase==='active')action('meeting');if(e.key.toLowerCase()==='v'&&!e.repeat&&view?.phase==='active'){scene?.toggleOverview();const button=document.querySelector('#overview');if(button)button.textContent=scene?.isOverview()?'FOLLOW PLAYER':'MAP VIEW';}});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
async function poll(){if(code&&token){try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;acceptState(next);}catch(e){if((e as Error).message.includes('Session'))leave();else if(!view)toast((e as Error).message);}}}
poll();setInterval(()=>{if(Date.now()-lastPoll>900){lastPoll=Date.now();poll();}},1200);render();
