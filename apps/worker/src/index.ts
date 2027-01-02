import {voiceRequest} from './voice'
import {handleWorldRequest} from './world-api'
import {attachChat,notifyChat} from './chat.ts'
import logo from '../../client/assets/zorvyx.svg';
import client, {manorMap,openWorld,developerClient} from './client-bundle.js';
import preview from './preview-bundle.js';
import { goodfishBold, goodfishRegular } from './font-bundle.js';
import { act, advanceRunner, advance, createRoom, FACES, makePlayer, OUTFITS, publicState, SUIT_COLORS, type Face, type GameState, type Outfit, type SuitColor } from '../../../packages/game/src/index';

export type Db = { prepare(sql: string): { bind(...args: unknown[]): { first<T>(): Promise<T | null>; run(): Promise<{ meta?: { changes?: number } }> } } };
type Env = { DB: Db; DEVELOPER_EMAILS?: string; VOICE_ICE_SERVERS?: string };

// Identity headers are supplied by Sites after sign-in. Room tokens confer no studio access.
function canUseStudio(request: Request, env: Env) {
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  return Boolean(request.headers.get('oai-authenticated-user-id') && email &&
    env.DEVELOPER_EMAILS?.split(',').some(entry => entry.trim().toLowerCase() === email))
}
const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const error = (message: string, status = 400) => json({ error: message }, status);

// Sites deploys only the Worker. Pin the large binaries to the reviewed GitHub tree.
declare const __releaseRevision: string;
const assetRevision = __releaseRevision;
const hero = '(?:reid|kai|valerius|zane|elena|lyra|seraphina|chloe)';
const characterPath = new RegExp('^/assets/(?:krothar[.]glb|heroes/' + hero + '[.]glb|portraits/' + hero + '[.]jpg)$');
async function characterAsset(path: string) {
  const src = 'https://raw.githubusercontent.com/brave98git/ZORVYX/' + assetRevision + '/apps/client' + path;
  const type = path.endsWith('.jpg') ? 'image/jpeg' : 'model/gltf-binary';
  try {
    const upstream = await fetch(src, {redirect:'error'});
    if (upstream.status === 200) return new Response(upstream.body, {headers:{
      'content-type':type, 'cache-control':'public, max-age=3600', 'x-asset-revision':assetRevision
    }});
  } catch {
    // Some hosts restrict outbound Worker requests. GitHub raw also supports browser CORS.
  }
  return Response.redirect(src, 302);
}

