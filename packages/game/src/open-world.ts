export const WORLD_SIZE = 512
export const WORLD_HALF = WORLD_SIZE / 2
export const CHUNK_SIZE = 64
export const BUILD_GRID = 4
export const WATER_LEVEL = 1.65
export const MAX_WORLD_PLAYERS = 16
export const MAX_STRUCTURES = 360
export const MAX_STRUCTURES_PER_PLAYER = 85
export const WORLD_VERSION = 1
export const WORLD_CYCLE_SECONDS = 360
export const ECLIPSE_DURATION_SECONDS = 58
export const ECLIPSE_START_RATIO = 0.82

export type BiomeId = 'canopy' | 'foundry' | 'basin' | 'monoliths' | 'caldera'
export type EmpireColor = 'cyan' | 'amber' | 'emerald' | 'violet' | 'crimson' | 'pearl'
export type WorldTimeMode = 'auto' | 'day' | 'dusk' | 'night'
export type PlayerMotion = 'idle' | 'walk' | 'run' | 'crouch' | 'dash' | 'glide'
export type KrotharState = 'prowl' | 'investigate' | 'stalk' | 'hunt' | 'breach' | 'retreat'
export type BuildCategory = 'structure' | 'stealth' | 'empire'
export type BuildType =
  | 'foundation'
  | 'wall'
  | 'glass_wall'
  | 'gate'
  | 'ramp'
  | 'roof'
  | 'tower'
  | 'bunker'
  | 'cloak_dome'
  | 'decoy'
  | 'emp_pylon'
  | 'flare_trap'
  | 'beacon'
  | 'lantern'
  | 'relay'
  | 'monument'

export interface BuildSpec {
  type: BuildType
  name: string
  short: string
  category: BuildCategory
  tier: 1 | 2 | 3
  heat: number
  maxHp: number
  height: number
  radius?: number
  solid?: boolean
  walkable?: boolean
  description: string
  keyHint?: string
}

export const EMPIRE_COLORS: Record<EmpireColor, { label: string; hex: number; css: string; dim: string }> = {
  cyan: { label: 'Aether Cyan', hex: 0x38e8ff, css: '#38e8ff', dim: '#0d4f60' },
  amber: { label: 'Solar Amber', hex: 0xffb347, css: '#ffb347', dim: '#5e3911' },
  emerald: { label: 'Bio Emerald', hex: 0x34f5a8, css: '#34f5a8', dim: '#0f4c36' },
  violet: { label: 'Rift Violet', hex: 0xb77cff, css: '#b77cff', dim: '#3b2060' },
  crimson: { label: 'Apex Crimson', hex: 0xff5a6e, css: '#ff5a6e', dim: '#5c1823' },
  pearl: { label: 'Nova Pearl', hex: 0xe6f4ff, css: '#e6f4ff', dim: '#3d5163' },
}
export const EMPIRE_COLOR_KEYS = Object.keys(EMPIRE_COLORS) as EmpireColor[]

export const BIOME_META: Record<
  BiomeId,
  { name: string; subtitle: string; maskFactor: number; accent: string; ground: number; altGround: number }
> = {
  canopy: {
    name: 'Whispering Canopy',
    subtitle: 'Bio-luminescent pines · Natural -40% signal masking',
    maskFactor: 0.6,
    accent: '#34f5a8',
    ground: 0x3a5432,
    altGround: 0x596b3c,
  },
  foundry: {
    name: 'Sunken Foundry',
    subtitle: 'Rusted turbines & conduits · Shelter corridors',
    maskFactor: 0.85,
    accent: '#ffb347',
    ground: 0x4d463c,
    altGround: 0x6c5e4b,
  },
  basin: {
    name: 'Echoing Basin',
    subtitle: 'Mirror lake & Aether Spire · Wide open sightlines',
    maskFactor: 1.15,
    accent: '#38e8ff',
    ground: 0x3c5258,
    altGround: 0x5a7073,
  },
  monoliths: {
    name: 'Shattered Monoliths',
    subtitle: 'Floating obsidian plateaus · Ideal glide & sky forts',
    maskFactor: 1.05,
    accent: '#b77cff',
    ground: 0x48474e,
    altGround: 0x6a6568,
  },
  caldera: {
    name: 'Obsidian Caldera',
    subtitle: "Krothar's volcanic lair · Extreme Eclipse danger",
    maskFactor: 1.3,
    accent: '#ff5a6e',
    ground: 0x2b2526,
    altGround: 0x4a3832,
  },
}

