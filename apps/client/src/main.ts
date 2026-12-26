import * as THREE from 'three';
import { STATIONS, canMove, FACES, SUIT_COLORS, type Card, type Face, type StationId, type SuitColor, type Trade } from '../../../packages/game/src/index';
import { paintingCanvas, paintingUrl } from './paintings';
import css from './style.css';
import { buildMansion, FLOOR_HEIGHT } from './mansion';

const style=document.createElement('style');style.textContent=css;document.head.append(style);
type ViewPlayer={id:string;name:string;x:number;z:number;floor:number;bot:boolean;face:Face;suitColor:SuitColor;cards:Card[];goal?:StationId};
type View={code:string;host:string;phase:'lobby'|'active'|'ended';updatedAt:number;players:ViewPlayer[];roomCards:Record<StationId,Card[]>;trades:Trade[];winner:string|null;selfId:string;isHost:boolean;handLimit:number;goal?:StationId};
const app=document.querySelector<HTMLDivElement>('#app')!;
let view:View|null=null,scene:ReturnType<typeof makeScene>|null=null;
let code=sessionStorage.getItem('zorvyx-code')??'',token=sessionStorage.getItem('zorvyx-token')??'',playerName=sessionStorage.getItem('zorvyx-name')??'';
let selectedFace:Face=FACES.includes(sessionStorage.getItem('zorvyx-face') as Face)?sessionStorage.getItem('zorvyx-face') as Face:'smile';
let selectedSuitColor:SuitColor=SUIT_COLORS.includes(sessionStorage.getItem('zorvyx-color') as SuitColor)?sessionStorage.getItem('zorvyx-color') as SuitColor:'sunny';
let selectedCardId='',selectedTakeId='',selectedTraderId='',helpOpen=false,mapOpen=false,cardsOpen=false,inspectOpen:StationId|null=null;
let busy=false,lastMove=0,moveBusy=false,moveQueued=false,reconcileOnNext=false,lastPhase='';
let lastHudKey:string|null=null;
let confirmedPosition:{x:number;z:number;floor:number}|null=null;
const keys=new Set<string>();
const faceEmoji:Record<Face,string>={smile:'😄',wink:'😉',silly:'😜',cool:'😎',surprised:'😲'};
const faceLabel:Record<Face,string>={smile:'Happy',wink:'Wink',silly:'Silly',cool:'Cool',surprised:'Wow'};
const suitHex:Record<SuitColor,number>={sunny:0xffc44d,pink:0xff70aa,mint:0x53e2af,blue:0x66b9ff,purple:0xb397ff};
const piecePosition=['0% 0%','100% 0%','0% 100%','100% 100%'];