async function body(request: Request) {
  const size = Number(request.headers.get('content-length') ?? 0);
  if (size > 4096) throw new Error('Request too large');
  const value = await request.json() as Record<string, unknown>;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid request');
  return value;
}
function nameOf(value: unknown) {
  const name = String(value ?? '').trim().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 20);
  if (name.length < 2) throw new Error('Name must be 2–20 characters');
  return name;
}
function codeOf(value: unknown) {
  const code = String(value ?? '').toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('Enter a six-character room code');
  return code;
}
function faceOf(value: unknown): Face { return FACES.includes(value as Face) ? value as Face : 'smile'; }
function suitColorOf(value: unknown): SuitColor { return SUIT_COLORS.includes(value as SuitColor) ? value as SuitColor : 'sunny'; }
function outfitOf(value: unknown): Outfit { return OUTFITS.includes(value as Outfit) ? value as Outfit : 'casual'; }
function tokenOf(request: Request) { return request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''; }
async function load(db: Db, code: string) {
  const row = await db.prepare('SELECT state, revision FROM rooms WHERE code = ?').bind(code).first<{state:string;revision:number}>();
  if (!row) throw new Error('Room not found');
  const state=JSON.parse(row.state) as GameState;
  if(state.layoutVersion!==4)throw new Error('This room uses the old map. Please make a new room');
  return { state, revision: row.revision };
}
async function save(db: Db, state: GameState, revision: number) {
  const result = await db.prepare('UPDATE rooms SET state = ?, revision = revision + 1 WHERE code = ? AND revision = ?')
    .bind(JSON.stringify(state), state.code, revision).run();
  return (result.meta?.changes ?? 0) === 1;
}
type Timing = {readMs:number,writeMs:number,retries:number,retryMs:number}
async function measure<T>(t:Timing|undefined,key:'readMs'|'writeMs',task:()=>Promise<T>){
  if(!t)return task()
  const start=Date.now()
  try{return await task()}finally{t[key]+=Date.now()-start}
}
async function mutate(db: Db, code: string, token: string, fn: (state: GameState, id: string) => void, timing?:Timing, delivery?:{moveId:string;origin:{x:number;z:number;floor:number}}, move?:Parameters<typeof advanceRunner>[2]) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const retryStart=Date.now()
    if(timing && attempt)timing.retries++
    try {
    const { state, revision } = await measure(timing,'readMs',()=>load(db, code));
    const actor = state.players.find(p => p.token === token && !p.bot);
    if (!actor) throw new Error('Session expired or not in room');
    if(delivery){
      // Compare after each revision conflict too. A delayed duplicate must never replay a route.
      const {moveId,origin}=delivery
      if(typeof moveId!=='string'||!moveId||moveId.length>64||!origin)throw Error('Invalid path')
      if(actor.moveId===moveId)return publicState(state,actor.id,revision)
      if(actor.floor!==origin.floor||Math.hypot(actor.x-origin.x,actor.z-origin.z)>.00001)throw Error('Stale move')
      actor.moveId=moveId
    }
    const now = Date.now();
    if(!move||!advanceRunner(state,actor.id,move,now)){
      advance(state, now);
      fn(state, actor.id);
    }
    state.updatedAt = now;
    if (await measure(timing,'writeMs',()=>save(db, state, revision))) return publicState(state, actor.id, revision + 1);
    } finally { if(timing && attempt)timing.retryMs+=Date.now()-retryStart }
  }
  throw new Error('Room is busy; retry');
}

