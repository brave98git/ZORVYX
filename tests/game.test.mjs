import test from 'node:test';
import assert from 'node:assert/strict';
import { act, advance, canMove, canOccupy, createRoom, makePlayer, publicState, startMatch } from '../packages/game/src/index.ts';

const now = 100000;
function fixture() {
  const players = Array.from({length:5},(_,i)=>makePlayer(`p${i}`,`t${i}`,`Player ${i}`,now));
  const state = createRoom('ABC234',players[0],now);
  state.players.push(...players.slice(1));
  return state;
}

test('roles are assigned on the server and hidden from other players',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  assert.equal(state.phase,'active');
  assert.equal(state.players.filter(p=>p.faction==='infiltrator').length,1);
  const view=publicState(state,'p0');
  assert.ok(view.players[0].role);
  assert.equal(view.players[1].role,undefined);
  assert.equal(view.players[1].token,undefined);
});
test('movement bounds and speed are enforced',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  assert.equal(canOccupy(0,0),true);assert.equal(canOccupy(5,10),false);
  assert.equal(canMove({x:4,z:0},{x:4,z:4}),false);
  assert.throws(()=>act(state,'p0',{kind:'move',x:100,z:0},now+100),/blocked/);
  assert.throws(()=>act(state,'p0',{kind:'move',x:20,z:0},now+100),/fast/);
  const startX=state.players[0].x;
  act(state,'p0',{kind:'move',x:startX+.8,z:state.players[0].z},now+100);
  assert.equal(state.players[0].x,startX+.8);
});
test('computer players walk through the corridor instead of jumping rooms',()=>{
  const state=fixture();
  state.players[1].bot=true;
  startMatch(state,state.players[0],now);
  const bot=state.players[1];
  bot.faction='crew';
  const start={x:bot.x,z:bot.z};
  advance(state,now+1200);
  assert.ok(Math.hypot(bot.x-start.x,bot.z-start.z)<=3.36);
  assert.equal(canMove(start,bot),true);
  assert.notEqual(Math.hypot(bot.x,bot.z),Math.hypot(-20,-10));
});
test('task completion and sabotage are role and proximity checked',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const crew=state.players.find(p=>p.faction==='crew');
  const infiltrator=state.players.find(p=>p.faction==='infiltrator');
  crew.x=-20;crew.z=-10;infiltrator.x=-20;infiltrator.z=-10;
  assert.throws(()=>act(state,infiltrator.id,{kind:'task',station:'command'},now),/cannot/);
  act(state,crew.id,{kind:'task',station:'command'},now);
  assert.deepEqual(state.tasks,['command']);
  act(state,infiltrator.id,{kind:'sabotage',station:'command'},now);
  assert.equal(state.sabotaged,'command');
  assert.throws(()=>act(state,infiltrator.id,{kind:'sabotage',station:'reactor'},now+1),/unavailable/);
});
test('meeting votes eject a player and determine the winner',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  const infiltrator=state.players.find(p=>p.faction==='infiltrator');
  const caller=state.players.find(p=>p.id!==infiltrator.id);
  act(state,caller.id,{kind:'meeting'},now+1000);
  assert.equal(state.phase,'meeting');
  for(const p of state.players)act(state,p.id,{kind:'vote',target:infiltrator.id},now+1100);
  assert.equal(state.phase,'ended');assert.equal(state.winner,'Crew');
  assert.equal(infiltrator.alive,false);
});
test('meeting timer resolves an inconclusive vote',()=>{
  const state=fixture();startMatch(state,state.players[0],now);
  act(state,state.players[0].id,{kind:'meeting'},now+1000);
  advance(state,now+62000);
  assert.equal(state.phase,'active');
});
