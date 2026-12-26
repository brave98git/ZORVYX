import * as THREE from 'three';
import { STATIONS, canMove, FACES, SUIT_COLORS, type Card, type Face, type StationId, type SuitColor, type Trade } from '../../../packages/game/src/index';
import { paintingCanvas, paintingUrl } from './paintings';
import css from './style.css';

const style=document.createElement('style');style.textContent=css;document.head.append(style);
type ViewPlayer={id:string;name:string;x:number;z:number;bot:boolean;face:Face;suitColor:SuitColor;cards:Card[];goal?:StationId};
type View={code:string;host:string;phase:'lobby'|'active'|'ended';players:ViewPlayer[];roomCards:Record<StationId,Card[]>;trades:Trade[];winner:string|null;selfId:string;isHost:boolean;handLimit:number;goal?:StationId};
const app=document.querySelector<HTMLDivElement>('#app')!;
let view:View|null=null,scene:ReturnType<typeof makeScene>|null=null;
let code=sessionStorage.getItem('zorvyx-code')??'',token=sessionStorage.getItem('zorvyx-token')??'',playerName=sessionStorage.getItem('zorvyx-name')??'';
let selectedFace:Face=FACES.includes(sessionStorage.getItem('zorvyx-face') as Face)?sessionStorage.getItem('zorvyx-face') as Face:'smile';
let selectedSuitColor:SuitColor=SUIT_COLORS.includes(sessionStorage.getItem('zorvyx-color') as SuitColor)?sessionStorage.getItem('zorvyx-color') as SuitColor:'sunny';
let selectedCardId='',selectedTakeId='',selectedTraderId='',helpOpen=false,cardsOpen=false,inspectOpen:StationId|null=null;
let busy=false,lastMove=0,moveBusy=false,reconcileOnNext=false,lastPhase='';
let lastHudKey:string|null=null;
let confirmedPosition:{x:number;z:number}|null=null;
const keys=new Set<string>();
const faceEmoji:Record<Face,string>={smile:'😄',wink:'😉',silly:'😜',cool:'😎',surprised:'😲'};
const faceLabel:Record<Face,string>={smile:'Happy',wink:'Wink',silly:'Silly',cool:'Cool',surprised:'Wow'};
const suitHex:Record<SuitColor,number>={sunny:0xffc44d,pink:0xff70aa,mint:0x53e2af,blue:0x66b9ff,purple:0xb397ff};
const piecePosition=['0% 0%','100% 0%','0% 100%','100% 100%'];

