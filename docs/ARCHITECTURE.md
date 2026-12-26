# Architecture

## Game flow

`lobby → active → ended`. The host starts a 5–12 player room. Each player receives a private target painting, one guaranteed piece of it, and three other cards. The rest of an 80 card deck is spread across ten rooms. Every painting has two copies of each of its four pieces, so players can collect, drop, and trade without a single missing card blocking completion. The puzzle board reveals owned pieces without showing the painting title. The first player to hold all four distinct pieces and claim the matching room wins.

## Packages and state

- `packages/game` defines mansion floors, room coordinates, passable paths, card and trade rules, and winner check. The Worker imports this package for authoritative actions. The client imports map data and movement checks for immediate feedback.
- `apps/client` renders an original procedural mansion in Three.js, draws original paintings on Canvas, and shows cards, puzzle board, floor map, trade offers, and controls. The world uses a third person camera with adjustable field of view and a cutaway full map view.
- `apps/worker` serves the client and API from one origin. Guest tokens identify room members. D1 stores room JSON with a revision number. Compare and swap writes avoid silently losing simultaneous actions.
- `scripts/dev.mjs` runs the built Worker locally with a SQLite adapter and serves a development only preview image upload route. The hosted Worker has no preview upload route.

The mansion has a grand hall and five rooms on each of two floors. The central staircase switches floors; room actions and trading require players to be on the same floor. The current floor is shown as a cutaway so room interiors remain visible. The mansion, furniture, and paintings are procedural original art. Oak, limestone, brass, rugs, and each room's colour make areas easier to recognise.

## Current limits

Polling and a single JSON row per room suit small matches. Larger public matches need a dedicated real time room service, connection recovery, abuse controls, and load tests. Computer players are stationary trading partners for local practice. Guest sessions do not provide account recovery. The art and character models are procedural and can later be replaced with authored assets.
