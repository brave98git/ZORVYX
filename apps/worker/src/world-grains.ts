import type { Db } from './index'
import {
  advanceOpenWorld,
  applyWorldAction,
  biomeAt,
  BIOME_META,
  computeCycle,
  createOpenWorld,
  EMPIRE_COLOR_KEYS,
  makeWorldPlayer,
  MAX_WORLD_PLAYERS,
  publicOpenWorld,
  randomSeed,
  WORLD_HALF,
  WORLD_SIZE,
  WORLD_VERSION,
  type BiomeId,
  type EmpireColor,
  type OpenWorldPublicState,
  type OpenWorldState,
  type PlayerMotion,
  type WorldEvent,
  type WorldPlayer,
} from '../../../packages/game/src/open-world'

// ── Constants matching Orleans lifecycle & ZORVYX world bounds ──────────────
export const ZONE_GRID_SIZE = 4
export const ZONE_SIZE = WORLD_SIZE / ZONE_GRID_SIZE // 128m x 128m per zone across 512m world
export const SHARD_IDLE_TTL_MS = 5 * 60_000
export const ZONE_IDLE_TTL_MS = 2 * 60_000
export const PLAYER_IDLE_TTL_MS = 3 * 60_000
export const PLAYER_HEARTBEAT_TTL_MS = 3 * 60_000 // Matches advanceOpenWorld prune window
export const TICK_INTERVAL_MS = 200
export const SWEEP_INTERVAL_MS = 60_000
export const EVENT_STREAM_CAPACITY = 64
export const JOIN_CAS_RETRIES = 5
export const ACTION_CAS_RETRIES = 6
export const CREATE_CODE_RETRIES = 6

export type GrainActivationState = 'inactive' | 'activating' | 'active' | 'deactivating'
export type DeactivationReason = 'idle_ttl' | 'silo_sweep' | 'evicted' | 'manual' | 'storage_error'

export class GrainError extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = 'GrainError'
    this.status = status
  }
}

/**
 * Lifecycle-aware timer handle mirroring Orleans RegisterGrainTimer().
 * Evaluated deterministically on grain turns so Cloudflare Workers never leak
 * dangling setInterval timers for idle shards.
 */
interface GrainTimerEntry {
  readonly name: string
  readonly periodMs: number
  lastFiredAt: number
  disposed: boolean
}

/**
 * Minimal virtual-actor base mirroring Microsoft Orleans `Grain`.
 * Single-threaded turn discipline, explicit activation/deactivation hooks,
 * and lifecycle-bound timer disposal.
 */
export abstract class GrainBase {
  readonly primaryKey: string
  readonly idleTtlMs: number
  activationState: GrainActivationState = 'inactive'
  activatedAt = 0
  lastActivityAt = 0
  private timers = new Map<string, GrainTimerEntry>()

  constructor(primaryKey: string, idleTtlMs: number) {
    this.primaryKey = primaryKey
    this.idleTtlMs = idleTtlMs
  }

  protected registerGrainTimer(name: string, periodMs: number, now: number): GrainTimerEntry {
    const entry: GrainTimerEntry = { name, periodMs, lastFiredAt: now, disposed: false }
    this.timers.set(name, entry)
    return entry
  }

  protected isTimerDue(name: string, now: number): boolean {
    const entry = this.timers.get(name)
    if (!entry || entry.disposed) return false
    return now - entry.lastFiredAt >= entry.periodMs
  }

  protected markTimerFired(name: string, now: number): void {
    const entry = this.timers.get(name)
    if (entry && !entry.disposed) entry.lastFiredAt = now
  }

  protected disposeTimers(): void {
    for (const entry of this.timers.values()) {
      entry.disposed = true
    }
    this.timers.clear()
  }

  touch(now: number): void {
    this.lastActivityAt = now
  }

  isIdleExpired(now: number): boolean {
    return this.activationState === 'active' && now - this.lastActivityAt >= this.idleTtlMs
  }

  async ensureActive(now: number): Promise<void> {
    if (this.activationState === 'active') {
      this.touch(now)
      return
    }
    this.activationState = 'activating'
    this.activatedAt = now
    this.lastActivityAt = now
    await this.onActivate(now)
    this.activationState = 'active'
  }

  async deactivate(reason: DeactivationReason): Promise<void> {
    if (this.activationState === 'inactive' || this.activationState === 'deactivating') return
    this.activationState = 'deactivating'
    try {
      await this.onDeactivate(reason)
    } finally {
      this.disposeTimers()
      this.activationState = 'inactive'
    }
  }

