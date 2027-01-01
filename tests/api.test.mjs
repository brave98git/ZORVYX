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

test('two clients can join a hunt and see the same beast',async()=>{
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
  assert.equal(started.data.players.filter(p=>p.cursed).length,1);
  assert.ok(!("cards" in started.data.players[0]));
  const lin=await request(`/api/room?code=${code}`,'GET',undefined,second.data.token);
  assert.deepEqual(lin.data.players,started.data.players);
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

test('idle polls, compact movement, conflicts and timed round end',async()=>{
  const people=[(await request('/api/rooms','POST',{name:'Ada'})).data]
  const {code,token}=people[0]
  for(let i=0;i<4;i++)people.push((await request('/api/rooms/join','POST',{code,name:'Jo'+i})).data)
  const start=(await request('/api/action','POST',{code,action:{kind:'start'}},token)).data
  const row=db.rows.get(code)
  const age=ms=>{
    const s=JSON.parse(row.state)
    s.tick=s.startedAt=Date.now()-ms
    row.state=JSON.stringify(s)
  }
  age(500)
  const poll=()=>request('/api/room?code='+code,'GET',undefined,token)
  await poll()
  assert.equal(row.revision,start.revision)
  const movers=start.players.map((p,i)=>({...p,auth:people[i].token})).filter(p=>!p.cursed).slice(0,2)
  const move=async p=>{
    const r=await worker.fetch(new Request('https://example.test/api/action',{
      method:'POST',headers:{authorization:'Bearer '+p.auth},
      body:JSON.stringify({code,compact:1,action:{kind:'move',x:p.x+.05,z:p.z}})
    }),{DB:db})
    assert.equal(r.status,200)
    const timing=JSON.parse(r.headers.get('X-Move-Timing'))
    for(const k of ['workerMs','readMs','writeMs','retries','retryMs'])assert.ok(timing[k]>=0)
    return {timing,data:await r.json()}
  }
  const results=await Promise.all(movers.map(move))
  assert.equal(results.reduce((n,r)=>n+r.timing.retries,0),1)
  const latest=results.sort((a,b)=>b.data.revision-a.data.revision)[0].data
  const full=(await poll()).data
  assert.equal(latest.compact,1)
  assert.deepEqual(latest.players,full.players.map(p=>[p.id,p.x,p.z,p.floor,p.caught,p.ride??null]))
  for(const p of movers)assert.equal(full.players.find(q=>q.id===p.id).x,p.x+.05)
  const bytes=data=>Buffer.byteLength(JSON.stringify(data))
  console.log('Five players, full / compact bytes',bytes(full),bytes(latest))
  assert.ok(bytes(latest)<bytes(full))
  age(121000)
  const before=row.revision
  const ended=await Promise.all([poll(),poll()])
  assert.equal(row.revision,before+1)
  assert.ok(ended.every(r=>r.data.phase==='ended'&&r.data.revision===before+1))
})

test('lost movement reply retries the same route without writing twice',async()=>{
  const {deliverMove}=await import('../apps/client/src/movement.ts')
  const {code,token}= (await request('/api/rooms','POST',{name:'Sam'})).data
  for(let i=0;i<4;i++)await request('/api/action','POST',{code,action:{kind:'add-bot'}},token)
  await request('/api/action','POST',{code,action:{kind:'start'}},token)
  const row=db.rows.get(code),s=JSON.parse(row.state),p=s.players[0]
  s.players.forEach((q,i)=>q.cursed=i===1)
  Object.assign(p,{x:29,z:31.5,floor:0})
  row.state=JSON.stringify(s)
  const origin={x:p.x,z:p.z,floor:0},rev=row.revision
  const send=moveId=>request('/api/action','POST',{code,action:{kind:'move',x:29.5,z:31.5},delivery:{origin,moveId}},token)
  let calls=0
  const result=await deliverMove(async()=>{
    const r=await send('one')
    if(!calls++)throw new TypeError('Failed to fetch')
    return r
  },()=>true,async()=>{})
  assert.equal(result.status,200)
  assert.equal(result.data.players[0].x,29.5)
  assert.equal(row.revision,rev+1)
  assert.equal(calls,2)
  assert.equal((await send('late')).data.error,'Stale move')
  assert.equal(row.revision,rev+1)
})

test('chat checks membership, deduplicates retries and keeps messages out of movement snapshots',async()=>{
 const host=(await request('/api/rooms','POST',{name:'Raven'})).data
 const {code,token}=host
 const other=(await request('/api/rooms/join','POST',{code,name:'Scout'})).data
 const send=(text,nonce,who=token)=>request('/api/chat','POST',{code,text,nonce,name:'Fake'},who)
 assert.equal((await send('hey','1','wrong')).status,403)
 assert.equal((await send(' ','1')).status,400)
 assert.equal((await send('x'.repeat(201),'1')).status,400)
 const first=await send('hello','1')
 assert.equal(first.data.lines[0].name,'Raven')
 assert.equal((await send('hello','1')).data.lines.length,1)
 const read=await request('/api/chat','POST',{code},other.token)
 assert.equal(read.data.lines[0].text,'hello')
 assert.ok(!JSON.stringify(read.data).includes(token))
 const room=await request('/api/room?code='+code,'GET',undefined,token)
 assert.equal(room.data.chatSeq,1)
 assert.equal(room.data.chat,undefined)
 for(let i=2;i<=4;i++)assert.equal((await send('hi',String(i))).status,200)
 assert.equal((await send('hi','5')).status,429)
 await request('/api/action','POST',{code,action:{kind:'leave'}},other.token)
 assert.equal((await send('bye','6',other.token)).status,403)
})

 test('city room choice is shared by players and stays active through a match',async()=>{
  const made=await request('/api/rooms','POST',{name:'CityHost',map:'city'})
  assert.equal(made.status,201)
  assert.equal(made.data.state.map,'city')
  const {code,token}=made.data
  const joined=await request('/api/rooms/join','POST',{code,name:'CityGuest'})
  assert.equal(joined.data.state.map,'city')
  for(let i=0;i<3;i++)await request('/api/action','POST',{code,action:{kind:'add-bot'}},token)
  const started=await request('/api/action','POST',{code,action:{kind:'start'}},token)
  assert.equal(started.data.phase,'active')
  assert.equal(started.data.map,'city')
  const guest=await request('/api/room?code='+code,'GET',undefined,joined.data.token)
  assert.equal(guest.data.map,'city')
 })