function escape(value:unknown){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function self(){return view?.players.find(player=>player.id===view?.selfId);}
function nearRoom(){const me=confirmedPosition??self();return STATIONS.find(station=>me&&station.floor===me.floor&&Math.hypot(me.x-station.x,me.z-station.z)<4);}
function nearbyPlayers(){const me=self(),position=confirmedPosition??me;return view?.players.filter(player=>me&&position&&player.id!==me.id&&player.floor===position.floor&&Math.hypot(position.x-player.x,position.z-player.z)<3.5)??[];}
function toast(message:string){document.querySelector('.toast')?.remove();const node=document.createElement('div');node.className='toast';node.textContent=message;document.body.append(node);setTimeout(()=>node.remove(),4000);}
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
    cards:me.cards,goal:me.goal,floor:me.floor,stairsNear:Math.hypot(position.x,position.z-1.6)<3,room:room?.id,
    pile:room?state.roomCards[room.id]:null,
    roomCounts:STATIONS.map(station=>state.roomCards[station.id].length),
    nearby:nearby.map(player=>({id:player.id,name:player.name,cards:player.cards})),
    trades:state.trades
  });
}
function acceptState(next:View){
  if(view&&next.updatedAt<view.updatedAt)return;
  const local=self(),incoming=next.players.find(player=>player.id===next.selfId);
  confirmedPosition=next.phase==='active'&&incoming?{x:incoming.x,z:incoming.z,floor:incoming.floor}:null;
  if(!reconcileOnNext&&view?.phase==='active'&&next.phase==='active'&&local&&incoming&&local.floor===incoming.floor&&Math.hypot(local.x-incoming.x,local.z-incoming.z)<5&&(moveBusy||[...keys].some(key=>['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)))){incoming.x=local.x;incoming.z=local.z;}
  reconcileOnNext=false;view=next;
  if(scene&&next.phase==='active'&&lastHudKey===hudKey(next)){scene.update(next);updateMinimap();}
  else render();
}
async function action(kind:string,extra:Record<string,unknown>={}){
  if(!view||busy)return;busy=true;
  const actionCode=code,actionToken=token;
  try{const next=await api('/api/action','POST',{code,action:{kind,...extra}});if(code===actionCode&&token===actionToken)acceptState(next);}
  catch(error){if(code===actionCode&&token===actionToken)toast((error as Error).message);}
  finally{busy=false;}
}
function sendMove(){
  const me=self();if(!me||view?.phase!=='active')return;
  if(moveBusy){moveQueued=true;return;}
  if(confirmedPosition&&confirmedPosition.floor===me.floor&&Math.hypot(me.x-confirmedPosition.x,me.z-confirmedPosition.z)<.03)return;
  const moveCode=code,moveToken=token,moveFloor=me.floor,x=me.x,z=me.z;
  lastMove=performance.now();moveBusy=true;
  void api('/api/action','POST',{code,action:{kind:'move',x,z}}).then((next:View)=>{
    if(code===moveCode&&token===moveToken&&view?.phase==='active'&&self()?.floor===moveFloor)acceptState(next);
  }).catch(()=>{if(code===moveCode&&token===moveToken){reconcileOnNext=true;void poll();}}).finally(()=>{
    moveBusy=false;if(moveQueued){moveQueued=false;sendMove();}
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
  const name=(document.querySelector<HTMLInputElement>('#player-name')?.value??'').trim();
  const room=(document.querySelector<HTMLInputElement>('#room-code')?.value??'').trim().toUpperCase();
  if(name.length<2){toast('Please enter at least 2 letters for your name.');return;}
  try{
    const appearance={face:selectedFace,suitColor:selectedSuitColor};
    const data=await api(mode==='create'?'/api/rooms':'/api/rooms/join','POST',mode==='create'?{name,...appearance}:{name,code:room,...appearance});
    code=data.code;token=data.token;playerName=name;
    sessionStorage.setItem('zorvyx-code',code);sessionStorage.setItem('zorvyx-token',token);sessionStorage.setItem('zorvyx-name',name);
    sessionStorage.setItem('zorvyx-face',selectedFace);sessionStorage.setItem('zorvyx-color',selectedSuitColor);
    acceptState(data.state);
  }catch(error){toast((error as Error).message);}
}
function leave(){code='';token='';view=null;confirmedPosition=null;moveQueued=false;keys.clear();scene?.destroy();scene=null;sessionStorage.removeItem('zorvyx-code');sessionStorage.removeItem('zorvyx-token');render();}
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
  app.innerHTML=`<div class="shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i> THE MANSION</span></header><main class="hero"><div class="hero-copy"><div class="eyebrow">FOUR PIECES. ONE PAINTING.</div><h1>COLLECT.<br><em>TRADE. FIND.</em></h1><p>Explore a two floor mansion. Collect picture cards from its rooms and swap with friends. Complete your four-piece picture, then find the room with the matching painting.</p><figure class="game-preview"><img src="/game-preview.jpg" alt="Mansion floor layout preview" width="1264" height="712"><figcaption><span>MANSION LAYOUT</span><b>TWO FLOORS TO EXPLORE</b></figcaption></figure><div class="feature-row"><span><strong>01</strong> COLLECT CARDS</span><span><strong>02</strong> TRADE PIECES</span><span><strong>03</strong> FIND THE PAINTING</span></div></div><div class="access-card"><div class="card-top"><span>START PLAYING</span><span>● LIVE</span></div><h2>Join the game</h2><p>Choose your name and look. Make a room, or join your friend with a code.</p><label>YOUR NAME<input id="player-name" maxlength="20" placeholder="Your name" value="${escape(playerName)}" autocomplete="nickname"></label><div class="appearance-picker"><div class="picker-title">PICK YOUR FACE <span id="face-choice">${faceLabel[selectedFace]}</span></div><div class="face-options">${FACES.map(face=>`<button type="button" class="face-option ${selectedFace===face?'selected':''}" data-face="${face}" aria-label="${faceLabel[face]} face" aria-pressed="${selectedFace===face}"><span>${faceEmoji[face]}</span><small>${faceLabel[face]}</small></button>`).join('')}</div><div class="picker-title">PICK YOUR COLOUR</div><div class="colour-options">${SUIT_COLORS.map(color=>`<button type="button" class="colour-option ${selectedSuitColor===color?'selected':''}" data-color="${color}" style="--suit-colour:#${suitHex[color].toString(16).padStart(6,'0')}" aria-label="${color} colour" aria-pressed="${selectedSuitColor===color}"></button>`).join('')}</div></div><div class="entry-actions"><button id="create" class="primary">CREATE ROOM</button><div class="divider">OR JOIN A FRIEND</div><div class="join-row"><input id="room-code" maxlength="6" placeholder="ROOM CODE" aria-label="Room code"><button id="join" class="secondary">JOIN</button></div></div><small>5–12 players. You can add computer players for practice.</small></div></main><footer class="site-footer"><span>PROJECT ZORVYX</span><span>THE MANSION / 3D PICTURE HUNT</span></footer></div>`;
  document.querySelector('#create')?.addEventListener('click',()=>enter('create'));
  document.querySelector('#join')?.addEventListener('click',()=>enter('join'));
  document.querySelectorAll<HTMLButtonElement>('[data-face]').forEach(button=>button.addEventListener('click',()=>{selectedFace=button.dataset.face as Face;sessionStorage.setItem('zorvyx-face',selectedFace);document.querySelectorAll('[data-face]').forEach(item=>{const active=(item as HTMLElement).dataset.face===selectedFace;item.classList.toggle('selected',active);item.setAttribute('aria-pressed',String(active));});const label=document.querySelector('#face-choice');if(label)label.textContent=faceLabel[selectedFace];}));
  document.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(button=>button.addEventListener('click',()=>{selectedSuitColor=button.dataset.color as SuitColor;sessionStorage.setItem('zorvyx-color',selectedSuitColor);document.querySelectorAll('[data-color]').forEach(item=>{const active=(item as HTMLElement).dataset.color===selectedSuitColor;item.classList.toggle('selected',active);item.setAttribute('aria-pressed',String(active));});}));
}
function renderLobby(){
  const state=view!;
  app.innerHTML=`<div class="shell lobby-shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><button id="leave" class="text-button">LEAVE ROOM</button></header><main class="lobby"><div class="lobby-head"><div><div class="eyebrow">THE MANSION</div><h1>GET YOUR FRIENDS IN</h1><p>Share the code. Everyone gets four cards when the game starts.</p></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>TAP TO COPY</small></button></div><div class="lobby-grid"><section class="panel"><div class="panel-heading"><h2>PLAYERS IN THIS ROOM</h2><span>${state.players.length} / 12</span></div><div class="roster">${state.players.map(player=>`<div class="roster-row"><span class="avatar" style="--avatar-color:#${suitHex[player.suitColor].toString(16).padStart(6,'0')}">${faceEmoji[player.face]}</span><b>${escape(player.name)}</b><small>${player.bot?'COMPUTER':player.id===state.host?'HOST':'PLAYER'}</small><i></i></div>`).join('')}</div><div class="panel-bottom"><p>Start when 5 players are here.</p>${state.isHost?'<button id="add-bot" class="secondary">ADD COMPUTER PLAYER</button><button id="start" class="primary">START GAME</button>':'<span>Waiting for the host to start…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><h2>HOW TO WIN</h2><span>3 EASY STEPS</span></div><div class="brief-steps"><div><b>01</b><strong>Collect</strong><p>Follow the map numbers to card tables. Press E inside a room.</p></div><div><b>02</b><strong>Trade</strong><p>Swap cards with a nearby player.</p></div><div><b>03</b><strong>Match</strong><p>Make all four pieces and find its painting.</p></div></div><p>First player to complete their picture and claim the correct room wins.</p></section></div></main></div>`;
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
  const stairsNear=Math.hypot(me.x,me.z-1.6)<3;
  if(selectedCardId&&!me.cards.some(card=>card.id===selectedCardId))selectedCardId='';
  const trader=near.find(player=>player.id===selectedTraderId)??near[0];
  if(trader)selectedTraderId=trader.id;else selectedTraderId='';
  if(selectedTakeId&&!trader?.cards.some(card=>card.id===selectedTakeId))selectedTakeId='';
  const pile=room?view.roomCards[room.id]??[]:[];
  const progress=me.goal?new Set(me.cards.filter(card=>card.painting===me.goal).map(card=>card.piece)).size:0;
  const hud=document.querySelector<HTMLElement>('#hud')!;
  const previousRightScroll=hud.querySelector<HTMLElement>('.game-right')?.scrollTop??0;
  hud.innerHTML=`<div class="game-top"><div class="brand"><span class="brand-mark">Z</span><span>MANSION</span></div><div class="top-center"><span class="status-dot"></span>${me.floor===0?'GROUND FLOOR':'FIRST FLOOR'} · FIND YOUR PAINTING</div><div class="top-actions"><button id="exit-game" class="room-chip exit-chip">EXIT GAME</button><button id="stairs" class="room-chip" ${stairsNear?'':'disabled'}> ${me.floor===0?'UPSTAIRS ↑':'DOWNSTAIRS ↓'} [X]</button><button id="help" class="room-chip">KEYS ?</button><button id="cards-toggle" class="room-chip">CARDS ${me.cards.length}</button><button id="fov" class="room-chip">FOV ${scene.fov()}°</button><button id="overview" class="room-chip">${mapOpen?'CLOSE MAP':'SEE FULL MAP'}</button><button id="capture" class="room-chip">SAVE PHOTO</button><button id="room" class="room-chip">ROOM ${escape(code)}</button></div></div><div class="game-left"><div class="hud-box"><div class="hud-heading">MANSION MAP</div>${miniMapHtml()}</div><div class="hud-box puzzle-box"><div class="hud-heading">YOUR PICTURE <span>${progress}/4</span></div>${me.goal?puzzleHtml(me.goal,me.cards):''}<p>Collect all four matching pieces. Then find this painting in a room.</p></div></div><div class="game-right ${cardsOpen?'open':''}"><div class="hud-box hand-box"><div class="hud-heading">YOUR CARDS <span>${me.cards.length}/${view.handLimit}</span></div><div class="card-grid">${me.cards.map(card=>cardButton(card,'hand')).join('')}</div><p>Select a card to drop or trade it.</p></div>${room?`<div class="hud-box room-box"><div class="hud-heading">${escape(room.name)}</div><div class="room-picture"><img src="${paintingUrl(room.id)}" alt="Painting at ${escape(room.name)}"><div><strong>Room painting</strong><span>Compare with your picture</span></div></div><div class="room-actions"><button id="inspect" class="secondary">VIEW PAINTING</button><button id="claim" class="primary" ${progress<4?'disabled':''}>CLAIM MATCH</button></div><div class="hud-heading">CARDS HERE <span>${pile.length}</span></div><div class="card-grid pile-grid">${pile.slice(0,8).map(card=>cardButton(card,'pile')).join('')}</div>${pile.length>8?'<small>More cards here. Collect to see the next ones.</small>':''}${selectedCardId?'<button id="drop" class="text-button">DROP SELECTED CARD HERE</button>':''}</div>`:''}${trader?`<div class="hud-box trade-box"><div class="hud-heading">TRADE WITH ${escape(trader.name)}</div><div class="trader-list">${near.map(player=>`<button data-trader="${player.id}" class="${player.id===trader.id?'selected':''}">${escape(player.name)}</button>`).join('')}</div><div class="card-grid trade-grid">${trader.cards.map(card=>cardButton(card,'trade')).join('')}</div><button id="trade" class="primary" ${!selectedCardId||!selectedTakeId?'disabled':''}>OFFER SWAP</button><p>Select your card and one of their cards. Computer players swap straight away.</p></div>`:''}</div><div class="game-bottom"><div class="controls-hint"><b>WASD</b> WALK <span>•</span> <b>DRAG</b> LOOK <span>•</span> <b>E</b> PICK CARD <span>•</span> <b>F</b> CLAIM <span>•</span> <b>V</b> MAP <span>•</span> <b>X</b> STAIRS <span>•</span> <b>?</b> ALL KEYS</div></div><div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div>${view.trades.map(trade=>{const from=view!.players.find(player=>player.id===trade.from),to=view!.players.find(player=>player.id===trade.to);return `<div class="trade-request"><b>${trade.to===me.id?`${escape(from?.name)} wants to swap cards`:`Waiting for ${escape(to?.name)} to reply`}</b><div>${trade.to===me.id?'<button class="primary" data-accept="'+trade.id+'">ACCEPT</button>':''}<button class="secondary" data-decline="${trade.id}">${trade.to===me.id?'DECLINE':'CANCEL'}</button></div></div>`;}).join('')}${helpOpen?`<div class="game-modal"><div class="modal-card"><button class="modal-close" id="close-modal">×</button><h2>GAME KEYS</h2><div class="key-guide"><span><kbd>W A S D</kbd> Walk</span><span><kbd>Drag mouse</kbd> Look around</span><span><kbd>V</kbd> Full map</span><span><kbd>X</kbd> Use stairs in the hall</span><span><kbd>E</kbd> Pick a card nearby</span><span><kbd>1–8</kbd> Select your card</span><span><kbd>F</kbd> Claim a painting</span><span><kbd>?</kbd> Show keys</span><span><kbd>Esc</kbd> Close</span></div><p>Map numbers show cards on your floor. Use the stairs to search the other floor. Walk to a CARDS HERE sign and press E to pick up. Trade with nearby players, then find the matching painting.</p></div></div>`:''}${inspectOpen?`<div class="game-modal"><div class="modal-card painting-modal"><button class="modal-close" id="close-modal">×</button><h2>${escape(STATIONS.find(station=>station.id===inspectOpen)?.name)}</h2><img src="${paintingUrl(inspectOpen)}" alt="Full painting in the room"><p>Compare this painting with the four pieces on your board.</p></div></div>`:''}`;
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
  }else if(stairsNear){
    guide.innerHTML=`<b>MAIN STAIRCASE</b><span>Press X to go ${me.floor===0?'upstairs':'downstairs'}.</span><button id="quick-stairs">USE STAIRS [X]</button>`;
  }else{
    guide.innerHTML='<b>FIND CARDS</b><span>Walk into a coloured room. Map numbers show how many cards are there.</span>';
  }
  hud.append(guide);
  if(mapOpen){
    const modal=document.createElement('div');modal.className='game-modal';
    modal.innerHTML=`<div class="modal-card floor-modal"><button class="modal-close" id="close-map" aria-label="Close map">×</button><h2>MANSION MAP</h2><p>You are on the ${me.floor===0?'ground':'first'} floor. The numbers show cards in each room.</p><div class="floor-modal-grid">${[0,1].map(floor=>`<section>${miniMapHtml(floor,true)}<div class="floor-room-list">${STATIONS.filter(station=>station.floor===floor).map(station=>`<span><i style="background:#${station.color.toString(16).padStart(6,'0')}"></i>${escape(station.name)} <b>${view!.roomCards[station.id].length}</b></span>`).join('')}</div></section>`).join('')}</div><p>Go to the stairs in the centre and press X to change floors.</p></div>`;
    hud.append(modal);modal.querySelector('#close-map')?.addEventListener('click',()=>{mapOpen=false;renderHud();});
  }
  guide.querySelector('#quick-collect')?.addEventListener('click',collectNearbyCard);
  guide.querySelector('#quick-stairs')?.addEventListener('click',()=>action('use-stairs'));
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
  hud.querySelector('#exit-game')?.addEventListener('click',exitGame);
  hud.querySelector('#stairs')?.addEventListener('click',()=>action('use-stairs'));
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
  if(phase!==lastPhase){lastHudKey=null;if(scene){scene.destroy();scene=null;helpOpen=false;mapOpen=false;inspectOpen=null;}}
  lastPhase=phase;
  if(phase==='home')renderHome();else if(phase==='lobby')renderLobby();else if(phase==='ended')renderEnded();else renderGame();
}
async function savePhoto(){
  const image=await scene?.capture();if(!image){toast('Could not take the photo.');return;}
  if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Game photo saved.':'Could not save the photo.');return;}
  const url=URL.createObjectURL(image),link=document.createElement('a');link.href=url;link.download='zorvyx-mansion.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function makeScene(container:HTMLElement){
  const world=new THREE.Scene();world.background=new THREE.Color(0x313f3b);world.fog=new THREE.FogExp2(0x313f3b,.004);
  const camera=new THREE.PerspectiveCamera(75,1,.1,200);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
  renderer.domElement.style.touchAction='none';renderer.domElement.style.cursor='grab';container.append(renderer.domElement);
  let yaw=0,pitch=0,dragging=false,pointerX=0,pointerY=0,disposed=false;
  const down=(event:PointerEvent)=>{if(event.button!==0&&event.pointerType==='mouse')return;dragging=true;pointerX=event.clientX;pointerY=event.clientY;renderer.domElement.setPointerCapture(event.pointerId);renderer.domElement.style.cursor='grabbing';};
  const move=(event:PointerEvent)=>{if(!dragging)return;yaw-=(event.clientX-pointerX)*.0045;pitch=THREE.MathUtils.clamp(pitch-(event.clientY-pointerY)*.003,-1.1,1.1);pointerX=event.clientX;pointerY=event.clientY;};
  const up=(event:PointerEvent)=>{dragging=false;if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);renderer.domElement.style.cursor='grab';};
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);
  world.add(new THREE.HemisphereLight(0xffebce,0x595144,1.9));const sunlight=new THREE.DirectionalLight(0xffdfb7,2.15);sunlight.position.set(-18,29,14);world.add(sunlight);
  const mansion=buildMansion(world);
  const limbGeometry=new THREE.CylinderGeometry(1,1,1,10),headGeometry=new THREE.SphereGeometry(1,18,14);
  const meshes=new Map<string,THREE.Group>();
  function avatar(player:ViewPlayer,isSelf:boolean){
    const group=new THREE.Group();
    const botNumber=Number(player.name.match(/\d+/)?.[0]??0);
    const botColours=[0xd87d69,0x5b9c91,0xb486c1,0xd4a456,0x6c91be];
    const shirt=new THREE.MeshStandardMaterial({color:player.bot?botColours[(botNumber-1+botColours.length)%botColours.length]:suitHex[player.suitColor],roughness:.86});
    const skinTones=[0xd9a77e,0xb97b57,0xe9bd94,0x8f5f46,0xc58d6a];
    const skin=new THREE.MeshStandardMaterial({color:skinTones[player.bot?botNumber%skinTones.length:player.name.length%skinTones.length],roughness:1});
    const trousers=new THREE.MeshStandardMaterial({color:0x334650,roughness:.94});
    const shoes=new THREE.MeshStandardMaterial({color:0x282d32,roughness:.96});
    const hair=new THREE.MeshStandardMaterial({color:[0x272523,0x473527,0x2e302e,0x5a392b][(botNumber+player.name.length)%4],roughness:1});
    const clothLine=new THREE.MeshStandardMaterial({color:0xe9d9c0,roughness:.9});
    const joint=(radius:number,x:number,y:number,parent:THREE.Group,mat:THREE.Material)=>{const mesh=new THREE.Mesh(headGeometry,mat);mesh.scale.setScalar(radius);mesh.position.set(x,y,0);parent.add(mesh);};
    const rod=(radius:number,length:number,y:number,parent:THREE.Group,mat:THREE.Material)=>{const mesh=new THREE.Mesh(limbGeometry,mat);mesh.scale.set(radius,length,radius);mesh.position.y=y;parent.add(mesh);};
    const head=new THREE.Mesh(headGeometry,skin);head.scale.set(.31,.34,.3);head.position.y=2.23;group.add(head);
    const hairCap=new THREE.Mesh(headGeometry,hair);hairCap.scale.set(.32,.15,.3);hairCap.position.set(0,2.49,.025);group.add(hairCap);
    const fringe=new THREE.Mesh(new THREE.BoxGeometry(.48,.105,.12),hair);fringe.position.set(0,2.49,-.25);group.add(fringe);
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(.095,.095,.14,10),skin);neck.position.y=1.88;group.add(neck);
    const torso=new THREE.Mesh(new THREE.CylinderGeometry(.2,.25,.68,10),shirt);torso.position.y=1.55;group.add(torso);
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(.15,.18,.08,10),clothLine);collar.position.y=1.91;group.add(collar);
    const belt=new THREE.Mesh(new THREE.CylinderGeometry(.245,.245,.075,10),trousers);belt.position.y=1.18;group.add(belt);
    const limbs=[new THREE.Group(),new THREE.Group(),new THREE.Group(),new THREE.Group()];
    for(let i=0;i<2;i++){const arm=limbs[i];arm.position.set(i===0?-.29:.29,1.81,0);joint(.105,0,0,arm,shirt);rod(.075,.47,-.28,arm,shirt);rod(.058,.22,-.62,arm,skin);joint(.08,0,-.75,arm,skin);arm.rotation.z=i===0?-.14:.14;group.add(arm);}
    for(let i=2;i<4;i++){const leg=limbs[i];leg.position.set(i===2?-.13:.13,1.16,0);rod(.105,.78,-.39,leg,trousers);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.22,.13,.37),shoes);shoe.position.set(0,-.84,-.09);leg.add(shoe);group.add(leg);}
    const faceCanvas=document.createElement('canvas');faceCanvas.width=128;faceCanvas.height=128;const ctx=faceCanvas.getContext('2d')!;
    ctx.strokeStyle='#322c29';ctx.fillStyle='#322c29';ctx.lineWidth=6;ctx.lineCap='round';
    const eye=(x:number,closed=false)=>{ctx.beginPath();if(closed){ctx.moveTo(x-10,48);ctx.quadraticCurveTo(x,55,x+10,48);ctx.stroke();}else{ctx.ellipse(x,48,5,8,0,0,Math.PI*2);ctx.fill();}};
    if(player.face==='cool'){ctx.fillRect(25,38,36,19);ctx.fillRect(67,38,36,19);ctx.fillRect(60,44,8,5);}
    else{eye(42,player.face==='wink');eye(86);}
    if(player.face==='surprised'){ctx.beginPath();ctx.ellipse(64,86,10,14,0,0,Math.PI*2);ctx.fill();}
    else{ctx.beginPath();ctx.moveTo(40,79);ctx.quadraticCurveTo(64,100,88,79);ctx.stroke();if(player.face==='silly'){ctx.fillStyle='#bd5f63';ctx.beginPath();ctx.ellipse(67,94,8,11,0,0,Math.PI*2);ctx.fill();}}
    const faceTexture=new THREE.CanvasTexture(faceCanvas);faceTexture.colorSpace=THREE.SRGBColorSpace;
    const face=new THREE.Mesh(new THREE.PlaneGeometry(.45,.45),new THREE.MeshBasicMaterial({map:faceTexture,transparent:true,depthWrite:false,side:THREE.FrontSide}));face.position.set(0,2.22,-.307);face.rotation.y=Math.PI;group.add(face);
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.45,20),new THREE.MeshBasicMaterial({color:0x1b2730,transparent:true,opacity:.3,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;group.add(shadow);
    if(isSelf){const ring=new THREE.Mesh(new THREE.RingGeometry(.52,.58,24),new THREE.MeshBasicMaterial({color:0xffe3a8,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.03;group.add(ring);}
    group.rotation.y=Math.PI;group.userData={limbs,walkBlend:0};world.add(group);return group;
  }
  let current:View|null=null,currentFloor=-1,previous=performance.now();const lookTarget=new THREE.Vector3();
  const resize=()=>{const width=container.clientWidth,height=container.clientHeight;renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();};
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function frame(now:number){
    if(disposed)return;const dt=Math.min((now-previous)/1000,.05);previous=now;
    const me=current?.players.find(player=>player.id===current?.selfId);
    if(me&&current?.phase==='active'){
      let inputX=0,inputZ=0;
      if(keys.has('a')||keys.has('arrowleft'))inputX--;if(keys.has('d')||keys.has('arrowright'))inputX++;
      if(keys.has('w')||keys.has('arrowup'))inputZ--;if(keys.has('s')||keys.has('arrowdown'))inputZ++;
      if(inputX||inputZ){const length=Math.hypot(inputX,inputZ),dx=(inputX*Math.cos(yaw)+inputZ*Math.sin(yaw))/length,dz=(-inputX*Math.sin(yaw)+inputZ*Math.cos(yaw))/length;
        const nx=me.x+dx*5*dt,nz=me.z+dz*5*dt;if(canMove(me,{x:nx,z:nz})){me.x=nx;me.z=nz;if(now-lastMove>240)sendMove();}
      }
    }
    if(current){for(const player of current.players){let mesh=meshes.get(player.id);if(!mesh){mesh=avatar(player,player.id===current.selfId);mesh.position.set(player.x,player.floor*FLOOR_HEIGHT,player.z);meshes.set(player.id,mesh);}
      mesh.visible=player.id!==current.selfId&&player.floor===me?.floor;mesh.position.y=player.floor*FLOOR_HEIGHT;
      const dx=player.x-mesh.position.x,dz=player.z-mesh.position.z,d=Math.hypot(dx,dz),blend=player.id===current.selfId?1:d>0?Math.min(1,dt*3.1/d):1;
      mesh.position.x+=dx*blend;mesh.position.z+=dz*blend;
      const data=mesh.userData;data.walkBlend+=(Number(d>.015)-data.walkBlend)*Math.min(1,dt*10);
      const swing=Math.sin(now*.012)*.36*data.walkBlend;data.limbs[0].rotation.x=swing;data.limbs[1].rotation.x=-swing;data.limbs[2].rotation.x=-swing;data.limbs[3].rotation.x=swing;
      if(d>.01){const facing=Math.atan2(-dx,-dz),turn=Math.atan2(Math.sin(facing-mesh.rotation.y),Math.cos(facing-mesh.rotation.y));mesh.rotation.y+=turn*Math.min(1,dt*12);}
    }
      if(me){camera.position.set(me.x,me.floor*FLOOR_HEIGHT+1.68,me.z);lookTarget.set(me.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),me.z-Math.cos(yaw)*Math.cos(pitch));camera.lookAt(lookTarget);}
    }
    renderer.render(world,camera);
  }
  renderer.setAnimationLoop(frame);
  return {
    update(next:View){current=next;mansion.updateSigns(next);const me=next.players.find(player=>player.id===next.selfId);mansion.setFloor(me?.floor??0);if(me&&me.floor!==currentFloor){currentFloor=me.floor;camera.position.set(me.x,me.floor*FLOOR_HEIGHT+1.68,me.z);}},
    fov(){return camera.fov;},cycleFov(){camera.fov=camera.fov===65?75:camera.fov===75?85:65;camera.updateProjectionMatrix();},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.9));},
    destroy(){disposed=true;observer.disconnect();renderer.setAnimationLoop(null);renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',up);const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();world.traverse(item=>{if(item instanceof THREE.Mesh){geometries.add(item.geometry);const list=Array.isArray(item.material)?item.material:[item.material];list.forEach(mat=>{materials.add(mat);if('map' in mat&&mat.map instanceof THREE.Texture)textures.add(mat.map);});}});geometries.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());mansion.dispose();world.traverse(item=>{if(item instanceof THREE.Sprite)item.material.dispose();});renderer.dispose();container.remove();}
  };
}