  protected async onActivate(_now: number): Promise<void> {
    // Subclasses register timers or load lightweight projections here.
  }

  protected async onDeactivate(_reason: DeactivationReason): Promise<void> {
    // Subclasses flush or clear transient caches here.
  }
}

// ── Event delta stream ring buffer (Orleans Streams analogue) ───────────────
export interface EventStreamSlice<T extends { seq: number }> {
  events: T[]
  latestSeq: number
  truncated: boolean
}

export class GrainStreamRingBuffer<T extends { seq: number }> {
  private readonly capacity: number
  private buffer: T[] = []
  private latestSeqValue = 0

  constructor(capacity = EVENT_STREAM_CAPACITY) {
    this.capacity = capacity
  }

  get latestSeq(): number {
    return this.latestSeqValue
  }

  get size(): number {
    return this.buffer.length
  }

  publish(event: T): void {
    if (event.seq <= this.latestSeqValue && this.buffer.some((e) => e.seq === event.seq)) {
      return
    }
    if (this.buffer.length >= this.capacity && event.seq <= this.buffer[0].seq) {
      return
    }
    if (event.seq > this.latestSeqValue) {
      this.latestSeqValue = event.seq
    }
    // Keep strictly ascending by seq even when merging out-of-order snapshots.
    if (this.buffer.length === 0 || event.seq > this.buffer[this.buffer.length - 1].seq) {
      this.buffer.push(event)
    } else {
      const insertAt = this.buffer.findIndex((e) => e.seq > event.seq)
      if (insertAt >= 0) this.buffer.splice(insertAt, 0, event)
      else this.buffer.push(event)
    }
    if (this.buffer.length > this.capacity) {
      this.buffer = this.buffer.slice(this.buffer.length - this.capacity)
    }
  }

  publishMany(events: readonly T[], knownLatestSeq = 0): void {
    if (knownLatestSeq > this.latestSeqValue) {
      this.latestSeqValue = knownLatestSeq
    }
    for (const ev of events) {
      this.publish(ev)
    }
  }

  getSince(sinceSeq: number): EventStreamSlice<T> {
    const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? Math.floor(sinceSeq) : 0
    if (this.buffer.length === 0) {
      return {
        events: [],
        latestSeq: this.latestSeqValue,
        truncated: this.latestSeqValue > safeSince,
      }
    }
    const oldestSeq = this.buffer[0].seq
    const truncated = oldestSeq > safeSince + 1 && this.latestSeqValue > safeSince
    const events = this.buffer.filter((e) => e.seq > safeSince)
    return {
      events,
      latestSeq: this.latestSeqValue,
      truncated,
    }
  }

  clear(): void {
    this.buffer = []
    this.latestSeqValue = 0
  }
}

// ── Spatial Zone Partitioning (4x4 grid across 512m world) ──────────────────
export interface ZoneCoords {
  zx: number
  zz: number
}

export interface ZoneBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  centerX: number
  centerZ: number
}

export interface ZonePartitionSummary {
  zoneId: string
  zx: number
  zz: number
  dominantBiome: BiomeId
  biomeMaskFactor: number
  playerCount: number
  structureCount: number
  activeStructureCount: number
  fracturedCount: number
  beaconCount: number
  decoyCount: number
  cloakDomeCount: number
  avgPlayerHeat: number
  maxPlayerHeat: number
  krotharInZone: boolean
  krotharDistance: number
  threatDensity: number
  updatedAt: number
}

export interface ZonePartitionSnapshot extends ZonePartitionSummary {
  bounds: ZoneBounds
  playerIds: string[]
  structureIds: string[]
}

export function clampZoneCoord(index: number): number {
  return Math.max(0, Math.min(ZONE_GRID_SIZE - 1, Math.floor(index)))
}

export function zoneCoordsFor(x: number, z: number): ZoneCoords {
  const zx = clampZoneCoord((x + WORLD_HALF) / ZONE_SIZE)
  const zz = clampZoneCoord((z + WORLD_HALF) / ZONE_SIZE)
  return { zx, zz }
}

export function zoneIdForCoords(zx: number, zz: number): string {
  return `z_${zx}_${zz}`
}

export function zoneIdForPosition(x: number, z: number): string {
  const { zx, zz } = zoneCoordsFor(x, z)
  return zoneIdForCoords(zx, zz)
}

export function zoneBounds(zx: number, zz: number): ZoneBounds {
  const minX = -WORLD_HALF + zx * ZONE_SIZE
  const minZ = -WORLD_HALF + zz * ZONE_SIZE
  return {
    minX,
    maxX: minX + ZONE_SIZE,
    minZ,
    maxZ: minZ + ZONE_SIZE,
    centerX: minX + ZONE_SIZE / 2,
    centerZ: minZ + ZONE_SIZE / 2,
  }
}

