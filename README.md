# PROJECT ZORVYX

A playable browser based 3D social deduction release set aboard NEXUS-09. This repository is an npm workspace monorepo with a Three.js client, an authoritative Cloudflare Worker game API, and shared game rules.

## What works

- Guest callsigns, private room codes, 5–12 player matches, and optional server controlled training units.
- Ten navigable station areas with third person movement, server checked bounds, a minimap, and interactive terminals.
- Server assigned private factions and roles: Crew, Infiltrator, Rogue AI, and Independent.
- Crew tasks, sabotage, elimination, emergency meetings, discussion, voting, timed events, and server determined winners.
- Persistent room state in D1 with revision checked writes. A guest can rejoin the same browser session after refresh.
- A home page gameplay capture from the running Three.js scene. The in-game **Save Photo** control saves a view for players; the local development server can refresh the home image.
- Five funny face choices and five suit colours, shown in the lobby and on the 3D stickman characters.

This is an **alpha gameplay release**. Email or Google sign in, friends, rankings, payments, marketplace, subscriptions, advertisements, admin tools, and production match scaling are not implemented. The role catalog is deliberately limited; several role names currently share faction level capabilities. Training agents perform tasks only. The 3D environment uses authored procedural geometry as replaceable art, rather than production GLB assets.

## Structure

```text
apps/client/src/       Three.js rendering and browser UI
apps/worker/src/       HTTP game API and D1 persistence
packages/game/src/     Map, game rules, role assignment, state machine
database/schema.ts     Database schema
drizzle/               Generated schema migration
docs/API.md            HTTP protocol
docs/ARCHITECTURE.md   Design decisions and roadmap
scripts/build.mjs      Produces Sites Worker artifact
```

## Setup and build

Requires Node.js 22 or newer and npm. From the repository root:

```sh
npm install
npm run dev
```

Open `http://127.0.0.1:8787` in a browser. The local server applies the committed D1 migration to `.local/zorvyx.sqlite` and runs the built Worker through a Node HTTP adapter. Stop it with Ctrl+C. To check code without starting the server:

```sh
npm run typecheck
npm test
```

The Cloudflare Sites deployment uses `.openai/hosting.json`, D1 binding `DB`, and the generated `dist/server/index.js`. The `drizzle/` migration is committed so the host can apply it before deployment. The client is bundled into the Worker and served from `/app.js`; there are no browser CDN dependencies for game code. The remote Google Fonts stylesheet is optional visual polish and the UI falls back to local fonts.

After changing the schema, run `npm run db:generate` and restart the local server. The local adapter is for development; the published version runs with Cloudflare D1.

## Controls

WASD or arrow keys move relative to the camera. Drag on the 3D scene to look around, scroll to zoom, and press V or **See Full Map** to see the full station. Press V again or **Back to Player** to return to your character. E uses the nearest terminal, and M calls a meeting. On touch screens, drag the scene to look around and use the directional controls and on screen action buttons. Only the room host can launch the match. Share the six character room code with other players.

The client predicts local movement and reconciles it with server positions. The WebGL scene stays mounted during HUD updates. Low station dividers keep players visible while the camera turns. Computer players walk along valid routes rather than jumping between stations.

## Security and operational limits

Guest tokens are generated server side and stored in session storage on the current device. The server validates roles, movement speed, proximity, cooldowns, votes, and win conditions. Role information for other players is withheld until the match ends. Room updates use compare and swap revisions to avoid overwriting simultaneous actions.

This alpha uses HTTP polling and stores the whole room in a D1 row. It needs load testing, distributed real time transport, account authentication, abuse controls, and retention policies before a public commercial launch. Do not treat guest sessions as an account or use this build for paid purchases.
