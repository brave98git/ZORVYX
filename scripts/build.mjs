import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const revision = process.env.ZORVYX_REVISION;
if (revision && !/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid ZORVYX_REVISION');

await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
import postcss from 'postcss'
import tailwind from 'tailwindcss'
const utilities=(await postcss([tailwind({content:['apps/client/src/showcase.tsx'],corePlugins:{preflight:false}})]).process('@tailwind utilities;', {from:undefined})).css
const mapModule=await build({entryPoints:['apps/client/src/manor-map.ts'],bundle:true,minify:true,format:'esm',target:'es2022',write:false})
const openWorldModule=await build({
  entryPoints:['apps/client/src/world/open-world.ts'],bundle:true,minify:true,
  format:'esm',target:'es2022',write:false,
  define:{'process.env.NODE_ENV':'"production"'},
  loader:{'.mp3':'binary','.bin':'binary','.css':'text','.woff2':'dataurl','.webp':'dataurl'}
})
async function clientBundle(developer) {
const client = await build({
  entryPoints: ['apps/client/src/main.ts'], bundle: true, minify: true,
  format: 'esm', target: 'es2022', write: false,
  outfile: 'app.js',
  define:{__DEVELOPER__:String(developer),__utilities:JSON.stringify(utilities),'process.env.NODE_ENV':'"production"'},
  loader: { '.mp3':'binary', '.bin':'binary', '.css': 'text','.woff2':'dataurl','.webp':'dataurl' }
});
const js = client.outputFiles.find(file => file.path.endsWith('.js'))?.text;
if (!js) throw new Error('Client bundle missing');
return js
}
const [js, developerClient] = await Promise.all([clientBundle(false),clientBundle(true)])
await writeFile('apps/worker/src/client-bundle.js', `export const developerClient = ${JSON.stringify(developerClient)};export const manorMap = ${JSON.stringify(mapModule.outputFiles[0].text)};export const openWorld = ${JSON.stringify(openWorldModule.outputFiles[0].text)};export default ${JSON.stringify(js)};\n`);
const preview = await readFile('apps/client/assets/game-preview.jpg');
await writeFile('apps/worker/src/preview-bundle.js', `export default ${JSON.stringify(preview.toString('base64'))};\n`);
const goodfishBold = await readFile('apps/client/assets/fonts/goodfish-bd.otf');
const goodfishRegular = await readFile('apps/client/assets/fonts/goodfish-rg.otf');
await writeFile('apps/worker/src/font-bundle.js', `export const goodfishBold = ${JSON.stringify(goodfishBold.toString('base64'))};\nexport const goodfishRegular = ${JSON.stringify(goodfishRegular.toString('base64'))};\n`);
await build({
  entryPoints: ['apps/worker/src/index.ts'], bundle: true, minify: true,
  define: { __releaseRevision: JSON.stringify(revision || 'ad653eb65b10f2b135712cdf1bb14e071e26a3fc') },
  loader: { '.svg': 'text' },
  format: 'esm', platform: 'browser', target: 'es2022',
  outfile: 'dist/server/index.js'
});
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'));
