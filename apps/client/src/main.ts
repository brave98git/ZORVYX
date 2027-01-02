import {roomChat} from './chat'
let chat:ReturnType<typeof roomChat>|undefined
import {remoteStep,unpackMove,MoveTrail,correct,deliverMove,PredictionWindow,BotPreview,BeastMotion} from './movement'
import {gait} from './rig'
import {buildCity} from './city'
import {animateCharacterGlb,createCharacterGlbInstance,disposeCharacterGlbInstance} from './character-glb'
import {prepareGameCharacter,poseInterval} from './game-character'
import * as THREE from 'three';
import {FACES,OUTFITS,SUIT_COLORS,type Face,type SuitColor,type publicState} from '../../../packages/game/src/index'
import {doors,height,nearbyDoor,nearbyLift,walk,room,plans,names,dirs,opening,stairs,lower,elevation,type Pos} from '../../../packages/game/src/manor'
import {skyline} from './finishes'
import {buildMansion} from './mansion'
type View=ReturnType<typeof publicState>
let mapOpen=false,paused=false
import {mount,portrait,lobbyTheme,monsterPortrait} from './showcase'
import css from './style.css';
import huntCss from './hunt.css'
import { setManorAudio, playSound, setSoundEnabled, soundEnabled } from './audio';
import { setBgmMode } from './bgm';
import {asset} from './catalog'

const style=document.createElement('style');style.textContent=lobbyTheme+css+huntCss;document.head.append(style);
const app=document.querySelector<HTMLDivElement>('#app')!;
let view:View|null=null,scene:ReturnType<typeof makeScene>|null=null;
const roomKey=__DEVELOPER__?'zorvyx-dev-code':'zorvyx-code'
const tokenKey=__DEVELOPER__?'zorvyx-dev-token':'zorvyx-token'
let code=sessionStorage.getItem(roomKey)??'',token=sessionStorage.getItem(tokenKey)??'',playerName=sessionStorage.getItem('zorvyx-name')??'';
// Keep the chosen face/badge across rooms. The lobby only shows the badge and
// name, but the same face is sent to the server and used by every player model.
const savedFace=sessionStorage.getItem('zorvyx-face') as Face;
const savedSuitColor=sessionStorage.getItem('zorvyx-suit') as SuitColor;
const selectedFace:Face=FACES.includes(savedFace)?savedFace:'smile';
const selectedSuitColor:SuitColor=SUIT_COLORS.includes(savedSuitColor)?savedSuitColor:'sunny';
let lightMode: 'day' | 'night' = localStorage.getItem('zorvyx-light') === 'night' ? 'night' : 'day';
let busy=false,lastMove=-Infinity,moveBusy=false,moveQueued=false,reconcileOnNext=false,lastPhase='';
let confirmedPosition:{x:number;z:number;floor:number}|null=null;
let predictedPosition:{x:number;z:number;floor:number}|null=null;
const trail=new MoveTrail()
let inFlightDistance=0
let prediction=new PredictionWindow()
let rollback:Pos[]=[],correctionSpeed=0
const keys=new Set<string>();
const faceLabel:Record<Face,string>={smile:'Happy',wink:'Wink',silly:'Silly',cool:'Cool',surprised:'Wow'};
const suitHex:Record<SuitColor,number>={sunny:0xffc44d,pink:0xff70aa,mint:0x53e2af,blue:0x66b9ff,purple:0xb397ff};
function escape(value:unknown){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function faceBadge(face:Face){return `<span class="face-portrait face-${face}" role="img" aria-label="${faceLabel[face]} face"><i></i><i></i><b></b></span>`;}
function self(){return view?.players.find(player=>player.id===view?.selfId);}
function toast(message:string){document.querySelector('.toast')?.remove();const node=document.createElement('div');node.className='toast';node.textContent=message;(document.querySelector('dialog[open]')??document.body).append(node);setTimeout(()=>node.remove(),4000);}
function setLightMode(mode:'day'|'night'){lightMode=mode;localStorage.setItem('zorvyx-light',mode);scene?.setLighting(mode);document.querySelectorAll('[data-light]').forEach(node=>{const selected=(node as HTMLElement).dataset.light===mode;node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected));});}
function togglePause(){if(view?.phase!=='active')return;paused=!paused;keys.clear();if(paused){sendMove();mapOpen=false;}playSound('click');renderHud();}
async function api(path:string,method='GET',payload?:unknown){
  const timingRequest = (payload as {action?:{kind?:string}}|undefined)?.action?.kind === 'move'
  const timing=timingRequest && sessionStorage.getItem('zorvyxTiming') === '1'
  const start = performance.now()
  const response=await fetch(path,{method,signal:timingRequest||path.startsWith('/api/room?')?AbortSignal.timeout(4000):undefined,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:payload?JSON.stringify(payload):undefined});
  if(response.status>=500)throw Error('Temporary server failure')
  const data=await response.json();
  if(timing){
    const totalMs = Math.round(performance.now()-start)
    const raw = response.headers.get('X-Move-Timing')
    try {
      const server = raw ? JSON.parse(raw) : null
      console.info('[movement]', {status:response.status,totalMs,...server,
        networkAndBrowserEstimateMs:server ? totalMs-server.workerMs : null})
    } catch { console.info('[movement]', {totalMs,status:response.status}) }
  }
  if(!response.ok)throw new Error(data.error??'Please try again');return data;
}

