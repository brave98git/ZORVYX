# Game HTTP API

All routes use JSON. Errors are `{ "error": "message" }` with a non 2xx status. Room and action requests need `Authorization: Bearer <guest-token>`. Room codes are six uppercase alphanumeric characters. Keep guest tokens private.

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `{ "ok": true, "game": "PROJECT ZORVYX", "version": "1.0.0" }` |
| POST | `/api/rooms` | `{ "name": "Asha", "face": "silly", "suitColor": "pink", "outfit": "summer" }` | `201` `{ "code", "token", "state" }` |
| POST | `/api/rooms/join` | `{ "code": "ABC234", "name": "Ravi", "face": "cool", "suitColor": "blue", "outfit": "formal" }` | `{ "code", "token", "state" }` |
| GET | `/api/room?code=ABC234` | Bearer token | Viewer state |
| POST | `/api/action` | `{ "code": "ABC234", "action": { "kind": "..." } }` plus Bearer token | Updated viewer state |

## Grand Oakwood Manor (layout 4)

The host sends `add-bot` or `start` as the action kind. Start requires 5–12 players. Any player can send `leave`. During play, send `{"kind":"move","x":24.5,"z":30}` in the action field. The server validates the route and derives the floor from the stairs. Coordinates increase east and south. Floor numbers start at zero.

State includes `phase`, `revision`, `selfId`, `isHost`, `startedAt`, `serverTime`, `players` and `winner`. Times are Unix milliseconds. Players have `cursed` and `caught` flags. Room reads advance the simulation while active. The beast can move after 8 seconds and wins by catching everyone before 120 seconds. Clients must start a new room for older layouts.

Room creation and join accept an optional `look` array of five zero-based indices for hair, outfit, accessory, dye and expression. Each index accepts 0–2. The eight existing outfit IDs correspond to Reid through Chloe in roster order.

Send action kind `up` or `down` within 1.38 m of a lift. The player field `ride` includes the destination floor `to` and arrival time `end` during the 1.7 second trip. Send `break` within 2.3 m of a barricade. The room's `broken` array contains the zero-based door indices cleared for everyone this round.
