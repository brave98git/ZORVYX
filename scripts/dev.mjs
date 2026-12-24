import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readdir, readFile } from 'node:fs/promises';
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
    const request = new Request(`http://localhost:${port}${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers,
      body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks)
    });
    const response = await worker.fetch(request, { DB });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ error: 'Local server error' }));
  }
});
server.listen(port, '127.0.0.1', () => console.log(`PROJECT ZORVYX running at http://127.0.0.1:${port}`));
