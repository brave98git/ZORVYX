import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { STATIONS, canMove, FACES, OUTFITS, SUIT_COLORS, type Card, type Face, type Outfit, type StationId, type SuitColor, type Trade } from '../../../packages/game/src/index';
import { OUTFITS as wardrobeOutfits } from './wardrobe.js';
import { paintingCanvas, paintingUrl } from './paintings';
import css from './style.css';
import { buildMansion, FLOOR_HEIGHT } from './mansion';
import { playSound, setSoundEnabled, soundEnabled } from './audio';
import { buildHeroCharacter, buildMonsterCharacter } from './character-models';

const style=document.createElement('style');style.textContent=css;document.head.append(style);
type ViewPlayer={id:string;name:string;x:number;z:number;floor:number;bot:boolean;face:Face;suitColor:SuitColor;outfit?:Outfit;cursed?:boolean;cards:Card[];goal?:StationId};
type View={code:string;host:string;phase:'lobby'|'active'|'ended';updatedAt:number;revision:number;players:ViewPlayer[];roomCards:Record<StationId,Card[]>;trades:Trade[];winner:string|null;selfId:string;isHost:boolean;handLimit:number;goal?:StationId};
const app=document.querySelector<HTMLDivElement>('#app')!;
let view:View|null=null,scene:ReturnType<typeof makeScene>|null=null;
let code=sessionStorage.getItem('zorvyx-code')??'',token=sessionStorage.getItem('zorvyx-token')??'',playerName=sessionStorage.getItem('zorvyx-name')??'';
// Keep the chosen face/badge across rooms. The lobby only shows the badge and
// name, but the same face is sent to the server and used by every player model.
const savedFace=sessionStorage.getItem('zorvyx-face') as Face;
const savedSuitColor=sessionStorage.getItem('zorvyx-suit') as SuitColor;
const selectedFace:Face=FACES.includes(savedFace)?savedFace:'smile';
const selectedSuitColor:SuitColor=SUIT_COLORS.includes(savedSuitColor)?savedSuitColor:'sunny';
let selectedCardId='',selectedTakeId='',selectedTraderId='',helpOpen=false,mapOpen=false,cardsOpen=false,paused=false,inspectOpen:StationId|null=null;
let lightMode: 'day' | 'night' = localStorage.getItem('zorvyx-light') === 'night' ? 'night' : 'day';
let busy=false,lastMove=0,moveBusy=false,moveQueued=false,reconcileOnNext=false,lastPhase='';
let lastHudKey:string|null=null;
let confirmedPosition:{x:number;z:number;floor:number}|null=null;
let predictedPosition:{x:number;z:number;floor:number}|null=null;
const keys=new Set<string>();
const faceEmoji:Record<Face,string>={smile:'😄',wink:'😉',silly:'😜',cool:'😎',surprised:'😲'};
const faceLabel:Record<Face,string>={smile:'Happy',wink:'Wink',silly:'Silly',cool:'Cool',surprised:'Wow'};
const suitHex:Record<SuitColor,number>={sunny:0xffc44d,pink:0xff70aa,mint:0x53e2af,blue:0x66b9ff,purple:0xb397ff};
const piecePosition=['0% 0%','100% 0%','0% 100%','100% 100%'];