const page = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#182b3a"><title>PROJECT ZORVYX — Beta</title><meta name="description" content="Survive the beast in Grand Oakwood Manor."></head><body><div id="app"></div><script type="module" src="/app.js"></script></body></html>`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const started=Date.now()
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/zorvyx.svg') {
      return new Response(logo, {headers:{'content-type':'image/svg+xml','cache-control':'public, max-age=3600'}})
    }
    if (request.method === 'GET' && url.pathname === '/') return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8','cache-control':'no-store' } });
    if (['/developers','/developers/','/developers/app.js','/manor-map.js'].includes(url.pathname)) {
      const privateHeaders = {'cache-control':'private, no-store','x-robots-tag':'noindex'}
      if (request.method !== 'GET' || !canUseStudio(request,env)) {
        return new Response('Developer access required.', {status:403,headers:privateHeaders})
      }
      if (url.pathname.endsWith('.js')) {
        return new Response(url.pathname === '/manor-map.js' ? manorMap : developerClient,
          {headers:{...privateHeaders,'content-type':'text/javascript; charset=utf-8'}})
      }
      return new Response(page.replace('/app.js','/developers/app.js').replace('Beta</title>','Developer Studio</title>'),
        {headers:{...privateHeaders,'content-type':'text/html; charset=utf-8'}})
    }
    if (request.method === 'GET' && url.pathname === '/app.js') return new Response(client, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
    if (request.method === 'GET' && url.pathname === '/open-world.js') return new Response(openWorld, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
    if (request.method === 'GET' && url.pathname === '/game-preview.jpg') return new Response(Uint8Array.from(atob(preview), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } });
    if (request.method === 'GET' && url.pathname === '/fonts/goodfish-bd.otf') return new Response(Uint8Array.from(atob(goodfishBold), c => c.charCodeAt(0)), { headers: { 'content-type': 'font/otf', 'cache-control': 'public, max-age=31536000, immutable' } });
    if (request.method === 'GET' && url.pathname === '/fonts/goodfish-rg.otf') return new Response(Uint8Array.from(atob(goodfishRegular), c => c.charCodeAt(0)), { headers: { 'content-type': 'font/otf', 'cache-control': 'public, max-age=31536000, immutable' } });
    if (request.method === 'GET' && url.pathname === '/api/health') return json({ ok: true, game: 'PROJECT ZORVYX', version: '1.0.0', assetRevision });
    if (request.method === 'GET' && characterPath.test(url.pathname)) return characterAsset(url.pathname);
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    if (!env.DB) return error('Database binding unavailable', 503);
    if (url.pathname.startsWith('/api/world/')) return handleWorldRequest(request, url, env.DB);
    try {
      if(request.method==='POST'&&url.pathname==='/api/voice'){
        const raw=await request.text()
        if(raw.length>16384)return error('Voice request too large',413)
        const data=JSON.parse(raw)
        const {state}=await load(env.DB,codeOf(data.code))
        const actor=state.players.find(p=>!p.bot&&p.token===tokenOf(request))
        if(!actor)return error('Session expired',403)
        return json(await voiceRequest(env.DB,state,actor.id,data,env.VOICE_ICE_SERVERS))
      }
      if(url.pathname==='/api/chat/socket' && request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
        if(request.headers.get('Origin')!==url.origin)return error('Invalid origin',403)
        if(typeof WebSocketPair==='undefined')return error('Socket unavailable',426)
        const [client,server]=Object.values(new WebSocketPair())
        server.accept()
        attachChat(server,(code,token,message)=>chatResponse(env.DB,code,token,message))
        return new Response(null,{status:101,webSocket:client} as ResponseInit)
      }
      if(request.method==='POST'&&url.pathname==='/api/chat'){
        const data=await body(request)
        return await chatResponse(env.DB,codeOf(data.code),tokenOf(request),data)
      }
      if (request.method === 'POST' && url.pathname === '/api/rooms') {
        const data = await body(request);
        const player = makePlayer(crypto.randomUUID(), crypto.randomUUID(), nameOf(data.name), Date.now(), false, faceOf(data.face), suitColorOf(data.suitColor), outfitOf(data.outfit),data.look);
        for (let i = 0; i < 6; i++) {
          const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
          const state = createRoom(code, player, Date.now(),data.map==='city'?'city':'manor');
          try {
            await env.DB.prepare('INSERT INTO rooms (code,state,revision,created_at) VALUES (?,?,0,?)').bind(code, JSON.stringify(state), Date.now()).run();
            return json({ code, token: player.token, state: publicState(state, player.id, 0) }, 201);
          } catch { /* retry collision */ }
        }
        return error('Could not create room', 503);
      }
      if (request.method === 'POST' && url.pathname === '/api/rooms/join') {
        const data = await body(request); const code = codeOf(data.code); const name = nameOf(data.name);
        const token = crypto.randomUUID(); const player = makePlayer(crypto.randomUUID(), token, name, Date.now(), false, faceOf(data.face), suitColorOf(data.suitColor), outfitOf(data.outfit),data.look);
        for (let attempt = 0; attempt < 5; attempt++) {
          const { state, revision } = await load(env.DB, code);
          if (state.phase !== 'lobby') throw new Error('This match has already started');
          if (state.players.length >= 12) throw new Error('Room is full');
          if (state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) throw new Error('Name is already used in this room');
          state.players.push(player);
          if (await save(env.DB, state, revision)) return json({ code, token, state: publicState(state, player.id, revision + 1) });
        }
        return error('Room is busy; retry', 409);
      }
      if (request.method === 'GET' && url.pathname === '/api/room') {
        const code = codeOf(url.searchParams.get('code')); const token = tokenOf(request);
        const {state,revision}=await load(env.DB,code);
        const actor=state.players.find(player=>player.token===token&&!player.bot);
        if(!actor)throw new Error('Session expired or not in room');
        const now=Date.now()
        if(state.phase==='active'&&now-state.tick>=240){
          // An idle human-only room needs no heartbeat write between game events.
          const due=state.players.some(p=>p.bot&&!p.caught||p.ride&&p.ride.end<=now)
            || now>=state.startedAt+120000
            || (state.tick<state.startedAt+8000 && now>=state.startedAt+8000)
          if(due){
            advance(state,now)
            state.updatedAt=now
            if(await save(env.DB,state,revision))return json(publicState(state,actor.id,revision+1))
            // Another request already advanced the simulation. Never replay a poll.
            const fresh=await load(env.DB,code)
            if(!fresh.state.players.some(p=>p.id===actor.id&&p.token===token))throw Error('Session expired or not in room')
            return json(publicState(fresh.state,actor.id,fresh.revision))
          }
        }
        return json(publicState(state,actor.id,revision));
      }
      if (request.method === 'POST' && url.pathname === '/api/action') {
        const data = await body(request); const code = codeOf(data.code); const token = tokenOf(request);
        const action = data.action;
        if (!action || typeof action !== 'object' || Array.isArray(action)) throw new Error('Invalid action');
        const timing = (action as {kind?:string}).kind==='move'
          ? {readMs:0,writeMs:0,retries:0,retryMs:0} : undefined
        let response:Response
        try {
          const snapshot=await mutate(env.DB, code, token, (state, id) => act(state, id, action as {kind:string}, Date.now()), timing, timing ? data.delivery as Parameters<typeof mutate>[5] : undefined, timing ? action : undefined)
          // During a round appearances are fixed. Keep the full legacy protocol available.
          response=json(timing && data.compact===1 && snapshot.phase==='active'
            ? {...snapshot,compact:1,players:snapshot.players.map(({id,x,z,floor,caught,ride})=>[id,x,z,floor,caught,ride??null])}
            : snapshot)
        } catch(cause) { response=error(cause instanceof Error ? cause.message : 'Request failed',400) }
        if(timing)response.headers.set('X-Move-Timing',JSON.stringify({...timing,workerMs:Date.now()-started}))
        return response
      }
      return error('Endpoint not found', 404);
    } catch (cause) { return error(cause instanceof Error ? cause.message : 'Request failed', 400); }
  }
};