function sampleDominantBiome(bounds: ZoneBounds, seed: number): BiomeId {
  const offset = ZONE_SIZE * 0.25
  const samples: BiomeId[] = [
    biomeAt(bounds.centerX, bounds.centerZ, seed),
    biomeAt(bounds.centerX - offset, bounds.centerZ - offset, seed),
    biomeAt(bounds.centerX + offset, bounds.centerZ - offset, seed),
    biomeAt(bounds.centerX - offset, bounds.centerZ + offset, seed),
    biomeAt(bounds.centerX + offset, bounds.centerZ + offset, seed),
  ]
  const counts = new Map<BiomeId, number>()
  for (const b of samples) {
    counts.set(b, (counts.get(b) ?? 0) + 1)
  }
  let best = samples[0]
  let bestCount = counts.get(best) ?? 0
  for (const [biome, count] of counts.entries()) {
    if (count > bestCount) {
      best = biome
      bestCount = count
    }
  }
  return best
}

/**
 * Spatial chunk grain (`IZoneGrain` / `ZoneGrain`) covering one 128m x 128m
 * sector of the 4x4 Aether Reach partition grid. Keeps structure/player slices
 * and biome threat density scoped per chunk.
 */
export class ZonePartitionGrain extends GrainBase {
  readonly shardCode: string
  readonly zx: number
  readonly zz: number
  readonly zoneId: string
  readonly bounds: ZoneBounds
  private snapshot: ZonePartitionSnapshot | null = null

  constructor(shardCode: string, zx: number, zz: number) {
    const czx = clampZoneCoord(zx)
    const czz = clampZoneCoord(zz)
    const zoneId = zoneIdForCoords(czx, czz)
    super(`${shardCode}:${zoneId}`, ZONE_IDLE_TTL_MS)
    this.shardCode = shardCode
    this.zx = czx
    this.zz = czz
    this.zoneId = zoneId
    this.bounds = zoneBounds(czx, czz)
  }

  recompute(world: OpenWorldState, now: number, isEclipse: boolean): ZonePartitionSnapshot {
    this.touch(now)
    const playerIds: string[] = []
    let heatSum = 0
    let maxHeat = 0
    for (const p of world.players) {
      const c = zoneCoordsFor(p.x, p.z)
      if (c.zx !== this.zx || c.zz !== this.zz) continue
      playerIds.push(p.id)
      heatSum += p.heat
      if (p.heat > maxHeat) maxHeat = p.heat
    }

    const structureIds: string[] = []
    let activeStructureCount = 0
    let fracturedCount = 0
    let beaconCount = 0
    let decoyCount = 0
    let cloakDomeCount = 0
    for (const s of world.structures) {
      const c = zoneCoordsFor(s.x, s.z)
      if (c.zx !== this.zx || c.zz !== this.zz) continue
      structureIds.push(s.id)
      if (s.fracturedAt > 0) {
        fracturedCount += 1
        continue
      }
      activeStructureCount += 1
      if (s.type === 'beacon') beaconCount += 1
      else if (s.type === 'decoy') decoyCount += 1
      else if (s.type === 'cloak_dome') cloakDomeCount += 1
    }

    const dominantBiome = sampleDominantBiome(this.bounds, world.seed)
    const biomeMaskFactor = BIOME_META[dominantBiome].maskFactor
    const kc = zoneCoordsFor(world.krothar.x, world.krothar.z)
    const krotharInZone = kc.zx === this.zx && kc.zz === this.zz
    const krotharDistance = Number(
      Math.hypot(world.krothar.x - this.bounds.centerX, world.krothar.z - this.bounds.centerZ).toFixed(1),
    )

    const avgPlayerHeat = playerIds.length > 0 ? Math.round(heatSum / playerIds.length) : 0
    const proximityRisk = Math.max(0, 1 - krotharDistance / (ZONE_SIZE * 1.8))
    const structureSignal = Math.min(1, decoyCount * 0.35 + beaconCount * 0.18 - cloakDomeCount * 0.16)
    const biomeRisk = Math.max(0, (biomeMaskFactor - 0.5) * 0.45)
    const rawThreat =
      biomeRisk +
      (avgPlayerHeat / 100) * 0.32 +
      proximityRisk * (0.28 + world.krothar.alertLevel * 0.25) +
      structureSignal * 0.2 +
      (krotharInZone ? 0.25 : 0)
    const threatDensity = Number(
      Math.max(0, Math.min(1, rawThreat * (isEclipse ? 1.35 : 1))).toFixed(3),
    )

    this.snapshot = {
      zoneId: this.zoneId,
      zx: this.zx,
      zz: this.zz,
      bounds: this.bounds,
      dominantBiome,
      biomeMaskFactor,
      playerIds,
      structureIds,
      playerCount: playerIds.length,
      structureCount: structureIds.length,
      activeStructureCount,
      fracturedCount,
      beaconCount,
      decoyCount,
      cloakDomeCount,
      avgPlayerHeat,
      maxPlayerHeat: maxHeat,
      krotharInZone,
      krotharDistance,
      threatDensity,
      updatedAt: now,
    }
    return this.snapshot
  }