function beginCorrection(target:Pos,local:Pos){
   let match=rollback.length-1
   while(match>=0){const p=rollback[match];if(p.floor===target.floor&&Math.hypot(p.x-target.x,p.z-target.z)<.00001)break;match--}
   rollback=match<0?[target]:[target,...rollback.slice(match+1)]
   let prev=local,distance=0
   for(let i=rollback.length-1;i>=0;i--){
     const q=rollback[i];distance+=Math.hypot(q.x-prev.x,q.z-prev.z);prev=q
   }
   correctionSpeed=Math.max(.1,distance/.28)
   reconcileOnNext=false
}
function acceptState(next:View){
 if(view&&next.revision<view.revision)return
 const me=next.players.find(p=>p.id===next.selfId)
 if(!me)return leave()
 if(chat?.code!==code||chat.self!==next.selfId){
  chat?.destroy()
  chat=roomChat(code,token,next.selfId,()=>{keys.clear();if(view?.phase==='active')sendMove()})
 }
 void chat.sync(next.chatSeq)
 offset=next.serverTime-Date.now()
 confirmedPosition=next.phase==='active'?{x:me.x,z:me.z,floor:me.floor}:null
 if(!predictedPosition||!confirmedPosition||me.caught||me.ride||self()?.ride){
   predictedPosition=confirmedPosition&&{...confirmedPosition}
   trail.clear();rollback=[];moveQueued=false
 }else if(reconcileOnNext){
   beginCorrection(confirmedPosition,predictedPosition)
 }
 reconcileOnNext=false
 const prev=view;view=next
 if(prev?.phase==='active'){
 for(const i of next.broken){
  const door=doors[i]
  if(prev.broken.includes(i)||door.floor!==me.floor)continue
  const distance=Math.hypot(door.x-me.x,door.z-me.z)
  if(distance<20)playSound('door',1-distance/24,0,.94+Math.random()*.12)
 }
 const before=prev.players.find(p=>p.id===next.selfId)
 if(me.ride&&!before?.ride)playSound('lift')
 if(me.caught&&!before?.caught){playSound('caught');playSound('snarl',.9)}
 if(me.cursed&&next.players.some(p=>p.caught&&prev.players.some(old=>old.id===p.id&&!old.caught)))playSound('snarl',.82,0,.87)
 if(next.phase==='ended')playSound('win')
 }

 if(prev?.phase==='ended'&&next.phase==='ended')return
 if(scene&&next.phase==='active'){scene.update(next);if(prev?.players.length!==next.players.length||prev.players.some((p,i)=>p.caught!==next.players[i]?.caught))renderHud();return}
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
  const me=predictedPosition;if(!me||view?.phase!=='active'||reconcileOnNext||rollback.length)return;
  if(moveBusy){moveQueued=true;return;}
  const distance=trail.distance()
  const batch=trail.take()
  if(!batch)return
  const moveCode=code,moveToken=token,moveFloor=confirmedPosition?.floor
  moveQueued=trail.points.length>0
  lastMove=performance.now();moveBusy=true;
  inFlightDistance=distance-trail.distance()
  const delivery={moveId:crypto.randomUUID(),origin:batch.origin}
  const active=()=>code===moveCode&&token===moveToken&&view?.phase==='active'&&!self()?.caught&&!self()?.ride
  void deliverMove(async()=>{
    try{return await api('/api/action','POST',{code:moveCode,compact:1,action:batch.action,delivery})}
    catch(error){
      if(sessionStorage.getItem('zorvyxTiming')==='1')console.warn('[movement]',error instanceof Error?error.message:'Request failed')
      throw error
    }
  },active).then(packet=>{
    if(active())prediction.observe(performance.now()-lastMove)
    if(code!==moveCode||token!==moveToken||view?.phase!=='active'||packet.revision<view.revision)return
    const next=unpackMove(packet,view)
    if(code===moveCode&&token===moveToken&&view?.phase==='active'){if(next.players.find(player=>player.id===next.selfId)?.floor!==moveFloor)playSound('stairs');acceptState(next);}
  }).catch((err)=>{if(code===moveCode&&token===moveToken&&view?.phase==="active"){
    rollback=trail.reject(batch)
    moveQueued=false;reconcileOnNext=true
    // A definite rejection did not commit. For an ambiguous network failure wait for a fresh snapshot.
    if(err instanceof Error && ['Blocked','Too fast','Invalid path'].includes(err.message)){
      keys.clear()
      if(confirmedPosition&&predictedPosition)beginCorrection(confirmedPosition,predictedPosition)
    }
    void poll();}}).finally(()=>{
    inFlightDistance=0;moveBusy=false;if(!reconcileOnNext&&moveQueued){moveQueued=false;sendMove();}
  });
}
async function enter(mode:'create'|'join'){
  playSound('click');
  const name=(document.querySelector<HTMLInputElement>('#player-name')?.value??'').trim();
  const room=(document.querySelector<HTMLInputElement>('#room-code')?.value??'').trim().toUpperCase();
  if(name.length<2){toast('Please enter at least 2 letters for your name.');return;}
  try{
    const appearance={map:document.querySelector<HTMLSelectElement>('#map-choice')?.value,look:JSON.parse(document.querySelector<HTMLInputElement>('#look')?.value??'[]'),outfit:document.querySelector<HTMLSelectElement>("#outfit")?.value,face:selectedFace,suitColor:selectedSuitColor};
    const data=await api(mode==='create'?'/api/rooms':'/api/rooms/join','POST',mode==='create'?{name,...appearance}:{name,code:room,...appearance});
    code=data.code;token=data.token;playerName=name;
    sessionStorage.setItem(roomKey,code);sessionStorage.setItem(tokenKey,token);sessionStorage.setItem('zorvyx-name',name);sessionStorage.setItem('zorvyx-face',selectedFace);sessionStorage.setItem('zorvyx-suit',selectedSuitColor);
    acceptState(data.state);
  }catch(error){toast((error as Error).message);}
}
function leave(){chat?.destroy();chat=undefined;releaseMap();prediction=new PredictionWindow();trail.clear();rollback=[];reconcileOnNext=false;code='';token='';view=null;confirmedPosition=null;predictedPosition=null;mapOpen=false;moveQueued=false;paused=false;keys.clear();scene?.destroy();scene=null;sessionStorage.removeItem(roomKey);sessionStorage.removeItem(tokenKey);render();}
function exitGame(){
  const leavingCode=code,leavingToken=token;
  leave();
  if(leavingCode&&leavingToken)void fetch('/api/action',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${leavingToken}`},body:JSON.stringify({code:leavingCode,action:{kind:'leave'}}),keepalive:true}).catch(()=>{});
}
function copyCode(){navigator.clipboard?.writeText(code).then(()=>toast('Room code copied. Send it to your friends.')).catch(()=>toast(`Your room code is ${code}`));}
let unmount:(()=>void)|undefined
let unmountOpenWorld:(()=>void)|undefined
let openWorldActive=false
async function enterWorld(mode:'create'|'join',codeOverride?:string){
  playSound('click');
  const rawName=(document.querySelector<HTMLInputElement>('#player-name')?.value??'').trim();
  const name=rawName||(playerName.trim().length>=2?playerName.trim():'Explorer');
  const worldName=(document.querySelector<HTMLInputElement>('#world-name')?.value??'').trim()||'Aether Reach';
  const worldCode=(codeOverride??document.querySelector<HTMLInputElement>('#room-code')?.value??'').trim().toUpperCase();
  const outfit=document.querySelector<HTMLSelectElement>('#outfit')?.value??OUTFITS[0];
  const look=JSON.parse(document.querySelector<HTMLInputElement>('#look')?.value??'[]');
  const empireColor=document.querySelector<HTMLSelectElement>('#empire-color')?.value??'cyan';
  if(name.length<2){toast('Please enter at least 2 letters for your name.');return;}
  if(mode==='join'&&worldCode.length!==6){toast('Enter a 6-character world code.');return;}
  try{
    const res=await fetch(mode==='create'?'/api/world/create':'/api/world/join',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify(mode==='create'?{name,worldName,outfit,look,empireColor}:{name,code:worldCode,outfit,look,empireColor})
    });
    const data=await res.json();
    if(!res.ok)throw new Error(data.error??'Could not enter open world');
    sessionStorage.setItem('zorvyx-name',name);
    sessionStorage.setItem('zorvyx-world-code',data.code);
    sessionStorage.setItem('zorvyx-world-token',data.token);
    playerName=name;
    unmount?.();unmount=undefined;
    if(scene){scene.destroy();scene=null;}
    setBgmMode('off');
    openWorldActive=true;
    app.innerHTML='<div style="position:fixed;inset:0;display:grid;place-items:center;background:#07111b;color:#9ef2ff;font:600 15px system-ui">Launching Aether Reach…</div>';
    const url='/open-world.js';
    const mod=await import(url);
    unmountOpenWorld=mod.mountOpenWorld(app,{
      code:data.code,token:data.token,state:data.state,revision:data.revision,
      playRecorded:(kind:'beast'|'snarl'|'door',volume:number,pan:number,rate:number)=>playSound(kind,volume,pan,rate),
      onExit:()=>{
        unmountOpenWorld?.();unmountOpenWorld=undefined;
        openWorldActive=false;
        sessionStorage.removeItem('zorvyx-world-code');
        sessionStorage.removeItem('zorvyx-world-token');
        if(location.search.includes('world='))history.replaceState(null,'',location.pathname);
        render();
      }
    });
  }catch(error){openWorldActive=false;toast((error as Error).message);render();}
}
function renderHome(){
 setBgmMode('home')
 app.replaceChildren()
 unmount=mount(app,{chart,enter,enterWorld,playerName,light:lightMode,setLight:setLightMode})
}
function renderLobby(){
  setBgmMode('lobby');
  const state=view!;
  app.innerHTML=`<div class="shell lobby-shell"><header class="site-header"><img class="room-logo" src="/zorvyx.svg" alt="ZORVYX"><button id="leave" class="text-button">Leave room</button></header><main class="lobby"><div class="lobby-head"><div class="lobby-intro"><h1>${state.map==='city'?'City District':'Grand Oakwood Manor'}</h1><p>Invite friends with the room code. One of you will hunt the rest.</p><div class="lobby-stat-row"><span><b>120</b> seconds</span><span><b>3</b> levels</span><span><b>1</b> beast</span></div></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>Copy code</small><i>⧉</i></button></div><div class="lobby-grid"><section class="panel player-panel"><div class="panel-heading"><div><span class="panel-kicker">Players</span><h2>Room lobby</h2></div><strong>${state.players.length} <small>/ 12</small></strong></div><div class="roster">${state.players.map(player=>`<div class="roster-row"><span class="avatar" data-hero="${OUTFITS.indexOf(player.outfit)}"></span><b class="roster-name" title="${escape(player.name)}">${escape(player.name)}</b><small>${player.bot?'BOT':player.id===state.host?'HOST':'PLAYER'}</small><i></i></div>`).join('')}</div><div class="panel-bottom"><p><span class="status-dot"></span>${state.players.length<5?(state.isHost?'Invite friends or add bots to reach 5':'Waiting for 5 players'):'Ready to start'}</p>${state.isHost?'<button id="add-bot" class="secondary">Add bot</button><button id="start" class="primary">Start hunt</button>':'<span>Waiting for the host…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><div><span class="panel-kicker">Ground level</span><h2>${state.map==='city'?'City map':'Manor map'}</h2></div><strong>3 <small>FLOORS</small></strong></div>${state.map==='city'?cityChart(0):chart(0)}<p>Run for two minutes. The beast wins by catching everyone. Press V to see the stairs.</p></section></div></main></div>`;
  document.querySelectorAll<HTMLElement>('[data-hero]').forEach(el=>Object.assign(el.style,el.dataset.hero==='-1'?monsterPortrait:portrait(Number(el.dataset.hero))))
  document.querySelector('#leave')?.addEventListener('click',exitGame);document.querySelector('#copy')?.addEventListener('click',copyCode);
  document.querySelector('#add-bot')?.addEventListener('click',()=>action('add-bot'));document.querySelector('#start')?.addEventListener('click',()=>action('start'));
}
function renderEnded(){
  setBgmMode('home');
  app.innerHTML=`<div class="result-screen"><div class="result-inner"><img class="room-logo" src="/zorvyx.svg" alt="ZORVYX"><div class="eyebrow">ROUND OVER</div><div class="result-symbol">✦</div><h1>${escape(view?.winner)}</h1><p>Won the hunt at ${view?.map==='city'?'City District':'Grand Oakwood Manor'}.</p><button id="leave" class="primary">Back to home</button></div></div>`;
  document.querySelector('#leave')?.addEventListener('click',exitGame);
}
function cityChart(f:number){
 return chart(f).replaceAll('Oakwood floor plan','City District route map')
 .replaceAll('Rear','Station').replaceAll('courtyard','streets').replaceAll('Conservatory','Market')
 .replaceAll('Billiard','Rooftop').replaceAll('Grand','Central').replaceAll('foyer','plaza')
 .replaceAll('Library','Arcade').replaceAll('Ballroom','Warehouse')
}
function chart(f:number){
 const labels=new Set<string>()
 const squares=plans[f].map((row,j)=>[...row].map((c,i)=>{
 if(c==='.')return ''
 const label=!labels.has(c)||stairs(c);labels.add(c)
 const pin=[1,7].includes(i)&&j===2?'<circle cx="17" cy="12" r="10" fill="#38bdf8"/><text x="11" y="17">↕</text>':''
 const lines=dirs.map(([dx,dz])=>{
 const w=opening(f,i,j,dx,dz)
 if(w===7)return ''
 const x=35+35*dx,y=35+35*dz,d=35-5*w
 return [-1,1].map(s=>`<path stroke="#8691a4" stroke-width="2" d="M${x+s*35*dz} ${y+s*35*dx}l${-s*d*dz} ${-s*d*dx}"/>`).join('')
 }).join('')
 return `<g transform="translate(${70*i} ${70*j})"><rect width="70" height="70" fill="${stairs(c)?'#66532c':'CEVG'.includes(c)?'#24463c':c==='J'?'#604663':'#202938'}"/>${lines}${pin}${label?`<text fill="#f1f5fa" font-size="12" text-anchor="middle" x="35" y="22">${(stairs(c)?(f===lower(c)?'Up':'Down'):names[c]).split(' ').map(t=>`<tspan x="35" dy="13" textLength="${Math.min(64,8*t.length)}" lengthAdjust="spacingAndGlyphs">${t}</tspan>`).join('')}</text>`:''}</g>`
 }).join('')).join('')
 const marks=doors.map((d,i)=>d.floor===f&&view?.phase==='active'&&!view.broken.includes(i)?`<circle data-door="${i}" cx="${10*d.x}" cy="${10*d.z}" r="6" fill="#ff6a1a"/>`:'').join('')
 return `<svg viewBox="-2 -2 634 424" aria-label="Oakwood floor plan">${squares}${marks}<circle cx="-50" id="locator" r="8" fill="white" stroke="#ff6a1a" stroke-width="4"/></svg>`
}
const levels=['Ground floor','Upper floor','Attic']
let mapped=0,offset=0,threeMap=false,stacked=false
type MapModule=typeof import('./manor-map')
let activeMap:ReturnType<MapModule['mount']>|undefined
let cameraState:ReturnType<MapModule['home']>|undefined
let mapGeneration=0
function releaseMap(){
 mapGeneration++
 activeMap?.destroy()
 activeMap=undefined
}
async function displayMap(hud:HTMLElement){
 releaseMap()
 const host=hud.querySelector<HTMLElement>('#plan')!
 const generation=mapGeneration
 const selection=threeMap&&stacked?-1:mapped
 hud.querySelectorAll<HTMLElement>('[data-level]').forEach(el=>{
   el.hidden=el.dataset.level==='-1'&&!threeMap
   el.setAttribute('aria-pressed',String(Number(el.dataset.level)===selection))
 })
 hud.querySelectorAll<HTMLElement>('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String((el.dataset.mode==='3')===threeMap)))
 host.classList.toggle('model-view',threeMap)
 hud.querySelector('.pause-card')?.classList.toggle('model-open',threeMap)
 const help=hud.querySelector<HTMLElement>('.route-help')!
 help.textContent=threeMap?'Drag to rotate · Scroll or pinch to zoom · Shift-drag or use two fingers to pan':'Plan your route. Keep moving to stay safe.'
 if(!__DEVELOPER__||!threeMap){host.innerHTML=view?.map==='city'?cityChart(mapped):chart(mapped);return}
 host.textContent='Loading manor…'
 try{
   const url='/manor-map.js'
   const module:MapModule=await import(url)
   if(generation!==mapGeneration||!host.isConnected||!mapOpen)return
   cameraState??=module.home(stacked)
   activeMap=module.mount(host,selection,levels,cameraState)
   if(predictedPosition&&view)activeMap.update(predictedPosition,view.broken)
 }catch{
   if(generation===mapGeneration)host.textContent='3D map unavailable. Switch to 2D or try again.'
 }
}
function elapsed(){return Date.now()+offset-(view?.startedAt??0)}
function renderHud(){
 releaseMap()
 const hud=document.querySelector<HTMLElement>('#hud')!
 const me=self()!
 const symbol=(path:string)=>`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke-width="1.7" stroke-linejoin="round"><path d="${path}"/></svg>`
 hud.innerHTML=`<div class="oakbar"><div class="agent-badge"><span class="game-face" data-hero="${me.cursed?-1:OUTFITS.indexOf(me.outfit)}"></span><div><small>${me.caught?'CAUGHT':me.cursed?'KROTHAR':'SURVIVOR'}</small><strong>${escape(me.name)}</strong></div></div><div class="location"><small>${view?.map==='city'?'CITY DISTRICT':'GRAND OAKWOOD MANOR'}</small><span id="place"></span></div><div class="clockbox"><small>TIME LEFT</small><b id="clock"></b></div><button id="map">${symbol("M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16M15 5v16")} Map <kbd>V</kbd></button><button id="menu">${symbol("M3 6h18M3 12h18M3 18h18")} Menu <kbd>Esc</kbd></button></div>
 <div class="hunt-status"><span class="status-flare"></span><span id="goal"></span></div>
 <aside class="crew-hud" aria-label="Players"><small>YOUR ROOM</small>${view!.players.map(p=>`<div class="crew-chip ${p.caught?'caught':p.cursed?'beast':''}" data-player="${p.id}"><span class="game-face" data-hero="${p.cursed?-1:OUTFITS.indexOf(p.outfit)}"></span><span>${escape(p.name)}</span><b>${p.caught?'Caught':p.cursed?'Beast':'Alive'}</b></div>`).join('')}</aside>
 <div class="oakfoot"><span id="hint"></span><span class="control-note"><kbd>W A S D</kbd> Run <i>·</i> <kbd>Shift</kbd> Walk <i>·</i> Drag to look</span></div>
 <div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div><div><button data-action="up">E ↑</button><button data-action="down">Q ↓</button><button data-action="break">F ✕</button></div></div>
 ${paused||mapOpen?`<div class="game-modal"><div class="modal-card pause-card" role="dialog" aria-modal="true" aria-label="${mapOpen?(view?.map==='city'?'City map':'Manor map'):'Game menu'}"><div class="modal-top"><span>${mapOpen?'EXPLORE THE ESTATE':'GAME SETTINGS'}</span><button id="back" aria-label="Resume game">Resume ↗</button></div>
 ${mapOpen?`<div class="map-heading"><h2>${view?.map==='city'?'City District':'Grand Oakwood Manor'}</h2>${__DEVELOPER__&&view?.map!=='city'?'<div class="map-mode" role="group" aria-label="Map view"><button data-mode="2">2D</button><button data-mode="3">3D</button></div>':''}</div><p class="route-help"></p><div class="floor-tabs">${levels.map((l,i)=>`<button class="setting-toggle" data-level="${i}" aria-pressed="${mapped===i}">${l}</button>`).join('')}<button class="setting-toggle" data-level="-1" hidden>All floors</button></div><div id="plan"></div><div class="map-legend"><span><i class="you"></i>You</span><span><i class="lift"></i>Lift</span><span><i class="stair"></i>Stairs</span><span><i class="door"></i>Breakable door</span><span class="secret-key"><i></i>Secret passage</span></div><p class="map-help">Walk onto stairs to climb. <kbd>E</kbd> Lift up · <kbd>Q</kbd> Lift down · <kbd>F</kbd> Break door</p>`:`<h2>Game menu</h2><p>Room <strong>${escape(code)}</strong> · The round keeps running.</p><div class="pause-links"><button id="sound"><small>AUDIO</small>Sound ${soundEnabled()?'on':'off'}</button><button id="light"><small>ATMOSPHERE</small>${lightMode==='day'?'Daylight':'Night'}</button><button id="photo"><small>CAPTURE</small>Save photo</button><button id="fov"><small>CAMERA</small>Field of view ${scene?.fov()}°</button></div><div class="howto"><h3>How to play</h3><p>Run with WASD. Hold Shift to walk. Drag to look. Use stairs or lifts to change floors. The beast catches survivors by getting close.</p></div>`}
 <button id="quit" class="pause-leave">Leave game <span>↗</span></button></div></div>`:''}`
 hud.querySelectorAll<HTMLElement>('[data-hero]').forEach(el=>Object.assign(el.style,el.dataset.hero==='-1'?monsterPortrait:portrait(Number(el.dataset.hero))))
 hud.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(el=>el.onclick=()=>action(el.dataset.action!))
 const bind=(id:string,fn:()=>void)=>hud.querySelector('#'+id)?.addEventListener('click',fn)
 bind('menu',togglePause);bind('map',toggleMap);bind('back',()=>{paused=mapOpen=false;renderHud()});bind('quit',exitGame)
 bind('photo',savePhoto);bind('sound',()=>{setSoundEnabled(!soundEnabled());renderHud()})
 bind('light',()=>{setLightMode(lightMode==='day'?'night':'day');renderHud()})
 bind('fov',()=>{scene?.cycleFov();renderHud()})
 if(mapOpen)void displayMap(hud)
 hud.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>{
   threeMap=__DEVELOPER__&&b.dataset.mode==='3'
   if(!threeMap){stacked=false;cameraState=undefined}
   void displayMap(hud)
 })
 hud.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b=>b.onclick=()=>{
   const f=Number(b.dataset.level)
   if(stacked!==(f===-1))cameraState=undefined
   stacked=f===-1
   if(!stacked)mapped=f
   void displayMap(hud)
 })
 hud.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>{b.onpointerdown=()=>keys.add(b.dataset.key!);b.onpointerup=b.onpointerleave=b.onpointercancel=()=>{if(keys.delete(b.dataset.key!))sendMove()}})
}
function toggleMap(){stacked=false;cameraState=undefined;playSound('click');mapped=predictedPosition?.floor??0;mapOpen=!mapOpen;paused=false;keys.clear();renderHud()}
function updateHud(p:Pos){
 const me=self()!,t=elapsed(),left=Math.max(0,Math.ceil(120-t/1000))
 const write=(id:string,value:string)=>{const e=document.getElementById(id);if(e&&e.textContent!==value)e.textContent=value}
 write('place',view?.map==='city'?['Station streets','Market level','Connected rooftops'][p.floor]:names[room(p)]+' · '+levels[p.floor])
 write('hint',me.caught?'Press Esc to leave the game':me.ride?'Lift moving…':nearbyLift(p)?[p.floor<2?'E · Go up':'',p.floor>0?'Q · Go down':''].filter(Boolean).join('   /   '):nearbyDoor(p,view!.broken)>=0?'F · Smash door':stairs(room(p))?'Keep moving to climb or go down':'Walk onto stairs to climb')
 write('clock',Math.floor(left/60)+':'+String(left%60).padStart(2,'0'))
 write('goal',me.caught?'You were caught':t<8000?'Beast released in '+Math.ceil(8-t/1000)+'s':(me.cursed?'Catch the survivors':'Avoid the beast')+' · '+view!.players.filter(q=>!q.cursed&&!q.caught).length+' left')
 if(activeMap)activeMap.update(p,view!.broken)
 else if(mapOpen)for(const i of view!.broken)document.querySelector('[data-door="'+i+'"]')?.remove()
 document.getElementById('clock')?.classList.toggle('urgent',left<=20)
 const dot=document.querySelector('#locator')
 if(dot){dot.setAttribute('visibility',mapped===p.floor?'visible':'hidden');dot.setAttribute('cx',String(p.x*10));dot.setAttribute('cy',String(p.z*10))}
}
function renderGame(){
  setBgmMode('off');
  if(!scene){app.innerHTML='<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="aim-dot" aria-hidden="true"></div><div class="game-hud" id="hud"></div></div>';scene=makeScene(document.querySelector<HTMLElement>('#scene')!);}
  scene.update(view!);renderHud();
}
function render(){
  const phase=view?.phase??'home';
  if(phase!==lastPhase){releaseMap();threeMap=stacked=false;cameraState=undefined;window.scrollTo(0,0);keys.clear();if(scene){scene.destroy();scene=null;mapOpen=false;paused=false;}}
  unmount?.();unmount=undefined
  lastPhase=phase;
  if(phase==='home')renderHome();else if(phase==='lobby')renderLobby();else if(phase==='ended')renderEnded();else renderGame();
  chat?.place()
}
async function savePhoto(){
  const image=await scene?.capture();if(!image){toast('Could not take the photo.');return;}
  if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Game photo saved.':'Could not save the photo.');return;}
  const url=URL.createObjectURL(image),link=document.createElement('a');link.href=url;link.download='zorvyx-mansion.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function makeScene(container:HTMLElement){
  let disposed=false
  const gameCharacters=new Set<THREE.Group>()
  const retiredModels=new Set<THREE.Group>()
  const poseFrustum=new THREE.Frustum(),poseMatrix=new THREE.Matrix4(),poseSphere=new THREE.Sphere()
  const world=new THREE.Scene();world.background=new THREE.Color(0x81949a);world.fog=new THREE.FogExp2(0x81949a,.003);
  const camera=new THREE.PerspectiveCamera(75,1,.1,200);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  const maxScale=Math.min(devicePixelRatio,1.25)
  let frameCost=18,sinceResize=0
  renderer.setPixelRatio(Math.min(1,maxScale));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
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
  const setFloor=view?.map==='city'?buildCity(world):buildMansion(world),sky=view?.map==='city'?()=>{}:skyline(world)
  const ambient=new THREE.HemisphereLight(0xffeedb,0x8295ab,1.45)
  const sun=new THREE.DirectionalLight(0xffdfbc,1.75);sun.position.set(12,40,36)
  sun.target.position.set(31,0,21);world.add(sun.target)
  sun.castShadow=true
  sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-41,right:41,bottom:-37,top:37,near:1,far:91})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00028;sun.shadow.normalBias=.042
  let shadowFloor=-1
  const lantern=new THREE.PointLight(0xffc079,19,13)
  world.add(ambient,sun,lantern)
  function setLighting(mode:string){
    const night=mode==='night'
    sky(night)
    world.background=new THREE.Color(night?0x101e31:0x9ebace)
    world.fog=new THREE.FogExp2(night?0x122138:0x9b9791,night?.044:.024)
    ambient.intensity=night?.61:1.55;sun.intensity=night?.79:2.12
    ambient.color.set(night?0x8ba5d3:0xfff2e1);sun.color.set(night?0x9db6fc:0xffe5c3)
    lantern.intensity=night?15:10
  }
  setLighting(lightMode)
  const meshes=new Map<string,THREE.Group>()
  const movement=new Map<string,ReturnType<typeof gait>>()
  // Use measured distance and snapshot timing so limbs keep moving between packets.
  const preview=new BotPreview()
  const beastMotion=new BeastMotion()
  const gaitTime=new Map<string,number>()
  const samples=new Map<string,{x:number,z:number,time:number,speed:number,received:number}>()
  const shade=document.createElement('canvas');shade.width=shade.height=64
  const brush=shade.getContext('2d')!,gradient=brush.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'#090505dc');gradient.addColorStop(1,'#09050500');brush.fillStyle=gradient;brush.fillRect(0,0,64,64)
  const contact=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shade),transparent:true,depthWrite:false})
  setManorAudio(true)
  let nextCreak=performance.now()+5500,nextGrowl=0,lastSecond=0,foot=1
  let previous=performance.now(),lastPulse=0,released=false
  function update(next:View){
    preview.reset(next,performance.now())
    const beast=next.players.find(p=>p.cursed)
    if(beast)beastMotion.update(beast,next.tick,performance.now(),beast.bot?4.1:6)
    for(const p of next.players){
      if(p.id===next.selfId)continue
      const old=samples.get(p.id)
      const time=next.serverTime
      if(!old)samples.set(p.id,{x:p.x,z:p.z,time,speed:0,received:performance.now()})
      else if(time>old.time){
       const d=Math.hypot(p.x-old.x,p.z-old.z)
       if(d>.015){
        const elapsed=Math.max(40,time-old.time)
        const speed=Math.min(p.cursed?6:5,d*1000/elapsed)
        samples.set(p.id,{x:p.x,z:p.z,time,received:performance.now(),speed:old.speed?old.speed*.32+speed*.68:speed})
       }else if(time-old.time>390)old.speed=0
      }
      if(meshes.has(p.id))continue
      const n=OUTFITS.indexOf(p.outfit)
      const charId=p.cursed?0:n+1
      const model=asset(charId,p.look)
      if(p.cursed){model.scale.setScalar(.84)}
      movement.set(p.id,gait(model))
      model.rotation.y=Math.PI
      const mesh=new THREE.Group();mesh.add(model);world.add(mesh);meshes.set(p.id,mesh)
      void createCharacterGlbInstance(charId).then(glb=>{
       if(disposed||!meshes.has(p.id)){disposeCharacterGlbInstance(glb);return}
       prepareGameCharacter(glb,p.cursed)
       gameCharacters.add(glb);retiredModels.add(model)
       if(p.cursed)glb.scale.setScalar(.84)
       glb.rotation.y=Math.PI
       mesh.remove(model);mesh.add(glb);movement.set(p.id,animateCharacterGlb(glb,p.cursed))
      }).catch(()=>{})
      const r=p.cursed?2.3:.96
      const shadow=new THREE.Mesh(new THREE.PlaneGeometry(r,r*.86),contact)
      shadow.rotation.x=-Math.PI/2;shadow.position.y=.052;mesh.add(shadow)
      mesh.position.set(p.x,elevation(p),p.z)
    }
    for(const [id,m] of meshes)m.visible=next.players.some(p=>p.id===id&&!p.caught)
  }
  function rideHeight(p:View['players'][number]){
    if(!p.ride)return 0
    const t=THREE.MathUtils.clamp(1-(p.ride.end-Date.now()-offset)/1700,0,1)
    return (p.ride.to-p.floor)*height*t*t*(3-2*t)
  }
  function frame(now:number){
    const duration=now-previous
    const dt=THREE.MathUtils.clamp(duration/1000,0,.12);previous=now
    if(duration>0&&duration<600)frameCost+=.105*(duration-frameCost)
    if(now-sinceResize>(frameCost>35?600:1800)){
     const ratio=renderer.getPixelRatio()
     const next=THREE.MathUtils.clamp(ratio+(frameCost>35?-.17:frameCost<18?.08:0),.65,maxScale)
     if(Math.abs(next-ratio)>.01)renderer.setPixelRatio(next)
     sinceResize=now
    }
    const p=predictedPosition,me=self()
    if(!p||!me||!view)return
    const age=elapsed(),second=Math.ceil(120-age/1000)
    if(!released&&age>8000){
      released=true
      nextGrowl=now+5000
      if(age<10500)playSound('beast')
    }
    if(!me.caught&&second!==lastSecond&&second>0&&second<=10)playSound('tick',.72)
    lastSecond=second
    if(now>nextCreak){
      playSound('creak',.48,Math.random()*1.6-.8,.79+p.floor*.16)
      nextCreak=now+8500+Math.random()*11500
    }
    const beast=view.players.find(a=>a.cursed)
    if(released&&!me.cursed&&!me.caught&&beast&&beast.floor===p.floor){
      const distance=Math.hypot(beast.x-p.x,beast.z-p.z)
      if(distance<15&&now>nextGrowl){
        const side=((beast.x-p.x)*Math.cos(yaw)-(beast.z-p.z)*Math.sin(yaw))/Math.max(1,distance)
        playSound('snarl',.68-distance*.034,side*.88,.78)
        nextGrowl=now+6500+Math.random()*4500
      }
      if(distance<12&&now-lastPulse>410+distance*53){playSound('heartbeat');lastPulse=now}
    }
    const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
    const u=down('d','arrowright')-down('a','arrowleft'),v=down('s','arrowdown')-down('w','arrowup')
    if(!reconcileOnNext&&rollback.length)correct(p,rollback,correctionSpeed*dt,view.broken)
    else if(!reconcileOnNext&&!paused&&!mapOpen&&!me.caught&&!me.ride&&(!me.cursed||elapsed()>8000)&&(u||v)){
      const outstanding=inFlightDistance+trail.distance()
      const d=prediction.step(dt*(keys.has('shift')?(me.cursed?1.95:1.55):stairs(room(p))?3.1:me.cursed?6:5),outstanding,inFlightDistance)/Math.hypot(u,v)
      const x=p.x+d*(u*Math.cos(yaw)+v*Math.sin(yaw)),z=p.z+d*(v*Math.cos(yaw)-u*Math.sin(yaw))
      const q=walk(p,x,z,view.broken)??walk(p,p.x,z,view.broken)??walk(p,x,p.z,view.broken)
      if(q&&d>0){
        stepDistance+=Math.hypot(q.x-p.x,q.z-p.z)
        const climbing=stairs(room(q)),quiet=keys.has('shift')
        const stride=quiet?.7:climbing?.77:me.cursed?1.68:1.32
        if(stepDistance>=stride){
          stepDistance%=stride
          foot=-foot
          const cue=me.cursed?'stomp':climbing?'stairs':quiet?'step':'run'
          playSound(cue,quiet?.63:.84,foot*.12,1+foot*.035)
        }
        trail.record(p,q,view.broken)
        Object.assign(p,q)
      }
      if(now-lastMove>=140)sendMove()
    }
    camera.position.set(p.x,elevation(p)+rideHeight(me)+(me.cursed?2.38:1.67),p.z)
    camera.rotation.set(pitch,yaw,0,'YXZ');camera.updateMatrixWorld()
    poseFrustum.setFromProjectionMatrix(poseMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const fraction=preview.sample(now,view.selfId,p)
    for(const other of view.players){
      const mesh=meshes.get(other.id);if(!mesh)continue
      mesh.visible=!other.caught&&Math.abs(elevation(other)-elevation(p))<4.5&&Math.hypot(other.x-p.x,other.z-p.z)<25
      if(!mesh.visible){mesh.position.set(other.x,elevation(other)+rideHeight(other),other.z);continue}
      const sample=samples.get(other.id)!
      const target=other.cursed?beastMotion.target(other,p,now,view.broken,!!other.ride):other.bot?preview.target(other,fraction):other
      const dx=target.x-mesh.position.x,dz=target.z-mesh.position.z
      const dist=Math.hypot(dx,dz)
      if(dist>.045){
       const angle=Math.atan2(-dx,-dz)-mesh.rotation.y
       mesh.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-16*dt))
      }
      const speed=other.bot?(other.cursed?4.1:3.65):now-sample.received<750?sample.speed:0
      const pace=remoteStep(dist,dt,speed)
      if(dist>.001){
       mesh.position.x+=dx*pace/dist;mesh.position.z+=dz*pace/dist
      }
      // Match the elevation to the interpolated position on the stairs. Following
      // the latest packet height here made runners float ahead of the treads.
      const ground={floor:other.floor,x:mesh.position.x,z:mesh.position.z}
      const y=stairs(room(ground))?elevation(ground):elevation(other)
      mesh.position.y=THREE.MathUtils.damp(mesh.position.y,y+rideHeight(other),22,dt)
      // Distant runners still move every frame. Only sample their limb poses less frequently.
      const poseDt=(gaitTime.get(other.id)??0)+dt
      poseSphere.center.copy(mesh.position);poseSphere.center.y+=other.cursed?1.7:.9
      poseSphere.radius=other.cursed?3.5:1.5
      const interval=poseInterval(Math.hypot(target.x-p.x,target.z-p.z),poseFrustum.intersectsSphere(poseSphere))
      if(poseDt<interval){
        gaitTime.set(other.id,poseDt)
      }else{
        movement.get(other.id)?.(poseDt,other.ride?0:Math.min(other.cursed?6:5,pace/Math.max(dt,.001)))
        gaitTime.set(other.id,0)
      }
    }
    const dy=rideHeight(me)

    if(shadowFloor!==p.floor){
     renderer.shadowMap.needsUpdate=true
     shadowFloor=p.floor
    }
    camera.position.set(p.x,elevation(p)+dy+(me.cursed?2.38:1.67),p.z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    setFloor(p.floor,view.broken,camera,me.ride?p.x:undefined,dy)
    lantern.position.copy(camera.position);updateHud(p)
    renderer.render(world,camera)
  }
  const resize=()=>{renderer.setSize(container.clientWidth,container.clientHeight,false);camera.aspect=container.clientWidth/container.clientHeight;camera.updateProjectionMatrix()}
  const observer=new ResizeObserver(resize);observer.observe(container);resize()
  renderer.setAnimationLoop(frame)
  return {update,setLighting,fov:()=>camera.fov,cycleFov(){camera.fov=camera.fov===85?65:camera.fov+10;camera.updateProjectionMatrix()},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.9))},
    destroy(){observer.disconnect();renderer.setAnimationLoop(null)
      setManorAudio(false)
      disposed=true
      // Instances share cached geometry/textures. Dispose their private resources only.
      for(const glb of gameCharacters){glb.removeFromParent();disposeCharacterGlbInstance(glb)}
      gameCharacters.clear()
      for(const model of retiredModels)world.add(model)
      retiredModels.clear();meshes.clear();movement.clear();samples.clear();gaitTime.clear()
      world.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh){o.geometry.dispose();o.material.map?.dispose();o.material.roughnessMap?.dispose();o.material.dispose()}})
      sun.shadow.dispose();renderer.dispose();container.remove()
    }}
}
document.addEventListener('keydown',e=>{
 if(view?.phase!=='active'||e.repeat)return
 const k=e.key.toLowerCase()
 if(k==='escape'){if(mapOpen)toggleMap();else togglePause();return}
 if(k==='v')return toggleMap()
 if(!paused&&!mapOpen&&['e','f','q'].includes(k)){
 keys.clear();return void action(k==='f'?'break':k==='e'?'up':'down')
 }
 if(!paused&&!mapOpen)keys.add(k)
})
window.addEventListener('blur',()=>{keys.clear();sendMove()})
document.addEventListener('keyup',event=>{const key=event.key.toLowerCase();keys.delete(key);if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key))sendMove();});
let polling=false
async function poll(){
 if(polling||!code||!token)return
 polling=true
 try {const pollingCode=code,pollingToken=token;try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;if(code===pollingCode&&token===pollingToken)acceptState(next);}catch(error){if(code!==pollingCode||token!==pollingToken)return;const message=(error as Error).message;if(message.includes('old game')||message.includes('old map')||message.includes('Session')){leave();toast('Please make a new room for the mansion game.');}else if(!view)toast(message);}} finally { polling=false }
}
poll();setInterval(()=>{if(!openWorldActive && view?.phase!=='ended' && !(view?.phase==='active' && !reconcileOnNext && (performance.now()-lastMove<350 || (moveBusy&&performance.now()-lastMove<1200&&view.players.every(p=>p.bot||p.id===view!.selfId)))))void poll()},350);render();
const worldParam=new URLSearchParams(location.search).get('world');
if(worldParam&&/^[A-Za-z0-9]{6}$/.test(worldParam)&&!openWorldActive){
  setTimeout(()=>void enterWorld('join',worldParam.toUpperCase()),150);
}


