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
function action(kind:string, extra:Record<string,unknown>={}) {
  if (!view || busy) return;
  busy = true;
  api('/api/action','POST',{code,action:{kind,...extra}}).then((next:View) => { view = next; render(); }).catch(e=>toast(e.message)).finally(()=>busy=false);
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
    scene.destroy(); scene=null;
  }
  if (!view) {
    app.innerHTML = `<div class="shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i> NEXUS-09 // YEAR 2189</span></header><main class="hero"><div class="hero-copy"><div class="eyebrow">INCOMING TRANSMISSION <span class="line"></span> ALPHA BUILD</div><h1>TRUST NO ONE.<br><em>SURVIVE EVERYONE.</em></h1><p>Something aboard NEXUS-09 is wearing a familiar face. Explore the station, complete your assignment, and decide who leaves the airlock.</p><div class="feature-row"><span><strong>01</strong> EXPLORE</span><span><strong>02</strong> INVESTIGATE</span><span><strong>03</strong> SURVIVE</span></div></div><div class="access-card"><div class="card-top"><span>CREW ACCESS</span><span>● LIVE</span></div><h2>Enter the station</h2><p>Use a guest callsign to create a room or join your crew.</p><label>CALLSIGN<input id="player-name" maxlength="20" placeholder="Your name" value="${escape(playerName)}" autocomplete="nickname"></label><div class="entry-actions"><button id="create" class="primary">CREATE ROOM</button><div class="divider">OR JOIN A CREW</div><div class="join-row"><input id="room-code" maxlength="6" placeholder="ROOM CODE" aria-label="Room code"><button id="join" class="secondary">JOIN</button></div></div><small>5–12 players per match · Training agents available</small></div></main><footer class="site-footer"><span>PROJECT ZORVYX / NEXUS-09</span><span>3D SOCIAL DEDUCTION PROTOTYPE</span></footer></div>`;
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
  app.innerHTML = `<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="game-hud"><div class="game-top"><div class="brand"><span class="brand-mark">Z</span><span>NEXUS-09</span></div><div class="top-center"><span class="status-dot"></span>${escape(view.event ?? (isMeeting ? 'EMERGENCY MEETING' : 'STATION ONLINE'))}</div><button id="room" class="room-chip">ROOM ${escape(code)}</button></div><div class="game-left"><div class="hud-box"><div class="hud-heading">STATION MAP <span>09 // NEXUS</span></div><div id="minimap"></div></div><div class="hud-box role-box"><div class="hud-heading">CLASSIFIED ASSIGNMENT</div><strong>${escape(me?.role ?? 'UNKNOWN')}</strong><span>${escape(me?.faction?.toUpperCase() ?? '')}</span><p>${roleDescription(me?.faction)}</p></div></div><div class="game-right"><div class="hud-box objectives"><div class="hud-heading">SYSTEM OBJECTIVES <span>${view.tasks.length}/10</span></div><div class="progress"><i style="width:${view.tasks.length*10}%"></i></div>${STATIONS.map(s=>`<div class="task-row ${view!.tasks.includes(s.id)?'done':''}"><i></i><span>${escape(s.name)}</span>${view!.sabotaged===s.id?'<b>FAULT</b>':''}</div>`).join('')}</div></div><div class="game-bottom"><div class="controls-hint"><b>W A S D</b> MOVE <span>•</span> <b>E</b> INTERACT <span>•</span> <b>M</b> MEETING</div><div class="action-bar">${station && !isMeeting && me?.alive ? `<button id="interact" class="action-button primary">${me.faction==='infiltrator'||me.faction==='rogue-ai'?'SABOTAGE':'COMPLETE TASK'}<small>${escape(station.name)}</small></button>`:''}${nearby && me?.faction==='infiltrator' && !isMeeting ? `<button id="eliminate" class="action-button danger">ELIMINATE<small>${escape(nearby.name)}</small></button>`:''}<button id="meeting" class="action-button secondary" ${isMeeting||!me?.alive?'disabled':''}>CALL MEETING<small>EMERGENCY CHANNEL</small></button></div></div><div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div></div>${isMeeting ? meetingHtml(view) : ''}</div>`;
  if (!scene) scene = makeScene(document.querySelector('#scene') as HTMLElement); scene.update(view);
  updateMinimap();
  document.querySelector('#room')?.addEventListener('click',copyCode);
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
  const world = new THREE.Scene(); world.background = new THREE.Color(0x030b15); world.fog = new THREE.FogExp2(0x06111e,0.017);
  const camera = new THREE.PerspectiveCamera(55,1,0.1,180);
  const renderer = new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)); renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.3;
  container.append(renderer.domElement);
  world.add(new THREE.HemisphereLight(0x6284c6,0x07101b,2));
  const dir = new THREE.DirectionalLight(0xb1d7ff,2);dir.position.set(4,16,8);world.add(dir);
  const mat=(color:number,metalness=.4)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.5});
  const floor=mat(0x15263b,.7), wall=mat(0x203249,.65), trim=new THREE.MeshStandardMaterial({color:0x3ba8d4,emissive:0x16729a,emissiveIntensity:1.8,metalness:.5}), dark=mat(0x0b1729,.65);
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);world.add(mesh);return mesh;};
  box(0,-.35,0,49,.7,7,floor);box(0,-.12,0,48,.08,.12,trim);
  for(let x=-24;x<=24;x+=2){box(x,.01,-3.38,.05,.03,.14,trim);box(x,.01,3.38,.05,.03,.14,trim);}
  STATIONS.forEach(s=>{
    const side=Math.sign(s.z); const z=s.z;
    box(s.x,-.34,z,9,.65,21,floor);
    box(s.x-side*0,.15,z,8,.06,19,dark);
    box(s.x-4.5,1.8,z,.25,3.6,20,wall);box(s.x+4.5,1.8,z,.25,3.6,20,wall);
    box(s.x,1.8,z+side*10,9,3.6,.3,wall);
    box(s.x-3.25,1.8,side*3,2.5,3.6,.3,wall);box(s.x+3.25,1.8,side*3,2.5,3.6,.3,wall);
    const accent= new THREE.MeshStandardMaterial({color:s.color,emissive:s.color,emissiveIntensity:1.2,metalness:.5});
    box(s.x,2.8,z+side*9.7,4,.12,.12,accent);
    box(s.x,.35,z,2.3,.7,2.2,dark);box(s.x,1.08,z,1.8,.1,1.6,accent);
    const glow=new THREE.PointLight(s.color,12,11,2);glow.position.set(s.x,2.5,z);world.add(glow);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.6,.035,6,32),accent);ring.rotation.x=-Math.PI/2;ring.position.set(s.x,.06,z);world.add(ring);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const cx=canvas.getContext('2d')!;cx.clearRect(0,0,512,128);cx.fillStyle='#bceaff';cx.font='bold 34px Arial';cx.textAlign='center';cx.fillText(s.name.toUpperCase(),256,76);
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));label.position.set(s.x,3.6,z+side*7);label.scale.set(5.5,1.4,1);world.add(label);
  });
  for(let i=0;i<90;i++){const star=new THREE.Mesh(new THREE.SphereGeometry(.025,4,4),new THREE.MeshBasicMaterial({color:0x9ccfff}));star.position.set((Math.random()-.5)*130,Math.random()*40+5,(Math.random()-.5)*130);world.add(star);}
  const playerMeshes=new Map<string,THREE.Group>();
  function makePlayer(p:ViewPlayer,isSelf:boolean) {
    const group=new THREE.Group();const suit=mat(isSelf?0x57d9ef:p.bot?0xc080ee:0x8ea9d8,.6);
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(.45,.75,5,8),suit);body.position.y=1.1;group.add(body);
    const visor=new THREE.Mesh(new THREE.SphereGeometry(.36,12,8),new THREE.MeshStandardMaterial({color:0x081f38,emissive:0x164f68,emissiveIntensity:1.2,metalness:.8,roughness:.18}));visor.scale.set(1,.55,.5);visor.position.set(0,1.55,-.36);group.add(visor);
    const pack=new THREE.Mesh(new THREE.BoxGeometry(.6,.65,.25),dark);pack.position.set(0,1.1,.46);group.add(pack);
    const light=new THREE.PointLight(isSelf?0x53dfff:0x8aaaff,3,3);light.position.y=2;group.add(light);
    world.add(group);return group;
  }
  let current:View|null=null; let disposed=false; let previous=performance.now();
  const resize=()=>{const w=container.clientWidth,h=container.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function frame(now:number){if(disposed)return;const dt=Math.min((now-previous)/1000,.05);previous=now;
    const me=current?.players.find(p=>p.id===current?.selfId);
    if(me&&current?.phase==='active'&&me.alive){let dx=0,dz=0;if(keys.has('a')||keys.has('arrowleft'))dx-=1;if(keys.has('d')||keys.has('arrowright'))dx+=1;if(keys.has('w')||keys.has('arrowup'))dz-=1;if(keys.has('s')||keys.has('arrowdown'))dz+=1;if(dx||dz){const length=Math.hypot(dx,dz);const nx=me.x+dx/length*5*dt,nz=me.z+dz/length*5*dt;if(canMove(me,{x:nx,z:nz})){me.x=nx;me.z=nz;}if(now-lastMove>270&&!moveBusy){lastMove=now;moveBusy=true;api('/api/action','POST',{code,action:{kind:'move',x:me.x,z:me.z}}).then((next:View)=>{if(view?.phase==='active'){view=next;current=next;render();}}).catch(()=>{}).finally(()=>moveBusy=false);}}}
    if(current){for(const p of current.players){let mesh=playerMeshes.get(p.id);if(!mesh){mesh=makePlayer(p,p.id===current.selfId);playerMeshes.set(p.id,mesh);}mesh.visible=p.alive;mesh.position.lerp(new THREE.Vector3(p.x,0,p.z),p.id===current.selfId?1:.12);mesh.rotation.y+=p.id===current.selfId?0:dt*.15;}
      if(me){const destination=new THREE.Vector3(me.x,15,me.z+17);camera.position.lerp(destination,.07);camera.lookAt(me.x,0,me.z-2);}}
    renderer.render(world,camera);renderer.setAnimationLoop(frame);
  }
  renderer.setAnimationLoop(frame);
  return {update(next:View){current=next;},destroy(){disposed=true;observer.disconnect();renderer.setAnimationLoop(null);renderer.dispose();container.remove();}};
}

document.addEventListener('keydown',e=>{const target=e.target as HTMLElement;if(target?.tagName==='INPUT')return;keys.add(e.key.toLowerCase());if(e.key.toLowerCase()==='e'){const me=self();const s=STATIONS.find(s=>me&&Math.hypot(me.x-s.x,me.z-s.z)<4);if(s)action(me?.faction==='infiltrator'||me?.faction==='rogue-ai'?'sabotage':'task',{station:s.id});}if(e.key.toLowerCase()==='m'&&view?.phase==='active')action('meeting');});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
async function poll(){if(code&&token){try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;view=next;render();}catch(e){if((e as Error).message.includes('Session'))leave();else if(!view)toast((e as Error).message);}}}
poll();setInterval(()=>{if(Date.now()-lastPoll>900){lastPoll=Date.now();poll();}},1200);render();