export const BUILD_CATALOG: BuildSpec[] = [
  { type: 'foundation', name: 'Alloy Deck', short: 'Deck', category: 'structure', tier: 1, heat: 0, maxHp: 140, height: 0.5, walkable: true, description: 'Auto-pillared platform that levels sloped terrain.', keyHint: '1' },
  { type: 'wall', name: 'Aero Wall', short: 'Wall', category: 'structure', tier: 1, heat: 0, maxHp: 160, height: 3.6, solid: true, description: 'Armored cover panel. Slows Krothar breaches.', keyHint: '2' },
  { type: 'glass_wall', name: 'Hard-Light Wall', short: 'Glass', category: 'structure', tier: 1, heat: 0.3, maxHp: 110, height: 3.6, solid: true, description: 'Translucent barrier so you can watch Krothar pass.', keyHint: '3' },
  { type: 'gate', name: 'Blast Gate', short: 'Gate', category: 'structure', tier: 2, heat: 0.4, maxHp: 150, height: 3.6, description: 'Auto-sliding sci-fi airlock for you and allies.', keyHint: '4' },
  { type: 'ramp', name: 'Kinetic Ramp', short: 'Ramp', category: 'structure', tier: 1, heat: 0, maxHp: 120, height: 3.2, walkable: true, description: 'Climbable angled bridge to upper decks.', keyHint: '5' },
  { type: 'roof', name: 'Canopy Roof', short: 'Roof', category: 'structure', tier: 1, heat: -0.7, maxHp: 110, height: 3.7, description: 'Masks thermal signature from above.', keyHint: '6' },
  { type: 'tower', name: 'Watch Spire', short: 'Spire', category: 'structure', tier: 2, heat: 1.5, maxHp: 190, height: 7.4, walkable: true, description: 'Elevated lookout platform with rim lights.' },
  { type: 'bunker', name: 'Vault Bunker', short: 'Vault', category: 'structure', tier: 2, heat: -3.2, maxHp: 280, height: 3.6, description: 'Low-signature armored shelter dome.' },
  { type: 'cloak_dome', name: 'Cloak Dome', short: 'Cloak', category: 'stealth', tier: 2, heat: -22, maxHp: 100, height: 3.2, radius: 15, description: '15m hex stealth veil that hides your empire.', keyHint: '7' },
  { type: 'decoy', name: 'Decoy Beacon', short: 'Decoy', category: 'stealth', tier: 1, heat: 32, maxHp: 60, height: 3.0, radius: 22, description: 'Broadcasts a fake signal to lure AI Krothar away.', keyHint: '8' },
  { type: 'emp_pylon', name: 'EMP Pylon', short: 'EMP', category: 'stealth', tier: 2, heat: 3.5, maxHp: 110, height: 4.5, radius: 15, description: 'Shocks & slows Krothar when he nears your camp.' },
  { type: 'flare_trap', name: 'Solar Flare Mine', short: 'Flare', category: 'stealth', tier: 2, heat: 0.6, maxHp: 50, height: 1.2, radius: 11, description: 'Blinds Krothar and forces a brief retreat.' },
  { type: 'beacon', name: 'Empire Core', short: 'Core', category: 'empire', tier: 3, heat: 8.5, maxHp: 320, height: 9.0, radius: 36, description: 'Claims a 36m empire sector with sky beam & respawn.', keyHint: '9' },
  { type: 'lantern', name: 'Aether Lamp', short: 'Lamp', category: 'empire', tier: 1, heat: 0.9, maxHp: 60, height: 3.4, description: 'Warm beacon lamp. Dims automatically in Silent Mode.' },
  { type: 'relay', name: 'Jump Relay', short: 'Jump', category: 'empire', tier: 2, heat: 1.8, maxHp: 120, height: 0.6, radius: 3.2, description: 'Launches players skyward for hover-gliding.' },
  { type: 'monument', name: 'Holo-Banner', short: 'Banner', category: 'empire', tier: 3, heat: 1.1, maxHp: 120, height: 6.2, description: 'Floating emblem crystal colored with your empire dye.' },
]

export const BUILD_MAP: Record<BuildType, BuildSpec> = Object.fromEntries(
  BUILD_CATALOG.map((spec) => [spec.type, spec]),
) as Record<BuildType, BuildSpec>

export interface WorldStructure {
  id: string
  ownerId: string
  ownerName: string
  type: BuildType
  x: number
  y: number
  z: number
  rot: number // 0..3 (multiples of 90deg)
  hp: number
  maxHp: number
  fracturedAt: number // 0 if intact, unix ms if broken/offline
  color: EmpireColor
  builtAt: number
  expiresAt?: number // used by decoys
  cooldownUntil?: number // used by flare/emp
  silent?: boolean
}

export interface WorldPlayer {
  id: string
  token: string
  name: string
  outfit: string
  look: number[]
  empireColor: EmpireColor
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
  lastSeen: number
}

export interface KrotharAI {
  x: number
  y: number
  z: number
  yaw: number
  state: KrotharState
  targetX: number
  targetZ: number
  targetPlayerId: string | null
  targetStructureId: string | null
  stateUntil: number
  lastRoarAt: number
  lastPulseAt: number
  lastPulseX: number
  lastPulseZ: number
  stunUntil: number
  slowUntil: number
  waypointIdx: number
  catches: number
  breaches: number
  speed: number
  alertLevel: number // 0..1
}

export interface WorldPing {
  id: string
  ownerId: string
  ownerName: string
  color: EmpireColor
  x: number
  z: number
  label: string
  expiresAt: number
}

export interface WorldEvent {
  seq: number
  kind: 'build' | 'breach' | 'roar' | 'flare' | 'emp' | 'catch' | 'eclipse' | 'repair' | 'preset' | 'ping'
  x: number
  y: number
  z: number
  color?: EmpireColor
  text?: string
  at: number
}

export interface OpenWorldState {
  version: number
  code: string
  name: string
  seed: number
  hostId: string
  isPublic: boolean
  createdAt: number
  updatedAt: number
  tick: number
  clockOffset: number
  timeMode: WorldTimeMode
  eclipseUntil: number
  eclipseCount: number
  eventSeq: number
  players: WorldPlayer[]
  structures: WorldStructure[]
  krothar: KrotharAI
  pings: WorldPing[]
  events: WorldEvent[]
}

export interface OpenWorldPublicPlayer extends Omit<WorldPlayer, 'token'> {}

export interface OpenWorldPublicState extends Omit<OpenWorldState, 'players'> {
  selfId: string
  isHost: boolean
  serverTime: number
  players: OpenWorldPublicPlayer[]
  cyclePhase: number // 0..1
  isEclipse: boolean
  sunElevation: number // -1..1
}

export interface WorldLandmark {
  id: string
  name: string
  biome: BiomeId
  x: number
  z: number
  kind: 'manor_ruin' | 'nexus_spire' | 'crown_gate' | 'foundry_core' | 'monolith_ring'
}

export const WORLD_LANDMARKS: WorldLandmark[] = [
  { id: 'manor_ruin', name: 'Oakwood Ruin', biome: 'canopy', x: -108, z: 96, kind: 'manor_ruin' },
  { id: 'nexus_spire', name: 'Aether Nexus', biome: 'basin', x: 0, z: 0, kind: 'nexus_spire' },
  { id: 'foundry_core', name: 'Reactor Trench', biome: 'foundry', x: 108, z: 86, kind: 'foundry_core' },
  { id: 'monolith_ring', name: 'Sky Obelisks', biome: 'monoliths', x: -96, z: -98, kind: 'monolith_ring' },
  { id: 'crown_gate', name: "Krothar's Caldera", biome: 'caldera', x: 104, z: -104, kind: 'crown_gate' },
]

// ── Deterministic noise helpers ─────────────────────────────────────────────
function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smooth(x - ix)
  const fz = smooth(z - iz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz)
}

