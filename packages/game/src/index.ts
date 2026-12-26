export const STATIONS = [
  { id:'arcade', name:'Sunset Arcade', painting:'Golden Hour', x:-20, z:-10, color:0xf2a65a },
  { id:'market', name:'Orange Market', painting:'Market Day', x:-10, z:-10, color:0xf27b63 },
  { id:'garden', name:'Garden Court', painting:'Monsoon Garden', x:0, z:-10, color:0x6fae87 },
  { id:'studio', name:'Purple Studio', painting:'Night Studio', x:10, z:-10, color:0x9b80b7 },
  { id:'hotel', name:'Blue Hotel', painting:'Blue Balcony', x:20, z:-10, color:0x6c9fc3 },
  { id:'tram', name:'Tram Depot', painting:'Last Tram', x:-20, z:10, color:0xe1ba6e },
  { id:'homes', name:'Coral Homes', painting:'Courtyard', x:-10, z:10, color:0xd98983 },
  { id:'radio', name:'Radio Tower', painting:'Signal Hill', x:0, z:10, color:0x76b3ae },
  { id:'gate', name:'Riverside Gate', painting:'River Bridge', x:10, z:10, color:0xd99378 },
  { id:'terrace', name:'Ocean Terrace', painting:'Sea Light', x:20, z:10, color:0x85a8c9 }
] as const;

export type StationId = typeof STATIONS[number]['id'];
export const FACES = ['smile','wink','silly','cool','surprised'] as const;
export const SUIT_COLORS = ['sunny','pink','mint','blue','purple'] as const;
export type Face = typeof FACES[number];
export type SuitColor = typeof SUIT_COLORS[number];
export type Card = { id:string; painting:StationId; piece:0|1|2|3 };
export type Phase = 'lobby'|'active'|'ended';
export type Player = { id:string; token:string; name:string; x:number; z:number; bot:boolean; face:Face; suitColor:SuitColor; cards:Card[]; goal?:StationId; lastMove:number };
export type Trade = { id:string; from:string; to:string; giveCardId:string; takeCardId:string; createdAt:number };
export type GameState = { code:string; host:string; phase:Phase; players:Player[]; roomCards:Record<StationId,Card[]>; trades:Trade[]; winner:string|null; startedAt:number; updatedAt:number };
export type Action = { kind:string; x?:number; z?:number; station?:string; cardId?:string; target?:string; giveCardId?:string; takeCardId?:string; tradeId?:string };

const emptyRooms = () => { const rooms={} as Record<StationId,Card[]>;STATIONS.forEach(station=>rooms[station.id]=[]);return rooms; };
const distance = (a:{x:number;z:number},b:{x:number;z:number}) => Math.hypot(a.x-b.x,a.z-b.z);
const stationById = (id:unknown) => STATIONS.find(s=>s.id===id);
const shuffle = <T>(list:T[]) => { for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]];} return list; };

export function makePlayer(id:string,token:string,name:string,now:number,bot=false,face:Face='smile',suitColor:SuitColor='sunny'):Player {
  return {id,token,name:name.trim().slice(0,20),x:0,z:0,bot,face,suitColor,cards:[],lastMove:now};
}
export function createRoom(code:string,player:Player,now:number):GameState {
  return {code,host:player.id,phase:'lobby',players:[player],roomCards:emptyRooms(),trades:[],winner:null,startedAt:0,updatedAt:now};
}
export function canOccupy(x:number,z:number):boolean {
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>24||Math.abs(z)>14)return false;
  if(Math.abs(z)<=3)return true;
  const center=[-20,-10,0,10,20].find(value=>Math.abs(x-value)<=4);
  return center!==undefined && Math.abs(z)<=14;
}
export function canMove(from:{x:number;z:number},to:{x:number;z:number}):boolean {
  const steps=Math.max(1,Math.ceil(distance(from,to)/.2));
  for(let i=1;i<=steps;i++){
    const x=from.x+(to.x-from.x)*i/steps,z=from.z+(to.z-from.z)*i/steps;
    if(!canOccupy(x,z))return false;
    if(Math.abs(z)>3&&Math.abs(z)<3.25&&Math.abs(x-Math.round(x/10)*10)>3.1)return false;
  }
  return true;
}
export function hasPicture(cards:Card[],painting:StationId):boolean {
  return new Set(cards.filter(card=>card.painting===painting).map(card=>card.piece)).size===4;
}
export function publicState(state:GameState,viewer:string){
  const me=state.players.find(p=>p.id===viewer);
  return {
    code:state.code,host:state.host,phase:state.phase,
    players:state.players.map(p=>({id:p.id,name:p.name,x:p.x,z:p.z,bot:p.bot,face:p.face,suitColor:p.suitColor,cards:p.cards,...(p.id===viewer?{goal:p.goal}:{})})),
    roomCards:state.roomCards,trades:state.trades.filter(t=>t.from===viewer||t.to===viewer),winner:state.winner,
    selfId:viewer,isHost:state.host===viewer,handLimit:8,goal:me?.goal
  };
}
export function startMatch(state:GameState,actor:Player,now:number){
  if(state.phase!=='lobby'||state.host!==actor.id)throw new Error('Only the host can start the game');
  if(state.players.length<5||state.players.length>12)throw new Error('You need 5 to 12 players to start');
  const goals=shuffle([...STATIONS.map(s=>s.id),...STATIONS.map(s=>s.id)]);
  const deck:Card[]=[];
  for(let copy=0;copy<2;copy++)for(const station of STATIONS)for(const piece of [0,1,2,3] as const)
    deck.push({id:crypto.randomUUID(),painting:station.id,piece});
  state.players.forEach((player,index)=>{
    player.goal=goals[index];player.cards=[];player.x=((index%6)-(Math.min(state.players.length,6)-1)/2)*1.15;
    player.z=Math.floor(index/6)*1.2-.6;player.lastMove=now;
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
      const nearest=STATIONS.reduce((best,station)=>distance(actor,station)<distance(actor,best)?station:best,STATIONS[0]);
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
    state.players.push(makePlayer(crypto.randomUUID(),'',`Unit ${String(number).padStart(2,'0')}`,now,true));return;
  }
  if(state.phase!=='active')throw new Error('This game is not active');
  if(action.kind==='move'){
    const x=Number(action.x),z=Number(action.z);
    if(!canMove(actor,{x,z}))throw new Error('That path is blocked');
    const max=Math.max(.9,Math.min(3.2,(now-actor.lastMove)*.007));
    if(distance(actor,{x,z})>max)throw new Error('Movement is too fast');
    actor.x=x;actor.z=z;actor.lastMove=now;return;
  }
  const station=stationById(action.station);
  if(action.kind==='collect'||action.kind==='drop'){
    if(!station||distance(actor,station)>4)throw new Error('Go closer to the room');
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
    if(!target||distance(actor,target)>3.5)throw new Error('Go closer to that player to trade');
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
    if(distance(actor,from)>3.5)throw new Error('Move closer to trade');
    swapCards(from,actor,trade.giveCardId,trade.takeCardId);state.trades.splice(index,1);return;
  }
  if(action.kind==='claim'){
    if(!station||distance(actor,station)>4)throw new Error('Go closer to the painting');
    if(!actor.goal||!hasPicture(actor.cards,actor.goal))throw new Error('Collect all 4 pieces of your picture first');
    if(station.id!==actor.goal)throw new Error('This is not the matching painting. Try another room');
    state.winner=actor.name;state.phase='ended';return;
  }
  throw new Error('Unknown action');
}
