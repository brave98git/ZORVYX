# PROJECT ZORVYX — Grand Oakwood Manor

A first-person multiplayer survival-chase game set across the three floors of **Grand Oakwood Manor**. One player becomes **Krothar, The Apex Behemoth** — everyone else has two minutes to evade the hunt through winding staircases, secret passages, lifts, and breakable barricades.

Built as an npm workspace monorepo with **React**, **Three.js**, **Framer Motion**, **Tailwind CSS**, a shared TypeScript simulation core, and a **Cloudflare Worker + D1** backend (running locally on Node.js SQLite).

---

## Table of Contents

- [Core Gameplay & Rules](#core-gameplay--rules)
- [Controls](#controls)
- [Characters & Boss](#characters--boss)
- [Grand Oakwood Manor (3-Floor Map)](#grand-oakwood-manor-3-floor-map)
- [3D Studio & Armory](#3d-studio--armory)
- [Getting Started Locally](#getting-started-locally)
- [Scripts & Testing](#scripts--testing)
- [HTTP API Summary](#http-api-summary)
- [Project Layout](#project-layout)
- [Architecture & Current Limits](#architecture--current-limits)

---

## Core Gameplay & Rules

| Setting | Value |
| :--- | :--- |
| **Players per room** | 5–12 (host can add computer `Scout` bots to fill rooms) |
| **Match flow** | `lobby` → `active` → `ended` |
| **Round timer** | **120 seconds** (`2:00`) |
| **Beast release delay** | **8 seconds** after round start before Krothar can move or catch |
| **Catch range** | **1.65 m** on an unobstructed line/path (same elevation) |
| **Beast speed (bot)** | `4.10 m/s` |
| **Survivor speed (bot)** | `3.65 m/s` |
| **Lift travel time** | **1.7 seconds** (players riding a lift cannot be caught mid-trip) |
| **Lift interaction radius** | `1.38 m` |
| **Barricade break radius** | `2.30 m` (broken doors stay open for all players for the round) |
| **Beast win condition** | Catch every survivor before the 2-minute timer expires |
| **Survivor win condition** | Survive until `120s`, or if the beast disconnects/leaves |

- One random player is assigned **Krothar** (`cursed: true`) when the host starts the match; everyone else plays a survivor.
- Rooms use a six-character uppercase alphanumeric code (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding lookalikes).
- Guest room tokens are stored in browser `sessionStorage`. All movement, floor transitions, catches, lift rides, barricade breaks, and round timers are validated authoritatively on the server.

---

## Controls

| Key / Input | Action |
| :--- | :--- |
| `W` `A` `S` `D` | Run |
| `Shift` + `W` `A` `S` `D` | Walk |
| Mouse drag | Look around (first-person camera) |
| `E` | Ride lift **up** one floor (when on a blue lift platform) |
| `Q` | Ride lift **down** one floor (when on a blue lift platform) |
| `F` | Smash a boarded barricade door (clears it for everyone) |
| `V` | Toggle the 3-floor blueprint map overlay |
| `Esc` | Open settings / leave room |

> **Stair direction:** Walk **north** to climb up a staircase and **south** to go down. Elevation interpolates smoothly along every staircase tile.

---

## Characters & Boss

All 9 playable characters ship as rigged, textured **GLB** models with realistic **Texture 3.5** geometry-aligned faces/eyes, baked skeletal animations, and photorealistic portraits in the roster showcase.

### Boss

| Name | Title | Height | Model | Tris | Joints | Animations |
| :--- | :--- | :---: | :--- | :---: | :---: | :--- |
| **Krothar** | The Apex Behemoth | 385 cm | `apps/client/assets/krothar.glb` (`3.11 MB`) | 18,456 | 84 | `idle`, `walk`, `run`, `attack` |

**Krothar highlights:**
- **Geometry-aligned Texture 3.5 eyes & magma chest** with a dedicated emissive glow mask so the deep-set fiery eyes and chest crack blaze naturally under **Studio** and **Night** lighting.
- **Articulated 6-bone tail (`Tail01`–`Tail06`)** parented to `Pelvis`, with dorsal obsidian spines, a barbed spearhead blade tip, and phase-lagged S-curve wave physics baked into all 4 animations.
- **Custom monster `attack` clip** (`1.42s` @ 24 fps): rear-back roar wind-up, heavy sweeping right-arm claw cleave with forward eye-lock, delayed tail whip follow-through, and smooth return to combat stance.

### Survivors (Playable Roster)

| # | Name | Role | Height | Model | Tris | Joints | Animations |
| :---: | :--- | :--- | :---: | :--- | :---: | :---: | :--- |
| 1 | **Reid** | Warrior | 182 cm | `apps/client/assets/heroes/reid.glb` (`1.69 MB`) | 44,999 | 78 | `idle`, `walk`, `run` |
| 2 | **Kai** | Rogue | 175 cm | `apps/client/assets/heroes/kai.glb` (`1.58 MB`) | 44,999 | 78 | `idle`, `walk`, `run` |
| 3 | **Valerius** | Mage | 186 cm | `apps/client/assets/heroes/valerius.glb` (`3.36 MB`) | 44,929 | 78 | `idle`, `walk`, `run` |
| 4 | **Zane** | Brawler | 190 cm | `apps/client/assets/heroes/zane.glb` (`3.28 MB`) | 44,927 | 79 | `idle`, `walk`, `run` |
| 5 | **Elena** | Knight | 170 cm | `apps/client/assets/heroes/elena.glb` (`3.87 MB`) | 44,848 | 79 | `idle`, `walk`, `run` |
| 6 | **Lyra** | Archer | 168 cm | `apps/client/assets/heroes/lyra.glb` (`3.43 MB`) | 44,822 | 78 | `idle`, `walk`, `run` |
| 7 | **Seraphina** | Healer | 162 cm | `apps/client/assets/heroes/seraphina.glb` (`3.64 MB`) | 44,158 | 78 | `idle`, `walk`, `run` |
| 8 | **Chloe** | Assassin | 158 cm | `apps/client/assets/heroes/chloe.glb` (`3.27 MB`) | 44,988 | 78 | `idle`, `walk`, `run` |

All 6 heroes with wide coats, pants, skirts, hip tassets, sashes, or holsters (`Valerius`, `Zane`, `Elena`, `Lyra`, `Seraphina`, `Chloe`) have cleaned lower-body skinning weights so clothes deform cleanly without arm-stretching spikes during `Walk` and `Run`.

**Customisation drawer options** (saved per player via `look` array):
- **Hair:** `Signature` · `Long` · `Topknot`
- **Outfit:** `Classic` · `Plate` · `Cloak`
- **Accessory:** `None` · `Crown` · `Scarf`
- **Dye:** `Original` · `Crimson` · `Azure`
- **Expression:** `Calm` · `Angry` · `Surprised`

---

## Grand Oakwood Manor (3-Floor Map)

Defined in [`packages/game/src/manor.ts`](packages/game/src/manor.ts) (`layoutVersion: 4`). Each grid cell is **7 m × 7 m** with a floor height of **4.6 m** (9 columns × 6 rows = `63 m × 42 m` footprint).

- **Floor 1 (Ground):** Rear courtyard, Conservatory, Billiard room, Stage, Dining hall, Kitchen, Library, Smoking lounge, Secret passage, Grand foyer, Ballroom, Portico, **Grand stairs (`^`)**
- **Floor 2 (Upper Suites):** Master suite, Dressing room, Upper library, Gallery, Trophy room, Private study, Guest suites I–IV, Balcony, Secret passage, **Grand stairs (`^`)**, **Service stairs (`+`)**
- **Floor 3 (Attic & Observatory):** Clock tower, Observatory, Roof walk, Archives, Servants’ quarters, Infirmary, Secret passage, **Service stairs (`+`)**

### Map Landmarks

- **Lifts (2):** `(50.8, 17.5)` and `(8.8, 17.5)` — connect all three floors (`E` up, `Q` down)
- **Breakable Barricades (5):**
  - Floor 1: `(52.5, 21.0)` and `(14.0, 31.5)`
  - Floor 2: `(56.0, 24.5)` and `(59.5, 28.0)`
  - Floor 3: `(49.0, 24.5)`
- **Interactive Blueprint:** Available on the landing page (including a **3D Cutaway** view of all three floors and roof) and in-game with `V`.

---

## 3D Studio & Armory

Click **Launch 3D Viewer** on the landing page (or inspect **Krothar** in the Boss Spotlight section) to open the side-by-side **3D Studio** modal:

- **Animation controls:** `Idle`, `Walk`, `Run`, and **`Attack`** (shown automatically for models with an `attack` clip, such as Krothar; resets cleanly to `Idle` when switching to a hero without one), plus a `0.25×`–`2.00×` speed slider.
- **Display tools:** `Turntable`, `Wireframe`, `Floor Grid`, `Reset View`, and `Show Skeleton` / `Hide Skeleton`.
- **Lighting presets:** `Studio`, `Rim`, `Day`, `Night`.
- **Live stats:** Bounding box `HEIGHT`, `WIDTH`, `DEPTH`, triangle count (`TRIS`), and rig/clip badge.
- **Export:** **Export .GLB** downloads the checked-in `.glb` directly for Krothar and all 8 heroes, or generates a runtime `.glb` for procedural Armory items.

### Armory (11 Weapons & Props)

Procedural Three.js props in [`apps/client/src/catalog.ts`](apps/client/src/catalog.ts):
`Longsword` · `Twin daggers` · `Arcane staff` · `War hammer` · `Aegis shield` · `Recurve bow` · `Sun sceptre` · `Shadow katana` · `Quiver` · `Grimoire` · `Manor key`

---

## Getting Started Locally

**Prerequisites:** Node.js **22+** (uses the built-in `node:sqlite` adapter).

```sh
npm install
npm run dev
```

`npm run dev` builds the client and Worker bundle and starts the local server at **[http://127.0.0.1:8787](http://127.0.0.1:8787)**. It automatically creates `.local/zorvyx.sqlite` and runs migrations from `drizzle/`. Stop with `Ctrl+C`.

> **Note on static assets:** During local development, `scripts/dev.mjs` serves `/assets/krothar.glb`, `/assets/heroes/*.glb`, and `/assets/portraits/*.jpg` directly from `apps/client/assets/` with `no-cache`. `apps/worker/src/index.ts` bundles the client JS, fonts, gameplay preview, and `/api/*` routes for Cloudflare Worker hosting.

---

## Team sync commands

Pull this commit once with `git pull --ff-only origin main` on a clean main
branch, then reopen the repo in Codex. Skills live in `.agents/skills/`.
Send the slash text as a chat request. If the client reserves slash commands,
use the explicit skill name instead.

| Chat request | Codex skill | Terminal from the repo root |
| --- | --- | --- |
| `/sync-main` | `$sync-main` | `npm run sync-main` |
| `/sync-live-link` | `$sync-live-link` | `npm run sync-live-link` |

**Sync main** switches to local main and fast-forwards it from origin/main.
Commit or stash changes first. Feature branches stay intact. Divergent or
unpublished main commits require manual reconciliation.

**Sync live link** opens an interactive Codex CLI session from the terminal.
In Codex chat, use the skill directly. Publishing requires the Sites plugin,
write access to the existing [ZORVYX Site](https://project-zorvyx-2189.coymimosa16.chatgpt.site/)
and a full clone of brave98git/ZORVYX. Push or merge changes into GitHub
main first. The workflow publishes only that remote snapshot, tests the
Worker, and verifies the source tree before deploying. It stops on unknown
hosted changes. Never commit credentials.

The Worker fetches character files from the public GitHub revision set by
`ZORVYX_REVISION` at build time. Check `/api/health` for `assetRevision`.
Local development serves files from disk.

## Scripts & Testing

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Build client + Worker and launch local dev server on port `8787` (`PORT` env supported) |
| `npm run build` | Bundle client (`esbuild` + Tailwind utilities), preview image, fonts, and Worker into `dist/server/index.js` |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Build project and run the Node test suite (`tests/*.test.mjs` — **17 tests** covering API, host migration, manor connectivity, stairs, lifts, doors, props, and character animation/joint integrity) |
| `npm run db:generate` | Generate Drizzle D1 migrations from `database/schema.ts` |

### Legacy Procedural Character Rebuild (Optional)

The runtime game loads the `.glb` models above, while fallback procedural meshes live in `apps/client/assets/roster.bin` and `roster.json`. To regenerate those legacy procedural assets with Blender 5.3 on your `PATH`:

```sh
node scripts/beast-source.mjs
blender --background --factory-startup --python-exit-code 1 --python scripts/characters.py
blender --background --factory-startup --python-exit-code 1 --python scripts/preview.py
npm run build
```

---

## HTTP API Summary

All API endpoints return JSON. Room and action requests require `Authorization: Bearer <guest-token>`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check (`ok`, `game`, `version`) |
| `POST` | `/api/rooms` | Create a new room and receive `{ code, token, state }` |
| `POST` | `/api/rooms/join` | Join an existing lobby room by 6-character code |
| `GET` | `/api/room?code=XXXXXX` | Poll room state (advances active simulation when `>= 240 ms` elapsed) |
| `POST` | `/api/action` | Submit `add-bot`, `start`, `leave`, `move`, `up`, `down`, or `break` |

See [`docs/API.md`](docs/API.md) for full request/response schemas.

---

## Project Layout

```text
├── apps/
│   ├── client/
│   │   ├── assets/
│   │   │   ├── krothar.glb          # Rigged boss (84 joints, 4 clips, emissive Texture 3.5)
│   │   │   ├── heroes/*.glb         # 8 rigged heroes (78–79 joints, 3 clips each)
│   │   │   ├── portraits/*.jpg      # Roster portraits for Reid–Chloe
│   │   │   ├── fonts/               # Local display fonts (Goodfish)
│   │   │   ├── game-preview.jpg     # Landing/gameplay preview
│   │   │   └── roster.bin / .json   # Legacy procedural mesh/pose fallback
│   │   └── src/
│   │       ├── character-glb.ts     # Unified GLB loader, Meshopt decoder, root-motion pin & mixer
│   │       ├── krothar-glb.ts       # Compatibility alias for character-glb.ts
│   │       ├── viewer.tsx           # 3D Studio Three.js viewport, lights, grid, skeleton, export
│   │       ├── showcase.tsx / .css  # Landing page, roster, 3D Studio modal, manor map UI
│   │       ├── catalog.ts           # Hero metadata, customisation options & 11 Armory props
│   │       ├── main.ts              # First-person hunt loop, networking & input handling
│   │       ├── mansion.ts           # Instanced Three.js Grand Oakwood Manor builder
│   │       ├── audio.ts / rig.ts    # Procedural audio & fallback procedural animation
│   │       └── finishes.ts / paintings.ts
│   └── worker/src/index.ts          # Cloudflare Worker HTTP API & bundled asset handler
├── packages/game/src/
│   ├── manor.ts                     # Shared 3-floor grid, openings, curved stairs, doors & collision
│   └── index.ts                     # Shared simulation, bot pathfinding, lift/door/catch rules
├── database/schema.ts               # Drizzle D1 schema
├── drizzle/                         # Committed SQL migrations
├── docs/                            # API.md & ARCHITECTURE.md
├── scripts/                         # build.mjs, dev.mjs & Blender helper scripts
└── tests/                           # api.test.mjs, game.test.mjs, motion.test.mjs (17 tests)
```

---

## Architecture & Current Limits

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design overview.

- Uses **HTTP polling** with optimistic-concurrency `revision` checks on D1/SQLite snapshots (bot catch-up is capped at 1 second per request).
- Guest sessions only — no accounts, matchmaking, voice chat, or persistent progression.
- No background worker ticks empty rooms; simulation advances on room reads and player actions.