  getSnapshot(): ZonePartitionSnapshot | null {
    return this.snapshot
  }

  getSummary(): ZonePartitionSummary | null {
    if (!this.snapshot) return null
    const { bounds: _b, playerIds: _p, structureIds: _s, ...summary } = this.snapshot
    return summary
  }

  protected override async onDeactivate(_reason: DeactivationReason): Promise<void> {
    this.snapshot = null
  }
}

// ── Lightweight Per-Player Session Projection (`IPlayerGrain`) ──────────────
export interface PlayerActorState {
  playerId: string
  shardCode: string
  name: string
  outfit: string
  empireColor: EmpireColor
  zoneId: string
  x: number
  y: number
  z: number
  yaw: number
  motion: PlayerMotion
  silent: boolean
  heat: number
  cloaked: boolean
  stasisUntil: number
  score: number
  streakSince: number
  joinedAt: number
  lastHeartbeat: number
  expiresAt: number
}

/**
 * Per-player virtual actor (`IPlayerGrain` / `PlayerGrain`).
 * Intentionally excludes bearer tokens and full world state so each grain
 * projection stays small, serializable, and safe to inspect/evict.
 */
export class PlayerActorGrain extends GrainBase {
  readonly shardCode: string
  readonly playerId: string
  private state: PlayerActorState | null = null

  constructor(shardCode: string, playerId: string) {
    super(`${shardCode}:${playerId}`, PLAYER_IDLE_TTL_MS)
    this.shardCode = shardCode
    this.playerId = playerId
  }

  protected override async onActivate(now: number): Promise<void> {
    this.registerGrainTimer('heartbeat-expiry', 30_000, now)
  }

  syncFromPlayer(player: WorldPlayer, zoneId: string, now: number): PlayerActorState {
    this.touch(now)
    const lastHeartbeat = Math.max(player.lastSeen, now)
    this.state = {
      playerId: player.id,
      shardCode: this.shardCode,
      name: player.name,
      outfit: player.outfit,
      empireColor: player.empireColor,
      zoneId,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      motion: player.motion,
      silent: player.silent,
      heat: player.heat,
      cloaked: player.cloaked,
      stasisUntil: player.stasisUntil,
      score: player.score,
      streakSince: player.streakSince,
      joinedAt: player.joinedAt,
      lastHeartbeat,
      expiresAt: lastHeartbeat + PLAYER_HEARTBEAT_TTL_MS,
    }
    return this.state
  }

  recordHeartbeat(now: number): PlayerActorState | null {
    this.touch(now)
    if (!this.state) return null
    this.state.lastHeartbeat = now
    this.state.expiresAt = now + PLAYER_HEARTBEAT_TTL_MS
    return this.state
  }

  isExpired(now: number): boolean {
    if (!this.state) return true
    return now >= this.state.expiresAt
  }

  getProjection(): PlayerActorState | null {
    return this.state ? { ...this.state } : null
  }

  protected override async onDeactivate(_reason: DeactivationReason): Promise<void> {
    this.state = null
  }
}

// ── Persistent State wrapper (`IPersistentState<OpenWorldState>`) ───────────
class WorldShardStorage {
  readonly code: string
  private readonly db: Db
  state: OpenWorldState | null = null
  etag = -1
  recordExists = false

  constructor(db: Db, code: string) {
    this.db = db
    this.code = code
  }

  async readState(): Promise<{ state: OpenWorldState; revision: number }> {
    const row = await this.db
      .prepare('SELECT state, revision FROM open_worlds WHERE code = ?')
      .bind(this.code)
      .first<{ state: string; revision: number }>()
    if (!row) {
      this.state = null
      this.recordExists = false
      throw new GrainError('World not found', 400)
    }
    const parsed = JSON.parse(row.state) as OpenWorldState
    if (parsed.version !== WORLD_VERSION) {
      throw new GrainError('This world uses an older version. Create a new shard.', 400)
    }
    this.state = parsed
    this.etag = row.revision
    this.recordExists = true
    return { state: parsed, revision: row.revision }
  }