function escape(value:unknown){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function self(){return view?.players.find(player=>player.id===view?.selfId);}
function nearRoom(){const me=confirmedPosition??self();return STATIONS.find(station=>me&&Math.hypot(me.x-station.x,me.z-station.z)<4);}
function nearbyPlayers(){const me=self(),position=confirmedPosition??me;return view?.players.filter(player=>me&&position&&player.id!==me.id&&Math.hypot(position.x-player.x,position.z-player.z)<3.5)??[];}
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
  const room=STATIONS.find(station=>Math.hypot(position.x-station.x,position.z-station.z)<4);
  const nearby=state.players.filter(player=>player.id!==me.id&&Math.hypot(position.x-player.x,position.z-player.z)<3.5);
  return JSON.stringify({
    cards:me.cards,goal:me.goal,room:room?.id,
    pile:room?state.roomCards[room.id]:null,
    roomCounts:STATIONS.map(station=>state.roomCards[station.id].length),
    nearby:nearby.map(player=>({id:player.id,name:player.name,cards:player.cards})),
    trades:state.trades
  });
}
function acceptState(next:View){
  const local=self(),incoming=next.players.find(player=>player.id===next.selfId);
  confirmedPosition=next.phase==='active'&&incoming?{x:incoming.x,z:incoming.z}:null;
  if(!reconcileOnNext&&view?.phase==='active'&&next.phase==='active'&&local&&incoming&&Math.hypot(local.x-incoming.x,local.z-incoming.z)<2.6){incoming.x=local.x;incoming.z=local.z;}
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
function leave(){code='';token='';view=null;confirmedPosition=null;scene?.destroy();scene=null;sessionStorage.removeItem('zorvyx-code');sessionStorage.removeItem('zorvyx-token');render();}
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
  app.innerHTML=`<div class="shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><span class="header-status"><i></i> THE ART DISTRICT</span></header><main class="hero"><div class="hero-copy"><div class="eyebrow">FOUR PIECES. ONE PAINTING.</div><h1>COLLECT.<br><em>TRADE. FIND.</em></h1><p>Explore colourful rooms. Collect picture cards and swap with friends. Complete your four-piece picture, then find the room with the matching painting.</p><figure class="game-preview"><img src="/game-preview.jpg" alt="Gameplay view of the art district" width="1264" height="712"><figcaption><span>ACTUAL GAME VIEW</span><b>THE ART DISTRICT</b></figcaption></figure><div class="feature-row"><span><strong>01</strong> COLLECT CARDS</span><span><strong>02</strong> TRADE PIECES</span><span><strong>03</strong> FIND THE PAINTING</span></div></div><div class="access-card"><div class="card-top"><span>START PLAYING</span><span>● LIVE</span></div><h2>Join the game</h2><p>Choose your name and look. Make a room, or join your friend with a code.</p><label>YOUR NAME<input id="player-name" maxlength="20" placeholder="Your name" value="${escape(playerName)}" autocomplete="nickname"></label><div class="appearance-picker"><div class="picker-title">PICK YOUR FACE <span id="face-choice">${faceLabel[selectedFace]}</span></div><div class="face-options">${FACES.map(face=>`<button type="button" class="face-option ${selectedFace===face?'selected':''}" data-face="${face}" aria-label="${faceLabel[face]} face" aria-pressed="${selectedFace===face}"><span>${faceEmoji[face]}</span><small>${faceLabel[face]}</small></button>`).join('')}</div><div class="picker-title">PICK YOUR COLOUR</div><div class="colour-options">${SUIT_COLORS.map(color=>`<button type="button" class="colour-option ${selectedSuitColor===color?'selected':''}" data-color="${color}" style="--suit-colour:#${suitHex[color].toString(16).padStart(6,'0')}" aria-label="${color} colour" aria-pressed="${selectedSuitColor===color}"></button>`).join('')}</div></div><div class="entry-actions"><button id="create" class="primary">CREATE ROOM</button><div class="divider">OR JOIN A FRIEND</div><div class="join-row"><input id="room-code" maxlength="6" placeholder="ROOM CODE" aria-label="Room code"><button id="join" class="secondary">JOIN</button></div></div><small>5–12 players. You can add computer players for practice.</small></div></main><footer class="site-footer"><span>PROJECT ZORVYX</span><span>THE ART DISTRICT / 3D PICTURE HUNT</span></footer></div>`;
  document.querySelector('#create')?.addEventListener('click',()=>enter('create'));
  document.querySelector('#join')?.addEventListener('click',()=>enter('join'));
  document.querySelectorAll<HTMLButtonElement>('[data-face]').forEach(button=>button.addEventListener('click',()=>{selectedFace=button.dataset.face as Face;sessionStorage.setItem('zorvyx-face',selectedFace);document.querySelectorAll('[data-face]').forEach(item=>{const active=(item as HTMLElement).dataset.face===selectedFace;item.classList.toggle('selected',active);item.setAttribute('aria-pressed',String(active));});const label=document.querySelector('#face-choice');if(label)label.textContent=faceLabel[selectedFace];}));
  document.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(button=>button.addEventListener('click',()=>{selectedSuitColor=button.dataset.color as SuitColor;sessionStorage.setItem('zorvyx-color',selectedSuitColor);document.querySelectorAll('[data-color]').forEach(item=>{const active=(item as HTMLElement).dataset.color===selectedSuitColor;item.classList.toggle('selected',active);item.setAttribute('aria-pressed',String(active));});}));
}
function renderLobby(){
  const state=view!;
  app.innerHTML=`<div class="shell lobby-shell"><header class="site-header"><div class="brand"><span class="brand-mark">Z</span><span>PROJECT <b>ZORVYX</b></span></div><button id="leave" class="text-button">LEAVE ROOM</button></header><main class="lobby"><div class="lobby-head"><div><div class="eyebrow">THE ART DISTRICT</div><h1>GET YOUR FRIENDS IN</h1><p>Share the code. Everyone gets four cards when the game starts.</p></div><button id="copy" class="code-chip"><span>ROOM CODE</span><b>${escape(code)}</b><small>TAP TO COPY</small></button></div><div class="lobby-grid"><section class="panel"><div class="panel-heading"><h2>PLAYERS IN THIS ROOM</h2><span>${state.players.length} / 12</span></div><div class="roster">${state.players.map(player=>`<div class="roster-row"><span class="avatar" style="--avatar-color:#${suitHex[player.suitColor].toString(16).padStart(6,'0')}">${faceEmoji[player.face]}</span><b>${escape(player.name)}</b><small>${player.bot?'COMPUTER':player.id===state.host?'HOST':'PLAYER'}</small><i></i></div>`).join('')}</div><div class="panel-bottom"><p>Start when 5 players are here.</p>${state.isHost?'<button id="add-bot" class="secondary">ADD COMPUTER PLAYER</button><button id="start" class="primary">START GAME</button>':'<span>Waiting for the host to start…</span>'}</div></section><section class="panel brief-panel"><div class="panel-heading"><h2>HOW TO WIN</h2><span>3 EASY STEPS</span></div><div class="brief-steps"><div><b>01</b><strong>Collect</strong><p>Follow the map numbers to card tables. Press E inside a room.</p></div><div><b>02</b><strong>Trade</strong><p>Swap cards with a nearby player.</p></div><div><b>03</b><strong>Match</strong><p>Make all four pieces and find its painting.</p></div></div><p>First player to complete their picture and claim the correct room wins.</p></section></div></main></div>`;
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
function miniMapHtml(){
  const me=self();return `<div id="minimap"><div class="mini-hall"></div>${STATIONS.map(station=>`<div class="mini-room" style="left:${((station.x+24)/48)*100}%;top:${((station.z+15)/30)*100}%;--room-color:#${station.color.toString(16).padStart(6,'0')}" title="${escape(station.name)}: ${view!.roomCards[station.id].length} cards"><span class="mini-card-count">${view!.roomCards[station.id].length}</span></div>`).join('')}${view!.players.map(player=>`<div class="mini-player ${player.id===me?.id?'self':''}" data-player-id="${escape(player.id)}" style="left:${((player.x+24)/48)*100}%;top:${((player.z+15)/30)*100}%"></div>`).join('')}</div>`;
}
function updateMinimap(){
  document.querySelectorAll<HTMLElement>('.mini-player[data-player-id]').forEach(marker=>{
    const player=view?.players.find(item=>item.id===marker.dataset.playerId);
    if(player){marker.style.left=`${((player.x+24)/48)*100}%`;marker.style.top=`${((player.z+15)/30)*100}%`;}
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
  hud.innerHTML=`<div class="game-top"><div class="brand"><span class="brand-mark">Z</span><span>ART DISTRICT</span></div><div class="top-center"><span class="status-dot"></span>FIND YOUR PAINTING</div><div class="top-actions"><button id="exit-game" class="room-chip exit-chip">EXIT GAME</button><button id="help" class="room-chip">KEYS ?</button><button id="cards-toggle" class="room-chip">CARDS ${me.cards.length}</button><button id="fov" class="room-chip">FOV ${scene.fov()}°</button><button id="overview" class="room-chip">${scene.isOverview()?'BACK TO PLAYER':'SEE FULL MAP'}</button><button id="capture" class="room-chip">SAVE PHOTO</button><button id="room" class="room-chip">ROOM ${escape(code)}</button></div></div><div class="game-left"><div class="hud-box"><div class="hud-heading">DISTRICT MAP</div>${miniMapHtml()}</div><div class="hud-box puzzle-box"><div class="hud-heading">YOUR PICTURE <span>${progress}/4</span></div>${me.goal?puzzleHtml(me.goal,me.cards):''}<p>Collect all four matching pieces. Then find this painting in a room.</p></div></div><div class="game-right ${cardsOpen?'open':''}"><div class="hud-box hand-box"><div class="hud-heading">YOUR CARDS <span>${me.cards.length}/${view.handLimit}</span></div><div class="card-grid">${me.cards.map(card=>cardButton(card,'hand')).join('')}</div><p>Select a card to drop or trade it.</p></div>${room?`<div class="hud-box room-box"><div class="hud-heading">${escape(room.name)}</div><div class="room-picture"><img src="${paintingUrl(room.id)}" alt="Painting at ${escape(room.name)}"><div><strong>Room painting</strong><span>Compare with your picture</span></div></div><div class="room-actions"><button id="inspect" class="secondary">VIEW PAINTING</button><button id="claim" class="primary" ${progress<4?'disabled':''}>CLAIM MATCH</button></div><div class="hud-heading">CARDS HERE <span>${pile.length}</span></div><div class="card-grid pile-grid">${pile.slice(0,8).map(card=>cardButton(card,'pile')).join('')}</div>${pile.length>8?'<small>More cards here. Collect to see the next ones.</small>':''}${selectedCardId?'<button id="drop" class="text-button">DROP SELECTED CARD HERE</button>':''}</div>`:''}${trader?`<div class="hud-box trade-box"><div class="hud-heading">TRADE WITH ${escape(trader.name)}</div><div class="trader-list">${near.map(player=>`<button data-trader="${player.id}" class="${player.id===trader.id?'selected':''}">${escape(player.name)}</button>`).join('')}</div><div class="card-grid trade-grid">${trader.cards.map(card=>cardButton(card,'trade')).join('')}</div><button id="trade" class="primary" ${!selectedCardId||!selectedTakeId?'disabled':''}>OFFER SWAP</button><p>Select your card and one of their cards. Computer players swap straight away.</p></div>`:''}</div><div class="game-bottom"><div class="controls-hint"><b>WASD</b> WALK <span>•</span> <b>DRAG</b> LOOK <span>•</span> <b>WHEEL</b> ZOOM <span>•</span> <b>E</b> PICK CARD <span>•</span> <b>F</b> CLAIM <span>•</span> <b>V</b> MAP <span>•</span> <b>?</b> ALL KEYS</div></div><div class="touch-controls"><button data-key="w">▲</button><div><button data-key="a">◀</button><button data-key="s">▼</button><button data-key="d">▶</button></div></div>${view.trades.map(trade=>{const from=view!.players.find(player=>player.id===trade.from),to=view!.players.find(player=>player.id===trade.to);return `<div class="trade-request"><b>${trade.to===me.id?`${escape(from?.name)} wants to swap cards`:`Waiting for ${escape(to?.name)} to reply`}</b><div>${trade.to===me.id?'<button class="primary" data-accept="'+trade.id+'">ACCEPT</button>':''}<button class="secondary" data-decline="${trade.id}">${trade.to===me.id?'DECLINE':'CANCEL'}</button></div></div>`;}).join('')}${helpOpen?`<div class="game-modal"><div class="modal-card"><button class="modal-close" id="close-modal">×</button><h2>GAME KEYS</h2><div class="key-guide"><span><kbd>W A S D</kbd> Walk</span><span><kbd>Drag mouse</kbd> Look around</span><span><kbd>Wheel</kbd> Zoom</span><span><kbd>V</kbd> Full map</span><span><kbd>E</kbd> Pick a card nearby</span><span><kbd>1–8</kbd> Select your card</span><span><kbd>F</kbd> Claim a painting</span><span><kbd>?</kbd> Show keys</span><span><kbd>Esc</kbd> Close</span></div><p>Map numbers show cards in each room. Walk to a floating CARDS HERE sign and press E to pick up. Trade with nearby players, then find the matching painting.</p></div></div>`:''}${inspectOpen?`<div class="game-modal"><div class="modal-card painting-modal"><button class="modal-close" id="close-modal">×</button><h2>${escape(STATIONS.find(station=>station.id===inspectOpen)?.name)}</h2><img src="${paintingUrl(inspectOpen)}" alt="Full painting in the room"><p>Compare this painting with the four pieces on your board.</p></div></div>`:''}`;
  const rightPanel=hud.querySelector<HTMLElement>('.game-right')!;
  rightPanel.scrollTop=previousRightScroll;
  const mapLegend=document.createElement('p');
  mapLegend.className='map-legend';
  mapLegend.textContent='Numbers show cards in each room';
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
  hud.querySelector('#exit-game')?.addEventListener('click',exitGame);
  hud.querySelector('#cards-toggle')?.addEventListener('click',()=>{cardsOpen=!cardsOpen;renderHud();});
  hud.querySelector('#fov')?.addEventListener('click',()=>{scene?.cycleFov();renderHud();});
  hud.querySelector('#overview')?.addEventListener('click',()=>{scene?.toggleOverview();renderHud();});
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
  if(!scene){app.innerHTML='<div class="game-screen"><div id="scene"></div><div class="game-vignette"></div><div class="game-hud" id="hud"></div></div>';scene=makeScene(document.querySelector<HTMLElement>('#scene')!);}
  scene.update(view!);renderHud();
}
function render(){
  const phase=view?.phase??'home';
  if(phase!==lastPhase){lastHudKey=null;if(scene){scene.destroy();scene=null;helpOpen=false;inspectOpen=null;}}
  lastPhase=phase;
  if(phase==='home')renderHome();else if(phase==='lobby')renderLobby();else if(phase==='ended')renderEnded();else renderGame();
}
async function savePhoto(){
  const image=await scene?.capture();if(!image){toast('Could not take the photo.');return;}
  if(['127.0.0.1','localhost'].includes(location.hostname)){const saved=await fetch('/__dev/preview',{method:'POST',headers:{'content-type':'image/jpeg'},body:image});toast(saved.ok?'Game photo saved.':'Could not save the photo.');return;}
  const url=URL.createObjectURL(image),link=document.createElement('a');link.href=url;link.download='zorvyx-art-district.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function makeScene(container:HTMLElement){
  const world=new THREE.Scene();world.background=new THREE.Color(0x8baec3);world.fog=new THREE.FogExp2(0x8baec3,.006);
  const camera=new THREE.PerspectiveCamera(75,1,.1,200);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
  renderer.domElement.style.touchAction='none';renderer.domElement.style.cursor='grab';container.append(renderer.domElement);
  let yaw=0,pitch=.55,distanceFromPlayer=18,overview=false,dragging=false,pointerX=0,pointerY=0,disposed=false;
  let savedOrbit={yaw,pitch,distanceFromPlayer};
  const down=(event:PointerEvent)=>{if(event.button!==0&&event.pointerType==='mouse')return;dragging=true;pointerX=event.clientX;pointerY=event.clientY;renderer.domElement.setPointerCapture(event.pointerId);renderer.domElement.style.cursor='grabbing';};
  const move=(event:PointerEvent)=>{if(!dragging)return;yaw-=(event.clientX-pointerX)*.0045;pitch=THREE.MathUtils.clamp(pitch+(event.clientY-pointerY)*.003,.43,overview?1.43:1.15);pointerX=event.clientX;pointerY=event.clientY;};
  const up=(event:PointerEvent)=>{dragging=false;if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);renderer.domElement.style.cursor='grab';};
  const wheel=(event:WheelEvent)=>{event.preventDefault();distanceFromPlayer=THREE.MathUtils.clamp(distanceFromPlayer+Math.sign(event.deltaY)*Math.max(1.2,distanceFromPlayer*.11),8,overview?90:35);};
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);renderer.domElement.addEventListener('wheel',wheel,{passive:false});
  world.add(new THREE.HemisphereLight(0xe9f1f2,0x667079,1.65));const sunlight=new THREE.DirectionalLight(0xffd6a8,1.85);sunlight.position.set(-18,28,16);world.add(sunlight);
  const material=(color:number,roughness=.72)=>new THREE.MeshStandardMaterial({color,roughness,metalness:.12});
  const road=material(0x384851),pavement=material(0xb9aa95),stucco=material(0xc4ad90),dark=material(0x273f4c),leaf=material(0x357559),wood=material(0x5e4638),cream=material(0xd6c7aa);
  const boxGeometry=new THREE.BoxGeometry(1,1,1);
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,mat:THREE.Material)=>{const mesh=new THREE.Mesh(boxGeometry,mat);mesh.scale.set(w,h,d);mesh.position.set(x,y,z);world.add(mesh);return mesh;};
  box(0,-.45,0,56,.8,45,pavement);box(0,-.035,0,50,.08,6.8,road);
  box(0,.015,-3.65,50,.06,.6,cream);box(0,.015,3.65,50,.06,.6,cream);
  for(let x=-22;x<23;x+=6){box(x,.015,0,2,.025,.08,cream);}
  for(const x of [-15,-5,5,15]){box(x,.018,0,.4,.025,6,cream);}
  const bulb=new THREE.MeshBasicMaterial({color:0xffdfaa});
  for(const x of [-24,-12,0,12,24])for(const z of [-3.9,3.9]){box(x,.7,z,.09,1.4,.09,dark);box(x,1.44,z,.45,.12,.45,bulb);}
  const cardSigns=new Map<StationId,{canvas:HTMLCanvasElement;texture:THREE.CanvasTexture;count:number}>();
  for(const station of STATIONS){
    const side=Math.sign(station.z),accent=material(station.color,.56);
    // Room floors start beyond the road edge, so their top faces never fight the asphalt.
    box(station.x,-.16,side*11.25,8.5,.32,15.3,material(0xa99579));
    box(station.x,-.015,side*10.8,7.6,.04,13.8,material(0xc3b39b));
    box(station.x-4.25,.83,side*11.45,.22,1.65,15.1,stucco);box(station.x+4.25,.83,side*11.45,.22,1.65,15.1,stucco);
    box(station.x,2.1,station.z+side*9,8.5,4.2,.36,accent);
    box(station.x,4.35,station.z+side*9,8.8,.28,.55,cream);
    box(station.x,3.15,station.z+side*8.78,8.4,.13,.12,wood);
    for(const offset of [-3,3]){box(station.x+offset,2.7,station.z+side*8.7,1.2,1.4,.08,dark);box(station.x+offset,2.7,station.z+side*8.63,.8,1,.08,material(0x7ba1a5));}
    box(station.x-3.6,.32,side*3,1,.64,.24,stucco);box(station.x+3.6,.32,side*3,1,.64,.24,stucco);
    box(station.x,.045,station.z,4.8,.05,5,accent);
    box(station.x,.07,station.z,3.8,.05,4.1,cream);
    const frameZ=station.z+side*6.7;
    box(station.x,1.65,frameZ,3.35,2.75,.18,wood);
    box(station.x,3.27,frameZ-side*.6,4.2,.2,1.4,material(0x845f50));
    box(station.x,3.33,frameZ-side*1.28,4.2,.1,.1,cream);
    const painting=new THREE.Mesh(new THREE.PlaneGeometry(3.03,2.43),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(paintingCanvas(station.id)),side:THREE.FrontSide}));
    painting.position.set(station.x,1.65,frameZ-side*.1);if(side>0)painting.rotation.y=Math.PI;world.add(painting);
    box(station.x,0,frameZ-side*.85,2.2,.12,1.25,dark);
    box(station.x+2.6,.45,station.z,1.05,.9,1.05,wood);box(station.x+2.6,.94,station.z,.82,.08,.82,accent);
    for(let i=0;i<3;i++)box(station.x+2.52+i*.055,1.03+i*.035,station.z,.62,.025,.42,cream);
    const halo=new THREE.Mesh(new THREE.RingGeometry(.72,.84,24),new THREE.MeshBasicMaterial({color:0xffd36f,side:THREE.DoubleSide,transparent:true,opacity:.8,depthWrite:false}));halo.rotation.x=-Math.PI/2;halo.position.set(station.x+2.6,.035,station.z);world.add(halo);
    const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=256;
    const signTexture=new THREE.CanvasTexture(signCanvas);signTexture.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Sprite(new THREE.SpriteMaterial({map:signTexture,transparent:true,depthWrite:false}));sign.scale.set(2.9,1.45,1);sign.position.set(station.x+2.6,2.34,station.z);world.add(sign);
    cardSigns.set(station.id,{canvas:signCanvas,texture:signTexture,count:-1});
    for(const offset of [-2.9,2.9]){
      const treeZ=station.z-side*4;
      box(station.x+offset,.25,treeZ,1.1,.5,1.1,material(0xb98b6d));
      const foliage=new THREE.Mesh(new THREE.IcosahedronGeometry(.62,1),leaf);foliage.position.set(station.x+offset,1.35,treeZ);world.add(foliage);
      box(station.x+offset,.8,treeZ,.12,.9,.12,wood);
    }
    box(station.x,1,station.z+side*8.9,3.6,.1,.1,accent);
  }
  function updateCardSigns(next:View){
    for(const station of STATIONS){
      const entry=cardSigns.get(station.id)!,count=next.roomCards[station.id]?.length??0;
      if(entry.count===count)continue;
      entry.count=count;
      const ctx=entry.canvas.getContext('2d')!;
      ctx.clearRect(0,0,512,256);
      ctx.fillStyle='#1b3b4d';ctx.fillRect(22,28,468,200);
      ctx.strokeStyle=count?'#f6c66e':'#83939b';ctx.lineWidth=12;ctx.strokeRect(22,28,468,200);
      ctx.fillStyle=count?'#ffe5ad':'#c6d0d2';ctx.font='800 43px Arial';ctx.textAlign='center';ctx.fillText(count?'CARDS HERE':'NO CARDS',256,112);
      ctx.font='700 51px Arial';ctx.fillText(count?`${count}  •  PRESS E`:'TRY ANOTHER ROOM',256,182);
      entry.texture.needsUpdate=true;
    }
  }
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
  let current:View|null=null,previous=performance.now();const focus=new THREE.Vector3(),targetFocus=new THREE.Vector3(),desired=new THREE.Vector3();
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
        const nx=me.x+dx*5*dt,nz=me.z+dz*5*dt;if(canMove(me,{x:nx,z:nz})){me.x=nx;me.z=nz;}
        if(now-lastMove>270&&!moveBusy){lastMove=now;moveBusy=true;api('/api/action','POST',{code,action:{kind:'move',x:me.x,z:me.z}}).then((next:View)=>{if(view?.phase==='active')acceptState(next);}).catch(()=>{reconcileOnNext=true;poll();}).finally(()=>moveBusy=false);}
      }
    }
    if(current){for(const player of current.players){let mesh=meshes.get(player.id);if(!mesh){mesh=avatar(player,player.id===current.selfId);mesh.position.set(player.x,0,player.z);meshes.set(player.id,mesh);}
      const dx=player.x-mesh.position.x,dz=player.z-mesh.position.z,d=Math.hypot(dx,dz),blend=player.id===current.selfId?1:d>0?Math.min(1,dt*3.1/d):1;
      mesh.position.x+=dx*blend;mesh.position.z+=dz*blend;
      const data=mesh.userData;data.walkBlend+=(Number(d>.015)-data.walkBlend)*Math.min(1,dt*10);
      const swing=Math.sin(now*.012)*.36*data.walkBlend;data.limbs[0].rotation.x=swing;data.limbs[1].rotation.x=-swing;data.limbs[2].rotation.x=-swing;data.limbs[3].rotation.x=swing;
      if(d>.01){const facing=Math.atan2(-dx,-dz),turn=Math.atan2(Math.sin(facing-mesh.rotation.y),Math.cos(facing-mesh.rotation.y));mesh.rotation.y+=turn*Math.min(1,dt*12);}
    }
      if(me){targetFocus.set(overview?0:me.x,.8,overview?0:me.z);focus.lerp(targetFocus,Math.min(1,dt*7));const horizontal=Math.cos(pitch)*distanceFromPlayer;desired.set(focus.x+Math.sin(yaw)*horizontal,focus.y+Math.sin(pitch)*distanceFromPlayer,focus.z+Math.cos(yaw)*horizontal);camera.position.lerp(desired,Math.min(1,dt*9));camera.lookAt(focus);}
    }
    renderer.render(world,camera);
  }
  renderer.setAnimationLoop(frame);
  return {
    update(next:View){const first=!current;current=next;updateCardSigns(next);if(first){const me=next.players.find(player=>player.id===next.selfId);if(me){focus.set(me.x,.8,me.z);camera.position.set(me.x,.8+Math.sin(pitch)*distanceFromPlayer,me.z+Math.cos(pitch)*distanceFromPlayer);camera.lookAt(focus);}}},
    fov(){return camera.fov;},cycleFov(){camera.fov=camera.fov===65?75:camera.fov===75?85:65;camera.updateProjectionMatrix();},
    toggleOverview(){if(overview){overview=false;({yaw,pitch,distanceFromPlayer}=savedOrbit);}else{savedOrbit={yaw,pitch,distanceFromPlayer};overview=true;yaw=0;pitch=1.34;distanceFromPlayer=78;}},isOverview(){return overview;},
    capture(){renderer.render(world,camera);return new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.9));},
    destroy(){disposed=true;observer.disconnect();renderer.setAnimationLoop(null);renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',up);renderer.domElement.removeEventListener('wheel',wheel);const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();world.traverse(item=>{if(item instanceof THREE.Mesh){geometries.add(item.geometry);const list=Array.isArray(item.material)?item.material:[item.material];list.forEach(mat=>{materials.add(mat);if('map' in mat&&mat.map instanceof THREE.Texture)textures.add(mat.map);});}});geometries.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());cardSigns.forEach(item=>item.texture.dispose());world.traverse(item=>{if(item instanceof THREE.Sprite)item.material.dispose();});renderer.dispose();container.remove();}
  };
}

