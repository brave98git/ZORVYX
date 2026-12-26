# Game HTTP API

All routes use JSON. Errors are `{ "error": "message" }` with a non 2xx status. Room and action requests need `Authorization: Bearer <guest-token>`. Room codes are six uppercase alphanumeric characters. Keep guest tokens private.

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `{ "ok": true, "game": "PROJECT ZORVYX", "version": "0.3.0" }` |
| POST | `/api/rooms` | `{ "name": "Asha", "face": "silly", "suitColor": "pink", "outfit": "summer" }` | `201` `{ "code", "token", "state" }` |
| POST | `/api/rooms/join` | `{ "code": "ABC234", "name": "Ravi", "face": "cool", "suitColor": "blue", "outfit": "formal" }` | `{ "code", "token", "state" }` |
| GET | `/api/room?code=ABC234` | Bearer token | Viewer state |
| POST | `/api/action` | `{ "code": "ABC234", "action": { "kind": "..." } }` plus Bearer token | Updated viewer state |

`name` is 2–20 letters, numbers, spaces, `_`, or `-`. Faces: `smile`, `wink`, `silly`, `cool`, `surprised`. Badge colours: `sunny`, `pink`, `mint`, `blue`, `purple`. Outfits: `casual`, `formal`, `red-check`, `striped`, `street`, `mustard`, `gym`, `summer`. Unknown appearance values use defaults.

## Actions

| `kind` | Additional fields | Rule |
| --- | --- | --- |
| `add-bot` | — | Host in lobby, up to 12 players |
| `leave` | — | Remove the player from a lobby or match; active cards return to the nearest room |
| `start` | — | Host in lobby, 5–12 players |
| `move` | `x`, `z` numbers | Valid route, speed, and map bounds |
| `use-stairs` | — | Within 3 units of the central staircase; switches between ground and first floor |
| `collect` | `station`, `cardId` | Player within 4 units of room, card in that room, hand under 8 |
| `drop` | `station`, `cardId` | Player within 4 units of room, card in player's hand |
| `offer-trade` | `target`, `giveCardId`, `takeCardId` | Player IDs/cards valid, distance at most 3.5 units; bot trades finish immediately |
| `accept-trade` | `tradeId` | Recipient still near sender, both cards still held |
| `decline-trade` | `tradeId` | Sender or recipient may cancel |
| `claim` | `station` | Player near room, owns all four distinct pieces of private goal, room painting matches goal |

Station IDs: `arcade`, `market`, `garden`, `studio`, `hotel`, `tram`, `homes`, `radio`, `gate`, `terrace`.

## Viewer state

Responses contain `code`, `phase` (`lobby`, `active`, `ended`), `updatedAt`, `host`, `players`, `roomCards`, `trades`, `winner`, `selfId`, `isHost`, `handLimit`, and the requesting player's `goal`. Each player exposes `id`, `name`, `x`, `z`, `floor` (0 ground, 1 first), `bot`, `face`, `suitColor`, `outfit`, and `cards`. Room actions and trades require players to be on the same floor. The requesting player's goal is private until the end. Guest tokens never appear in viewer state. A card is `{ "id": "...", "painting": "arcade", "piece": 0 }`; pieces 0–3 correspond to the four quarters.

The server stores one JSON room row in D1 and uses optimistic revision checks for concurrent updates. Clients poll `GET /api/room`; actions return the new state immediately. Trade offers expire after 60 seconds. A room created with an older map returns an error and requires a new code.