document.addEventListener('keydown',event=>{
  const target=event.target as HTMLElement;if(target?.tagName==='INPUT')return;
  const key=event.key.toLowerCase();keys.add(key);
  if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key))event.preventDefault();
  if(!view||view.phase!=='active'||event.repeat)return;
  if(key==='escape'){helpOpen=false;mapOpen=false;inspectOpen=null;renderHud();}
  if(key==='?'||key==='/'){helpOpen=!helpOpen;renderHud();}
  if(key==='v'){mapOpen=!mapOpen;renderHud();}
  if(key==='f'&&nearRoom())action('claim',{station:nearRoom()!.id});
  if(key==='e')collectNearbyCard();
  if(key==='x')action('use-stairs');
  if(/^[1-8]$/.test(key)){selectedCardId=self()?.cards[Number(key)-1]?.id??'';renderHud();}
});
document.addEventListener('keyup',event=>{const key=event.key.toLowerCase();keys.delete(key);if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key))sendMove();});
async function poll(){if(code&&token){const pollingCode=code,pollingToken=token;try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;if(code===pollingCode&&token===pollingToken)acceptState(next);}catch(error){if(code!==pollingCode||token!==pollingToken)return;const message=(error as Error).message;if(message.includes('old game')||message.includes('old map')||message.includes('Session')){leave();toast('Please make a new room for the mansion game.');}else if(!view)toast(message);}}}
poll();setInterval(poll,1200);render();