function escape(value:unknown){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function faceBadge(face:Face){return `<span class="face-portrait face-${face}" role="img" aria-label="${faceLabel[face]} face"><i></i><i></i><b></b></span>`;}
function self(){return view?.players.find(player=>player.id===view?.selfId);}
function nearRoom(){const me=confirmedPosition??self();return STATIONS.find(station=>me&&station.floor===me.floor&&Math.hypot(me.x-station.x,me.z-station.z)<4);}
function nearbyPlayers(){const me=self(),position=confirmedPosition??me;return view?.players.filter(player=>me&&position&&player.id!==me.id&&player.floor===position.floor&&Math.hypot(position.x-player.x,position.z-player.z)<3.5)??[];}
function toast(message:string){document.querySelector('.toast')?.remove();const node=document.createElement('div');node.className='toast';node.textContent=message;document.body.append(node);setTimeout(()=>node.remove(),4000);}
function setLightMode(mode:'day'|'night'){lightMode=mode;localStorage.setItem('zorvyx-light',mode);scene?.setLighting(mode);document.querySelectorAll('[data-light]').forEach(node=>{const selected=(node as HTMLElement).dataset.light===mode;node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected));});}
function togglePause(){if(view?.phase!=='active')return;paused=!paused;keys.clear();if(paused){sendMove();mapOpen=false;helpOpen=false;inspectOpen=null;}playSound('click');renderHud();}
async function api(path:string,method='GET',payload?:unknown){
  const response=await fetch(path,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:payload?JSON.stringify(payload):undefined});
  const data=await response.json();if(!response.ok)throw new Error(data.error??'Please try again');return data;
}
function hudKey(state:View){
  if(state.phase!=='active')return state.phase;
  const me=state.players.find(player=>player.id===state.selfId);
  if(!me)return 'missing-player';
  const position=confirmedPosition??me;
  const room=STATIONS.find(station=>station.floor===position.floor&&Math.hypot(position.x-station.x,position.z-station.z)<4);
  const nearby=state.players.filter(player=>player.id!==me.id&&player.floor===position.floor&&Math.hypot(position.x-player.x,position.z-player.z)<3.5);
  return JSON.stringify({
    cards:me.cards,goal:me.goal,floor:me.floor,room:room?.id,
    pile:room?state.roomCards[room.id]:null,
    roomCounts:STATIONS.map(station=>state.roomCards[station.id].length),
    nearby:nearby.map(player=>({id:player.id,name:player.name,cards:player.cards})),
    trades:state.trades
  });
}
function acceptState(next:View){
  if(view&&next.revision<view.revision)return;
  const incoming=next.players.find(player=>player.id===next.selfId);
  confirmedPosition=next.phase==='active'&&incoming?{x:incoming.x,z:incoming.z,floor:incoming.floor}:null;
  if(!confirmedPosition||!predictedPosition||predictedPosition.floor!==confirmedPosition.floor||reconcileOnNext)predictedPosition=confirmedPosition&&{...confirmedPosition};
  reconcileOnNext=false;view=next;
  if(scene&&next.phase==='active'&&lastHudKey===hudKey(next)){scene.update(next);updateMinimap();}
  else render();
}
async function action(kind:string,extra:Record<string,unknown>={}){
  if(!view||busy)return;busy=true;
  const actionCode=code,actionToken=token;
  try{const next=await api('/api/action','POST',{code,action:{kind,...extra}});if(code===actionCode&&token===actionToken){acceptState(next);if(kind==='collect')playSound('card');else if(kind==='offer-trade'||kind==='accept-trade')playSound('trade');else if(kind==='claim')playSound('win');}}
  catch(error){if(code===actionCode&&token===actionToken)toast((error as Error).message);}
  finally{busy=false;}
}
function sendMove(){
  const me=predictedPosition;if(!me||view?.phase!=='active')return;
  if(moveBusy){moveQueued=true;return;}
  if(confirmedPosition&&confirmedPosition.floor===me.floor&&Math.hypot(me.x-confirmedPosition.x,me.z-confirmedPosition.z)<.03)return;
  const moveCode=code,moveToken=token,moveFloor=me.floor,x=me.x,z=me.z;
  lastMove=performance.now();moveBusy=true;
  void api('/api/action','POST',{code,action:{kind:'move',x,z}}).then((next:View)=>{
    if(code===moveCode&&token===moveToken&&view?.phase==='active'){if(next.players.find(player=>player.id===next.selfId)?.floor!==moveFloor)playSound('stairs');acceptState(next);}
  }).catch(()=>{if(code===moveCode&&token===moveToken){reconcileOnNext=true;void poll();}}).finally(()=>{
    moveBusy=false;if(!reconcileOnNext&&(moveQueued||predictedPosition&&confirmedPosition&&predictedPosition.floor===confirmedPosition.floor&&Math.hypot(predictedPosition.x-confirmedPosition.x,predictedPosition.z-confirmedPosition.z)>.03)){moveQueued=false;sendMove();}
  });
}
function collectNearbyCard(){
  const room=nearRoom(),me=self();
  if(!room||!view||!me){toast('Walk into a room with a card sign first.');return;}
  if(me.cards.length>=view.handLimit){toast('Your hand is full. Drop or trade a card first.');return;}
  const pile=view.roomCards[room.id]??[];
  const wanted=pile.find(card=>card.painting===me.goal&&!me.cards.some(owned=>owned.painting===me.goal&&owned.piece===card.piece));
  const card=wanted??pile[0];
  if(!card){toast('No cards left in this room. Try another room.');return;}
  action('collect',{station:room.id,cardId:card.id});
}
async function enter(mode:'create'|'join'){
  playSound('click');
  const name=(document.querySelector<HTMLInputElement>('#player-name')?.value??'').trim();
  const room=(document.querySelector<HTMLInputElement>('#room-code')?.value??'').trim().toUpperCase();
  if(name.length<2){toast('Please enter at least 2 letters for your name.');return;}
  try{
    const appearance={face:selectedFace,suitColor:selectedSuitColor};
    const data=await api(mode==='create'?'/api/rooms':'/api/rooms/join','POST',mode==='create'?{name,...appearance}:{name,code:room,...appearance});
    code=data.code;token=data.token;playerName=name;
    sessionStorage.setItem('zorvyx-code',code);sessionStorage.setItem('zorvyx-token',token);sessionStorage.setItem('zorvyx-name',name);sessionStorage.setItem('zorvyx-face',selectedFace);sessionStorage.setItem('zorvyx-suit',selectedSuitColor);
    acceptState(data.state);
  }catch(error){toast((error as Error).message);}
}
function leave(){code='';token='';view=null;confirmedPosition=null;predictedPosition=null;moveQueued=false;paused=false;keys.clear();scene?.destroy();scene=null;sessionStorage.removeItem('zorvyx-code');sessionStorage.removeItem('zorvyx-token');render();}
function exitGame(){
  const leavingCode=code,leavingToken=token;
  leave();
  if(leavingCode&&leavingToken)void fetch('/api/action',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${leavingToken}`},body:JSON.stringify({code:leavingCode,action:{kind:'leave'}}),keepalive:true}).catch(()=>{});
}
function copyCode(){navigator.clipboard?.writeText(code).then(()=>toast('Room code copied. Send it to your friends.')).catch(()=>toast(`Your room code is ${code}`));}
function cardArt(card:Card){return `background-image:url('${paintingUrl(card.painting)}');background-position:${piecePosition[card.piece]}`;}
function cardName(card:Card){return STATIONS.find(station=>station.id===card.painting)!.painting;}
function cardButton(card:Card,context:'hand'|'pile'|'trade'){
  const selected=context==='hand'?selectedCardId===card.id:context==='trade'?selectedTakeId===card.id:false;
  const attribute=context==='hand'?'data-hand-card':context==='trade'?'data-take-card':'data-collect-card';
  return `<button class="picture-card ${selected?'selected':''}" ${attribute}="${card.id}" title="${escape(cardName(card))}, piece ${card.piece+1}"><span class="picture-card-art" style="${cardArt(card)}"></span><span class="picture-card-info"><b>${escape(cardName(card))}</b><small>Piece ${card.piece+1}/4</small></span></button>`;
}
function renderHome(){
  app.innerHTML=`<div class="shell home-shell horror-home-shell">
    <header class="site-header home-nav"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><nav aria-label="Main navigation"><a href="#how-it-works">HOW IT WORKS</a><a href="#survive">SURVIVE THE NIGHT</a></nav><span class="header-status"><i></i>LIVE / MULTIPLAYER</span></header>
    <main class="horror-home">
      <section class="horror-hero">
        <div class="hero-copy horror-copy">
          <div class="eyebrow"><span class="line"></span>ASYMMETRIC HORROR / 5–12 PLAYERS</div>
          <h1>ONE OF YOU<br><em>IS CURSED.</em></h1>
          <p class="hero-lede">A beast is inside the mansion. One player is chosen in secret. The rest must move, hide, and keep each other alive until the doors unlock.</p>
          <div class="hero-actions"><a class="primary hero-cta" href="#play">ENTER THE MANSION <span>↗</span></a><span class="hero-note"><b>NO INSTALL</b><br>Play in your browser</span></div>
          <div class="threat-line"><span class="pulse-dot"></span><span>THE CURSE IS RANDOMISED EVERY ROUND</span><span class="line-fill"></span></div>
        </div>
        <div class="hero-visual">
          <div class="visual-bezel"><div class="visual-core"><figure class="game-preview"><img src="/game-preview.jpg" alt="Dark mansion interior preview" width="1264" height="712"><figcaption><span>THE MANSION / 02:17 AM</span><b>FLOOR 01 · SIGNAL LOST</b></figcaption></figure><div class="visual-readout"><span>BEAST STATUS</span><strong>UNKNOWN</strong><i></i></div></div></div>
          <div class="orbit orbit-a"></div><div class="orbit orbit-b"></div>
        </div>
      </section>
      <section class="bento-strip" id="how-it-works"><article class="bento-card bento-wide"><span class="bento-index">01 / FIND THE CLUES</span><h2>Every room remembers.</h2><p>Search the mansion for evidence, keys, and the route to safety. Keep moving when the lights go out.</p><span class="bento-mark">◌</span></article><article class="bento-card"><span class="bento-index">02 / TRUST NO ONE</span><h2>Someone is changing.</h2><p>Read the room. The cursed player looks like everyone else.</p><span class="bento-mark">◒</span></article><article class="bento-card"><span class="bento-index">03 / GET OUT</span><h2>Survive together.</h2><p>Reach the exit before the beast reaches you.</p><span class="bento-mark">↗</span></article></section>
      <section class="play-zone" id="play"><div class="play-heading"><div class="eyebrow">MAKE A ROOM / JOIN A CREW</div><h2>READY TO RUN?</h2><p>Choose your lighting, enter a name, and bring your friends into the mansion.</p></div><section class="access-card"><div class="card-top"><span>YOUR ENTRY PASS</span><span><i class="pulse-dot"></i> GAME LIVE</span></div><h3>Start a round</h3><p>Host a room or join one with a six-letter code. Computer players are available for practice.</p>
        <div class="home-preferences"><div><b>LIGHTING</b><div class="segmented"><button data-light="day" aria-pressed="${lightMode==='day'}" class="${lightMode==='day'?'selected':''}">DAY</button><button data-light="night" aria-pressed="${lightMode==='night'}" class="${lightMode==='night'?'selected':''}">NIGHT</button></div></div><div><b>SOUND</b><button id="home-sound" class="setting-toggle">${soundEnabled()?'ON':'OFF'}</button></div></div>
        <label>YOUR NAME<input id="player-name" maxlength="20" placeholder="Enter your name" value="${escape(playerName)}" autocomplete="nickname"></label>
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
  app.innerHTML=`<div class="shell lobby-shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i>ROOM LOBBY</span><button id="leave" class="text-button">LEAVE ROOM</button></header><main class="lobby"><div class="lobby-head"><div class="lobby-intro"><div class="eyebrow"><span class="line"></span>THE MANSION / PRIVATE ROOM</div><h1>BRING YOUR<br><em>CREW IN.</em></h1><p>Share this room code, then start the hunt together. Everyone gets four picture cards.</p><div class="lobby-stat-row"><span><b>10</b> rooms</span><span><b>2</b> floors</span><span><b>4</b> pieces</span></div></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>TAP TO COPY</small><i>⧉</i></button></div><div class="lobby-grid"><section class="panel player-panel"><div class="panel-heading"><div><span class="panel-kicker">READY CHECK</span><h2>PLAYERS IN THIS ROOM</h2></div><strong>${state.players.length} <small>/ 12</small></strong></div><div class="roster">${state.players.map(player=>`<div class="roster-row"><span class="avatar" style="--avatar-color:#${suitHex[player.suitColor].toString(16).padStart(6,'0')}">${faceBadge(player.face)}</span><b class="roster-name">${escape(player.name)}</b><small>${player.bot?'COMPUTER':player.id===state.host?'HOST':'PLAYER'}</small><i></i></div>`).join('')}</div><div class="panel-bottom"><p><span class="status-dot"></span>${state.players.length<5?'Need 5 players to start':'Everyone is ready'}</p>${state.isHost?'<button id="add-bot" class="secondary">ADD COMPUTER</button><button id="start" class="primary">START HUNT</button>':'<span>Waiting for the host…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><div><span class="panel-kicker">YOUR MISSION</span><h2>HOW TO WIN</h2></div><strong>3 <small>STEPS</small></strong></div><div class="brief-steps"><div><b>01</b><strong>Collect</strong><p>Follow map numbers to card tables. Press E inside a room.</p></div><div><b>02</b><strong>Trade</strong><p>Swap cards with a nearby player.</p></div><div><b>03</b><strong>Match</strong><p>Complete your picture and claim its painting.</p></div></div><div class="lobby-note"><span>TIP</span> Stay together on the map and use the stairs to search both floors.</div></section></div></main></div>`;
  document.querySelector('#leave')?.addEventListener('click',exitGame);document.querySelector('#copy')?.addEventListener('click',copyCode);
  document.querySelector('#add-bot')?.addEventListener('click',()=>action('add-bot'));document.querySelector('#start')?.addEventListener('click',()=>action('start'));
}
function renderEnded(){
  app.innerHTML=`<div class="result-screen"><div class="result-inner"><div class="eyebrow">PICTURE FOUND</div><div class="result-symbol">✦</div><h1>${escape(view?.winner)} WINS</h1><p>The four picture pieces led to the matching painting.</p><button id="leave" class="primary">BACK TO HOME</button></div></div>`;
  document.querySelector('#leave')?.addEventListener('click',exitGame);
}
function puzzleHtml(goal:StationId,cards:Card[]){
  return `<div class="puzzle-grid">${([0,1,2,3] as const).map(piece=>{const card=cards.find(item=>item.painting===goal&&item.piece===piece);return `<div class="puzzle-piece ${card?'found':''}" ${card?`style="${cardArt(card)}"`:''}><span>${card?'':`?`}</span></div>`;}).join('')}</div>`;
}
function miniMapHtml(floor=self()?.floor??0,full=false){
  const me=self();return `<div class="floor-map-label">${floor===0?'GROUND FLOOR':'FIRST FLOOR'} <span>STAIRS AT CENTRE</span></div><div class="mansion-mini-map ${full?'full':''}" id="${full?`floor-map-${floor}`:'minimap'}"><div class="mini-hall"></div><div class="mini-stairs" title="Stairs between floors">⇅</div>${STATIONS.filter(station=>station.floor===floor).map(station=>`<div class="mini-room" style="left:${((station.x+24)/48)*100}%;top:${((station.z+15)/20)*100}%;--room-color:#${station.color.toString(16).padStart(6,'0')}" title="${escape(station.name)}: ${view!.roomCards[station.id].length} cards"><span class="mini-card-count">${view!.roomCards[station.id].length}</span></div>`).join('')}${view!.players.filter(player=>player.floor===floor).map(player=>`<div class="mini-player ${player.id===me?.id?'self':''}" data-player-id="${escape(player.id)}" style="left:${((player.x+24)/48)*100}%;top:${((player.z+15)/20)*100}%"></div>`).join('')}</div>`;
}
function updateMinimap(){
  document.querySelectorAll<HTMLElement>('.mini-player[data-player-id]').forEach(marker=>{
    const player=view?.players.find(item=>item.id===marker.dataset.playerId);
    if(player){marker.style.left=`${((player.x+24)/48)*100}%`;marker.style.top=`${((player.z+15)/20)*100}%`;}
  });
}
function renderHud(){
  if(!view||view.phase!=='active'||!scene)return;
  lastHudKey=hudKey(view);
  const me=self()!,room=nearRoom(),near=nearbyPlayers();
  if(selectedCardId&&!me.cards.some(card=>card.id===selectedCardId))selectedCardId='';
  const trader=near.find(player=>player.id===selectedTraderId)??near[0];
  if(trader)selectedTraderId=trader.id;else selectedTraderId='';
  if(selectedTakeId&&!trader?.cards.some(card=>card.id===selectedTakeId))selectedTakeId='';
  const pile=room?view.roomCards[room.id]??[]:[];
  const progress=me.goal?new Set(me.cards.filter(card=>card.painting===me.goal).map(card=>card.piece)).size:0;
  const hud=document.querySelector<HTMLElement>('#hud')!;
  const previousRightScroll=hud.querySelector<HTMLElement>('.game-right')?.scrollTop??0;
  hud.innerHTML=`<div class="game-top"><div class="brand"><span class="brand-mark">Z</span><span>MANSION</span></div><div class="top-center"><span class="status-dot"></span>${me.cursed?'THE BEAST IS AWAKE':'STAY SAFE'} · ${me.floor===0?'GROUND FLOOR':'FIRST FLOOR'}</div><div class="top-actions"><button id="pause-game" class="room-chip exit-chip">MENU [ESC]</button><button id="help" class="room-chip">KEYS ?</button><button id="cards-toggle" class="room-chip">CARDS ${me.cards.length}</button><button id="fov" class="room-chip">FOV ${scene.fov()}°</button><button id="overview" class="room-chip">${mapOpen?'CLOSE MAP':'SEE FULL MAP'}</button><button id="capture" class="room-chip">SAVE PHOTO</button><button id="room" class="room-chip">ROOM ${escape(code)}</button></div></div><div class="game-left"><div class="hud-box"><div class="hud-heading">MANSION MAP</div>${miniMapHtml()}</div><div class="hud-box puzzle-box"><div class="hud-heading">YOUR PICTURE <span>${progress}/4</span></div>${me.goal?puzzleHtml(me.goal,me.cards):''}<p>Collect all four matching pieces. Then find this painting in a room.</p></div></div><div class="game-right ${cardsOpen?'open':''}"><div class="hud-box hand-box"><div class="hud-heading">YOUR CARDS <span>${me.cards.length}/${view.handLimit}</span></div><div class="card-grid">${me.cards.map(card=>cardButton(card,'hand')).join('')}</div><p>Select a card to drop or trade it.</p></div>${room?`<div class="hud-box room-box"><div class="hud-heading">${escape(room.name)}</div><div class="room-picture"><img src="${paintingUrl(room.id)}" alt="Painting at ${escape(room.name)}"><div><strong>Room painting</strong><span>Compare with your picture</span></div></div><div class="room-actions"><button id="inspect" class="secondary">VIEW PAINTING</button><button id="claim" class="primary" ${progress<4?'disabled':''}>CLAIM MATCH</button></div><div class="hud-heading">CARDS HERE <span>${pile.length}</span></div><div class="card-grid pile-grid">${pile.slice(0,8).map(card=>cardButton(card,'pile')).join('')}</div>${pile.length>8?'<small>More cards here. Collect to see the next ones.</small>':''}${selectedCardId?'<button id="drop" class="text-button">DROP SELECTED CARD HERE</button>':''}</div>`:''}${trader?`<div class="hud-box trade-box"><div class="hud-heading">TRADE WITH ${escape(trader.name)}</div><div class="trader-list">${near.map(player=>`<button data-trader="${player.id}" class="${player.id===trader.id?'selected':''}">${escape(player.name)}</button>`).join('')}</div><div class="card-grid trade-grid">${trader.cards.map(card=>cardButton(card,'trade')).join('')}</div><button id="trade" class="primary" ${!selectedCardId||!selectedTakeId?'disabled':''}>OFFER SWAP</button><p>Select your card and one of their cards. Computer players swap straight away.</p></div>`:''}</div><div class="game-bottom"><div class="controls-hint"><b>WASD</b> WALK <span>•</span> <b>DRAG</b> LOOK <span>•</span> <b>E</b> PICK CARD <span>•</span> <b>F</b> CLAIM <span>•</span> <b>V</b> MAP <span>•</span> <b>?</b> ALL KEYS</div></div><div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div>${view.trades.map(trade=>{const from=view!.players.find(player=>player.id===trade.from),to=view!.players.find(player=>player.id===trade.to);return `<div class="trade-request"><b>${trade.to===me.id?`${escape(from?.name)} wants to swap cards`:`Waiting for ${escape(to?.name)} to reply`}</b><div>${trade.to===me.id?'<button class="primary" data-accept="'+trade.id+'">ACCEPT</button>':''}<button class="secondary" data-decline="${trade.id}">${trade.to===me.id?'DECLINE':'CANCEL'}</button></div></div>`;}).join('')}${helpOpen?`<div class="game-modal"><div class="modal-card"><button class="modal-close" id="close-modal">×</button><h2>GAME KEYS</h2><div class="key-guide"><span><kbd>W A S D</kbd> Walk</span><span><kbd>Drag mouse</kbd> Look around</span><span><kbd>V</kbd> Full map</span><span><kbd>WASD</kbd> Walk onto the staircase to change floors</span><span><kbd>E</kbd> Pick a card nearby</span><span><kbd>1–8</kbd> Select your card</span><span><kbd>F</kbd> Claim a painting</span><span><kbd>?</kbd> Show keys</span><span><kbd>Esc</kbd> Close</span></div><p>Map numbers show cards on your floor. Walk up the staircase to search the other floor. Walk to a CARDS HERE sign and press E to pick up. Trade with nearby players, then find the matching painting.</p></div></div>`:''}${inspectOpen?`<div class="game-modal"><div class="modal-card painting-modal"><button class="modal-close" id="close-modal">×</button><h2>${escape(STATIONS.find(station=>station.id===inspectOpen)?.name)}</h2><img src="${paintingUrl(inspectOpen)}" alt="Full painting in the room"><p>Compare this painting with the four pieces on your board.</p></div></div>`:''}`;
  const rightPanel=hud.querySelector<HTMLElement>('.game-right')!;
  rightPanel.scrollTop=previousRightScroll;
  const mapLegend=document.createElement('p');
  mapLegend.className='map-legend';
  mapLegend.textContent='Numbers show cards on this floor';
  hud.querySelector('.game-left .hud-box')?.append(mapLegend);
  const guide=document.createElement('div');
  guide.className='card-guide';
  guide.setAttribute('role','status');
  if(progress===4){
    guide.innerHTML='<b>PICTURE READY</b><span>Find the room with this painting. Press F there.</span>';
  }else if(room){
    const message=me.cards.length>=view.handLimit?'Hand full. Drop or trade one card.':pile.length?'Press E or use this button to pick up a card.':'No cards left here. Try another room or trade.';
    guide.innerHTML=`<b>${escape(room.name)} · ${pile.length} CARDS HERE</b><span>${message}</span>${pile.length&&me.cards.length<view.handLimit?'<button id="quick-collect">PICK UP CARD [E]</button>':''}`;
  }else{
    guide.innerHTML='<b>FIND CARDS</b><span>Walk into a coloured room. Map numbers show how many cards are there.</span>';
  }
  hud.append(guide);
  if(mapOpen){
    const modal=document.createElement('div');modal.className='game-modal';
    modal.innerHTML=`<div class="modal-card floor-modal"><button class="modal-close" id="close-map" aria-label="Close map">×</button><h2>MANSION MAP</h2><p>You are on the ${me.floor===0?'ground':'first'} floor. The numbers show cards in each room.</p><div class="floor-modal-grid">${[0,1].map(floor=>`<section>${miniMapHtml(floor,true)}<div class="floor-room-list">${STATIONS.filter(station=>station.floor===floor).map(station=>`<span><i style="background:#${station.color.toString(16).padStart(6,'0')}"></i>${escape(station.name)} <b>${view!.roomCards[station.id].length}</b></span>`).join('')}</div></section>`).join('')}</div><p>Walk onto the staircase to move between floors.</p></div>`;
    hud.append(modal);modal.querySelector('#close-map')?.addEventListener('click',()=>{mapOpen=false;renderHud();});
  }
  if(paused){
    const modal=document.createElement('div');modal.className='game-modal pause-overlay';
    modal.innerHTML=`<div class="modal-card pause-card" role="dialog" aria-modal="true" aria-label="Game paused"><div class="pause-overline">PROJECT ZORVYX / ${me.floor===0?'GROUND FLOOR':'FIRST FLOOR'}</div><h2>GAME PAUSED</h2><p>Your room code is <b>${escape(code)}</b>. Take a break, change the view, or leave the room.</p><button id="resume-game" class="primary pause-resume">RESUME GAME</button><div class="pause-settings"><div><strong>LIGHTING</strong><span>Choose how the mansion looks.</span><div class="segmented"><button data-light="day" aria-pressed="${lightMode==='day'}" class="${lightMode==='day'?'selected':''}">DAY</button><button data-light="night" aria-pressed="${lightMode==='night'}" class="${lightMode==='night'?'selected':''}">NIGHT</button></div></div><div><strong>SOUND</strong><span>Steps and game actions.</span><button id="toggle-sound" class="setting-toggle">${soundEnabled()?'SOUND ON':'SOUND OFF'}</button></div></div><div class="pause-links"><button id="pause-map">FULL MAP</button><button id="pause-keys">GAME KEYS</button><button id="pause-photo">SAVE PHOTO</button><button id="pause-code">COPY ROOM CODE</button></div><button id="pause-leave" class="pause-leave">LEAVE GAME</button><small>Press Esc to resume</small></div>`;
    hud.append(modal);
    modal.querySelector('#resume-game')?.addEventListener('click',togglePause);
    modal.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(button=>button.addEventListener('click',()=>{setLightMode(button.dataset.light as 'day'|'night');renderHud();}));
    modal.querySelector('#toggle-sound')?.addEventListener('click',()=>{setSoundEnabled(!soundEnabled());renderHud();});
    modal.querySelector('#pause-map')?.addEventListener('click',()=>{paused=false;mapOpen=true;renderHud();});
    modal.querySelector('#pause-keys')?.addEventListener('click',()=>{paused=false;helpOpen=true;renderHud();});
    modal.querySelector('#pause-photo')?.addEventListener('click',savePhoto);
    modal.querySelector('#pause-code')?.addEventListener('click',copyCode);
    modal.querySelector('#pause-leave')?.addEventListener('click',exitGame);
  }
  guide.querySelector('#quick-collect')?.addEventListener('click',collectNearbyCard);
  rightPanel.addEventListener('wheel',event=>{
    event.preventDefault();
    event.stopPropagation();
    rightPanel.scrollTop+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?rightPanel.clientHeight:1);
  },{passive:false});
  const lowerPanel=rightPanel.querySelector<HTMLElement>('.room-box,.trade-box');
  if(lowerPanel){
    const jump=document.createElement('button');
    jump.className='side-jump';
    jump.type='button';
    jump.textContent=room?'ROOM CARDS ↓':'TRADE CARDS ↓';
    rightPanel.querySelector('.hand-box')?.append(jump);
    jump.addEventListener('click',()=>rightPanel.scrollTo({top:lowerPanel.getBoundingClientRect().top-rightPanel.getBoundingClientRect().top+rightPanel.scrollTop-12,behavior:'smooth'}));
  }
  hud.querySelector('#help')?.addEventListener('click',()=>{helpOpen=!helpOpen;renderHud();});
  hud.querySelector('#pause-game')?.addEventListener('click',togglePause);
  hud.querySelector('#cards-toggle')?.addEventListener('click',()=>{cardsOpen=!cardsOpen;renderHud();});
  hud.querySelector('#fov')?.addEventListener('click',()=>{scene?.cycleFov();renderHud();});
  hud.querySelector('#overview')?.addEventListener('click',()=>{mapOpen=!mapOpen;renderHud();});
  hud.querySelector('#capture')?.addEventListener('click',savePhoto);
  hud.querySelector('#room')?.addEventListener('click',copyCode);
  hud.querySelector('#inspect')?.addEventListener('click',()=>{inspectOpen=room?.id??null;renderHud();});
  hud.querySelector('#claim')?.addEventListener('click',()=>room&&action('claim',{station:room.id}));
  hud.querySelector('#drop')?.addEventListener('click',()=>room&&selectedCardId&&action('drop',{station:room.id,cardId:selectedCardId}));
  hud.querySelector('#trade')?.addEventListener('click',()=>trader&&selectedCardId&&selectedTakeId&&action('offer-trade',{target:trader.id,giveCardId:selectedCardId,takeCardId:selectedTakeId}));
  hud.querySelectorAll<HTMLButtonElement>('[data-hand-card]').forEach(button=>button.addEventListener('click',()=>{selectedCardId=button.dataset.handCard!;renderHud();}));
  hud.querySelectorAll<HTMLButtonElement>('[data-take-card]').forEach(button=>button.addEventListener('click',()=>{selectedTakeId=button.dataset.takeCard!;renderHud();}));
  hud.querySelectorAll<HTMLButtonElement>('[data-collect-card]').forEach(button=>button.addEventListener('click',()=>room&&action('collect',{station:room.id,cardId:button.dataset.collectCard})));
  hud.querySelectorAll<HTMLButtonElement>('[data-trader]').forEach(button=>button.addEventListener('click',()=>{selectedTraderId=button.dataset.trader!;selectedTakeId='';renderHud();}));
  hud.querySelectorAll<HTMLButtonElement>('[data-accept]').forEach(button=>button.addEventListener('click',()=>action('accept-trade',{tradeId:button.dataset.accept})));
  hud.querySelectorAll<HTMLButtonElement>('[data-decline]').forEach(button=>button.addEventListener('click',()=>action('decline-trade',{tradeId:button.dataset.decline})));
  hud.querySelector('#close-modal')?.addEventListener('click',()=>{helpOpen=false;inspectOpen=null;renderHud();});
  hud.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(button=>{const key=button.dataset.key!;button.onpointerdown=()=>keys.add(key);button.onpointerup=()=>keys.delete(key);button.onpointerleave=()=>keys.delete(key);});
}
function renderGame(){
  if(!scene){app.innerHTML='<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="aim-dot" aria-hidden="true"></div><div class="game-hud" id="hud"></div></div>';scene=makeScene(document.querySelector<HTMLElement>('#scene')!);}
  scene.update(view!);renderHud();
}
function render(){
  const phase=view?.phase??'home';
  if(phase!==lastPhase){lastHudKey=null;if(scene){scene.destroy();scene=null;helpOpen=false;mapOpen=false;paused=false;inspectOpen=null;}}
  lastPhase=phase;
  if(phase==='home')renderHome();else if(phase==='lobby')renderLobby();else if(phase==='ended')renderEnded();else renderGame();
}
async function savePhoto(){
  const image=await scene?.capture();if(!image){toast('Could not take the photo.');return;}
  if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Game photo saved.':'Could not save the photo.');return;}
  const url=URL.createObjectURL(image),link=document.createElement('a');link.href=url;link.download='zorvyx-mansion.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function makeSurfaceTexture(kind:'noise'|'normal'|'rough'|'ao'){
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,n=Math.random()*255;
    if(kind==='normal'){data[i]=128+(n-127)*.18;data[i+1]=128+(n-127)*.18;data[i+2]=255;}
    else {const value=kind==='rough'?150+n*.35:kind==='ao'?185+n*.22:n;data[i]=data[i+1]=data[i+2]=value;}
    data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(7,7);texture.needsUpdate=true;return texture;
}
function makeEnvironment(renderer:THREE.WebGLRenderer){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const ctx=canvas.getContext('2d')!;
  const gradient=ctx.createLinearGradient(0,0,0,256);gradient.addColorStop(0,'#172b42');gradient.addColorStop(.48,'#6d8990');gradient.addColorStop(1,'#d2a977');ctx.fillStyle=gradient;ctx.fillRect(0,0,512,256);
  for(let i=0;i<90;i++){ctx.fillStyle=`rgba(255,238,190,${.15+Math.random()*.35})`;ctx.fillRect(Math.random()*512,Math.random()*150,1+Math.random()*2,1+Math.random()*2);}
  const source=new THREE.CanvasTexture(canvas);source.mapping=THREE.EquirectangularReflectionMapping;source.colorSpace=THREE.SRGBColorSpace;
  const pmrem=new THREE.PMREMGenerator(renderer);const env=pmrem.fromEquirectangular(source).texture;source.dispose();pmrem.dispose();return env;
}