function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 97) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

export function clampWorld(v: number, margin = 12): number {
  const lim = WORLD_HALF - margin
  return Math.max(-lim, Math.min(lim, v))
}

export function snapGrid(v: number): number {
  return Math.round(v / BUILD_GRID) * BUILD_GRID
}

export function biomeAt(x: number, z: number, seed = 4207): BiomeId {
  const distCenter = Math.hypot(x, z)
  const warp = (valueNoise(x * 0.012, z * 0.012, seed + 19) - 0.5) * 44
  if (distCenter + warp * 0.65 < 72) return 'basin'
  const wx = x + (valueNoise(x * 0.011, z * 0.011, seed + 31) - 0.5) * 32
  const wz = z + (valueNoise(x * 0.011, z * 0.011, seed + 53) - 0.5) * 32
  if (wz >= 0) return wx <= 0 ? 'canopy' : 'foundry'
  return wx <= 0 ? 'monoliths' : 'caldera'
}

export function terrainHeight(x: number, z: number, seed = 4207): number {
  const r = Math.hypot(x, z)
  const n1 = fbm(x * 0.0085, z * 0.0085, seed, 4)
  const n2 = fbm(x * 0.024, z * 0.024, seed + 211, 3)

  // Base rolling basin terrain
  let h = 2.4 + (n1 - 0.42) * 14.5 + (n2 - 0.5) * 3.2

  // Echoing Basin lake depression in the middle with raised central Nexus island
  const basinMask = Math.max(0, 1 - r / 78)
  const islandMask = Math.max(0, 1 - r / 20)
  h = lerp(h, 0.35 + n2 * 0.7, smooth(basinMask) * 0.88)
  h = lerp(h, 3.6 + (1 - r / 20) * 1.4, smooth(islandMask))

  // Land bridge causeways pointing toward all 4 biomes
  const bridge = Math.max(
    Math.exp(-((Math.abs(x) / 6.5) ** 2)) * (r < 85 && r > 14 ? 1 : 0),
    Math.exp(-((Math.abs(z) / 6.5) ** 2)) * (r < 85 && r > 14 ? 1 : 0),
  )
  h = Math.max(h, lerp(0, 2.35, bridge))

  // Shattered Monoliths (NW): higher stepped plateaus
  if (x < -15 && z < -15) {
    const m = smooth(Math.min(1, Math.hypot(x + 96, z + 98) < 110 ? (1 - Math.hypot(x + 96, z + 98) / 110) * 1.25 : 0))
    const plateau = Math.round((n1 * 4.5 + 1.2)) * 2.2
    h = lerp(h, 5.5 + plateau * 0.85, m * 0.72)
  }

  // Obsidian Caldera (NE): dramatic rim volcano crater
  const calD = Math.hypot(x - 104, z + 104)
  if (calD < 115) {
    const rim = Math.exp(-(((calD - 44) / 22) ** 2)) * 18.5
    const bowl = Math.exp(-((calD / 26) ** 2)) * 8.5
    h += rim - bowl
  }

  // Sunken Foundry (SE): flattened industrial terraces
  const fD = Math.hypot(x - 108, z - 86)
  if (fD < 82) {
    const t = smooth(1 - fD / 82)
    h = lerp(h, 4.6 + Math.round((n2 - 0.5) * 2) * 1.3, t * 0.78)
  }

  // Whispering Canopy (SW): gentle welcoming spawn terrace near Oakwood Ruin
  const sD = Math.hypot(x + 88, z - 86)
  if (sD < 44) {
    h = lerp(h, 5.2, smooth(1 - sD / 44) * 0.82)
  }
  const manorD = Math.hypot(x + 108, z - 96)
  if (manorD < 26) {
    h = lerp(h, 5.6, smooth(1 - manorD / 26) * 0.9)
  }

  // Perimeter volcanic cliff ring around outer world edge
  const edge = Math.max(Math.abs(x), Math.abs(z), r * 0.92)
  if (edge > 210) {
    const k = smooth(Math.min(1, (edge - 210) / 48))
    h += k * (26 + n2 * 16)
  }

  return Number(Math.max(-0.4, h).toFixed(3))
}

export function spawnPoint(seed = 4207): { x: number; y: number; z: number; yaw: number } {
  const x = -74
  const z = 78
  const y = terrainHeight(x, z, seed)
  // Camera forward is (-sin(yaw), -cos(yaw)), so yaw = atan2(x, z) faces (0, 0) Nexus Spire!
  const yaw = Math.atan2(x, z)
  return { x, y, z, yaw }
}

export function computeCycle(state: Pick<OpenWorldState, 'clockOffset' | 'timeMode' | 'eclipseUntil'>, now: number) {
  const isEclipse = now < state.eclipseUntil
  if (state.timeMode === 'day') return { cyclePhase: 0.25, sunElevation: 0.78, isEclipse }
  if (state.timeMode === 'dusk') return { cyclePhase: 0.55, sunElevation: 0.08, isEclipse }
  if (state.timeMode === 'night') return { cyclePhase: 0.75, sunElevation: -0.65, isEclipse }
  const phase = (((now / 1000) + state.clockOffset) % WORLD_CYCLE_SECONDS) / WORLD_CYCLE_SECONDS
  const naturalEclipse = phase >= ECLIPSE_START_RATIO && phase < ECLIPSE_START_RATIO + ECLIPSE_DURATION_SECONDS / WORLD_CYCLE_SECONDS
  const sunElevation = Math.sin((phase - 0.05) * Math.PI * 2) * 0.85
  return { cyclePhase: phase, sunElevation, isEclipse: isEclipse || naturalEclipse }
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 900000) + 1000
}

const WAYPOINTS: [number, number][] = [
  [104, -104], // Caldera lair
  [48, -56],   // Caldera gate
  [0, 0],      // Nexus spire
  [-96, -98],  // Monoliths
  [-42, 42],   // Basin bridge
  [108, 86],   // Foundry
  [64, 10],    // East approach
  [-108, 96],  // Oakwood Ruin edge
]

