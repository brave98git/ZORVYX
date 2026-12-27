import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';

class MemoryDb {
  rows=new Map();
  prepare(sql) {
    return { bind: (...args)=>({
      first: async()=>{const row=this.rows.get(args[0]);return row?{state:row.state,revision:row.revision}:null;},
      run: async()=>{
        if(sql.startsWith('INSERT')){if(this.rows.has(args[0]))throw Error('collision');this.rows.set(args[0],{state:args[1],revision:0});return {meta:{changes:1}};}
        const row=this.rows.get(args[1]);if(!row||row.revision!==args[2])return {meta:{changes:0}};
        row.state=args[0];row.revision++;return {meta:{changes:1}};
      }
    })};
  }
}
const db=new MemoryDb();
async function request(path,method='GET',payload,token='') {
  const response=await worker.fetch(new Request(`https://example.test${path}`,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:payload?JSON.stringify(payload):undefined}),{DB:db});
  return {status:response.status,data:await response.json()};
}

test('two clients can join a card match and see only their own picture goal',async()=>{
  const first=await request('/api/rooms','POST',{name:'Ada',face:'silly',suitColor:'pink'});
  assert.equal(first.status,201);
  const {code,token}=first.data;
  const second=await request('/api/rooms/join','POST',{code,name:'Lin',face:'cool',suitColor:'mint'});
  assert.equal(second.status,200);
  assert.equal(second.data.state.players.length,2);
  assert.deepEqual(second.data.state.players.map(p=>[p.face,p.suitColor]),[['silly','pink'],['cool','mint']]);
  assert.ok(!('token' in second.data.state.players[0]));
  const unauthorized=await request(`/api/room?code=${code}`);
  assert.notEqual(unauthorized.status,200);
  for(let i=0;i<3;i++) await request('/api/action','POST',{code,action:{kind:'add-bot'}},token);
  const started=await request('/api/action','POST',{code,action:{kind:'start'}},token);
  assert.equal(started.status,200);
  assert.equal(started.data.phase,'active');
  assert.equal(started.data.players[0].cards.length,4);
  assert.ok(started.data.goal);
  assert.equal(started.data.players.filter(p=>p.goal).length,1);
  const lin=await request(`/api/room?code=${code}`,'GET',undefined,second.data.token);
  assert.equal(lin.data.players.filter(p=>p.goal).length,1);
  assert.notEqual(lin.data.selfId,started.data.selfId);
  assert.equal(lin.data.revision,started.data.revision);
  const linAgain=await request(`/api/room?code=${code}`,'GET',undefined,second.data.token);
  assert.equal(linAgain.data.revision,lin.data.revision);
});

test('home page serves the captured gameplay image',async()=>{
  const page=await worker.fetch(new Request('https://example.test/'),{DB:db});
  assert.equal(page.status,200);
  assert.match(await page.text(),/app\.js/);
  const image=await worker.fetch(new Request('https://example.test/game-preview.jpg'),{DB:db});
  assert.equal(image.headers.get('content-type'),'image/jpeg');
  assert.ok((await image.arrayBuffer()).byteLength>10000);
});

test('old map rooms ask players to make a new room',async()=>{
  const created=await request('/api/rooms','POST',{name:'Asha'});
  const row=db.rows.get(created.data.code),state=JSON.parse(row.state);
  delete state.layoutVersion;row.state=JSON.stringify(state);
  const response=await request(`/api/room?code=${created.data.code}`,'GET',undefined,created.data.token);
  assert.equal(response.status,400);
  assert.match(response.data.error,/old map/);
});
