export const STATIONS = [
  { id:'arcade', name:'Golden Gallery', painting:'Golden Hour', x:-20, z:-10, floor:0, color:0xb79863 },
  { id:'market', name:'Banquet Hall', painting:'Market Day', x:-10, z:-10, floor:0, color:0xa87355 },
  { id:'garden', name:'Winter Garden', painting:'Monsoon Garden', x:0, z:-10, floor:0, color:0x70917d },
  { id:'studio', name:'Drawing Room', painting:'Night Studio', x:10, z:-10, floor:0, color:0x776b83 },
  { id:'hotel', name:'Blue Salon', painting:'Blue Balcony', x:20, z:-10, floor:0, color:0x6f8798 },
  { id:'tram', name:'West Library', painting:'Last Tram', x:-20, z:-10, floor:1, color:0x987b55 },
  { id:'homes', name:'Guest Suite', painting:'Courtyard', x:-10, z:-10, floor:1, color:0x9b7776 },
  { id:'radio', name:'Music Room', painting:'Signal Hill', x:0, z:-10, floor:1, color:0x638783 },
  { id:'gate', name:'Map Room', painting:'River Bridge', x:10, z:-10, floor:1, color:0x9d735d },
  { id:'terrace', name:'Sky Room', painting:'Sea Light', x:20, z:-10, floor:1, color:0x718c9e }
] as const;

export type StationId = typeof STATIONS[number]['id'];
export const FACES = ['smile','wink','silly','cool','surprised'] as const;
export const SUIT_COLORS = ['sunny','pink','mint','blue','purple'] as const;
export const OUTFITS = ['casual','formal','red-check','striped','street','mustard','gym','summer'] as const;
export type Face = typeof FACES[number];
export type SuitColor = typeof SUIT_COLORS[number];
export type Outfit = typeof OUTFITS[number];
export type Card = { id:string; painting:StationId; piece:0|1|2|3 };
export type Phase = 'lobby'|'active'|'ended';
export type Player = { id:string; token:string; name:string; x:number; z:number; floor:number; bot:boolean; face:Face; suitColor:SuitColor; outfit?:Outfit; cursed?:boolean; cards:Card[]; goal?:StationId; lastMove:number };
export type Trade = { id:string; from:string; to:string; giveCardId:string; takeCardId:string; createdAt:number };
export type GameState = { layoutVersion:number; code:string; host:string; phase:Phase; players:Player[]; roomCards:Record<StationId,Card[]>; trades:Trade[]; winner:string|null; startedAt:number; updatedAt:number };
export type Action = { kind:string; x?:number; z?:number; station?:string; cardId?:string; target?:string; giveCardId?:string; takeCardId?:string; tradeId?:string };

const emptyRooms = () => { const rooms={} as Record<StationId,Card[]>;STATIONS.forEach(station=>rooms[station.id]=[]);return rooms; };
const distance = (a:{x:number;z:number},b:{x:number;z:number}) => Math.hypot(a.x-b.x,a.z-b.z);
const stationById = (id:unknown) => STATIONS.find(s=>s.id===id);
const shuffle = <T>(list:T[]) => { for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]];} return list; };