function pushEvent(state: OpenWorldState, ev: Omit<WorldEvent, 'seq' | 'at'>, now: number) {
  state.eventSeq += 1
  state.events.push({ ...ev, seq: state.eventSeq, at: now })
  if (state.events.length > 32) state.events = state.events.slice(-32)
}

export function structureDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

export function playerEmpireTier(state: Pick<OpenWorldState, 'structures'>, ownerId: string): 1 | 2 | 3 {
  const mine = state.structures.filter((s) => s.ownerId === ownerId && s.fracturedAt === 0)
  if (mine.some((s) => s.type === 'beacon')) return 3
  if (mine.length >= 6 || mine.some((s) => s.type === 'cloak_dome' || s.type === 'bunker' || s.type === 'emp_pylon')) return 2
  return 1
}

export function computePlayerSignal(
  state: OpenWorldState,
  player: WorldPlayer,
  isEclipse: boolean,
): { heat: number; cloaked: boolean } {
  const biome = biomeAt(player.x, player.z, state.seed)
  const mask = BIOME_META[biome].maskFactor
  const motionBase =
    player.motion === 'crouch' ? 2.5
    : player.motion === 'walk' ? 6
    : player.motion === 'glide' ? 14
    : player.motion === 'dash' ? 24
    : player.motion === 'run' ? 18
    : player.silent ? 1.5 : 5

  let structHeat = 0
  let cloakSuppression = 0
  let inBunker = false
  let underRoof = false
  for (const s of state.structures) {
    if (s.fracturedAt > 0) continue
    const d = Math.hypot(s.x - player.x, s.z - player.z)
    if (s.type === 'cloak_dome' && d <= (BUILD_MAP.cloak_dome.radius ?? 15)) {
      cloakSuppression += s.silent ? 28 : 22
    }
    if (s.type === 'bunker' && d <= 4.2) inBunker = true
    if (s.type === 'roof' && d <= 3.1) underRoof = true
    if (d <= 22 && s.type !== 'decoy') {
      const spec = BUILD_MAP[s.type]
      const silentFactor = s.silent && (s.type === 'lantern' || s.type === 'beacon' || s.type === 'tower') ? 0.25 : 1
      if (spec.heat > 0) structHeat += spec.heat * silentFactor * Math.max(0.25, 1 - d / 26)
      else structHeat += spec.heat * 0.5
    }
  }
  const base = (motionBase + Math.max(0, structHeat)) * mask
  const eclipseMult = isEclipse ? 1.48 : 1
  const shelterFactor = (inBunker ? 0.22 : 1) * (underRoof ? 0.78 : 1) * (player.silent ? 0.35 : 1)
  const raw = Math.max(0, base * eclipseMult * shelterFactor - cloakSuppression)
  const heat = Math.round(Math.min(100, raw))
  const cloaked = (cloakSuppression > 0 && heat <= 12) || (inBunker && player.silent) || (heat <= 4 && biome === 'canopy')
  return { heat, cloaked }
}

function addPresetStarter(state: OpenWorldState, now: number) {
  // Seed one welcoming abandoned Outpost on the edge of Oakwood Ruin so frame 1 looks alive!
  const cx = -84
  const cz = 84
  const baseY = terrainHeight(cx, cz, state.seed)
  const starter: Array<{ type: BuildType; dx: number; dz: number; rot: number; color: EmpireColor }> = [
    { type: 'foundation', dx: 0, dz: 0, rot: 0, color: 'cyan' },
    { type: 'foundation', dx: 4, dz: 0, rot: 0, color: 'cyan' },
    { type: 'foundation', dx: 0, dz: 4, rot: 0, color: 'cyan' },
    { type: 'foundation', dx: 4, dz: 4, rot: 0, color: 'cyan' },
    { type: 'cloak_dome', dx: 0, dz: 0, rot: 0, color: 'cyan' },
    { type: 'beacon', dx: 4, dz: 4, rot: 0, color: 'cyan' },
    { type: 'lantern', dx: -4, dz: 0, rot: 0, color: 'amber' },
    { type: 'relay', dx: -4, dz: -4, rot: 0, color: 'emerald' },
    { type: 'monument', dx: 8, dz: 4, rot: 2, color: 'cyan' },
  ]
  for (const item of starter) {
    const x = cx + item.dx
    const z = cz + item.dz
    const spec = BUILD_MAP[item.type]
    state.structures.push({
      id: `init_${item.type}_${item.dx}_${item.dz}`,
      ownerId: 'sanctuary',
      ownerName: 'Aether Vanguard',
      type: item.type,
      x,
      y: item.type === 'lantern' || item.type === 'relay' ? terrainHeight(x, z, state.seed) : Math.max(baseY, terrainHeight(x, z, state.seed)),
      z,
      rot: item.rot,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      fracturedAt: 0,
      color: item.color,
      builtAt: now,
    })
  }
}

export function makeWorldPlayer(
  id: string,
  token: string,
  name: string,
  outfit: string,
  look: unknown,
  empireColor: EmpireColor,
  seed: number,
  now: number,
): WorldPlayer {
  const sp = spawnPoint(seed)
  const jitter = (Math.random() - 0.5) * 4
  const x = sp.x + jitter
  const z = sp.z + (Math.random() - 0.5) * 4
  return {
    id,
    token,
    name,
    outfit,
    look: [0, 1, 2, 3, 4].map((i) => (Array.isArray(look) && [0, 1, 2].includes(look[i]) ? look[i] : 0)),
    empireColor: EMPIRE_COLOR_KEYS.includes(empireColor) ? empireColor : 'cyan',
    x,
    y: terrainHeight(x, z, seed),
    z,
    yaw: sp.yaw,
    motion: 'idle',
    silent: false,
    heat: 4,
    cloaked: true,
    stasisUntil: 0,
    score: 0,
    streakSince: now,
    joinedAt: now,
    lastSeen: now,
  }
}