function makeScene(container:HTMLElement){
  const world=new THREE.Scene();world.background=new THREE.Color(0x81949a);world.fog=new THREE.FogExp2(0x81949a,.003);
  const camera=new THREE.PerspectiveCamera(75,1,.1,200);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.style.touchAction='none';renderer.domElement.style.cursor='grab';container.append(renderer.domElement);
  let yaw=0,pitch=0,dragging=false,pointerX=0,pointerY=0,disposed=false,stepDistance=0;
  const down=(event:PointerEvent)=>{if(event.button!==0&&event.pointerType==='mouse')return;dragging=true;pointerX=event.clientX;pointerY=event.clientY;renderer.domElement.setPointerCapture(event.pointerId);renderer.domElement.style.cursor='grabbing';};
  const move=(event:PointerEvent)=>{if(!dragging)return;yaw-=(event.clientX-pointerX)*.0045;pitch=THREE.MathUtils.clamp(pitch-(event.clientY-pointerY)*.003,-1.1,1.1);pointerX=event.clientX;pointerY=event.clientY;};
  const up=(event:PointerEvent)=>{dragging=false;if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);renderer.domElement.style.cursor='grab';};
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);
  const skylight=new THREE.HemisphereLight(0xfff2db,0x42403d,1.35);world.add(skylight);
  const sunlight=new THREE.DirectionalLight(0xffe2b8,2.05);sunlight.position.set(-18,29,14);sunlight.castShadow=true;sunlight.shadow.mapSize.set(2048,2048);sunlight.shadow.camera.left=-28;sunlight.shadow.camera.right=28;sunlight.shadow.camera.top=28;sunlight.shadow.camera.bottom=-28;sunlight.shadow.bias=-.0002;world.add(sunlight);
  const lamps:THREE.PointLight[]=[];
  for(let floor=0;floor<2;floor++)for(const x of [-20,-10,0,10,20]){
    const lamp=new THREE.PointLight(0xffb96e,18,14,2);lamp.position.set(x,floor*FLOOR_HEIGHT+3,-10);world.add(lamp);lamps.push(lamp);
  }
  for(let floor=0;floor<2;floor++)for(const x of [-13,13]){
    const lamp=new THREE.PointLight(0xffd39c,26,19,2);lamp.position.set(x,floor*FLOOR_HEIGHT+3.2,.2);world.add(lamp);lamps.push(lamp);
  }
  const applyLighting=(mode:'day'|'night',floor:number)=>{
    const night=mode==='night';
    world.background=new THREE.Color(night?0x101c28:0x81949a);
    world.fog=new THREE.FogExp2(night?0x101c28:0x81949a,night?0.008:0.003);
    skylight.intensity=night?0.58:1.35;sunlight.intensity=night?0.18:2.05;
    renderer.toneMappingExposure=night?1.28:1.2;
    lamps.forEach(lamp=>lamp.visible=night&&Math.floor(lamp.position.y/FLOOR_HEIGHT)===floor);
  };
  applyLighting(lightMode,0);
  const mansion=buildMansion(world);
  world.environment=makeEnvironment(renderer);
  const noiseMap=makeSurfaceTexture('noise'),normalMap=makeSurfaceTexture('normal'),roughnessMap=makeSurfaceTexture('rough'),aoMap=makeSurfaceTexture('ao');
  world.traverse(object=>{if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;const materials=Array.isArray(object.material)?object.material:[object.material];materials.forEach(material=>{if(material instanceof THREE.MeshStandardMaterial){material.normalMap=normalMap;material.normalScale.set(.12,.12);material.roughnessMap=roughnessMap;material.aoMap=aoMap;material.aoMapIntensity=.32;material.bumpMap=noiseMap;material.bumpScale=.018;material.envMapIntensity=1.15;material.needsUpdate=true;}});}});
  const reflection=new Reflector(new THREE.PlaneGeometry(46,18),{textureWidth:1024,textureHeight:1024,color:0x536b72,clipBias:.003});reflection.rotation.x=-Math.PI/2;reflection.position.set(0,.075,-5);const reflectionMaterial=reflection.material as THREE.MeshBasicMaterial;reflectionMaterial.transparent=true;reflectionMaterial.opacity=.12;world.add(reflection);
  const dustPositions=new Float32Array(520*3);for(let i=0;i<520;i++){dustPositions[i*3]=(Math.random()-.5)*46;dustPositions[i*3+1]=Math.random()*3.8;dustPositions[i*3+2]=-14+Math.random()*18;}
  const dustGeometry=new THREE.BufferGeometry();dustGeometry.setAttribute('position',new THREE.BufferAttribute(dustPositions,3));const dust=new THREE.Points(dustGeometry,new THREE.PointsMaterial({color:0xffe7bd,size:.035,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending}));world.add(dust);
  const meshes=new Map<string,THREE.Group>();
  const outfitBases=new Map<Outfit,THREE.Group>();
  function avatar(player:ViewPlayer){
    const group=new THREE.Group();
    const outfit=OUTFITS.includes(player.outfit as Outfit)?player.outfit as Outfit:'casual';
    let base=outfitBases.get(outfit);
    if(!base){base=buildHeroCharacter(THREE,wardrobeOutfits[OUTFITS.indexOf(outfit)] as any,OUTFITS.indexOf(outfit));outfitBases.set(outfit,base);}
    const model=base.clone(true);model.rotation.y=Math.PI;group.add(model);
    if(player.cursed){group.remove(model);const beast=buildMonsterCharacter(THREE);beast.rotation.y=Math.PI;group.add(beast);}
    const badgeCanvas=document.createElement('canvas');badgeCanvas.width=128;badgeCanvas.height=128;
    const ctx=badgeCanvas.getContext('2d')!;ctx.fillStyle=`#${suitHex[player.suitColor].toString(16).padStart(6,'0')}`;ctx.beginPath();ctx.arc(64,64,52,0,Math.PI*2);ctx.fill();
    ctx.font='66px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(faceEmoji[player.face]??faceEmoji.smile,64,67);
    const badgeTexture=new THREE.CanvasTexture(badgeCanvas);badgeTexture.colorSpace=THREE.SRGBColorSpace;
    const badge=new THREE.Sprite(new THREE.SpriteMaterial({map:badgeTexture,transparent:true,depthWrite:false}));
    badge.scale.set(player.cursed?.42:.30,player.cursed?.42:.30,1);badge.position.set(0,player.cursed?3.98:1.96,0);group.add(badge);
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.38,20),new THREE.MeshBasicMaterial({color:0x1b2730,transparent:true,opacity:.25,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.02;group.add(shadow);
    group.userData={walkBlend:0};
    model.traverse(item=>{if(item instanceof THREE.Mesh){item.castShadow=true;item.receiveShadow=true;const materials=Array.isArray(item.material)?item.material:[item.material];materials.forEach(material=>{if(material instanceof THREE.MeshStandardMaterial){material.emissive.set(0x2a120b);material.emissiveIntensity=.035;material.roughness=.72;}});}});
    world.add(group);return group;
  }
  let current:View|null=null,currentFloor=-1,previous=performance.now();const lookTarget=new THREE.Vector3();
  const resize=()=>{const width=container.clientWidth,height=container.clientHeight;renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();};
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function frame(now:number){
    if(disposed)return;const dt=Math.min((now-previous)/1000,.05);previous=now;
    const me=predictedPosition;
    if(me&&current?.phase==='active'&&!paused){
      let inputX=0,inputZ=0;
      if(keys.has('a')||keys.has('arrowleft'))inputX--;if(keys.has('d')||keys.has('arrowright'))inputX++;
      if(keys.has('w')||keys.has('arrowup'))inputZ--;if(keys.has('s')||keys.has('arrowdown'))inputZ++;
      if(inputX||inputZ){const length=Math.hypot(inputX,inputZ),dx=(inputX*Math.cos(yaw)+inputZ*Math.sin(yaw))/length,dz=(-inputX*Math.sin(yaw)+inputZ*Math.cos(yaw))/length;
        const nx=me.x+dx*5*dt,nz=me.z+dz*5*dt;if(canMove(me,{x:nx,z:nz})){stepDistance+=Math.hypot(nx-me.x,nz-me.z);if(stepDistance>.85){stepDistance=0;playSound('step');}me.x=nx;me.z=nz;if(now-lastMove>240)sendMove();}
      }
    }
    if(current){for(const player of current.players){if(player.id===current.selfId)continue;let mesh=meshes.get(player.id);if(!mesh){mesh=avatar(player);mesh.position.set(player.x,player.floor*FLOOR_HEIGHT,player.z);meshes.set(player.id,mesh);}
      mesh.visible=player.floor===me?.floor;mesh.position.y=player.floor*FLOOR_HEIGHT;
      const dx=player.x-mesh.position.x,dz=player.z-mesh.position.z,d=Math.hypot(dx,dz),blend=d>0?Math.min(1,dt*3.1/d):1;
      mesh.position.x+=dx*blend;mesh.position.z+=dz*blend;
      const data=mesh.userData;data.walkBlend+=(Number(d>.015)-data.walkBlend)*Math.min(1,dt*10);
      mesh.position.y=player.floor*FLOOR_HEIGHT+Math.abs(Math.sin(now*.011))*.035*data.walkBlend;
      if(d>.01){const facing=Math.atan2(-dx,-dz),turn=Math.atan2(Math.sin(facing-mesh.rotation.y),Math.cos(facing-mesh.rotation.y));mesh.rotation.y+=turn*Math.min(1,dt*12);}
    }
      if(me){camera.position.set(me.x,me.floor*FLOOR_HEIGHT+1.68,me.z);lookTarget.set(me.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),me.z-Math.cos(yaw)*Math.cos(pitch));camera.lookAt(lookTarget);}
    }
    dust.rotation.y=now*.000025;renderer.render(world,camera);
  }
  renderer.setAnimationLoop(frame);
  return {
    update(next:View){current=next;mansion.updateSigns(next);const me=next.players.find(player=>player.id===next.selfId);mansion.setFloor(me?.floor??0);if(me&&me.floor!==currentFloor){currentFloor=me.floor;camera.position.set(me.x,me.floor*FLOOR_HEIGHT+1.68,me.z);applyLighting(lightMode,me.floor);}},
    setLighting(mode:'day'|'night'){applyLighting(mode,currentFloor<0?0:currentFloor);},
    fov(){return camera.fov;},cycleFov(){camera.fov=camera.fov===65?75:camera.fov===75?85:65;camera.updateProjectionMatrix();},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.9));},
    destroy(){disposed=true;observer.disconnect();renderer.setAnimationLoop(null);renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',up);const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();world.traverse(item=>{if(item instanceof THREE.Mesh){geometries.add(item.geometry);const list=Array.isArray(item.material)?item.material:[item.material];list.forEach(mat=>{materials.add(mat);if('map' in mat&&mat.map instanceof THREE.Texture)textures.add(mat.map);});}});geometries.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());mansion.dispose();world.traverse(item=>{if(item instanceof THREE.Sprite){item.material.map?.dispose();item.material.dispose();}});renderer.dispose();container.remove();}
  };
}