  async insertInitial(state: OpenWorldState, now: number): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO open_worlds (code, name, is_public, state, revision, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
      )
      .bind(this.code, state.name, state.isPublic ? 1 : 0, JSON.stringify(state), now, now)
      .run()
    this.state = state
    this.etag = 0
    this.recordExists = true
  }

  /**
   * Explicit optimistic CAS write (`WriteStateAsync` equivalent).
   * Returns true iff the revision matched and D1 committed revision + 1.
   */
  async writeState(now: number): Promise<boolean> {
    if (!this.state || !this.recordExists || this.etag < 0) {
      throw new GrainError('Cannot write uninitialized shard state', 500)
    }
    const res = await this.db
      .prepare('UPDATE open_worlds SET state = ?, updated_at = ?, revision = revision + 1 WHERE code = ? AND revision = ?')
      .bind(JSON.stringify(this.state), now, this.code, this.etag)
      .run()
    if ((res.meta?.changes ?? 0) === 1) {
      this.etag += 1
      return true
    }
    return false
  }

  clearState(): void {
    this.state = null
    this.etag = -1
    this.recordExists = false
  }
}

// ── World Shard Grain DTOs ──────────────────────────────────────────────────
export interface CreateWorldOptions {
  worldName: string
  playerName: string
  outfit: string
  look: unknown
  empireColor: EmpireColor
  seed: number
  isPublic: boolean
  now?: number
}

export interface CreateWorldResult {
  code: string
  token: string
  state: OpenWorldPublicState
  revision: number
}

export interface JoinWorldOptions {
  name: string
  outfit: string
  look: unknown
  empireColor: EmpireColor
  now?: number
}

export interface JoinWorldResult {
  code: string
  token: string
  state: OpenWorldPublicState
  revision: number
}

export interface GetStateOptions {
  token: string
  sinceSeq?: number | null
  includeZones?: boolean
  now?: number
}

export interface GetStateResult {
  state: OpenWorldPublicState
  revision: number
  activeZone: ZonePartitionSummary
  zones?: ZonePartitionSummary[]
  deltaEvents?: WorldEvent[]
  latestEventSeq?: number
  deltaTruncated?: boolean
}

export interface ApplyActionOptions {
  token: string
  action: Record<string, unknown>
  now?: number
}

export interface ApplyActionResult {
  state: OpenWorldPublicState
  revision: number
}

/**
 * Single-threaded virtual actor per world shard key (`code`), mirroring
 * Microsoft Orleans `WorldShardGrain : Grain, IWorldShardGrain`.
 *
 * - Serializes every turn through a per-shard promise queue (no lock contention).
 * - Persists state explicitly via optimistic CAS `writeState()` retries.
 * - Evaluates timer-style tick throttling (`TICK_INTERVAL_MS`).
 * - Maintains an event delta stream ring buffer (`getEventsSince(seq)`).
 * - Coordinates `ZonePartitionGrain` (4x4 spatial grid) and `PlayerActorGrain`s.
 */
export class WorldShardGrain extends GrainBase {
  readonly code: string
  private readonly silo: WorldGrainSilo
  private readonly storage: WorldShardStorage
  private readonly eventStream = new GrainStreamRingBuffer<WorldEvent>(EVENT_STREAM_CAPACITY)
  private queue: Promise<void> = Promise.resolve()

  constructor(silo: WorldGrainSilo, db: Db, code: string) {
    super(code, SHARD_IDLE_TTL_MS)
    this.code = code
    this.silo = silo
    this.storage = new WorldShardStorage(db, code)
  }

  protected override async onActivate(now: number): Promise<void> {
    this.registerGrainTimer('world-tick', TICK_INTERVAL_MS, now)
    this.registerGrainTimer('actor-sweep', 30_000, now)
  }

  protected override async onDeactivate(_reason: DeactivationReason): Promise<void> {
    this.storage.clearState()
    this.eventStream.clear()
  }

