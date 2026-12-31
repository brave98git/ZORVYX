# Game HTTP API

All routes use JSON. Errors are `{ "error": "message" }` with a non 2xx status. Room and action requests need `Authorization: Bearer <guest-token>`. Room codes are six uppercase alphanumeric characters. Keep guest tokens private.

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `{ "ok": true, "game": "PROJECT ZORVYX", "version": "1.0.0" }` |
| POST | `/api/rooms` | `{ "name": "Asha", "face": "silly", "suitColor": "pink", "outfit": "summer" }` | `201` `{ "code", "token", "state" }` |
| POST | `/api/rooms/join` | `{ "code": "ABC234", "name": "Ravi", "face": "cool", "suitColor": "blue", "outfit": "formal" }` | `{ "code", "token", "state" }` |
| GET | `/api/room?code=ABC234` | Bearer token | Viewer state |
| POST | `/api/action` | `{ "code": "ABC234", "action": { "kind": "..." } }` plus Bearer token | Updated viewer state |

## Grand Oakwood Manor (layout 3)

The host sends `add-bot` or `start` as the action kind. Start requires 5–12 players. Any player can send `leave`. During play, send `{"kind":"move","x":24.5,"z":30}` in the action field. The server validates the route and derives the floor from the stairs. Coordinates increase east and south. Floor numbers start at zero.

State includes `phase`, `revision`, `selfId`, `isHost`, `startedAt`, `serverTime`, `players` and `winner`. Times are Unix milliseconds. Players have `cursed` and `caught` flags. Room reads advance the simulation while active. The beast can move after 8 seconds and wins by catching everyone before 120 seconds. Clients must start a new room for older layouts.