document.addEventListener('keydown',event=>{
  const target=event.target as HTMLElement;if(target?.tagName==='INPUT')return;
  const key=event.key.toLowerCase();
  if(key==='escape'&&view?.phase==='active'&&!event.repeat){event.preventDefault();if(mapOpen||helpOpen||inspectOpen){mapOpen=false;helpOpen=false;inspectOpen=null;renderHud();}else togglePause();return;}
  if(paused)return;
  keys.add(key);
  if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key))event.preventDefault();
  if(!view||view.phase!=='active'||event.repeat)return;
  if(key==='?'||key==='/'){helpOpen=!helpOpen;renderHud();}
  if(key==='v'){mapOpen=!mapOpen;renderHud();}
  if(key==='f'&&nearRoom())action('claim',{station:nearRoom()!.id});
  if(key==='e')collectNearbyCard();
  if(/^[1-8]$/.test(key)){selectedCardId=self()?.cards[Number(key)-1]?.id??'';renderHud();}
});
document.addEventListener('keyup',event=>{const key=event.key.toLowerCase();keys.delete(key);if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key))sendMove();});
async function poll(){if(code&&token){const pollingCode=code,pollingToken=token;try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;if(code===pollingCode&&token===pollingToken)acceptState(next);}catch(error){if(code!==pollingCode||token!==pollingToken)return;const message=(error as Error).message;if(message.includes('old game')||message.includes('old map')||message.includes('Session')){leave();toast('Please make a new room for the mansion game.');}else if(!view)toast(message);}}}
poll();setInterval(poll,600);render();