export function makePlayer(id:string,token:string,name:string,now:number,bot=false,face:Face='smile',suitColor:SuitColor='sunny',outfit:Outfit='casual'):Player {
  return {id,token,name:name.trim().slice(0,20),x:0,z:1,floor:0,bot,face,suitColor,outfit,cards:[],lastMove:now};
}
export function createRoom(code:string,player:Player,now:number):GameState {
  return {layoutVersion:2,code,host:player.id,phase:'lobby',players:[player],roomCards:emptyRooms(),trades:[],winner:null,startedAt:0,updatedAt:now};
}
export function canOccupy(x:number,z:number):boolean {
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>24||z < -14||z > 4.8)return false;
  if(z>=-3.2)return true;
  const center=[-20,-10,0,10,20].find(value=>Math.abs(x-value)<=4);
  if(center===undefined)return false;
  // Keep the card table solid while leaving the middle of every room open.
  return !(x-center>1.65&&x-center<3.65&&z>-10.6&&z<-9);
}
export function canMove(from:{x:number;z:number},to:{x:number;z:number}):boolean {
  const steps=Math.max(1,Math.ceil(distance(from,to)/.2));
  for(let i=1;i<=steps;i++){
    const x=from.x+(to.x-from.x)*i/steps,z=from.z+(to.z-from.z)*i/steps;
    if(!canOccupy(x,z))return false;
    if(z < -3.1&&z > -3.5&&Math.abs(x-Math.round(x/10)*10)>2.15)return false;
  }
  return true;
}
export function hasPicture(cards:Card[],painting:StationId):boolean {
  return new Set(cards.filter(card=>card.painting===painting).map(card=>card.piece)).size===4;
}
export function publicState(state:GameState,viewer:string,revision=0){
  const me=state.players.find(p=>p.id===viewer);
  return {
    code:state.code,host:state.host,phase:state.phase,updatedAt:state.updatedAt,revision,
    players:state.players.map(p=>({id:p.id,name:p.name,x:p.x,z:p.z,floor:p.floor,bot:p.bot,face:p.face,suitColor:p.suitColor,outfit:p.outfit??'casual',cursed:p.cursed??false,cards:p.cards,...(p.id===viewer?{goal:p.goal}:{})})),
    roomCards:state.roomCards,trades:state.trades.filter(t=>t.from===viewer||t.to===viewer),winner:state.winner,
    selfId:viewer,isHost:state.host===viewer,handLimit:8,goal:me?.goal
  };
}
export function startMatch(state:GameState,actor:Player,now:number){
  if(state.phase!=='lobby'||state.host!==actor.id)throw new Error('Only the host can start the game');
  if(state.players.length<5||state.players.length>12)throw new Error('You need 5 to 12 players to start');
  const cursedIndex=Math.floor(Math.random()*state.players.length);
  const goals=shuffle([...STATIONS.map(s=>s.id),...STATIONS.map(s=>s.id)]);
  const deck:Card[]=[];
  for(let copy=0;copy<2;copy++)for(const station of STATIONS)for(const piece of [0,1,2,3] as const)
    deck.push({id:crypto.randomUUID(),painting:station.id,piece});
  state.players.forEach((player,index)=>{
    player.cursed=index===cursedIndex;
    const groundCount=Math.ceil(state.players.length/2);
    player.floor=index>=groundCount?1:0;
    const floorIndex=player.floor===0?index:index-groundCount;
    const floorCount=player.floor===0?groundCount:state.players.length-groundCount;
    player.goal=goals[index];player.cards=[];player.x=(floorIndex-(floorCount-1)/2)*.7;
    player.z=.7;player.lastMove=now;
    const own=deck.findIndex(card=>card.painting===player.goal&&card.piece===0);
    player.cards.push(...deck.splice(own,1));
  });
  shuffle(deck);
  state.players.forEach(player=>player.cards.push(...deck.splice(0,3)));
  state.roomCards=emptyRooms();
  deck.forEach((card,index)=>state.roomCards[STATIONS[index%STATIONS.length].id].push(card));
  state.trades=[];state.winner=null;state.phase='active';state.startedAt=now;state.updatedAt=now;
}
export function advance(state:GameState,now:number){state.trades=state.trades.filter(trade=>now-trade.createdAt<60000);}
function swapCards(from:Player,to:Player,giveCardId:string,takeCardId:string){
  const giveIndex=from.cards.findIndex(card=>card.id===giveCardId);
  const takeIndex=to.cards.findIndex(card=>card.id===takeCardId);
  if(giveIndex<0||takeIndex<0)throw new Error('One of those cards is no longer available');
  const [give]=from.cards.splice(giveIndex,1),[take]=to.cards.splice(takeIndex,1);
  from.cards.push(take);to.cards.push(give);
}
export function act(state:GameState,actorId:string,action:Action,now:number){
  const actor=state.players.find(p=>p.id===actorId);
  if(!actor||actor.bot)throw new Error('Player not available');
  if(action.kind==='leave'){
    if(state.phase==='active'&&actor.cards.length){
      const floorRooms=STATIONS.filter(station=>station.floor===actor.floor);
      const nearest=floorRooms.reduce((best,station)=>distance(actor,station)<distance(actor,best)?station:best,floorRooms[0]);
      state.roomCards[nearest.id].push(...actor.cards);
    }
    state.players=state.players.filter(player=>player.id!==actor.id);
    state.trades=state.trades.filter(trade=>trade.from!==actor.id&&trade.to!==actor.id);
    if(state.host===actor.id)state.host=state.players.find(player=>!player.bot)?.id??'';
    if(!state.players.some(player=>!player.bot))state.phase='ended';
    return;
  }
  if(action.kind==='start'){startMatch(state,actor,now);return;}
  if(action.kind==='add-bot'){
    if(state.phase!=='lobby'||state.host!==actor.id||state.players.length>=12)throw new Error('Cannot add a computer player');
    const number=state.players.filter(p=>p.bot).length+1;
    state.players.push(makePlayer(crypto.randomUUID(),'',`Unit ${String(number).padStart(2,'0')}`,now,true,'smile','sunny',OUTFITS[(number-1)%OUTFITS.length]));return;
  }
  if(state.phase!=='active')throw new Error('This game is not active');
  if(action.kind==='use-stairs'){
    if(Math.hypot(actor.x,actor.z-1.6)>3)throw new Error('Go to the stairs in the main hall');
    actor.floor=actor.floor===0?1:0;actor.lastMove=now;return;
  }
  if(action.kind==='move'){
    const x=Number(action.x),z=Number(action.z);
    if(!canMove(actor,{x,z}))throw new Error('That path is blocked');
    const max=Math.max(.9,Math.min(20,(now-actor.lastMove)*.007));
    if(distance(actor,{x,z})>max)throw new Error('Movement is too fast');
    actor.x=x;actor.z=z;
    // The two side flights are real walkable stairs. Crossing a landing changes
    // floors and places the player on the matching landing of the other level.
    // The central staircase is a continuous walkable ramp. Crossing its top
    // landing changes floors and places the player on the matching landing.
    const onStairs=Math.abs(x)<1.85 || (Math.abs(x)>2.5&&Math.abs(x)<4.9);
    if(actor.floor===0&&onStairs&&z>3.55){actor.floor=1;actor.z=2.1;}
    else if(actor.floor===1&&onStairs&&z<.65){actor.floor=0;actor.z=3.7;}
    actor.lastMove=now;return;
  }
  const station=stationById(action.station);
  if(action.kind==='collect'||action.kind==='drop'){
    if(!station||station.floor!==actor.floor||distance(actor,station)>4)throw new Error('Go closer to the room');
    if(action.kind==='collect'){
      if(actor.cards.length>=8)throw new Error('Your hand is full. Drop or trade a card first');
      const pile=state.roomCards[station.id];const index=pile.findIndex(card=>card.id===action.cardId);
      if(index<0)throw new Error('That card is gone');
      actor.cards.push(...pile.splice(index,1));return;
    }
    const index=actor.cards.findIndex(card=>card.id===action.cardId);
    if(index<0)throw new Error('You do not have that card');
    state.roomCards[station.id].push(...actor.cards.splice(index,1));return;
  }
  if(action.kind==='offer-trade'){
    const target=state.players.find(p=>p.id===action.target&&p.id!==actor.id);
    if(!target||target.floor!==actor.floor||distance(actor,target)>3.5)throw new Error('Go closer to that player to trade');
    const give=actor.cards.find(card=>card.id===action.giveCardId);
    const take=target.cards.find(card=>card.id===action.takeCardId);
    if(!give||!take)throw new Error('Choose one card from each player');
    if(target.bot){swapCards(actor,target,give.id,take.id);return;}
    if(state.trades.some(trade=>trade.from===actor.id&&trade.to===target.id))throw new Error('Wait for your current trade offer');
    state.trades.push({id:crypto.randomUUID(),from:actor.id,to:target.id,giveCardId:give.id,takeCardId:take.id,createdAt:now});return;
  }
  if(action.kind==='accept-trade'||action.kind==='decline-trade'){
    const index=state.trades.findIndex(trade=>trade.id===action.tradeId);
    if(index<0)throw new Error('That trade offer has ended');
    const trade=state.trades[index];
    if(action.kind==='decline-trade'){
      if(trade.to!==actor.id&&trade.from!==actor.id)throw new Error('That is not your trade');
      state.trades.splice(index,1);return;
    }
    if(trade.to!==actor.id)throw new Error('Only the other player can accept');
    const from=state.players.find(p=>p.id===trade.from)!;
    if(actor.floor!==from.floor||distance(actor,from)>3.5)throw new Error('Move closer to trade');
    swapCards(from,actor,trade.giveCardId,trade.takeCardId);state.trades.splice(index,1);return;
  }
  if(action.kind==='claim'){
    if(!station||station.floor!==actor.floor||distance(actor,station)>4)throw new Error('Go closer to the painting');
    if(!actor.goal||!hasPicture(actor.cards,actor.goal))throw new Error('Collect all 4 pieces of your picture first');
    if(station.id!==actor.goal)throw new Error('This is not the matching painting. Try another room');
    state.winner=actor.name;state.phase='ended';return;
  }
  throw new Error('Unknown action');
}