document.addEventListener('keydown',event=>{
  const target=event.target as HTMLElement;if(target?.tagName==='INPUT')return;
  const key=event.key.toLowerCase();keys.add(key);
  if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key))event.preventDefault();
  if(!view||view.phase!=='active'||event.repeat)return;
  if(key==='escape'){helpOpen=false;inspectOpen=null;renderHud();}
  if(key==='?'||key==='/'){helpOpen=!helpOpen;renderHud();}
  if(key==='v'){scene?.toggleOverview();renderHud();}
  if(key==='f'&&nearRoom())action('claim',{station:nearRoom()!.id});
  if(key==='e')collectNearbyCard();
  if(/^[1-8]$/.test(key)){selectedCardId=self()?.cards[Number(key)-1]?.id??'';renderHud();}
});
document.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));
async function poll(){if(code&&token){const pollingCode=code,pollingToken=token;try{const next=await api(`/api/room?code=${encodeURIComponent(code)}`) as View;if(code===pollingCode&&token===pollingToken)acceptState(next);}catch(error){if(code!==pollingCode||token!==pollingToken)return;const message=(error as Error).message;if(message.includes('old game')||message.includes('Session')){leave();toast('Please make a new room for the picture hunt.');}else if(!view)toast(message);}}}
poll();setInterval(poll,1200);render();

