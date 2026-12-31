# Architecture

## Game flow

`lobby → active → ended`. The host starts a 5–12 player room. One random player becomes the beast. Contact within 1.65 metres on a clear path catches a survivor. The beast wins when all survivors are caught. Survivors win at 120 seconds or if the beast leaves.

## Packages and state

- `packages/game/src/manor.ts` defines the three floor grids, openings, stairs and collision checks shared by browser and Worker. Each cell spans seven metres.
- `apps/client` renders instanced Three.js geometry and SVG maps. Floor height follows the player along each staircase.
- `apps/worker` authenticates room tokens and saves versioned room snapshots to D1. Actions and room reads advance the clock and computer players. Bot catch-up is limited to one second per request. There is no background process for empty rooms.
- `scripts/dev.mjs` serves the same Worker locally with SQLite.
