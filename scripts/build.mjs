import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
const client = await build({
  entryPoints: ['apps/client/src/main.ts'], bundle: true, minify: true,
  format: 'esm', target: 'es2022', write: false,
  outfile: 'app.js',
  loader: { '.css': 'text' }
});
const js = client.outputFiles.find(file => file.path.endsWith('.js'))?.text;
if (!js) throw new Error('Client bundle missing');
await writeFile('apps/worker/src/client-bundle.js', `export default ${JSON.stringify(js)};\n`);
await build({
  entryPoints: ['apps/worker/src/index.ts'], bundle: true, minify: true,
  format: 'esm', platform: 'browser', target: 'es2022',
  outfile: 'dist/server/index.js'
});
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'));