export function createOpenWorld(
  code: string,
  name: string,
  host: WorldPlayer,
  seed: number,
  isPublic: boolean,
  now: number,
): OpenWorldState {
  const lx = 104
  const lz = -104
  // Normalize every new shard to exact Golden Hour (phase 0.14, sunElevation ~ +0.455 / 27 deg).
  const targetCycleSec = WORLD_CYCLE_SECONDS * 0.14
  const rawOffset = targetCycleSec - ((now / 1000) % WORLD_CYCLE_SECONDS)
  const goldenClockOffset = Number((((rawOffset % WORLD_CYCLE_SECONDS) + WORLD_CYCLE_SECONDS) % WORLD_CYCLE_SECONDS).toFixed(3))
  const state: OpenWorldState = {
    version: WORLD_VERSION,
    code,
    name: name.trim().slice(0, 32) || 'Aether Reach',
    seed,
    hostId: host.id,
    isPublic,
    createdAt: now,
    updatedAt: now,
    tick: now,
    clockOffset: goldenClockOffset,
    timeMode: 'auto',
    eclipseUntil: 0,
    eclipseCount: 0,
    eventSeq: 0,
    players: [host],
    structures: [],
    krothar: {
      x: lx,
      y: terrainHeight(lx, lz, seed),
      z: lz,
      yaw: Math.PI * 0.75,
      state: 'prowl',
      targetX: 48,
      targetZ: -56,
      targetPlayerId: null,
      targetStructureId: null,
      stateUntil: now + 9000,
      lastRoarAt: 0,
      lastPulseAt: now,
      lastPulseX: lx,
      lastPulseZ: lz,
      stunUntil: 0,
      slowUntil: 0,
      waypointIdx: 1,
      catches: 0,
      breaches: 0,
      speed: 7.4,
      alertLevel: 0.15,
    },
    pings: [],
    events: [],
  }
  addPresetStarter(state, now)
  return state
}

export function publicOpenWorld(state: OpenWorldState, selfId: string, now = Date.now()): OpenWorldPublicState {
  const cycle = computeCycle(state, now)
  return {
    ...state,
    players: state.players.map(({ token: _t, ...p }) => p),
    selfId,
    isHost: state.hostId === selfId,
    serverTime: now,
    cyclePhase: cycle.cyclePhase,
    isEclipse: cycle.isEclipse,
    sunElevation: cycle.sunElevation,
  }
}

export interface PresetEntry {
  type: BuildType
  dx: number
  dz: number
  rot: number
}

export function empirePreset(kind: 'hideout' | 'outpost' | 'sanctum'): PresetEntry[] {
  if (kind === 'hideout') {
    return [
      { type: 'foundation', dx: 0, dz: 0, rot: 0 },
      { type: 'bunker', dx: 0, dz: 0, rot: 0 },
      { type: 'cloak_dome', dx: 0, dz: 0, rot: 0 },
      { type: 'lantern', dx: 4, dz: 0, rot: 0 },
      { type: 'decoy', dx: -16, dz: -12, rot: 0 },
    ]
  }
  if (kind === 'outpost') {
    return [
      { type: 'foundation', dx: -4, dz: -4, rot: 0 },
      { type: 'foundation', dx: 0, dz: -4, rot: 0 },
      { type: 'foundation', dx: 4, dz: -4, rot: 0 },
      { type: 'foundation', dx: -4, dz: 0, rot: 0 },
      { type: 'foundation', dx: 0, dz: 0, rot: 0 },
      { type: 'foundation', dx: 4, dz: 0, rot: 0 },
      { type: 'foundation', dx: -4, dz: 4, rot: 0 },
      { type: 'foundation', dx: 0, dz: 4, rot: 0 },
      { type: 'foundation', dx: 4, dz: 4, rot: 0 },
      { type: 'wall', dx: -4, dz: -4, rot: 0 },
      { type: 'wall', dx: 4, dz: -4, rot: 0 },
      { type: 'glass_wall', dx: 0, dz: -4, rot: 0 },
      { type: 'gate', dx: 0, dz: 4, rot: 0 },
      { type: 'wall', dx: -4, dz: 4, rot: 0 },
      { type: 'wall', dx: 4, dz: 4, rot: 0 },
      { type: 'wall', dx: -4, dz: 0, rot: 1 },
      { type: 'wall', dx: 4, dz: 0, rot: 1 },
      { type: 'cloak_dome', dx: 0, dz: 0, rot: 0 },
      { type: 'emp_pylon', dx: 8, dz: 4, rot: 0 },
      { type: 'flare_trap', dx: 0, dz: 8, rot: 0 },
      { type: 'tower', dx: -8, dz: -8, rot: 0 },
      { type: 'lantern', dx: 4, dz: 8, rot: 0 },
    ]
  }
  return [
    { type: 'foundation', dx: -4, dz: -4, rot: 0 },
    { type: 'foundation', dx: 0, dz: -4, rot: 0 },
    { type: 'foundation', dx: 4, dz: -4, rot: 0 },
    { type: 'foundation', dx: -4, dz: 0, rot: 0 },
    { type: 'foundation', dx: 0, dz: 0, rot: 0 },
    { type: 'foundation', dx: 4, dz: 0, rot: 0 },
    { type: 'foundation', dx: -4, dz: 4, rot: 0 },
    { type: 'foundation', dx: 0, dz: 4, rot: 0 },
    { type: 'foundation', dx: 4, dz: 4, rot: 0 },
    { type: 'beacon', dx: 0, dz: 0, rot: 0 },
    { type: 'cloak_dome', dx: 0, dz: 0, rot: 0 },
    { type: 'tower', dx: -8, dz: -8, rot: 0 },
    { type: 'tower', dx: 8, dz: -8, rot: 0 },
    { type: 'tower', dx: -8, dz: 8, rot: 0 },
    { type: 'tower', dx: 8, dz: 8, rot: 0 },
    { type: 'gate', dx: 0, dz: 8, rot: 0 },
    { type: 'gate', dx: 0, dz: -8, rot: 0 },
    { type: 'glass_wall', dx: -4, dz: 8, rot: 0 },
    { type: 'glass_wall', dx: 4, dz: 8, rot: 0 },
    { type: 'glass_wall', dx: -4, dz: -8, rot: 0 },
    { type: 'glass_wall', dx: 4, dz: -8, rot: 0 },
    { type: 'emp_pylon', dx: -12, dz: 0, rot: 0 },
    { type: 'emp_pylon', dx: 12, dz: 0, rot: 0 },
    { type: 'relay', dx: 12, dz: 8, rot: 0 },
    { type: 'monument', dx: -12, dz: 8, rot: 1 },
    { type: 'flare_trap', dx: 0, dz: 12, rot: 0 },
    { type: 'roof', dx: 0, dz: 0, rot: 0 },
  ]
}

