# PROJECT ZORVYX — The Mansion

A multiplayer 3D picture hunt. Each player gets a secret picture to complete. Collect its four cards, swap cards with nearby players, then find the room displaying that exact painting. The first correct claim wins.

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

1. Enter a name and choose a face, badge colour, and one of eight outfits. Make a room and share its six letter code, or join a friend's room.
2. The host starts with 5–12 players. **Add Computer Player** fills empty places for a solo test.
3. Explore the ground floor and first floor. The map shows cards in rooms on your current floor. Use the central staircase to change floors. Walk to a **CARDS HERE** sign above a room's card table, then press **E** or the **PICK UP CARD** button. Your hand holds eight cards.
4. Select one of your cards and a nearby player's card to offer a swap. Computer players swap immediately; real players accept or decline.
5. Once you have pieces 1, 2, 3, and 4 of your picture, go to the room with that painting and press **Claim This Painting**.

| Key | Action |
| --- | --- |
| W A S D or arrow keys | Walk |
| Drag mouse | Look around in first person |
| Mouse wheel over the cards panel | Scroll through cards, room actions, and trades |
| V | Open or close the full floor map |
| X | Use the central staircase to change floors |
| E | Pick up a nearby card |
| 1–8 | Select a card in your hand |
| F | Claim the painting in your room |
| ? | Show all keys |
| Esc | Close an open panel |

The camera stays in first person. Use **FOV** to switch between 65°, 75°, and 85°. Use the **Room Cards** or **Trade Cards** button to jump down the cards panel. Touch controls appear on small screens.

Use **EXIT GAME** at the top of the game screen to return home. Leaving releases your cards into the nearest room and removes you from the match.

Rooms made with the earlier game rules cannot be used with this version; make a new room.

## Project layout

| Path | Purpose |
| --- | --- |
| `apps/client/src/` | Three.js scene, original procedural paintings, interface, and character outfits from the supplied `character_outfits.zip` |
| `apps/worker/src/` | HTTP API and Cloudflare Worker |
| `packages/game/src/` | Shared map, cards, trades, movement, win rules |
| `database/`, `drizzle/` | D1 schema and committed migration |
| `docs/API.md` | Request and response guide |
| `docs/ARCHITECTURE.md` | Design and current limits |
| `scripts/` | Build and local server |

This is an npm workspace monorepo. `npm run build` bundles the client and Worker into `dist/server/index.js` for the hosted site. The local server uses the same Worker with a Node SQLite adapter. The game uses original code drawn paintings and an original procedural Three.js mansion. No third party game artwork is included.

Guest room tokens stay in browser session storage. The Worker checks movement, card ownership, trade proximity, and claims. Room state is saved in D1 with revision checked updates. This release uses HTTP polling and guest sessions; it does not include accounts, matchmaking, purchases, or production scale networking.
