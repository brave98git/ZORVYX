# PROJECT ZORVYX — The Mansion

A first-person multiplayer chase through Grand Oakwood Manor.

## Run locally

Install Node.js 22 or newer. In this folder, run:

```sh
npm install
npm run dev
```

Open the address printed by the server, normally [http://127.0.0.1:8787](http://127.0.0.1:8787). The development server creates `.local/zorvyx.sqlite` and applies the committed database migration. Stop it with Ctrl+C.

To check a change:

```sh
npm run typecheck
npm test
```

## How to play

Create a fresh room, share its code and add computers to reach five players. One random player becomes the beast. Run with WASD, drag to look, press V for all three floor plans and Esc for settings or leave. Walk north up stairs and south down them. The beast starts moving after eight seconds. Survive until the two-minute timer ends or catch every survivor as the beast.

## Project layout

| Path | Purpose |
| --- | --- |
| `apps/client/src/` | Three.js scene, instanced architecture, interface, and character outfits from the supplied `character_outfits.zip` |
| `apps/worker/src/` | HTTP API and Cloudflare Worker |
| `packages/game/src/` | Shared map, bot routes, movement, win rules |
| `database/`, `drizzle/` | D1 schema and committed migration |
| `docs/API.md` | Request and response guide |
| `docs/ARCHITECTURE.md` | Design and current limits |
| `scripts/` | Build and local server |

This is an npm workspace monorepo. `npm run build` bundles the client and Worker into `dist/server/index.js` for the hosted site. The local server uses the same Worker with a Node SQLite adapter. The game uses an original procedural Three.js mansion. No third party game artwork is included.

Guest room tokens stay in browser session storage. The Worker checks movement, catches and round timing. Room state is saved in D1 with revision checked updates. This release uses HTTP polling and guest sessions; it does not include accounts, matchmaking, purchases, or production scale networking.

## Studio and navigation

Use **Play Game** to create or join a room. A roster card opens the customisation drawer. In **Launch 3D Viewer**, select a hero or Krothar and toggle **Walk** or **Run** to inspect the animation. Their GLB exports include both clips. Prop exports are static. The cover and portrait illustrations are separate from the real-time Three.js meshes.

Use **WASD** to run or hold **Shift** while moving to walk. Press **V** for the three floors. Walk up the curved foyer stairs or take a blue lift with **E** to go up and **Q** to go down. Press **F** near a boarded door to clear it for everyone. Press **Esc** for settings and exit.

## Rebuild the character library

The game uses the checked-in roster.bin geometry and roster.json poses in apps/client/assets. Blender is only needed when editing the models. From the project root, with Blender 5.3 on your PATH, run

```sh
node scripts/beast-source.mjs
blender --background --factory-startup --python-exit-code 1 --python scripts/characters.py
blender --background --factory-startup --python-exit-code 1 --python scripts/preview.py
npm run build
```

The generator replaces both runtime assets and outputs/ZORVYX.blend. Save manual edits separately. The Blender scene has a collection per character and 20 frames of animation at 30 fps. Pass `-- --side` or `-- --detail` to the preview script for alternate angles. The game uses joint transforms and vertex colours to reduce download size. The studio render also uses procedural bump materials.