declare const WebSocketPair: new()=>Record<number,WebSocket & {accept():void}>

async function chatResponse(db:Db,room:string,token:string,data:Record<string,unknown>){
  const code=codeOf(room)
  const sending=data.text!==undefined
  const text=typeof data.text==='string'?data.text.replace(/\s+/gu,' ').trim():''
  const nonce=String(data.nonce??'')
  if(sending&&(!text||text.length>200||!/^[-a-zA-Z0-9]{1,64}$/.test(nonce)))return error('Enter 1 to 200 characters')
  for(let attempt=0;attempt<5;attempt++){
    const {state,revision}=await load(db,code)
    const player=state.players.find(p=>!p.bot&&p.token===token)
    if(!player)return error('Session expired',403)
    const lines=state.chat??=[]
    if(sending&&!lines.some(l=>l.sender===player.id&&l.nonce===nonce)){
      const now=Date.now()
      if(lines.filter(l=>l.sender===player.id&&now-l.at<4000).length>=4)return error('Slow down and try again',429)
      lines.push({seq:(lines.at(-1)?.seq??0)+1,sender:player.id,name:player.name,text,at:now,nonce})
      state.chat=lines.slice(-40)
      if(!await save(db,state,revision))continue
      notifyChat(code,lines.at(-1)!.seq)
    }
    return json({lines:state.chat,nonce})
  }
  return error('Room busy, try again',409)
}