  private enqueue<T>(turn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(turn, turn)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private hydrateStream(state: OpenWorldState): void {
    this.eventStream.publishMany(state.events, state.eventSeq)
  }

  private async syncActorsAndZones(
    state: OpenWorldState,
    now: number,
    focusPlayerId?: string,
    recomputeAllZones = false,
  ): Promise<{ activeZone?: ZonePartitionSummary; zones?: ZonePartitionSummary[] }> {
    const livePlayerIds = new Set<string>()
    let focusZoneCoords: ZoneCoords | null = null
    for (const p of state.players) {
      livePlayerIds.add(p.id)
      const zoneId = zoneIdForPosition(p.x, p.z)
      const actorGrain = this.silo.getPlayerGrain(this.code, p.id)
      await actorGrain.ensureActive(now)
      actorGrain.syncFromPlayer(p, zoneId, now)
      if (p.id === focusPlayerId) {
        focusZoneCoords = zoneCoordsFor(p.x, p.z)
      }
    }
    await this.silo.pruneShardPlayers(this.code, livePlayerIds)

    if (this.isTimerDue('actor-sweep', now)) {
      this.markTimerFired('actor-sweep', now)
      await this.silo.sweepIdleGrains(now)
    }

    const cycle = computeCycle(state, now)
    if (recomputeAllZones) {
      const zones: ZonePartitionSummary[] = []
      let activeZone: ZonePartitionSummary | undefined
      for (let zz = 0; zz < ZONE_GRID_SIZE; zz++) {
        for (let zx = 0; zx < ZONE_GRID_SIZE; zx++) {
          const zGrain = this.silo.getZoneGrain(this.code, zx, zz)
          await zGrain.ensureActive(now)
          zGrain.recompute(state, now, cycle.isEclipse)
          const summary = zGrain.getSummary()
          if (summary) {
            zones.push(summary)
            if (focusZoneCoords && focusZoneCoords.zx === zx && focusZoneCoords.zz === zz) {
              activeZone = summary
            }
          }
        }
      }
      return { activeZone, zones }
    }

    if (focusZoneCoords) {
      const zGrain = this.silo.getZoneGrain(this.code, focusZoneCoords.zx, focusZoneCoords.zz)
      await zGrain.ensureActive(now)
      zGrain.recompute(state, now, cycle.isEclipse)
      return { activeZone: zGrain.getSummary() ?? undefined }
    }

    return {}
  }

  getEventsSince(sinceSeq: number): EventStreamSlice<WorldEvent> {
    return this.eventStream.getSince(sinceSeq)
  }

  createInitial(options: CreateWorldOptions, now: number): Promise<CreateWorldResult> {
    return this.enqueue(async () => {
      await this.ensureActive(now)
      const player = makeWorldPlayer(
        crypto.randomUUID(),
        crypto.randomUUID(),
        options.playerName,
        options.outfit,
        options.look,
        options.empireColor,
        options.seed,
        now,
      )
      const state = createOpenWorld(this.code, options.worldName, player, options.seed, options.isPublic, now)
      await this.storage.insertInitial(state, now)
      this.hydrateStream(state)
      this.markTimerFired('world-tick', now)
      await this.syncActorsAndZones(state, now, player.id, false)
      return {
        code: this.code,
        token: player.token,
        state: publicOpenWorld(state, player.id, now),
        revision: 0,
      }
    })
  }

  join(options: JoinWorldOptions): Promise<JoinWorldResult> {
    const now = options.now ?? Date.now()
    const token = crypto.randomUUID()
    return this.enqueue(async () => {
      await this.ensureActive(now)
      for (let attempt = 0; attempt < JOIN_CAS_RETRIES; attempt++) {
        const { state, revision } = await this.storage.readState()
        advanceOpenWorld(state, now)
        if (state.players.length >= MAX_WORLD_PLAYERS) {
          throw new GrainError('World shard is full (16 players)', 400)
        }
        const unique = state.players.some((p) => p.name.toLowerCase() === options.name.toLowerCase())
          ? `${options.name.slice(0, 16)} ${state.players.length + 1}`
          : options.name
        const player = makeWorldPlayer(
          crypto.randomUUID(),
          token,
          unique,
          options.outfit,
          options.look,
          options.empireColor,
          state.seed,
          now,
        )
        state.players.push(player)
        if (await this.storage.writeState(now)) {
          this.hydrateStream(state)
          this.markTimerFired('world-tick', now)
          await this.syncActorsAndZones(state, now, player.id, false)
          return {
            code: this.code,
            token,
            state: publicOpenWorld(state, player.id, now),
            revision: revision + 1,
          }
        }
      }
      throw new GrainError('World is busy; retry', 409)
    })
  }

  getState(options: GetStateOptions): Promise<GetStateResult> {
    const now = options.now ?? Date.now()
    return this.enqueue(async () => {
      await this.ensureActive(now)
      let { state, revision } = await this.storage.readState()
      this.hydrateStream(state)

      const actor = state.players.find((p) => p.token === options.token)
      if (!actor) throw new GrainError('Session expired or not in world', 403)
      actor.lastSeen = now

      const tickDue = now - state.tick >= TICK_INTERVAL_MS
      if (tickDue) {
        advanceOpenWorld(state, now)
        this.markTimerFired('world-tick', now)
        if (await this.storage.writeState(now)) {
          revision += 1
          this.hydrateStream(state)
        } else {
          // Another isolate already advanced the simulation. Reload fresh state instead of replaying.
          const fresh = await this.storage.readState()
          state = fresh.state
          revision = fresh.revision
          this.hydrateStream(state)
          const freshActor = state.players.find((p) => p.id === actor.id && p.token === options.token)
          if (!freshActor) throw new GrainError('Session expired or not in world', 403)
          freshActor.lastSeen = now
        }
      }

      const viewer = state.players.find((p) => p.id === actor.id) ?? actor
      const { activeZone, zones } = await this.syncActorsAndZones(
        state,
        now,
        viewer.id,
        Boolean(options.includeZones),
      )
      const fallbackZone = activeZone ?? {
        zoneId: zoneIdForPosition(viewer.x, viewer.z),
        ...zoneCoordsFor(viewer.x, viewer.z),
        dominantBiome: biomeAt(viewer.x, viewer.z, state.seed),
        biomeMaskFactor: BIOME_META[biomeAt(viewer.x, viewer.z, state.seed)].maskFactor,
        playerCount: 1,
        structureCount: 0,
        activeStructureCount: 0,
        fracturedCount: 0,
        beaconCount: 0,
        decoyCount: 0,
        cloakDomeCount: 0,
        avgPlayerHeat: viewer.heat,
        maxPlayerHeat: viewer.heat,
        krotharInZone: false,
        krotharDistance: 0,
        threatDensity: 0,
        updatedAt: now,
      }

      const result: GetStateResult = {
        state: publicOpenWorld(state, viewer.id, now),
        revision,
        activeZone: fallbackZone,
      }
      if (options.includeZones && zones) {
        result.zones = zones
      }
      if (options.sinceSeq !== undefined && options.sinceSeq !== null) {
        const delta = this.eventStream.getSince(options.sinceSeq)
        result.deltaEvents = delta.events
        result.latestEventSeq = delta.latestSeq
        result.deltaTruncated = delta.truncated
      }
      return result
    })
  }

  applyAction(options: ApplyActionOptions): Promise<ApplyActionResult> {
    const now = options.now ?? Date.now()
    return this.enqueue(async () => {
      await this.ensureActive(now)
      for (let attempt = 0; attempt < ACTION_CAS_RETRIES; attempt++) {
        const { state, revision } = await this.storage.readState()
        const actor = state.players.find((p) => p.token === options.token)
        if (!actor) throw new GrainError('Session expired or not in world', 403)
        advanceOpenWorld(state, now)
        applyWorldAction(state, actor.id, options.action, now)
        state.updatedAt = now
        if (await this.storage.writeState(now)) {
          this.hydrateStream(state)
          this.markTimerFired('world-tick', now)
          const stillInWorld = state.players.some((p) => p.id === actor.id)
          await this.syncActorsAndZones(state, now, stillInWorld ? actor.id : undefined, false)
          return {
            state: publicOpenWorld(state, actor.id, now),
            revision: revision + 1,
          }
        }
      }
      throw new GrainError('World is busy; retry', 409)
    })
  }
}

// ── Silo Host / Grain Factory (scoped per Db via WeakMap) ───────────────────
export interface WorldListItem {
  code: string
  name: string
  players: number
  structures: number
  updatedAt: number
}

export interface GrainSiloDiagnostics {
  shards: number
  zones: number
  players: number
}

function randomShardCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('')
}

