import {WebSocketServer} from 'ws'
import {attachChat,notifyChat} from '../apps/worker/src/chat.ts'
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import worker from '../dist/server/index.js';

await mkdir('.local', { recursive: true });
const sqlite = new DatabaseSync(resolve('.local/zorvyx.sqlite'));
sqlite.exec('PRAGMA journal_mode = WAL');
sqlite.exec('CREATE TABLE IF NOT EXISTS __local_migrations (name TEXT PRIMARY KEY)');
for (const name of (await readdir('drizzle')).filter(name => name.endsWith('.sql')).sort()) {
  if (sqlite.prepare('SELECT name FROM __local_migrations WHERE name = ?').get(name)) continue;
  const sql = await readFile(resolve('drizzle', name), 'utf8');
  sqlite.exec('BEGIN');
  try {
    sqlite.exec(sql);
    sqlite.prepare('INSERT INTO __local_migrations (name) VALUES (?)').run(name);
    sqlite.exec('COMMIT');
  } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
}

const DB = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    return {
      bind(...args) {
        return {
          async first() { return statement.get(...args) ?? null; },
          async run() { const result = statement.run(...args); return { meta: { changes: Number(result.changes) } }; }
        };
      }
    };
  }
};

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');
const server = createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    if (incoming.url === '/__dev/preview' && incoming.method === 'POST') {
      const image = Buffer.concat(chunks);
      if (incoming.headers['content-type'] !== 'image/jpeg' || image.length < 1000 || image.length > 2_000_000) {
        outgoing.writeHead(400); outgoing.end('Invalid image'); return;
      }
      await mkdir('apps/client/assets', { recursive: true });
      await writeFile('apps/client/assets/game-preview.jpg', image);
      outgoing.writeHead(204); outgoing.end(); return;
    }
    if (incoming.url === '/assets/krothar.glb' && incoming.method === 'GET') {
      const glb = await readFile(resolve('apps/client/assets/krothar.glb'));
      outgoing.writeHead(200, { 'content-type': 'model/gltf-binary', 'cache-control': 'no-cache' });
      outgoing.end(glb); return;
    }
    const heroGlb = incoming.url?.match(/^\/assets\/heroes\/([a-z]+)\.glb$/);
    if (heroGlb && incoming.method === 'GET') {
      try {
        const glb = await readFile(resolve('apps/client/assets/heroes', `${heroGlb[1]}.glb`));
        outgoing.writeHead(200, { 'content-type': 'model/gltf-binary', 'cache-control': 'no-cache' });
        outgoing.end(glb); return;
      } catch { outgoing.writeHead(404); outgoing.end('Not found'); return; }
    }
    const portraitImg = incoming.url?.match(/^\/assets\/portraits\/([a-z]+)\.jpg$/);
    if (portraitImg && incoming.method === 'GET') {
      try {
        const jpg = await readFile(resolve('apps/client/assets/portraits', `${portraitImg[1]}.jpg`));
        outgoing.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-cache' });
        outgoing.end(jpg); return;
      } catch { outgoing.writeHead(404); outgoing.end('Not found'); return; }
    }
    const request = new Request(`http://localhost:${port}${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers,
      body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks)
    });
    const response = await worker.fetch(request, { DB, VOICE_ICE_SERVERS:process.env.VOICE_ICE_SERVERS, DEVELOPER_EMAILS:process.env.DEVELOPER_EMAILS });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ error: 'Local server error' }));
  }
});
server.listen(port, '127.0.0.1', () => console.log(`PROJECT ZORVYX running at http://127.0.0.1:${port}`));

const sockets=new WebSocketServer({noServer:true,maxPayload:2048})
server.on('upgrade',(request,socket,head)=>{
  if(request.url!=='/api/chat/socket'||request.headers.origin!=='http://'+request.headers.host){
    socket.destroy()
    return
  }
  sockets.handleUpgrade(request,socket,head,peer=>{
    attachChat(peer,async(code,token,data)=>{
      const response=await worker.fetch(new Request('http://localhost/api/chat',{
        method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({...data,code})
      }),{DB})
      const result=await response.clone().json()
      if(response.ok&&data.text)notifyChat(code,result.lines.at(-1).seq)
      return response
    })
  })
})