function stepKrothar(state: OpenWorldState, dt: number, now: number, isEclipse: boolean) {
  const k = state.krothar

  // Decay expired decoys & pings
  state.structures = state.structures.filter((s) => !(s.expiresAt && s.expiresAt <= now))
  state.pings = state.pings.filter((p) => p.expiresAt > now)

  // Recompute heat for every active player
  for (const p of state.players) {
    if (now < p.stasisUntil) {
      p.heat = 0
      p.cloaked = true
      continue
    }
    const sig = computePlayerSignal(state, p, isEclipse)
    p.heat = sig.heat
    p.cloaked = sig.cloaked
    p.score += Math.round(dt * (isEclipse ? 3 : 1))
  }

  // Trigger defensive empire traps near Krothar
  for (const s of state.structures) {
    if (s.fracturedAt > 0) continue
    const d = Math.hypot(s.x - k.x, s.z - k.z)
    if (s.type === 'flare_trap' && d < 10.5 && now > (s.cooldownUntil ?? 0)) {
      s.cooldownUntil = now + 18000
      k.stunUntil = now + 2600
      k.state = 'retreat'
      k.stateUntil = now + 6500
      const away = Math.atan2(k.x - s.x, k.z - s.z)
      k.targetX = clampWorld(k.x + Math.sin(away) * 58, 22)
      k.targetZ = clampWorld(k.z + Math.cos(away) * 58, 22)
      pushEvent(state, { kind: 'flare', x: s.x, y: s.y + 1.5, z: s.z, color: 'amber', text: 'Solar Flare blinded Krothar!' }, now)
    } else if (s.type === 'emp_pylon' && d < 15 && now > (s.cooldownUntil ?? 0)) {
      s.cooldownUntil = now + 6000
      k.slowUntil = now + 4200
      pushEvent(state, { kind: 'emp', x: s.x, y: s.y + 3.5, z: s.z, color: 'cyan' }, now)
    }
  }

  if (now < k.stunUntil) {
    k.speed = 0
    return
  }

  // Score candidate stimuli: Decoys strongly attract! Exposed players draw aggro.
  let bestTarget: { kind: 'player' | 'decoy' | 'beacon'; x: number; z: number; id: string; score: number; dist: number } | null = null
  const sightBoost = isEclipse ? 1.45 : 1

  for (const s of state.structures) {
    if (s.fracturedAt > 0) continue
    if (s.type !== 'decoy' && s.type !== 'beacon') continue
    const d = Math.hypot(s.x - k.x, s.z - k.z)
    const lure = s.type === 'decoy' ? 95 : s.silent ? 8 : 34
    const sc = lure * sightBoost - d * 0.25
    if (sc > 12 && (!bestTarget || sc > bestTarget.score)) {
      bestTarget = { kind: s.type, x: s.x, z: s.z, id: s.id, score: sc, dist: d }
    }
  }

  for (const p of state.players) {
    if (now < p.stasisUntil) continue
    const d = Math.hypot(p.x - k.x, p.z - k.z)
    const detectRange = (p.cloaked ? 8.5 : 22 + p.heat * 0.9) * sightBoost
    if (d > detectRange) continue
    const sc = (p.cloaked ? 18 : 35 + p.heat * 0.85) * sightBoost - d * 0.32
    if (!bestTarget || sc > bestTarget.score) {
      bestTarget = { kind: 'player', x: p.x, z: p.z, id: p.id, score: sc, dist: d }
    }
  }

  // State transitions
  if (k.state === 'retreat' && now < k.stateUntil) {
    k.alertLevel = Math.max(0.1, k.alertLevel - dt * 0.4)
  } else if (bestTarget) {
    k.targetX = bestTarget.x
    k.targetZ = bestTarget.z
    if (bestTarget.kind === 'player') {
      k.targetPlayerId = bestTarget.id
      k.targetStructureId = null
      if (bestTarget.dist < (isEclipse ? 48 : 36)) {
        if (k.state !== 'hunt') {
          k.state = 'hunt'
          k.stateUntil = now + 9000
          if (now - k.lastRoarAt > 11000) {
            k.lastRoarAt = now
            k.lastPulseAt = now
            k.lastPulseX = k.x
            k.lastPulseZ = k.z
            pushEvent(state, { kind: 'roar', x: k.x, y: k.y + 3, z: k.z, color: 'crimson', text: 'Krothar caught a scent!' }, now)
          }
        }
        k.alertLevel = Math.min(1, k.alertLevel + dt * 1.4)
      } else {
        k.state = 'stalk'
        k.alertLevel = Math.min(0.85, k.alertLevel + dt * 0.6)
      }
    } else {
      k.targetPlayerId = null
      k.targetStructureId = bestTarget.id
      k.state = bestTarget.dist < 14 ? 'breach' : 'investigate'
      k.alertLevel = Math.min(0.75, k.alertLevel + dt * 0.45)
    }
  } else {
    k.targetPlayerId = null
    k.targetStructureId = null
    k.state = 'prowl'
    k.alertLevel = Math.max(0.12, k.alertLevel - dt * 0.25)
    const wp = WAYPOINTS[k.waypointIdx % WAYPOINTS.length]
    k.targetX = wp[0]
    k.targetZ = wp[1]
    if (Math.hypot(k.targetX - k.x, k.targetZ - k.z) < 10) {
      k.waypointIdx = (k.waypointIdx + 1) % WAYPOINTS.length
    }
  }

  // Movement speed
  const baseSpeed =
    k.state === 'hunt' ? 11.1
    : k.state === 'retreat' ? 10.2
    : k.state === 'investigate' ? 8.4
    : k.state === 'stalk' ? 5.2
    : k.state === 'breach' ? 3.2
    : 6.8
  const speed = baseSpeed * (isEclipse ? 1.22 : 1) * (now < k.slowUntil ? 0.45 : 1)
  k.speed = speed

  const dx = k.targetX - k.x
  const dz = k.targetZ - k.z
  const dist = Math.hypot(dx, dz)
  if (dist > 0.6) {
    const step = Math.min(dist, speed * dt)
    const nx = clampWorld(k.x + (dx / dist) * step, 14)
    const nz = clampWorld(k.z + (dz / dist) * step, 14)
    k.x = nx
    k.z = nz
    k.y = terrainHeight(nx, nz, state.seed)
    k.yaw = Math.atan2(dx, dz)
  }

  // Periodically emit disturbance ripple so the Holo-Map shows fair audio intel
  if (now - k.lastPulseAt > (k.state === 'hunt' ? 3200 : 7200)) {
    k.lastPulseAt = now
    k.lastPulseX = k.x
    k.lastPulseZ = k.z
  }

  // Breach walls / decoys blocking Krothar
  for (const s of state.structures) {
    if (s.fracturedAt > 0 || s.ownerId === 'sanctuary') continue
    if (!['wall', 'glass_wall', 'gate', 'decoy', 'beacon'].includes(s.type)) continue
    const d = Math.hypot(s.x - k.x, s.z - k.z)
    if (d < 4.1 && (k.state === 'hunt' || k.state === 'breach' || k.state === 'investigate' || s.type === 'decoy')) {
      const dmg = (s.type === 'decoy' ? 90 : isEclipse ? 65 : 44) * dt
      s.hp = Math.max(0, s.hp - dmg)
      k.state = 'breach'
      if (s.hp <= 0) {
        s.fracturedAt = now
        k.breaches += 1
        k.lastPulseAt = now
        k.lastPulseX = s.x
        k.lastPulseZ = s.z
        pushEvent(state, { kind: 'breach', x: s.x, y: s.y + 1.5, z: s.z, color: 'crimson', text: `Krothar fractured a ${BUILD_MAP[s.type].name}!` }, now)
      }
      break
    }
  }

  // Check catch against active players (resets them safely to their empire core / spawn — creative friendly!)
  if (k.state !== 'retreat') {
    for (const p of state.players) {
      if (now < p.stasisUntil) continue
      const d = Math.hypot(p.x - k.x, p.z - k.z)
      const dy = Math.abs(p.y - k.y)
      if (d < 3.4 && dy < 4.5) {
        const home = state.structures.find((s) => s.ownerId === p.id && s.type === 'beacon' && s.fracturedAt === 0)
        const sp = home ? { x: home.x + 2, z: home.z + 2 } : spawnPoint(state.seed)
        p.x = sp.x
        p.z = sp.z
        p.y = terrainHeight(sp.x, sp.z, state.seed)
        p.stasisUntil = now + 4500
        p.streakSince = now
        p.motion = 'idle'
        k.catches += 1
        k.state = 'retreat'
        k.stateUntil = now + 6000
        const away = Math.atan2(k.x - sp.x, k.z - sp.z)
        k.targetX = clampWorld(k.x + Math.sin(away) * 52, 24)
        k.targetZ = clampWorld(k.z + Math.cos(away) * 52, 24)
        pushEvent(state, { kind: 'catch', x: p.x, y: p.y + 1.5, z: p.z, color: 'crimson', text: `${p.name} respawned at Sanctuary!` }, now)
        break
      }
    }
  }
}

