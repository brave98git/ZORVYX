import test from 'node:test';
import assert from 'node:assert/strict';
import { STATIONS, act, canMove, createRoom, hasPicture, makePlayer, publicState, startMatch } from '../packages/game/src/index.ts';

const now=100000;
function fixture(){
  const players=Array.from({length:5},(_,index)=>makePlayer(`p${index}`,`t${index}`,`Player ${index}`,now,index>0));
  const state=createRoom('ABC234',players[0],now);state.players.push(...players.slice(1));return state;
}
test('a match deals four cards each and places the rest in rooms',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  assert.equal(state.phase,'active');
  assert.ok(state.players.every(player=>player.cards.length===4&&player.goal));
  assert.ok(state.players.every(player=>canMove(player,{x:player.x,z:-10})));
  assert.equal(state.players.reduce((count,player)=>count+player.cards.length,0)+Object.values(state.roomCards).flat().length,80);
  assert.equal(new Set([...state.players.flatMap(player=>player.cards),...Object.values(state.roomCards).flat()].map(card=>card.id)).size,80);
  assert.ok(state.players.every(player=>player.cards.some(card=>card.painting===player.goal&&card.piece===0)));
  assert.equal(Object.keys(state.roomCards).length,STATIONS.length);
});
test('viewer sees public cards but only their own picture goal',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const view=publicState(state,'p0');
  assert.equal(view.updatedAt,state.updatedAt);
  assert.equal(view.goal,state.players[0].goal);
  assert.equal(view.players[1].goal,undefined);
  assert.ok(view.players[1].cards.length===4);
  assert.equal(view.players[0].token,undefined);
});
test('chosen outfit is visible to other players and bots get different outfits',()=>{
  const state=fixture();
  state.players[0].outfit='summer';
  act(state,state.players[0].id,{kind:'add-bot'},now);
  const view=publicState(state,'p1');
  assert.equal(view.players[0].outfit,'summer');
  assert.equal(view.players.at(-1).outfit,'street');
});
test('movement keeps players inside mansion rooms and hall',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0],startX=player.x;
  assert.equal(canMove({x:4,z:-2.9},{x:4,z:-4}),false);
  assert.throws(()=>act(state,player.id,{kind:'move',x:100,z:0},now+100),/blocked/);
  assert.throws(()=>act(state,player.id,{kind:'move',x:20,z:0},now+100),/fast/);
  act(state,player.id,{kind:'move',x:startX+.8,z:player.z},now+100);
  assert.equal(player.x,startX+.8);
});
test('a delayed movement update can catch up without snapping back',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0];
  act(state,player.id,{kind:'move',x:8,z:player.z},now+1800);
  assert.equal(player.x,8);
});
test('a player can walk straight through a room entrance',()=>{
  assert.equal(canMove({x:-1.4,z:-2.9},{x:-1.4,z:-3.5}),true);
  assert.equal(canMove({x:-3.6,z:-2.9},{x:-3.6,z:-3.5}),false);
  assert.equal(canMove({x:1,z:-9.8},{x:2.6,z:-9.8}),false);
});
test('stairs connect two floors and room actions stay on the right floor',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0],upstairs=STATIONS.find(room=>room.floor===1),card=state.roomCards[upstairs.id][0];
  player.x=upstairs.x;player.z=upstairs.z;
  assert.throws(()=>act(state,player.id,{kind:'collect',station:upstairs.id,cardId:card.id},now),/closer/);
  player.x=3.7;player.z=3.7;
  act(state,player.id,{kind:'move',x:3.7,z:3.7},now+600);
  assert.equal(player.floor,1);
  player.x=upstairs.x;player.z=upstairs.z;
  act(state,player.id,{kind:'collect',station:upstairs.id,cardId:card.id},now);
  assert.ok(player.cards.some(item=>item.id===card.id));
  player.x=3.7;player.z=.5;
  act(state,player.id,{kind:'move',x:3.7,z:.5},now+1200);
  assert.equal(player.floor,0);
});
test('players collect and drop picture cards at a nearby room',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0],room=STATIONS[0],card=state.roomCards[room.id][0];
  assert.throws(()=>act(state,player.id,{kind:'collect',station:room.id,cardId:card.id},now),/closer/);
  player.x=room.x;player.z=room.z;player.floor=room.floor;
  act(state,player.id,{kind:'collect',station:room.id,cardId:card.id},now);
  assert.equal(player.cards.length,5);assert.ok(player.cards.some(item=>item.id===card.id));
  act(state,player.id,{kind:'drop',station:room.id,cardId:card.id},now);
  assert.equal(player.cards.length,4);assert.ok(state.roomCards[room.id].some(item=>item.id===card.id));
});
test('nearby computer players swap cards immediately',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0],bot=state.players[1],give=player.cards[0],take=bot.cards[0];
  act(state,player.id,{kind:'offer-trade',target:bot.id,giveCardId:give.id,takeCardId:take.id},now);
  assert.ok(player.cards.some(card=>card.id===take.id));assert.ok(bot.cards.some(card=>card.id===give.id));
});
test('a human trade needs the other player to accept',()=>{
  const state=fixture();state.players[1].bot=false;startMatch(state,state.players[0],now);
  const from=state.players[0],to=state.players[1],give=from.cards[0],take=to.cards[0];
  act(state,from.id,{kind:'offer-trade',target:to.id,giveCardId:give.id,takeCardId:take.id},now);
  assert.equal(state.trades.length,1);assert.ok(from.cards.some(card=>card.id===give.id));
  assert.throws(()=>act(state,from.id,{kind:'accept-trade',tradeId:state.trades[0].id},now),/other player/);
  act(state,to.id,{kind:'accept-trade',tradeId:state.trades[0].id},now);
  assert.equal(state.trades.length,0);assert.ok(from.cards.some(card=>card.id===take.id));
});
test('leaving a match releases cards and removes pending trades',()=>{
  const state=fixture();state.players[1].bot=false;startMatch(state,state.players[0],now);
  const leaver=state.players[0],nextHost=state.players[1],cards=leaver.cards.map(card=>card.id);
  act(state,leaver.id,{kind:'offer-trade',target:nextHost.id,giveCardId:leaver.cards[0].id,takeCardId:nextHost.cards[0].id},now);
  assert.equal(state.trades.length,1);
  act(state,leaver.id,{kind:'leave'},now);
  assert.equal(state.players.some(player=>player.id===leaver.id),false);
  assert.equal(state.host,nextHost.id);
  assert.equal(state.trades.length,0);
  assert.equal(state.phase,'active');
  assert.ok(cards.every(id=>Object.values(state.roomCards).flat().some(card=>card.id===id)));
  assert.equal(state.players.reduce((count,player)=>count+player.cards.length,0)+Object.values(state.roomCards).flat().length,80);
});
test('four different pieces and the correct painting win the game',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const player=state.players[0],goal=player.goal,room=STATIONS.find(station=>station.id===goal),wrong=STATIONS.find(station=>station.id!==goal);
  assert.equal(hasPicture(player.cards,goal),false);
  player.x=room.x;player.z=room.z;player.floor=room.floor;
  assert.throws(()=>act(state,player.id,{kind:'claim',station:goal},now),/4 pieces/);
  player.cards=[0,1,2,3].map(piece=>({id:`piece-${piece}`,painting:goal,piece}));
  assert.equal(hasPicture(player.cards,goal),true);
  player.x=wrong.x;player.z=wrong.z;player.floor=wrong.floor;
  assert.throws(()=>act(state,player.id,{kind:'claim',station:wrong.id},now),/not the matching/);
  player.x=room.x;player.z=room.z;player.floor=room.floor;
  act(state,player.id,{kind:'claim',station:goal},now);
  assert.equal(state.phase,'ended');assert.equal(state.winner,player.name);
});
