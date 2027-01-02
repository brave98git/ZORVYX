# Aether Reach Virtual-Actor Architecture (Orleans Mapping)

ZORVYX's open-world backend runs on Cloudflare Workers + D1/SQLite (`node:sqlite` locally via `scripts/dev.mjs`) while following Microsoft Orleans virtual-actor patterns in TypeScript. No C# runtime is required today, and every grain maps 1:1 to a Microsoft Orleans cluster component if the world later scales out to stateful Silos.

## 1. Runtime Boundary

- **Entrypoint**: [world-api.ts](file:///d:/ZORVYX/ZORVYX/apps/worker/src/world-api.ts) parses HTTP requests, authenticates Bearer tokens, validates inputs, and delegates every `/api/world/*` operation to `WorldGrainSilo`.
- **Grain Runtime**: [world-grains.ts](file:///d:/ZORVYX/ZORVYX/apps/worker/src/world-grains.ts) implements the silo registry, grain lifecycle base class, event ring buffer, shard grain, spatial zone grain, and player actor grain.
- **Persistence**: Existing `open_worlds` D1/SQLite table with optimistic CAS (`UPDATE ... SET revision = revision + 1 WHERE code = ? AND revision = ?`).
- **Classic `/api/rooms`**: Completely untouched.

## 2. 1:1 TypeScript-to-Orleans Mapping

| ZORVYX TypeScript (`world-grains.ts`) | Microsoft Orleans (C#) | Identity Key | Responsibility |
| --- | --- | --- | --- |
| `WorldGrainSilo` (`WeakMap<Db, WorldGrainSilo>`) | `ISiloHost` + `IGrainFactory` | Per Worker `Db` binding | Activates grains lazily, sweeps idle TTLs, manages `open_worlds` DDL and public shard listing. |
| `GrainBase` | `Grain` base class | `primaryKey: string` | Tracks `activationState`, `OnActivateAsync` / `OnDeactivateAsync`, idle TTL expiration, and lifecycle-aware timer handles disposed on deactivation. |
| `WorldShardStorage` | `IPersistentState<OpenWorldState>` | `code` (6-char uppercase) | Wraps D1 reads/inserts and optimistic CAS `writeState()` (`WriteStateAsync`) keyed by SQL `revision` (`ETag`). |
| `WorldShardGrain` | `WorldShardGrain : Grain, IWorldShardGrain` | `IGrainWithStringKey` (`code`) | Single-threaded serialized mutation queue per shard, tick throttling timer (`200ms`), CAS retries, actor/zone coordination, and delta event stream publishing. |
| `ZonePartitionGrain` | `ZoneGrain : Grain, IZoneGrain` | `IGrainWithStringKey` (`${code}:z_${zx}_${zz}`) | Deterministic `4×4` spatial chunk grid (`128m × 128m` zones across `512m`) computing scoped player/structure slices, dominant biome, Krothar proximity, and `threatDensity`. |
| `PlayerActorGrain` | `PlayerGrain : Grain, IPlayerGrain` | `IGrainWithStringKey` (`${code}:${playerId}`) | Lightweight session projection (identity, empire color, silent flag, heat/cloaked snapshot, heartbeat expiry `180s`). Excludes bearer tokens and full world state. |
| `GrainStreamRingBuffer<WorldEvent>` | Orleans Streams (`IAsyncStream<WorldEvent>`) | `StreamId.Create("world", code)` | Bounded FIFO ring buffer (64 events) hydrated from `state.events` supporting delta polling via `getEventsSince(seq)` and `?sinceSeq=N`. |
| `GrainError` | Typed RPC / Domain Exceptions | HTTP status code | Maps domain and concurrency failures (`403`, `409`, `503`, `400`) cleanly across the HTTP gateway. |

## 3. Concurrency, Persistence & Streams

### Serialized Turn Execution
`WorldShardGrain.enqueue()` chains each request onto a per-shard promise queue so turns never interleave inside an isolate. Failures are isolated to the caller's promise and never poison subsequent queued turns.

### Optimistic CAS Persistence (`WriteStateAsync`)
Because Cloudflare Workers may run multiple isolates concurrently, `WorldShardStorage.writeState()` enforces SQLite/D1 compare-and-swap on `revision`.
- `join()` retries up to `5` times on conflict, returning `409` if exhausted.
- `applyAction()` retries up to `6` times on conflict, returning `409` if exhausted.
- `getState()` throttles simulation ticks to `TICK_INTERVAL_MS` (`200ms`); on CAS conflict it reloads the latest committed state without replaying a stale poll write.

### Worker-Safe Grain Timers
Unlike long-running .NET Silos, Cloudflare Workers must not hold live background `setInterval` handles for idle shards. `GrainBase.registerGrainTimer()` tracks logical timer periods (`world-tick`, `actor-sweep`, `heartbeat-expiry`) that are checked lazily on grain turns and disposed in `onDeactivate()`.

### Event Delta Streams (`?sinceSeq=N`)
`GET /api/world/state?code=ABC123&sinceSeq=12` returns incremental events from `GrainStreamRingBuffer<WorldEvent>`:
- `deltaEvents`: events with `seq > sinceSeq`
- `latestEventSeq`: highest observed `state.eventSeq`
- `deltaTruncated`: `true` if events between `sinceSeq + 1` and the oldest buffered event were evicted

Because the stream hydrates from persisted `state.events` on every `readState()`, delta queries continue working across grain deactivation/reactivation and isolate cold starts.

## 4. Spatial Partitioning (`4×4` Zone Grid)

Aether Reach spans `512m × 512m` (`[-256, 256)` on X and Z). `ZonePartitionGrain` divides it into 16 deterministic `128m × 128m` sectors (`z_0_0` through `z_3_3`):
- Players and structures are bucketed via `zoneCoordsFor(x, z)`.
- Dominant biome is sampled across 5 points inside the sector (center + 4 quadrants).
- `threatDensity` (`0..1`) combines biome mask factor, average player heat, Krothar distance/alert level, active decoys/beacons/cloak domes, and Eclipse multiplier.
- `GET /api/world/state` includes `activeZone` (viewer's sector summary) and returns all 16 zone summaries when `?zones=1` is passed.

## 5. Future Scale-Out to Microsoft Orleans C#

When player counts exceed single-shard D1 throughput, this module ports directly to an Orleans Silo cluster:

```csharp
// IWorldShardGrain.cs
public interface IWorldShardGrain : IGrainWithStringKey
{
    Task<CreateWorldResult> CreateInitialAsync(CreateWorldOptions options);
    Task<JoinWorldResult> JoinAsync(JoinWorldOptions options);
    Task<GetStateResult> GetStateAsync(GetStateOptions options);
    Task<ApplyActionResult> ApplyActionAsync(ApplyActionOptions options);
    Task<EventStreamSlice> GetEventsSinceAsync(long sinceSeq);
}

// IZoneGrain.cs
public interface IZoneGrain : IGrainWithStringKey
{
    Task<ZonePartitionSnapshot> RecomputeAsync(ZoneSyncRequest request);
    Task<ZonePartitionSummary?> GetSummaryAsync();
}

// IPlayerGrain.cs
public interface IPlayerGrain : IGrainWithStringKey
{
    Task<PlayerActorState> SyncFromPlayerAsync(PlayerSyncDto player, string zoneId);
    Task<PlayerActorState?> RecordHeartbeatAsync();
    Task<PlayerActorState?> GetProjectionAsync();
}
```

### Silo Migration Notes
1. Replace `WorldShardStorage` with `AddAzureTableGrainStorage("worldStore")` / PostgreSQL ADO.NET grain storage with `ETag` concurrency enabled.
2. Replace `GrainStreamRingBuffer<WorldEvent>` with Orleans Streams (`AddMemoryStreams("WorldStream")` in dev, Azure Event Hubs / Kafka in production) and push deltas directly to WebSocket gateways.
3. Convert `WorldState`, `PlayerActorState`, and `ZonePartitionSnapshot` to `[GenerateSerializer]` classes with `[Id(n)]` properties.
4. Register native `this.RegisterGrainTimer(...)` callbacks inside `WorldShardGrain.OnActivateAsync` to tick active shards automatically without requiring poll requests.
5. Keep bearer token validation at the stateless API gateway / auth grain boundary—never place raw tokens or WebSocket connections inside grain state.