export function advanceOpenWorld(state: OpenWorldState, now: number) {
  const elapsed = Math.min(2500, Math.max(0, now - state.tick))
  if (elapsed < 40) return
  const cycle = computeCycle(state, now)
  if (cycle.isEclipse && now - state.tick > 0 && state.eclipseUntil < now) {
    // Track natural eclipse entry softly
  }
  const steps = Math.max(1, Math.ceil(elapsed / 250))
  const dt = elapsed / 1000 / steps
  for (let i = 0; i < steps; i++) {
    stepKrothar(state, dt, now, cycle.isEclipse)
  }
  // Prune stale ghost players idle > 3 minutes so worlds stay snappy
  if (state.players.length > 1) {
    state.players = state.players.filter((p) => now - p.lastSeen < 180000)
    if (!state.players.some((p) => p.id === state.hostId) && state.players[0]) {
      state.hostId = state.players[0].id
    }
  }
  state.tick = now
  state.updatedAt = now
}

export function applyWorldAction(
  state: OpenWorldState,
  playerId: string,
  action: Record<string, unknown>,
  now: number,
) {
  const p = state.players.find((pl) => pl.id === playerId)
  if (!p) throw Error('Player not in world')
  p.lastSeen = now
  const kind = String(action.kind ?? '')

  if (kind === 'leave') {
    state.players = state.players.filter((pl) => pl.id !== playerId)
    if (state.hostId === playerId && state.players[0]) state.hostId = state.players[0].id
    return
  }

  if (kind === 'move') {
    const x = Number(action.x)
    const z = Number(action.z)
    const yaw = Number(action.yaw ?? p.yaw)
    const yIn = Number(action.y)
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw Error('Invalid coords')
    const dist = Math.hypot(x - p.x, z - p.z)
    if (dist > 45) throw Error('Move too far')
    p.x = clampWorld(x, 12)
    p.z = clampWorld(z, 12)
    const groundY = terrainHeight(p.x, p.z, state.seed)
    p.y = Number.isFinite(yIn) ? Math.max(groundY - 0.1, Math.min(groundY + 42, yIn)) : groundY
    if (Number.isFinite(yaw)) p.yaw = yaw
    const m = String(action.motion ?? 'idle')
    if (['idle', 'walk', 'run', 'crouch', 'dash', 'glide'].includes(m)) p.motion = m as PlayerMotion
    if (typeof action.silent === 'boolean') p.silent = action.silent
    return
  }

  if (kind === 'silent') {
    p.silent = Boolean(action.on)
    for (const s of state.structures) {
      if (s.ownerId === p.id) s.silent = p.silent
    }
    return
  }

  if (kind === 'color') {
    const c = String(action.color) as EmpireColor
    if (!EMPIRE_COLOR_KEYS.includes(c)) throw Error('Invalid color')
    p.empireColor = c
    for (const s of state.structures) {
      if (s.ownerId === p.id) s.color = c
    }
    return
  }

  if (kind === 'build') {
    const type = String(action.type) as BuildType
    const spec = BUILD_MAP[type]
    if (!spec) throw Error('Unknown blueprint')
    if (state.structures.length >= MAX_STRUCTURES) throw Error('World structure limit reached')
    const mine = state.structures.filter((s) => s.ownerId === p.id && !s.expiresAt)
    if (mine.length >= MAX_STRUCTURES_PER_PLAYER) throw Error('Empire piece limit reached (remove old pieces first)')
    const x = clampWorld(snapGrid(Number(action.x)), 16)
    const z = clampWorld(snapGrid(Number(action.z)), 16)
    const rot = ((Math.round(Number(action.rot ?? 0)) % 4) + 4) % 4
    const yBase = terrainHeight(x, z, state.seed)
    const yOffset = Math.max(0, Math.min(20, Number(action.yOffset ?? 0) || 0))
    const y = yBase + yOffset

    // Replace same-type/same-spot cleanly if already present
    const idx = state.structures.findIndex(
      (s) => Math.abs(s.x - x) < 0.5 && Math.abs(s.z - z) < 0.5 && Math.abs(s.y - y) < 1.2 && s.type === type,
    )
    if (idx >= 0) state.structures.splice(idx, 1)

    const structure: WorldStructure = {
      id: `s_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      ownerId: p.id,
      ownerName: p.name,
      type,
      x,
      y,
      z,
      rot,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      fracturedAt: 0,
      color: p.empireColor,
      builtAt: now,
      silent: p.silent,
      expiresAt: type === 'decoy' ? now + 45000 : undefined,
    }
    state.structures.push(structure)
    p.score += 15
    pushEvent(state, { kind: 'build', x, y, z, color: p.empireColor }, now)
    return
  }

  if (kind === 'preset') {
    const presetKind = String(action.preset) as 'hideout' | 'outpost' | 'sanctum'
    if (!['hideout', 'outpost', 'sanctum'].includes(presetKind)) throw Error('Unknown preset')
    const blueprint = empirePreset(presetKind)
    const ox = clampWorld(snapGrid(Number.isFinite(Number(action.x)) ? Number(action.x) : p.x), 28)
    const oz = clampWorld(snapGrid(Number.isFinite(Number(action.z)) ? Number(action.z) : p.z - 12), 28)
    const baseY = terrainHeight(ox, oz, state.seed)
    let added = 0
    for (const item of blueprint) {
      if (state.structures.length >= MAX_STRUCTURES) break
      const mine = state.structures.filter((s) => s.ownerId === p.id && !s.expiresAt).length
      if (mine >= MAX_STRUCTURES_PER_PLAYER) break
      const x = clampWorld(ox + item.dx, 16)
      const z = clampWorld(oz + item.dz, 16)
      const spec = BUILD_MAP[item.type]
      // Skip duplicate overlapping exact piece
      if (state.structures.some((s) => Math.abs(s.x - x) < 0.5 && Math.abs(s.z - z) < 0.5 && s.type === item.type)) continue
      const y = ['decoy', 'flare_trap', 'lantern', 'relay', 'monument'].includes(item.type)
        ? Math.max(baseY, terrainHeight(x, z, state.seed))
        : baseY
      state.structures.push({
        id: `p_${now.toString(36)}_${added}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: p.id,
        ownerName: p.name,
        type: item.type,
        x,
        y,
        z,
        rot: item.rot,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        fracturedAt: 0,
        color: p.empireColor,
        builtAt: now,
        silent: p.silent,
        expiresAt: item.type === 'decoy' ? now + 50000 : undefined,
      })
      added++
    }
    p.score += added * 10
    const article = presetKind === 'outpost' ? 'an' : 'a'
    pushEvent(state, { kind: 'preset', x: ox, y: baseY, z: oz, color: p.empireColor, text: `${p.name} deployed ${article} ${presetKind.toUpperCase()}!` }, now)
    return
  }

  if (kind === 'remove') {
    const id = String(action.id ?? '')
    const target = state.structures.find((s) => s.id === id)
    if (!target) return
    if (target.ownerId !== p.id && state.hostId !== p.id && target.ownerId !== 'sanctuary') {
      throw Error('Only the builder can dismantle this piece')
    }
    state.structures = state.structures.filter((s) => s.id !== id)
    return
  }

  if (kind === 'repair') {
    const id = String(action.id ?? '')
    const target = state.structures.find((s) => s.id === id)
    if (!target) return
    target.hp = target.maxHp
    target.fracturedAt = 0
    pushEvent(state, { kind: 'repair', x: target.x, y: target.y, z: target.z, color: target.color }, now)
    return
  }

  if (kind === 'ping') {
    const x = clampWorld(Number(action.x), 12)
    const z = clampWorld(Number(action.z), 12)
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw Error('Invalid ping')
    state.pings = state.pings.filter((pg) => pg.ownerId !== p.id)
    state.pings.push({
      id: `pg_${now.toString(36)}`,
      ownerId: p.id,
      ownerName: p.name,
      color: p.empireColor,
      x,
      z,
      label: String(action.label ?? p.name).slice(0, 20),
      expiresAt: now + 30000,
    })
    pushEvent(state, { kind: 'ping', x, y: terrainHeight(x, z, state.seed), z, color: p.empireColor, text: `${p.name} pinged a sector` }, now)
    return
  }

  if (kind === 'time') {
    const mode = String(action.mode) as WorldTimeMode
    if (!['auto', 'day', 'dusk', 'night'].includes(mode)) throw Error('Invalid time mode')
    state.timeMode = mode
    return
  }

  if (kind === 'eclipse') {
    if (now < state.eclipseUntil) {
      state.eclipseUntil = 0
      state.krothar.state = 'prowl'
    } else {
      state.eclipseUntil = now + ECLIPSE_DURATION_SECONDS * 1000
      state.eclipseCount += 1
      pushEvent(state, { kind: 'eclipse', x: state.krothar.x, y: state.krothar.y + 4, z: state.krothar.z, color: 'crimson', text: 'ECLIPSE PURGE INITIATED — Hide your empires!' }, now)
    }
    return
  }

  throw Error('Unknown world action')
}