/**
 * Per-database virtual-actor silo mirroring Orleans `ISiloHost` + `IGrainFactory`.
 * Lazily activates shards, spatial zones, and player actors, and sweeps idle
 * grains on access without background timers.
 */
export class WorldGrainSilo {
  private readonly db: Db
  private tableReady = false
  private lastSweepAt = 0
  private readonly shards = new Map<string, WorldShardGrain>()
  private readonly zones = new Map<string, ZonePartitionGrain>()
  private readonly players = new Map<string, PlayerActorGrain>()

  constructor(db: Db) {
    this.db = db
  }

  async ensureTable(): Promise<void> {
    if (this.tableReady) return
    try {
      await this.db
        .prepare(`CREATE TABLE IF NOT EXISTS open_worlds (
          code TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          is_public INTEGER DEFAULT 1 NOT NULL,
          state TEXT NOT NULL,
          revision INTEGER DEFAULT 0 NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`)
        .bind()
        .run()
    } catch {
      // Table may already exist or test mock handles DDL separately.
    }
    this.tableReady = true
  }

  private maybeSweepDue(now: number): boolean {
    if (now - this.lastSweepAt < SWEEP_INTERVAL_MS) return false
    this.lastSweepAt = now
    return true
  }

  async sweepIdleGrains(now = Date.now()): Promise<number> {
    let deactivated = 0
    for (const [key, grain] of this.players.entries()) {
      if (grain.isIdleExpired(now) || grain.isExpired(now)) {
        this.players.delete(key)
        await grain.deactivate('idle_ttl')
        deactivated += 1
      }
    }
    for (const [key, grain] of this.zones.entries()) {
      if (grain.isIdleExpired(now)) {
        this.zones.delete(key)
        await grain.deactivate('idle_ttl')
        deactivated += 1
      }
    }
    for (const [key, grain] of this.shards.entries()) {
      if (grain.isIdleExpired(now)) {
        this.shards.delete(key)
        await grain.deactivate('idle_ttl')
        deactivated += 1
      }
    }
    return deactivated
  }

