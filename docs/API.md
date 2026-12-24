# Game HTTP API

All routes use JSON. Successful responses are JSON. Errors are `{ "error": "message" }` with a non 2xx status. Send `Authorization: Bearer <guest-token>` on room and action requests. Room codes are six uppercase alphanumeric characters. Tokens are secret and must not be shared.

| Method | Path | Body / query | Result |
| --- | --- | --- | --- |
| GET | `/api/health` | none | Server version and health flag |
| POST | `/api/rooms` | `{ "name": "Ada", "face": "silly", "suitColor": "pink" }` | `201` with `{ code, token, state }` |
| POST | `/api/rooms/join` | `{ "code": "ABC234", "name": "Lin", "face": "cool", "suitColor": "mint" }` | `{ code, token, state }` |
| GET | `/api/room?code=ABC234` | Bearer token | Viewer specific room state |
| POST | `/api/action` | `{ "code": "ABC234", "action": { ... } }` plus Bearer token | Updated viewer specific state |

## Action messages

| `kind` | Additional fields | Rule |
| --- | --- | --- |
| `add-bot` | none | Host, lobby, fewer than 12 players |
| `start` | none | Host, lobby, 5–12 players |
| `move` | `x`, `z` numbers | Alive player, active match, valid path and speed |
| `task` | `station` ID | Crew or independent, within four units of an unfinished terminal |
| `sabotage` | `station` ID | Infiltrator or Rogue AI, within four units, cooldown ready |
| `eliminate` | `target` player ID | Infiltrator, alive target within 2.5 units, cooldown ready |
| `meeting` | none | Alive player in active match, cooldown ready |
| `vote` | `target` player ID or `skip` | Alive player in meeting, once per meeting |
| `chat` | `text` up to 240 characters | Lobby or meeting only |

Station IDs: `command`, `reactor`, `medical`, `lab`, `security`, `engineering`, `quarters`, `comms`, `airlock`, `observation`.

## Viewer state

`state` contains `code`, `phase` (`lobby`, `active`, `meeting`, `ended`), `host`, `players`, `tasks`, `sabotaged`, `meetingEnds`, `votes`, `messages`, `winner`, `event`, `eventEnds`, `selfId`, `isHost`, and `cooldown`. Player `face` and `suitColor` are visible to everyone. Valid faces: `smile`, `wink`, `silly`, `cool`, `surprised`. Valid colours: `sunny`, `pink`, `mint`, `blue`, `purple`. Both fields are optional; unknown values fall back to `smile` and `sunny`. Player `token` fields are never returned. Faction and role are returned for the requesting player only until the match has ended. Vote targets are not returned during the meeting; `votes` only exposes who voted.

The server uses optimistic concurrency on the D1 room row. Failed concurrent updates retry, then return a retryable room busy error. Clients poll `/api/room` for current state; actions return the new state immediately.
