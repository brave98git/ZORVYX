# Architecture and roadmap

## Game flow

`lobby → active → meeting → active → ended`. The host starts when five or more players are present. The Worker assigns roles, controls actions, and evaluates the winner. A meeting ends on its timer or after all living human players vote. Crew win when all ten systems are restored or all infiltrators are eliminated. Infiltrators win on parity with living crew. Independent and Rogue AI roles currently influence play but have no separate win screen.

## Technology decisions

- **Three.js** renders the station in the browser. Geometry is procedural and lightweight for the first release; the game rules package holds map coordinates so model replacements can preserve interaction positions.
- **Worker + D1** makes the deployed game a single origin and keeps secret state on the server. Each room is a JSON state row with a revision. This is appropriate for an alpha with small rooms, but not a final large scale networking architecture.
- **HTTP polling** is used because this host does not provide a configured room coordinator. Colyseus would be a good fit for a later dedicated game server with authoritative rooms and WebSocket transport. Socket.IO is flexible, but would require more custom state and lifecycle code. Neither is used in this hosted release.
- **npm workspaces** keeps the client, Worker, and shared rules separate without adding a build orchestrator.

## Database design

The alpha has one `rooms` table: `code` primary key, `state` JSON text, `revision` integer, and `created_at` integer. `state` contains players, secret role data, current phase, tasks, messages, and votes. The Worker is the only code with database access. A commercial expansion should normalize users, profiles, sessions, friendships, matches, participants, missions, wallets, inventory, subscriptions, reports, and audit logs, then move monetary transactions to a separate service with idempotent payment verification.

## Monetization boundary

Purchases, subscriptions, and advertisements are not wired into this release. The future economy service must maintain a transaction ledger and verify payment webhooks before granting premium currency. Cosmetics may alter appearance only. Ads must remain outside active matches and meetings. This game package has no dependency on any future economy module.

## Next releases

1. Dedicated authoritative WebSocket rooms, reconnect leases, input rate limiting, reporting, role specific abilities, and multi client load tests.
2. Email and OAuth accounts, friends, match history, progression, ranked queues, and moderation.
3. Optimized authored GLB assets, audio, accessibility passes, spectator mode, and more maps.
4. Audited marketplace, season pass, optional ads, verified purchases, and operations dashboard.

## Main risks

Polling increases D1 writes and latency. JSON room rows can conflict under high activity, though revision checks prevent silent overwrites. Guest tokens lack account recovery. Current geometry is visually coherent but does not provide a production art pipeline. The procedural training units are a tutorial aid, not a substitute for a full bot strategy system.