  getShardGrain(code: string, _now = Date.now()): WorldShardGrain {
    let shard = this.shards.get(code)
    if (!shard) {
      shard = new WorldShardGrain(this, this.db, code)
      this.shards.set(code, shard)
    }
    return shard
  }

  getZoneGrain(code: string, zx: number, zz: number): ZonePartitionGrain {
    const czx = clampZoneCoord(zx)
    const czz = clampZoneCoord(zz)
    const key = `${code}:${zoneIdForCoords(czx, czz)}`
    let zone = this.zones.get(key)
    if (!zone) {
      zone = new ZonePartitionGrain(code, czx, czz)
      this.zones.set(key, zone)
    }
    return zone
  }

  getPlayerGrain(code: string, playerId: string): PlayerActorGrain {
    const key = `${code}:${playerId}`
    let actor = this.players.get(key)
    if (!actor) {
      actor = new PlayerActorGrain(code, playerId)
      this.players.set(key, actor)
    }
    return actor
  }

  async pruneShardPlayers(code: string, livePlayerIds: ReadonlySet<string>): Promise<void> {
    const prefix = `${code}:`
    for (const [key, actor] of this.players.entries()) {
      if (!key.startsWith(prefix)) continue
      if (!livePlayerIds.has(actor.playerId)) {
        await actor.deactivate('evicted')
        this.players.delete(key)
      }
    }
  }

  async listPublicWorlds(): Promise<WorldListItem[]> {
    try {
      const row = await this.db
        .prepare(
          `SELECT json_group_array(json_object(
            'code', code,
            'name', name,
            'players', COALESCE(json_array_length(json_extract(state, '$.players')), 0),
            'structures', COALESCE(json_array_length(json_extract(state, '$.structures')), 0),
            'updatedAt', updated_at
          )) AS list FROM (
            SELECT code, name, state, updated_at FROM open_worlds
            WHERE is_public = 1 ORDER BY updated_at DESC LIMIT 12
          )`,
        )
        .bind()
        .first<{ list: string }>()
      return row?.list ? (JSON.parse(row.list) as WorldListItem[]) : []
    } catch {
      return []
    }
  }

  async createWorld(options: CreateWorldOptions): Promise<CreateWorldResult> {
    const now = options.now ?? Date.now()
    if (this.maybeSweepDue(now)) await this.sweepIdleGrains(now)
    const seed = options.seed > 0 ? options.seed : randomSeed()
    for (let i = 0; i < CREATE_CODE_RETRIES; i++) {
      const code = randomShardCode()
      if (this.shards.has(code)) continue
      const shard = this.getShardGrain(code, now)
      try {
        return await shard.createInitial({ ...options, seed }, now)
      } catch {
        // Retry code collision and clear failed shard registration cleanly.
        await shard.deactivate('storage_error')
        this.shards.delete(code)
      }
    }
    throw new GrainError('Could not create world', 503)
  }

  getDiagnostics(): GrainSiloDiagnostics {
    return {
      shards: this.shards.size,
      zones: this.zones.size,
      players: this.players.size,
    }
  }
}

const silos = new WeakMap<Db, WorldGrainSilo>()

export function getWorldSilo(db: Db): WorldGrainSilo {
  let silo = silos.get(db)
  if (!silo) {
    silo = new WorldGrainSilo(db)
    silos.set(db, silo)
  }
  return silo
}

export function isValidEmpireColor(value: unknown): value is EmpireColor {
  return EMPIRE_COLOR_KEYS.includes(value as EmpireColor)
}
