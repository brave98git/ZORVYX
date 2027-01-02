import * as T from 'three'
import {
  biomeAt,
  BIOME_META,
  BUILD_CATALOG,
  BUILD_MAP,
  clampWorld,
  EMPIRE_COLOR_KEYS,
  EMPIRE_COLORS,
  playerEmpireTier,
  snapGrid,
  terrainHeight,
  WATER_LEVEL,
  WORLD_HALF,
  WORLD_SIZE,
  type BiomeId,
  type BuildCategory,
  type BuildType,
  type EmpireColor,
  type OpenWorldPublicState,
  type PlayerMotion,
  type WorldTimeMode,
} from '../../../../packages/game/src/open-world'
import { OUTFITS } from '../../../../packages/game/src/index'
import { animateCharacterGlb, createCharacterGlbInstance, disposeCharacterGlbInstance } from '../character-glb'
import { prepareGameCharacter } from '../game-character'
import {
  DEFAULT_CAMERA_CONFIG,
  DEFAULT_LIGHTING_RIG,
  DEFAULT_PHYSICS_CONFIG,
  GRAPHICS_PRESET_ORDER,
  GRAPHICS_PRESETS,
  isGraphicsPresetId,
  SceneNode,
  SceneTree,
  WorldSignalBus,
  createKrotharStateMachine,
  createPlayerLocomotionMachine,
  type GraphicsPresetId,
  type KrotharBehaviorContext,
  type PlayerLocomotionContext,
  type ToastTone,
} from './engine'
import { LightingSystem } from './engine/lighting-system'
import { renderHoloMap } from './holo-map'
import { createWorldMaterialPack } from './materials'
import { createBeamMaterial, createSkyDome } from './shaders'
import { createStructureMesh, type StructureVisual } from './structures'
import { buildWorldEnvironment } from './terrain'
import { WorldAudio, type RecordedSfx } from './world-audio'
import worldCss from './world.css'

export interface OpenWorldSession {
  code: string
  token: string
  state: OpenWorldPublicState
  revision: number
  onExit: () => void
  playRecorded?: (kind: RecordedSfx, volume: number, pan: number, rate: number) => void
}

const GFX_STORAGE_KEY = 'zorvyx:ow-gfx'

function loadSavedGraphicsPreset(): GraphicsPresetId {
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY)
    if (isGraphicsPresetId(raw)) return raw
  } catch {
    // ignore storage restrictions
  }
  return 'auto'
}

function saveGraphicsPreset(id: GraphicsPresetId): void {
  try {
    localStorage.setItem(GFX_STORAGE_KEY, id)
  } catch {
    // ignore storage restrictions
  }
}

function ensureStyle() {
  if (document.getElementById('ow-style')) return
  const style = document.createElement('style')
  style.id = 'ow-style'
  style.textContent = worldCss
  document.head.append(style)
}

interface PlayerVisualRecord {
  root: T.Group
  anim: (dt: number, speed: number) => void
  glb?: T.Group
}

export function mountOpenWorld(container: HTMLElement, session: OpenWorldSession): () => void {
  ensureStyle()
  let state: OpenWorldPublicState = session.state
  let revision = session.revision
  let disposed = false
  let lastEventSeq = state.eventSeq

  const bus = new WorldSignalBus()
  const camCfg = DEFAULT_CAMERA_CONFIG
  const physCfg = DEFAULT_PHYSICS_CONFIG
  const lightRig = DEFAULT_LIGHTING_RIG
  const audio = new WorldAudio(session.playRecorded)
  let activeGfxId: GraphicsPresetId = loadSavedGraphicsPreset()
  let activeGfx = GRAPHICS_PRESETS[activeGfxId]
  let maxDpr = Math.min(devicePixelRatio || 1, activeGfx.maxDprCap)

  // DOM scaffold (all existing IDs & .ow-vignette.ow-danger edge glow preserved identically)
  container.innerHTML = `
    <div class="ow-root" id="ow-root">
      <div class="ow-canvas-host" id="ow-host"></div>
      <div class="ow-vignette" id="ow-vig"></div>
      <div class="ow-crosshair" id="ow-cross"></div>
      <div class="ow-hud intro-active" id="ow-hud">
        <div class="ow-top-wrap">
          <div class="ow-top">
            <div class="ow-cluster">
              <div class="ow-glass ow-pill">
                <div>
                  <small id="ow-world-name"></small>
                  <strong id="ow-biome">Whispering Canopy</strong>
                </div>
                <button class="ow-code-btn" id="ow-copy-code" title="Copy invite code">${session.code}</button>
              </div>
              <div class="ow-glass ow-pill">
                <div>
                  <small>SIGNAL HEAT</small>
                  <div class="ow-heat-bar"><div class="ow-heat-fill" id="ow-heat-fill" style="width:10%"></div></div>
                </div>
                <strong id="ow-heat-val">0%</strong>
              </div>
              <span class="ow-status-badge" id="ow-stealth">CLOAKED</span>
              <span class="ow-status-badge" id="ow-tier">TIER I CAMP</span>
              <span class="ow-status-badge eclipse" id="ow-eclipse" hidden>ECLIPSE PURGE</span>
            </div>
            <div class="ow-cluster">
              <div class="ow-glass ow-pill">
                <div>
                  <small>PLAYERS</small>
                  <strong id="ow-pcount">1 / 16</strong>
                </div>
                <div>
                  <small>PIECES</small>
                  <strong id="ow-scount">0</strong>
                </div>
              </div>
              <button class="ow-icon-btn" id="ow-btn-build" aria-pressed="false">Build <kbd>B</kbd></button>
              <button class="ow-icon-btn" id="ow-btn-silent" aria-pressed="false">Silent <kbd>G</kbd></button>
              <button class="ow-icon-btn" id="ow-btn-map">Map <kbd>V</kbd></button>
              <button class="ow-icon-btn" id="ow-btn-menu">Menu <kbd>Esc</kbd></button>
            </div>
          </div>
          <div class="ow-feed" id="ow-feed"></div>
        </div>
        <div class="ow-bottom">
          <div class="ow-glass ow-build-dock" id="ow-build-dock" hidden>
            <div class="ow-build-tabs">
              <div class="ow-tab-group" id="ow-cat-tabs">
                <button class="ow-tab" data-cat="structure" aria-pressed="true">Structure</button>
                <button class="ow-tab" data-cat="stealth" aria-pressed="false">Stealth Tech</button>
                <button class="ow-tab" data-cat="empire" aria-pressed="false">Empire</button>
              </div>
              <div class="ow-tab-group">
                <button class="ow-tab preset" data-preset="hideout">★ Stamp Hideout</button>
                <button class="ow-tab preset" data-preset="outpost">★ Stamp Outpost</button>
                <button class="ow-tab preset" data-preset="sanctum">★ Stamp Sanctum</button>
                <button class="ow-tab" id="ow-rot-btn">Rotate (R)</button>
                <button class="ow-tab" id="ow-del-btn">Dismantle (X)</button>
              </div>
            </div>
            <div class="ow-palette" id="ow-palette"></div>
          </div>
          <div class="ow-glass ow-keybar" id="ow-keybar">
            <span><kbd>WASD</kbd> Move</span>
            <span><kbd>Space</kbd> Jump / Hold Glide</span>
            <span><kbd>E</kbd> Dash</span>
            <span><kbd>Q</kbd> Scan</span>
            <span><kbd>B</kbd> Build</span>
            <span><kbd>G</kbd> Silent</span>
            <span><kbd>C</kbd> 1st/3rd Cam</span>
            <span><kbd>P</kbd> Photo</span>
            <span><kbd>V</kbd> Map</span>
          </div>
        </div>
        <button class="ow-icon-btn ow-photo-exit" id="ow-photo-exit" hidden>Exit Photo Mode (P)</button>
      </div>
      <div class="ow-touch">
        <button data-t="w">▲</button>
        <div style="display:flex;gap:4px"><button data-t="a">◀</button><button data-t="s">▼</button><button data-t="d">▶</button></div>
      </div>
      <div class="ow-intro" id="ow-intro">
        <h1>AETHER REACH</h1>
        <p>Creative Open World · AI Krothar Hunts Below · Click or Space to Drop</p>
      </div>
      <div id="ow-modal-host"></div>
    </div>
  `

  const rootEl = container.querySelector<HTMLElement>('#ow-root')!
  const host = container.querySelector<HTMLElement>('#ow-host')!
  const hud = container.querySelector<HTMLElement>('#ow-hud')!
  const vig = container.querySelector<HTMLElement>('#ow-vig')!
  const feed = container.querySelector<HTMLElement>('#ow-feed')!
  const introEl = container.querySelector<HTMLElement>('#ow-intro')!
  const modalHost = container.querySelector<HTMLElement>('#ow-modal-host')!
  const buildDock = container.querySelector<HTMLElement>('#ow-build-dock')!
  const paletteEl = container.querySelector<HTMLElement>('#ow-palette')!
  const worldNameEl = container.querySelector<HTMLElement>('#ow-world-name')!
  const biomeEl = container.querySelector<HTMLElement>('#ow-biome')!
  const heatFillEl = container.querySelector<HTMLElement>('#ow-heat-fill')!
  const heatValEl = container.querySelector<HTMLElement>('#ow-heat-val')!
  const stealthEl = container.querySelector<HTMLElement>('#ow-stealth')!
  const tierEl = container.querySelector<HTMLElement>('#ow-tier')!
  const eclipseEl = container.querySelector<HTMLElement>('#ow-eclipse')!
  const pCountEl = container.querySelector<HTMLElement>('#ow-pcount')!
  const sCountEl = container.querySelector<HTMLElement>('#ow-scount')!
  const photoExitBtn = container.querySelector<HTMLElement>('#ow-photo-exit')!
  worldNameEl.textContent = state.name

  const pushToast = (text: string, tone: ToastTone = 'cyan') => {
    bus.toast.emit({ text, tone })
  }

  // Three.js scene setup
  const scene = new T.Scene()
  scene.fog = new T.FogExp2(0x132b40, 0.0024)
  const camera = new T.PerspectiveCamera(
    camCfg.fovDefault,
    Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
    camCfg.near,
    camCfg.far,
  )
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(activeGfx.initialDprCap, maxDpr))
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = lightRig.golden.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  host.append(renderer.domElement)

  // Procedural PBR material pack + sky + terrain + photorealistic lighting system
  const mats = createWorldMaterialPack()
  const sky = createSkyDome()
  scene.add(sky.mesh)
  const env = buildWorldEnvironment(scene, state.seed, mats)

  const lighting = new LightingSystem({
    scene,
    camera,
    renderer,
    skyMesh: sky.mesh,
    skyUniforms: sky.uniforms,
    terrainUniforms: env.terrainUniforms,
    waterUniforms: env.waterUniforms,
    rig: lightRig,
    preset: activeGfx,
    seed: state.seed,
    initialSunElevation: state.sunElevation,
    initialEclipse: state.isEclipse,
  })

  const applyGraphicsPreset = (id: GraphicsPresetId, announce = false) => {
    activeGfxId = id
    activeGfx = GRAPHICS_PRESETS[id]
    saveGraphicsPreset(id)
    maxDpr = Math.min(devicePixelRatio || 1, activeGfx.maxDprCap)
    renderer.setPixelRatio(Math.min(activeGfx.initialDprCap, maxDpr))
    lighting.applyPreset(activeGfx)
    if (announce) {
      pushToast(`Graphics: ${activeGfx.label} — ${activeGfx.description}`, 'cyan')
    }
  }

  // Shared runtime state referenced by SceneNodes
  const meInit = state.players.find((p) => p.id === state.selfId)!
  const local = {
    x: meInit.x,
    y: meInit.y,
    z: meInit.z,
    prevX: meInit.x,
    prevY: meInit.y,
    prevZ: meInit.z,
    renderX: meInit.x,
    renderY: meInit.y,
    renderZ: meInit.z,
    vy: 0,
    yaw: meInit.yaw,
    pitch: 0.12,
    onGround: true,
    gliding: false,
    crouch: false,
    dashCooldown: 0,
    dashTimer: 0,
    dashDx: 0,
    dashDz: 0,
    stasisTimer: 0,
    jumpQueued: false,
    motion: 'idle' as PlayerMotion,
    silent: meInit.silent,
    empireColor: meInit.empireColor as EmpireColor,
  }

  let buildMode = false
  let activeCat: BuildCategory = 'structure'
  let selectedBuild: BuildType = 'foundation'
  let buildRot = 0
  let firstPerson = false
  let photoMode = false
  let modal: 'none' | 'map' | 'menu' = 'none'
  let introProgress = 0
  let shake = 0
  let lastHeartbeat = 0
  let lastJumpPad = 0
  let lastMoveSend = 0
  let actionInFlight = false
  let currentFrameNow = performance.now()
  let currentFrameSec = currentFrameNow / 1000
  let hasUserGesture = false
  let audioUnlockAttempted = false
  let mapCanvas: HTMLCanvasElement | null = null

  function registerUserGesture() {
    hasUserGesture = true
    if (!audioUnlockAttempted && audio.isEnabled()) {
      audioUnlockAttempted = true
      audio.unlock()
    }
  }
  const mapCache: { terrain?: HTMLCanvasElement; seed?: number } = {}
  const keys = new Set<string>()
  const raycaster = new T.Raycaster()
  const ghostGroup = new T.Group()
  ghostGroup.visible = false
  scene.add(ghostGroup)
  let ghostPos = { x: snapGrid(local.x), y: local.y, z: snapGrid(local.z) }

  // Reusable math scratch objects (zero per-frame allocations)
  const _tmpVec = new T.Vector3()
  const _rayCenter = new T.Vector2(0, -0.06)

  // Player & Krothar StateMachine contexts
  const playerFsmCtx: PlayerLocomotionContext = {
    motion: local.motion,
    isMoving: false,
    isCrouching: local.crouch,
    isWalking: false,
    animSpeedTarget: 0,
    fovTarget: camCfg.fovDefault,
    wingsVisible: false,
  }
  const playerFsm = createPlayerLocomotionMachine(playerFsmCtx, 'idle')

  const krotharFsmCtx: KrotharBehaviorContext = {
    auraPulseRate: 2.6,
    auraPulseScale: 0.12,
    auraColorHex: 0xff3b52,
    preferAttackClip: false,
  }
  const krotharFsm = createKrotharStateMachine(krotharFsmCtx, state.krothar.state)

  function rebuildGhost() {
    ghostGroup.clear()
    const built = createStructureMesh(selectedBuild, local.empireColor, mats, true)
    ghostGroup.add(built.group)
  }
  rebuildGhost()

  // Build palette UI
  function renderPalette() {
    const items = BUILD_CATALOG.filter((b) => b.category === activeCat)
    paletteEl.innerHTML = items
      .map(
        (b) => `
      <button class="ow-piece" data-b="${b.type}" aria-pressed="${selectedBuild === b.type}" title="${b.description}">
        <small>TIER ${b.tier}${b.keyHint ? ` · [${b.keyHint}]` : ''}</small>
        <strong>${b.short}</strong>
      </button>`,
      )
      .join('')
    paletteEl.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((btn) => {
      btn.onclick = () => {
        selectedBuild = btn.dataset.b as BuildType
        rebuildGhost()
        renderPalette()
        audio.playUi('click')
      }
    })
  }
  renderPalette()

  // Dynamic character rigs
  const playerMeshes = new Map<string, PlayerVisualRecord>()

  function makeHoloPlaceholder(colorHex: number, scaleY = 1) {
    const g = new T.Group()
    const mat = new T.MeshBasicMaterial({ color: colorHex, wireframe: true, transparent: true, opacity: 0.72 })
    const body = new T.Mesh(new T.CapsuleGeometry(0.32 * scaleY, 0.9 * scaleY, 4, 8), mat)
    body.position.y = 0.9 * scaleY
    g.add(body)
    return g
  }

  function spawnHeroVisual(id: string, outfit: string, _look: number[]) {
    if (playerMeshes.has(id)) return
    const idx = Math.max(0, OUTFITS.indexOf(outfit as (typeof OUTFITS)[number]))
    const charId = idx + 1
    const placeholder = makeHoloPlaceholder(0x38e8ff, 1)
    const root = new T.Group()
    root.add(placeholder)
    const aoShadow = new T.Mesh(new T.PlaneGeometry(1.85, 1.85), mats.aoDecalMat)
    aoShadow.rotation.x = -Math.PI / 2
    aoShadow.position.y = 0.06
    root.add(aoShadow)
    scene.add(root)
    const rec: PlayerVisualRecord = {
      root,
      anim: () => {},
    }
    playerMeshes.set(id, rec)
    void createCharacterGlbInstance(charId)
      .then((glb) => {
        if (disposed || !playerMeshes.has(id)) {
          disposeCharacterGlbInstance(glb)
          return
        }
        prepareGameCharacter(glb, false)
        root.remove(placeholder)
        root.add(glb)
        rec.glb = glb
        rec.anim = animateCharacterGlb(glb, false)
      })
      .catch(() => {})
  }

  // Cyan hover-glider energy wing on local player
  const gliderWings = new T.Group()
  const wingMat = new T.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.72, side: T.DoubleSide })
  const wingGeo = new T.BufferGeometry()
  wingGeo.setAttribute(
    'position',
    new T.BufferAttribute(new Float32Array([0, 0, -0.3, -2.5, 0.25, 0.9, 0, 0, 0.55, 0, 0, -0.3, 2.5, 0.25, 0.9, 0, 0, 0.55]), 3),
  )
  const wings = new T.Mesh(wingGeo, wingMat)
  wings.position.set(0, 1.85, 0.2)
  gliderWings.add(wings)
  gliderWings.visible = false

  spawnHeroVisual(state.selfId, meInit.outfit, meInit.look)
  playerMeshes.get(state.selfId)?.root.add(gliderWings)

  // AI Krothar visual rig
  const krotharRoot = new T.Group()
  const krotharPlaceholder = makeHoloPlaceholder(0xff4258, 2.2)
  krotharRoot.add(krotharPlaceholder)
  const kAuraMat = new T.MeshBasicMaterial({ color: 0xd63628, transparent: true, opacity: 0.28, side: T.DoubleSide })
  const kAura = new T.Mesh(new T.RingGeometry(2.1, 2.75, 24), kAuraMat)
  kAura.rotation.x = -Math.PI / 2
  kAura.position.y = 0.2
  const kAo = new T.Mesh(new T.PlaneGeometry(5.6, 5.6), mats.aoDecalMat)
  kAo.rotation.x = -Math.PI / 2
  kAo.position.y = 0.08
  krotharRoot.add(kAura, kAo)
  krotharRoot.position.set(state.krothar.x, state.krothar.y, state.krothar.z)
  scene.add(krotharRoot)
  let krotharAnim: (dt: number, speed: number) => void = () => {}
  let krotharGlb: T.Group | undefined
  void createCharacterGlbInstance(0)
    .then((glb) => {
      if (disposed) {
        disposeCharacterGlbInstance(glb)
        return
      }
      prepareGameCharacter(glb, true)
      glb.scale.setScalar(1.32)
      krotharRoot.remove(krotharPlaceholder)
      krotharRoot.add(glb)
      krotharGlb = glb
      krotharAnim = animateCharacterGlb(glb, true)
    })
    .catch(() => {})

  // Structures map + ping beams
  const structVisuals = new Map<string, StructureVisual>()
  const pingBeams = new Map<string, T.Mesh>()

  function syncStructures() {
    const alive = new Set<string>()
    for (const s of state.structures) {
      alive.add(s.id)
      const existing = structVisuals.get(s.id)
      if (!existing) {
        const built = createStructureMesh(s.type, s.color, mats, false, s.x, s.y, s.z, state.seed)
        built.group.position.set(s.x, s.y, s.z)
        built.group.rotation.y = s.rot * (Math.PI / 2)
        built.group.scale.setScalar(0.01)
        scene.add(built.group)
        structVisuals.set(s.id, { ...built, data: s, spawnAnim: 0 })
        bus.structurePlaced.emit({ structure: s })
      } else {
        const wasBroken = existing.data.fracturedAt > 0
        existing.data = s
        if (wasBroken && s.fracturedAt === 0) {
          bus.structureRepaired.emit({ structure: s })
        }
        const hex = EMPIRE_COLORS[s.color].hex
        existing.glowMat?.color.setHex(s.fracturedAt > 0 ? 0xff4555 : hex)
        existing.cloak?.uniforms.uColor.value.setHex(hex)
        existing.beam?.uniforms.uColor.value.setHex(hex)
        if (existing.cloak) existing.cloak.uniforms.uAlpha.value = s.fracturedAt > 0 ? 0.05 : s.silent ? 0.2 : 0.36
        if (existing.beam) existing.beam.uniforms.uStrength.value = s.fracturedAt > 0 ? 0.08 : s.silent ? 0.14 : 0.5
        if (existing.glowMat && (s.type === 'lantern' || s.type === 'tower')) {
          existing.glowMat.color.setHex(s.silent ? 0x2c424f : hex)
        }
        if (existing.scorchDecal) existing.scorchDecal.visible = s.fracturedAt > 0
        existing.group.rotation.z = s.fracturedAt > 0 ? 0.14 : 0
      }
    }
    for (const [id, vis] of structVisuals) {
      if (!alive.has(id)) {
        scene.remove(vis.group)
        structVisuals.delete(id)
        bus.structureRemoved.emit({ id })
      }
    }

    // Ping beams
    const alivePings = new Set<string>()
    for (const pg of state.pings) {
      alivePings.add(pg.id)
      if (!pingBeams.has(pg.id)) {
        const bm = createBeamMaterial(EMPIRE_COLORS[pg.color].hex)
        const mesh = new T.Mesh(new T.CylinderGeometry(0.35, 0.85, 110, 12, 1, true), bm)
        mesh.position.set(pg.x, terrainHeight(pg.x, pg.z, state.seed) + 55, pg.z)
        scene.add(mesh)
        pingBeams.set(pg.id, mesh)
      }
    }
    for (const [id, mesh] of pingBeams) {
      if (!alivePings.has(id)) {
        scene.remove(mesh)
        mesh.geometry.dispose()
        ;(mesh.material as T.Material).dispose()
        pingBeams.delete(id)
      }
    }
  }
  syncStructures()

  /* ------------------------------------------------------------------------ */
  /*  Godot-inspired SceneTree Nodes                                          */
  /* ------------------------------------------------------------------------ */

  class SkyAndLightingNode extends SceneNode {
    private _scanTime = -10
    private readonly _scanOrigin = new T.Vector3()
    private readonly _unsubs: (() => void)[] = []

    constructor() {
      super('SkyAndLightingNode')
    }

    override _ready(): void {
      this._unsubs.push(
        bus.scanPulse.connect(({ x, y, z, timeSec }) => {
          this._scanOrigin.set(x, y, z)
          this._scanTime = timeSec
          audio.playUi('scan')
        }),
      )
    }

    override _exitTree(): void {
      for (const fn of this._unsubs) fn()
      this._unsubs.length = 0
    }

    override _process(dt: number): void {
      lighting.update(
        dt,
        state.sunElevation,
        state.isEclipse,
        local.renderX,
        local.renderY,
        local.renderZ,
        state.structures,
        currentFrameSec,
      )

      // Scanner wave uniform
      const scanElapsed = currentFrameSec - this._scanTime
      if (scanElapsed >= 0 && scanElapsed < 3.2) {
        env.terrainUniforms.uScanOrigin.value.copy(this._scanOrigin)
        env.terrainUniforms.uScanRadius.value = scanElapsed * 76
        env.terrainUniforms.uScanAlpha.value = Math.max(0, 1 - scanElapsed / 3.2)
      } else {
        env.terrainUniforms.uScanAlpha.value = 0
      }

      // Build grid overlay
      env.terrainUniforms.uGridOrigin.value.set(local.renderX, local.renderY, local.renderZ)
      env.terrainUniforms.uGridAlpha.value = T.MathUtils.lerp(
        env.terrainUniforms.uGridAlpha.value,
        buildMode ? 1 : 0,
        dt * 8,
      )

      sky.mesh.position.copy(camera.position)
      env.update(currentFrameSec, lighting.eclipse, lighting.dayFactor, camera.position)
    }
  }

  class CameraRigNode extends SceneNode {
    private readonly _smoothedPos = new T.Vector3()
    private readonly _smoothedLook = new T.Vector3()
    private readonly _desiredPos = new T.Vector3()
    private readonly _desiredLook = new T.Vector3()
    private _needsSnap = true
    private _landingDip = 0
    private _landingVel = 0
    private _wasIntroActive = true

    constructor() {
      super('CameraRigNode')
    }

    snapNextFrame(): void {
      this._needsSnap = true
    }

    triggerLanding(impactSpeed: number): void {
      if (impactSpeed < camCfg.landingMinSpeed) return
      const impulse = Math.min(camCfg.landingBobMaxDip * 9.5, impactSpeed * camCfg.landingImpactScale * 18)
      this._landingVel -= impulse
    }

    override _process(dt: number): void {
      // Landing spring-damper bob
      const accel = -camCfg.landingBobStiffness * this._landingDip - camCfg.landingBobDamping * this._landingVel
      this._landingVel += accel * dt
      this._landingDip = T.MathUtils.clamp(this._landingDip + this._landingVel * dt, -camCfg.landingBobMaxDip, 0.08)

      shake = Math.max(0, shake - dt * camCfg.shakeDecayRate)
      const sx = (Math.random() - 0.5) * shake * camCfg.shakeAmplitude
      const sy = (Math.random() - 0.5) * shake * camCfg.shakeAmplitude

      if (introProgress < 1) {
        this._wasIntroActive = true
        introProgress = Math.min(1, introProgress + dt / camCfg.introDurationSec)
        const e = 1 - Math.pow(1 - introProgress, 3)
        const cx = T.MathUtils.lerp(-18, local.renderX + Math.sin(local.yaw) * 8.5, e)
        const cy = T.MathUtils.lerp(82, local.renderY + 4.2, e)
        const cz = T.MathUtils.lerp(138, local.renderZ + Math.cos(local.yaw) * 8.5, e)
        camera.position.set(cx, cy, cz)
        camera.lookAt(
          T.MathUtils.lerp(0, local.renderX, e),
          T.MathUtils.lerp(14, local.renderY + 1.8, e),
          T.MathUtils.lerp(0, local.renderZ, e),
        )
        if (introProgress >= 1) {
          introEl.style.display = 'none'
          hud.classList.remove('intro-active')
          this._needsSnap = true
        }
      } else if (firstPerson) {
        this._wasIntroActive = false
        const eyeY =
          local.renderY +
          (local.crouch ? camCfg.firstPersonCrouchHeight : camCfg.firstPersonHeight) +
          this._landingDip * 0.65
        camera.position.set(local.renderX + sx, eyeY + sy, local.renderZ)
        camera.rotation.order = 'YXZ'
        camera.rotation.set(local.pitch, local.yaw, 0)
        this._needsSnap = true
      } else {
        const dist = local.gliding ? camCfg.thirdPersonGlideDistance : camCfg.thirdPersonDistance
        const camX =
          local.renderX +
          Math.sin(local.yaw) * Math.cos(local.pitch) * dist +
          Math.cos(local.yaw) * camCfg.shoulderOffset
        const camZ =
          local.renderZ +
          Math.cos(local.yaw) * Math.cos(local.pitch) * dist -
          Math.sin(local.yaw) * camCfg.shoulderOffset
        const groundAtCam = terrainHeight(camX, camZ, state.seed)
        const rawCamY = Math.max(
          groundAtCam + camCfg.minGroundClearance,
          local.renderY + camCfg.heightOffset + Math.sin(-local.pitch) * dist * 0.72,
        )
        this._desiredPos.set(camX, rawCamY, camZ)
        this._desiredLook.set(
          local.renderX - Math.sin(local.yaw) * camCfg.lookAheadDistance,
          local.renderY + camCfg.lookTargetHeight + Math.sin(local.pitch) * camCfg.lookPitchInfluence + this._landingDip * 0.35,
          local.renderZ - Math.cos(local.yaw) * camCfg.lookAheadDistance,
        )

        if (this._needsSnap || this._wasIntroActive) {
          this._smoothedPos.copy(this._desiredPos)
          this._smoothedLook.copy(this._desiredLook)
          this._needsSnap = false
          this._wasIntroActive = false
        } else {
          const posAlpha = 1 - Math.exp(-camCfg.springStiffness * dt)
          const lookAlpha = 1 - Math.exp(-camCfg.lookTargetStiffness * dt)
          this._smoothedPos.lerp(this._desiredPos, posAlpha)
          this._smoothedLook.lerp(this._desiredLook, lookAlpha)
        }

        // Enforce terrain clearance AFTER damping so fast turns never clip hillsides
        const safeGround = terrainHeight(this._smoothedPos.x, this._smoothedPos.z, state.seed) + camCfg.minGroundClearance
        const finalY = Math.max(safeGround, this._smoothedPos.y + this._landingDip)
        camera.position.set(this._smoothedPos.x + sx, finalY + sy, this._smoothedPos.z)
        camera.lookAt(this._smoothedLook)
      }

      // FOV punch on Dash / Glide
      const targetFov =
        local.motion === 'dash' ? camCfg.fovDash : local.gliding ? camCfg.fovGlide : camCfg.fovDefault
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = T.MathUtils.lerp(camera.fov, targetFov, dt * camCfg.fovLerpRate)
        camera.updateProjectionMatrix()
      }

      // Build ghost raycast placement directly in front of player
      if (buildMode) {
        raycaster.setFromCamera(_rayCenter, camera)
        const hx = local.renderX - Math.sin(local.yaw) * physCfg.buildHitDistance
        const hz = local.renderZ - Math.cos(local.yaw) * physCfg.buildHitDistance
        ghostPos = { x: clampWorld(snapGrid(hx), 16), y: 0, z: clampWorld(snapGrid(hz), 16) }
        ghostPos.y = terrainHeight(ghostPos.x, ghostPos.z, state.seed)
        _tmpVec.set(ghostPos.x, ghostPos.y, ghostPos.z)
        ghostGroup.position.lerp(_tmpVec, 1 - Math.exp(-16 * dt))
        ghostGroup.rotation.y = buildRot * (Math.PI / 2)
      }
    }
  }

  class PlayerControllerNode extends SceneNode {
    private readonly _unsubs: (() => void)[] = []

    constructor() {
      super('PlayerControllerNode')
      this.addToGroup('players')
    }

    override _ready(): void {
      this._unsubs.push(
        bus.playerStasisReboot.connect(({ x, y, z }) => {
          local.x = local.prevX = local.renderX = x
          local.y = local.prevY = local.renderY = y
          local.z = local.prevZ = local.renderZ = z
          local.vy = 0
          local.onGround = true
          local.gliding = false
          local.dashTimer = 0
          local.jumpQueued = false
          local.stasisTimer = physCfg.stasisDurationSec
          playerFsm.transition('stasis', true)
          local.motion = playerFsmCtx.motion
          cameraRig.snapNextFrame()
          shake = 1.0
          audio.playSpatial('roar', x, z, x, z, local.yaw, 0.9)
          pushToast('Krothar caught you! Rebooted at Sanctuary — empire intact.', 'crimson')
        }),
      )
    }

    override _exitTree(): void {
      for (const fn of this._unsubs) fn()
      this._unsubs.length = 0
    }

    override _physicsProcess(fixedDt: number): void {
      local.prevX = local.x
      local.prevY = local.y
      local.prevZ = local.z

      if (local.stasisTimer > 0) {
        local.stasisTimer = Math.max(0, local.stasisTimer - fixedDt)
        playerFsm.transition('stasis')
        local.motion = playerFsmCtx.motion
        return
      }

      local.dashCooldown = Math.max(0, local.dashCooldown - fixedDt)
      const fw = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0)
      const rt = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0)
      const moving = fw !== 0 || rt !== 0
      const walking = keys.has('shift')
      const baseSpeed = local.crouch
        ? physCfg.crouchSpeed
        : walking
          ? physCfg.walkSpeed
          : local.gliding
            ? physCfg.glideSpeed
            : physCfg.runSpeed

      playerFsmCtx.isMoving = moving
      playerFsmCtx.isCrouching = local.crouch
      playerFsmCtx.isWalking = walking

      if (local.jumpQueued) {
        local.jumpQueued = false
        if (local.onGround) {
          local.vy = physCfg.jumpVelocity
          local.onGround = false
          audio.playUi('jump')
        }
      }

      if (local.dashTimer > 0) {
        local.dashTimer = Math.max(0, local.dashTimer - fixedDt)
        local.x = clampWorld(local.x + local.dashDx * fixedDt, physCfg.worldEdgePadding)
        local.z = clampWorld(local.z + local.dashDz * fixedDt, physCfg.worldEdgePadding)
      } else if (moving) {
        const len = Math.hypot(fw, rt)
        const nx = fw / len
        const nz = rt / len
        const fwdX = -Math.sin(local.yaw)
        const fwdZ = -Math.cos(local.yaw)
        const rgtX = Math.cos(local.yaw)
        const rgtZ = -Math.sin(local.yaw)
        local.x = clampWorld(local.x + (fwdX * nx + rgtX * nz) * baseSpeed * fixedDt, physCfg.worldEdgePadding)
        local.z = clampWorld(local.z + (fwdZ * nx + rgtZ * nz) * baseSpeed * fixedDt, physCfg.worldEdgePadding)
      }

      // Jump Relay launch pads
      if (currentFrameNow - lastJumpPad > physCfg.relayCooldownMs) {
        for (const s of state.structures) {
          if (
            s.type === 'relay' &&
            s.fracturedAt === 0 &&
            Math.hypot(s.x - local.x, s.z - local.z) < physCfg.relayRadius &&
            Math.abs(local.y - s.y) < physCfg.relayVerticalTolerance
          ) {
            local.vy = physCfg.relayBoostVelocity
            local.onGround = false
            lastJumpPad = currentFrameNow
            audio.playUi('jump')
            pushToast('Jump Relay Boost! Hold Space to Glide!')
            break
          }
        }
      }

      // Terrain & walkable foundation height
      let floorY = Math.max(terrainHeight(local.x, local.z, state.seed), WATER_LEVEL + physCfg.waterFloorOffset)
      for (const s of state.structures) {
        if (s.fracturedAt > 0) continue
        if (
          s.type === 'foundation' &&
          Math.abs(s.x - local.x) < physCfg.foundationHalfExtent &&
          Math.abs(s.z - local.z) < physCfg.foundationHalfExtent
        ) {
          floorY = Math.max(floorY, s.y + physCfg.foundationTopOffset)
        } else if (
          s.type === 'tower' &&
          Math.hypot(s.x - local.x, s.z - local.z) < physCfg.towerRadius &&
          local.y >= s.y + physCfg.towerDeckMinOffset
        ) {
          floorY = Math.max(floorY, s.y + physCfg.towerDeckTopOffset)
        }
      }

      const wasOnGround = local.onGround
      const prevVy = local.vy
      local.gliding = !local.onGround && local.vy < 0 && keys.has(' ')
      const grav = local.gliding ? physCfg.glideGravity : physCfg.gravity
      local.vy -= grav * fixedDt
      local.y += local.vy * fixedDt
      if (local.y <= floorY) {
        local.y = floorY
        local.vy = 0
        local.onGround = true
        local.gliding = false
        if (!wasOnGround) {
          cameraRig.triggerLanding(-prevVy)
        }
      }
      if (local.gliding) local.vy = Math.max(local.vy, physCfg.maxGlideFallSpeed)

      // Update locomotion StateMachine
      const nextState =
        local.dashTimer > 0
          ? 'dash'
          : local.gliding
            ? 'glide'
            : !local.onGround
              ? 'air'
              : local.crouch
                ? 'crouch'
                : moving
                  ? walking
                    ? 'walk'
                    : 'run'
                  : 'idle'
      playerFsm.transition(nextState)
      local.motion = playerFsmCtx.motion
    }

    override _process(dt: number): void {
      // Smoothly interpolate fixed-timestep physics pose onto rendered frame
      const alpha = tree.getInterpolationAlpha()
      local.renderX = T.MathUtils.lerp(local.prevX, local.x, alpha)
      local.renderY = T.MathUtils.lerp(local.prevY, local.y, alpha)
      local.renderZ = T.MathUtils.lerp(local.prevZ, local.z, alpha)

      const selfRec = playerMeshes.get(state.selfId)
      if (selfRec) {
        selfRec.root.visible = !firstPerson || introProgress < 1
        selfRec.root.position.set(local.renderX, local.renderY, local.renderZ)
        selfRec.root.rotation.y = local.yaw + Math.PI
        selfRec.anim(dt, playerFsmCtx.animSpeedTarget)
        gliderWings.visible = playerFsmCtx.wingsVisible
        wings.rotation.z = Math.sin(currentFrameSec * 8) * 0.05
      }

      // Send throttled position updates
      const interval = local.motion === 'idle' ? physCfg.moveSendIdleMs : physCfg.moveSendActiveMs
      if (currentFrameNow - lastMoveSend > interval) {
        lastMoveSend = currentFrameNow
        void apiWorld(
          { kind: 'move', x: local.x, y: local.y, z: local.z, yaw: local.yaw, motion: local.motion, silent: local.silent },
          true,
        )
      }
    }
  }

  class RemotePlayersNode extends SceneNode {
    constructor() {
      super('RemotePlayersNode')
      this.addToGroup('players')
    }

    override _process(dt: number): void {
      const alpha = 1 - Math.exp(-10 * dt)
      for (const p of state.players) {
        if (p.id === state.selfId) continue
        const rec = playerMeshes.get(p.id)
        if (!rec) continue
        _tmpVec.set(p.x, p.y, p.z)
        rec.root.position.lerp(_tmpVec, alpha)
        rec.root.rotation.y = p.yaw + Math.PI
        rec.anim(dt, p.motion === 'run' ? 4 : p.motion === 'walk' ? 1.6 : 0)
      }
    }
  }

  class KrotharNode extends SceneNode {
    private _lastAlertKey = ''
    private readonly _unsubs: (() => void)[] = []
    public distance = Infinity

    constructor() {
      super('KrotharNode')
      this.addToGroup('ai')
    }

    override _ready(): void {
      kAuraMat.color.setHex(0xd63628)
      this._unsubs.push(
        krotharFsm.changed.connect(({ to }) => {
          kAuraMat.color.setHex(to === 'hunt' || to === 'breach' ? 0xe04630 : 0xd63628)
        }),
        bus.krotharRoar.connect(({ x, z }) => {
          audio.playSpatial('roar', x, z, local.renderX, local.renderZ, local.yaw, 0.85)
          if (Math.hypot(x - local.renderX, z - local.renderZ) < 70) shake = Math.max(shake, 0.55)
        }),
        bus.krotharBreach.connect(({ x, z }) => {
          audio.playSpatial('breach', x, z, local.renderX, local.renderZ, local.yaw, 0.85)
          if (Math.hypot(x - local.renderX, z - local.renderZ) < 55) shake = Math.max(shake, 0.45)
        }),
      )
    }

    override _exitTree(): void {
      for (const fn of this._unsubs) fn()
      this._unsubs.length = 0
    }

    override _process(dt: number): void {
      krotharFsm.transition(state.krothar.state)
      _tmpVec.set(state.krothar.x, state.krothar.y, state.krothar.z)
      krotharRoot.position.lerp(_tmpVec, 1 - Math.exp(-5 * dt))
      krotharRoot.rotation.y = state.krothar.yaw
      this.distance = Math.hypot(krotharRoot.position.x - local.renderX, krotharRoot.position.z - local.renderZ)
      const kSpeed =
        krotharFsmCtx.preferAttackClip || (state.krothar.state === 'hunt' && this.distance < 6)
          ? -1
          : state.krothar.speed > 7
            ? 4.6
            : state.krothar.speed > 1
              ? 1.9
              : 0
      krotharAnim(dt, kSpeed)
      kAura.scale.setScalar(1 + Math.sin(currentFrameSec * krotharFsmCtx.auraPulseRate) * krotharFsmCtx.auraPulseScale)

      const hunted = state.krothar.targetPlayerId === state.selfId && state.krothar.state === 'hunt'
      const roundedDist = Math.round(this.distance)
      const alertKey = `${state.krothar.state}:${hunted ? 1 : 0}:${roundedDist}`
      if (alertKey !== this._lastAlertKey) {
        this._lastAlertKey = alertKey
        bus.krotharAlert.emit({ state: state.krothar.state, distance: this.distance, hunted })
      }
    }
  }

  class StructuresNode extends SceneNode {
    constructor() {
      super('StructuresNode')
      this.addToGroup('structures')
    }

    override _process(dt: number): void {
      for (const vis of structVisuals.values()) {
        if (vis.spawnAnim < 1) {
          vis.spawnAnim = Math.min(1, vis.spawnAnim + dt * 4.5)
          const s = 1 - Math.pow(1 - vis.spawnAnim, 3) + Math.sin(vis.spawnAnim * Math.PI) * 0.08
          vis.group.scale.setScalar(Math.max(0.01, s))
        }
        if (vis.spinner) {
          vis.spinner.rotation.y += dt * (vis.data.type === 'emp_pylon' ? 2.4 : 0.9)
        }
        if (vis.cloak) vis.cloak.uniforms.uTime.value = currentFrameSec
        if (vis.beam) vis.beam.uniforms.uTime.value = currentFrameSec
        if (vis.doorLeft && vis.doorRight) {
          const near = Math.hypot(vis.data.x - local.renderX, vis.data.z - local.renderZ) < 5.5
          const target = near ? 1.55 : 0.78
          vis.doorLeft.position.x = T.MathUtils.lerp(vis.doorLeft.position.x, -target, dt * 8)
          vis.doorRight.position.x = T.MathUtils.lerp(vis.doorRight.position.x, target, dt * 8)
        }
      }
      for (const mesh of pingBeams.values()) {
        ;(mesh.material as T.ShaderMaterial).uniforms.uTime.value = currentFrameSec
      }
    }
  }

  class HudNode extends SceneNode {
    private readonly _toasts: { el: HTMLElement; expires: number }[] = []
    private readonly _unsubs: (() => void)[] = []
    private _lastBiome: BiomeId | null = null
    private _lastHeat = -1
    private _lastCloaked = false
    private _lastSilent = local.silent
    private _lastEclipse: boolean | null = null
    private _lastTier = -1
    private _lastPlayers = -1
    private _lastPieces = -1

    constructor() {
      super('HudNode')
    }

    override _ready(): void {
      this._unsubs.push(
        bus.toast.connect(({ text, tone }) => {
          const el = document.createElement('div')
          el.className = `ow-toast ${tone === 'cyan' ? '' : tone}`
          el.textContent = text
          feed.append(el)
          this._toasts.push({ el, expires: performance.now() + 4500 })
          if (this._toasts.length > 4) {
            this._toasts.shift()?.el.remove()
          }
        }),
        bus.biomeChanged.connect(({ next }) => {
          biomeEl.textContent = BIOME_META[next].name
        }),
        bus.heatChanged.connect(({ heat }) => {
          heatFillEl.style.width = `${heat}%`
          heatValEl.textContent = `${heat}%`
        }),
        bus.eclipseToggled.connect(({ active }) => {
          eclipseEl.hidden = !active
        }),
        bus.krotharAlert.connect(({ distance, hunted }) => {
          const me = state.players.find((p) => p.id === state.selfId)
          const cloaked = me?.cloaked ?? false
          if (hunted || distance < 26) {
            stealthEl.textContent = `KROTHAR ${Math.round(distance)}M`
            stealthEl.className = 'ow-status-badge alert'
          } else if (cloaked) {
            stealthEl.textContent = 'CLOAKED'
            stealthEl.className = 'ow-status-badge cloaked'
          } else {
            stealthEl.textContent = local.silent ? 'SILENT' : 'VISIBLE'
            stealthEl.className = 'ow-status-badge'
          }
          vig.className = `ow-vignette${hunted || distance < 26 || state.isEclipse ? ' ow-danger' : cloaked ? ' ow-cloaked' : ''}`
        }),
      )
    }

    override _exitTree(): void {
      for (const fn of this._unsubs) fn()
      this._unsubs.length = 0
      for (const t of this._toasts) t.el.remove()
      this._toasts.length = 0
    }

    override _process(): void {
      // Expire feed toasts
      for (let i = this._toasts.length - 1; i >= 0; i--) {
        if (currentFrameNow > this._toasts[i].expires) {
          this._toasts[i].el.remove()
          this._toasts.splice(i, 1)
        }
      }

      const biome = biomeAt(local.renderX, local.renderZ, state.seed)
      if (biome !== this._lastBiome) {
        const previous = this._lastBiome
        this._lastBiome = biome
        bus.biomeChanged.emit({ previous, next: biome })
      }

      const me = state.players.find((p) => p.id === state.selfId)
      const heat = me?.heat ?? 0
      const cloaked = me?.cloaked ?? false
      if (heat !== this._lastHeat || cloaked !== this._lastCloaked || local.silent !== this._lastSilent) {
        this._lastHeat = heat
        this._lastCloaked = cloaked
        this._lastSilent = local.silent
        bus.heatChanged.emit({ heat, cloaked, silent: local.silent })
        // Keep stealth/vignette badge synced even when Krothar distance hasn't changed
        const hunted = state.krothar.targetPlayerId === state.selfId && state.krothar.state === 'hunt'
        bus.krotharAlert.emit({ state: state.krothar.state, distance: krotharNode.distance, hunted })
      }

      if (state.isEclipse !== this._lastEclipse) {
        this._lastEclipse = state.isEclipse
        bus.eclipseToggled.emit({ active: state.isEclipse })
        const hunted = state.krothar.targetPlayerId === state.selfId && state.krothar.state === 'hunt'
        bus.krotharAlert.emit({ state: state.krothar.state, distance: krotharNode.distance, hunted })
      }

      const hunted = state.krothar.targetPlayerId === state.selfId && state.krothar.state === 'hunt'
      if ((hunted || krotharNode.distance < 26) && currentFrameNow - lastHeartbeat > 360 + krotharNode.distance * 28) {
        audio.playUi('heartbeat')
        lastHeartbeat = currentFrameNow
      }

      const tier = playerEmpireTier(state, state.selfId)
      if (tier !== this._lastTier) {
        this._lastTier = tier
        tierEl.textContent = tier === 3 ? 'TIER III SANCTUM' : tier === 2 ? 'TIER II OUTPOST' : 'TIER I CAMP'
      }
      if (state.players.length !== this._lastPlayers) {
        this._lastPlayers = state.players.length
        pCountEl.textContent = `${state.players.length} / 16`
      }
      if (state.structures.length !== this._lastPieces) {
        this._lastPieces = state.structures.length
        sCountEl.textContent = String(state.structures.length)
      }

      if (hasUserGesture && audioUnlockAttempted && audio.isEnabled()) {
        audio.updateAmbience(biome, state.isEclipse, local.silent, cloaked)
      }

      if (modal === 'map' && mapCanvas) {
        renderHoloMap(mapCanvas, state, local, mapCache, Date.now())
      }
    }
  }

  // Assemble SceneTree (Player updates pose before Sky/Shadow frustum, Camera, and HUD)
  const tree = new SceneTree({
    fixedStepSec: physCfg.fixedStepSec,
    maxFrameDtSec: physCfg.maxFrameDtSec,
    maxSubSteps: physCfg.maxSubSteps,
  })
  const playerNode = tree.root.addChild(new PlayerControllerNode())
  playerNode.addChild(playerFsm)
  tree.root.addChild(new RemotePlayersNode())
  const krotharNode = tree.root.addChild(new KrotharNode())
  krotharNode.addChild(krotharFsm)
  tree.root.addChild(new StructuresNode())
  const cameraRig = tree.root.addChild(new CameraRigNode())
  tree.root.addChild(new SkyAndLightingNode())
  tree.root.addChild(new HudNode())

  // Apply authoritative state updates
  function applyState(next: OpenWorldPublicState, nextRev: number) {
    if (nextRev < revision) return
    revision = nextRev
    const prevSelf = state.players.find((p) => p.id === state.selfId)
    state = next
    const me = state.players.find((p) => p.id === state.selfId)
    if (me && prevSelf && me.stasisUntil > prevSelf.stasisUntil) {
      bus.playerStasisReboot.emit({ x: me.x, y: me.y, z: me.z })
    }
    // Remote players
    const ids = new Set(state.players.map((p) => p.id))
    for (const p of state.players) {
      if (p.id !== state.selfId) spawnHeroVisual(p.id, p.outfit, p.look)
    }
    for (const [id, rec] of playerMeshes) {
      if (id !== state.selfId && !ids.has(id)) {
        scene.remove(rec.root)
        if (rec.glb) disposeCharacterGlbInstance(rec.glb)
        playerMeshes.delete(id)
      }
    }
    // Fire fresh events via decoupled signal bus
    for (const ev of state.events) {
      if (ev.seq <= lastEventSeq) continue
      lastEventSeq = ev.seq
      if (ev.kind === 'roar') {
        bus.krotharRoar.emit({ x: ev.x, y: ev.y, z: ev.z, text: ev.text })
      } else if (ev.kind === 'breach') {
        bus.krotharBreach.emit({ x: ev.x, y: ev.y, z: ev.z, text: ev.text })
      } else if (ev.kind === 'flare') {
        audio.playUi('flare')
        shake = Math.max(shake, 0.35)
      } else if (ev.kind === 'emp') {
        audio.playUi('emp')
      }
      if (ev.text) pushToast(ev.text, ev.color === 'crimson' ? 'crimson' : ev.color === 'amber' ? 'amber' : 'cyan')
    }
    syncStructures()
  }

  async function apiWorld(action: Record<string, unknown>, quiet = false) {
    if (disposed) return
    if (action.kind !== 'move') actionInFlight = true
    try {
      const res = await fetch('/api/world/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ code: session.code, action }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (!quiet) pushToast(data.error ?? 'Action failed', 'amber')
        return
      }
      applyState(data.state, data.revision)
    } catch {
      if (!quiet) pushToast('Network hiccup — retrying', 'amber')
    } finally {
      if (action.kind !== 'move') actionInFlight = false
    }
  }

  async function pollWorld() {
    if (disposed || actionInFlight) return
    try {
      const res = await fetch(`/api/world/state?code=${encodeURIComponent(session.code)}`, {
        headers: { authorization: `Bearer ${session.token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      applyState(data.state, data.revision)
    } catch {
      // silent retry
    }
  }
  const pollTimer = setInterval(() => void pollWorld(), 420)

  // Modal rendering (Holo-Map & Creative Menu)
  function closeModal() {
    modal = 'none'
    mapCanvas = null
    modalHost.innerHTML = ''
    audio.playUi('click')
  }

  function openMap() {
    if (modal === 'map') return closeModal()
    modal = 'map'
    keys.clear()
    audio.playUi('scan')
    modalHost.innerHTML = `
      <div class="ow-modal" id="ow-modal-bg">
        <div class="ow-glass ow-panel">
          <div class="ow-panel-head">
            <h2>Aether Reach Holo-Map</h2>
            <button class="ow-icon-btn" id="ow-mclose">Close <kbd>V</kbd></button>
          </div>
          <canvas class="ow-map-canvas" id="ow-holo-canvas" width="520" height="520"></canvas>
          <div class="ow-map-legend">
            <span>● You (Click anywhere to Ping squad)</span>
            <span style="color:#38e8ff">◌ Cloak Dome</span>
            <span style="color:#ffb347">◌ Decoy Lure</span>
            <span style="color:#ff5a6e">◌ Krothar Last-Heard Signal</span>
          </div>
        </div>
      </div>`
    mapCanvas = modalHost.querySelector('#ow-holo-canvas')
    modalHost.querySelector('#ow-mclose')?.addEventListener('click', closeModal)
    modalHost.querySelector('#ow-modal-bg')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeModal()
    })
    mapCanvas?.addEventListener('click', (e) => {
      const r = mapCanvas!.getBoundingClientRect()
      const wx = ((e.clientX - r.left) / r.width) * WORLD_SIZE - WORLD_HALF
      const wz = ((e.clientY - r.top) / r.height) * WORLD_SIZE - WORLD_HALF
      void apiWorld({ kind: 'ping', x: wx, z: wz })
      audio.playUi('scan')
    })
  }

  function openMenu() {
    if (modal === 'menu') return closeModal()
    modal = 'menu'
    mapCanvas = null
    keys.clear()
    audio.playUi('click')
    modalHost.innerHTML = `
      <div class="ow-modal" id="ow-modal-bg">
        <div class="ow-glass ow-panel">
          <div class="ow-panel-head">
            <h2>Creative World Control</h2>
            <button class="ow-icon-btn" id="ow-mclose">Resume</button>
          </div>
          <div style="font-size:13px;color:#bfe6f5">
            Share code <strong>${session.code}</strong> so friends drop directly into your empire. AI Krothar hunts everyone automatically!
          </div>
          <div>
            <small style="letter-spacing:.14em;color:#8cd8ef;font-weight:700">EMPIRE ENERGY COLOR</small>
            <div class="ow-swatches" style="margin-top:8px">
              ${EMPIRE_COLOR_KEYS.map(
                (ck) => `<button class="ow-swatch" data-color="${ck}" aria-label="${EMPIRE_COLORS[ck].label}" aria-pressed="${local.empireColor === ck}" style="background:${EMPIRE_COLORS[ck].css}"></button>`,
              ).join('')}
            </div>
          </div>
          <div class="ow-menu-grid">
            <button class="ow-icon-btn" id="ow-m-cam">Camera: ${firstPerson ? '1st Person' : '3rd Person'}</button>
            <button class="ow-icon-btn" id="ow-m-sound">Audio: ${audio.isEnabled() ? 'On' : 'Off'}</button>
            <button class="ow-icon-btn" id="ow-m-copy">Copy Invite Link</button>
            <button class="ow-btn-eclipse" id="ow-m-eclipse">${state.isEclipse ? 'End Eclipse Purge' : 'Summon Eclipse Purge'}</button>
          </div>
          <div>
            <small style="letter-spacing:.14em;color:#8cd8ef;font-weight:700">GRAPHICS QUALITY</small>
            <div class="ow-tab-group" style="margin-top:8px" id="ow-m-gfx">
              ${GRAPHICS_PRESET_ORDER.map((id) => {
                const p = GRAPHICS_PRESETS[id]
                return `<button class="ow-tab" data-gfx="${id}" aria-pressed="${activeGfxId === id}" title="${p.description}">${p.label}</button>`
              }).join('')}
            </div>
          </div>
          <div>
            <small style="letter-spacing:.14em;color:#8cd8ef;font-weight:700">SKY / TIME OF DAY</small>
            <div class="ow-tab-group" style="margin-top:8px">
              ${(['auto', 'day', 'dusk', 'night'] as WorldTimeMode[])
                .map((tm) => `<button class="ow-tab" data-time="${tm}" aria-pressed="${state.timeMode === tm}">${tm}</button>`)
                .join('')}
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:6px">
            <small style="color:#8cb9cb">AI Krothar State: <strong style="color:#ff8e98">${state.krothar.state.toUpperCase()}</strong></small>
            <button class="ow-btn-danger" id="ow-m-leave">Exit to Home</button>
          </div>
        </div>
      </div>`
    modalHost.querySelector('#ow-mclose')?.addEventListener('click', closeModal)
    modalHost.querySelector('#ow-modal-bg')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeModal()
    })
    modalHost.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) => {
      b.onclick = () => {
        local.empireColor = b.dataset.color as EmpireColor
        rebuildGhost()
        void apiWorld({ kind: 'color', color: local.empireColor })
        modalHost.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
        audio.playUi('build')
      }
    })
    modalHost.querySelectorAll<HTMLButtonElement>('[data-gfx]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.gfx
        if (!isGraphicsPresetId(id)) return
        applyGraphicsPreset(id, true)
        modalHost.querySelectorAll('[data-gfx]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
        audio.playUi('click')
      }
    })
    modalHost.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) => {
      b.onclick = () => {
        void apiWorld({ kind: 'time', mode: b.dataset.time })
        modalHost.querySelectorAll('[data-time]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
        audio.playUi('click')
      }
    })
    modalHost.querySelector('#ow-m-cam')?.addEventListener('click', (e) => {
      firstPerson = !firstPerson
      cameraRig.snapNextFrame()
      ;(e.currentTarget as HTMLElement).textContent = `Camera: ${firstPerson ? '1st Person' : '3rd Person'}`
      audio.playUi('click')
    })
    modalHost.querySelector('#ow-m-sound')?.addEventListener('click', (e) => {
      audio.setEnabled(!audio.isEnabled())
      if (audio.isEnabled() && hasUserGesture && !audioUnlockAttempted) {
        audioUnlockAttempted = true
        audio.unlock()
      }
      ;(e.currentTarget as HTMLElement).textContent = `Audio: ${audio.isEnabled() ? 'On' : 'Off'}`
    })
    modalHost.querySelector('#ow-m-copy')?.addEventListener('click', () => {
      const link = `${location.origin}/?world=${session.code}`
      navigator.clipboard?.writeText(link).then(
        () => pushToast(`Invite link copied (${session.code})!`),
        () => pushToast(`Share world code: ${session.code}`),
      )
    })
    modalHost.querySelector('#ow-m-eclipse')?.addEventListener('click', () => {
      void apiWorld({ kind: 'eclipse' })
      closeModal()
    })
    modalHost.querySelector('#ow-m-leave')?.addEventListener('click', () => {
      void fetch('/api/world/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ code: session.code, action: { kind: 'leave' } }),
        keepalive: true,
      }).catch(() => {})
      session.onExit()
    })
  }

  function setBuildMode(on: boolean) {
    buildMode = on
    ghostGroup.visible = on
    buildDock.hidden = !on
    rootEl.classList.toggle('build-open', on)
    container.querySelector('#ow-btn-build')?.setAttribute('aria-pressed', String(on))
    audio.playUi('click')
  }

  function toggleSilent() {
    local.silent = !local.silent
    container.querySelector('#ow-btn-silent')?.setAttribute('aria-pressed', String(local.silent))
    void apiWorld({ kind: 'silent', on: local.silent })
    audio.playUi(local.silent ? 'silentOn' : 'silentOff')
    pushToast(local.silent ? 'Silent Mode ON — Empire lights dimmed' : 'Silent Mode OFF — Full power restored')
  }

  function triggerScan() {
    bus.scanPulse.emit({ x: local.renderX, y: local.renderY, z: local.renderZ, timeSec: performance.now() / 1000 })
  }

  function placeGhost() {
    if (!buildMode) return
    audio.playUi('build')
    void apiWorld({
      kind: 'build',
      type: selectedBuild,
      x: ghostPos.x,
      z: ghostPos.z,
      rot: buildRot,
    })
  }

  function dismantleNearest() {
    let best: { id: string; d: number } | null = null
    for (const s of state.structures) {
      if (s.ownerId !== state.selfId && !state.isHost && s.ownerId !== 'sanctuary') continue
      const d = Math.hypot(s.x - ghostPos.x, s.z - ghostPos.z)
      if (d < 8 && (!best || d < best.d)) best = { id: s.id, d }
    }
    if (best) {
      void apiWorld({ kind: 'remove', id: best.id })
      audio.playUi('click')
    }
  }

  function repairNearest() {
    const broken = state.structures.find(
      (s) => s.fracturedAt > 0 && Math.hypot(s.x - local.renderX, s.z - local.renderZ) < 12,
    )
    if (broken) {
      void apiWorld({ kind: 'repair', id: broken.id })
      audio.playUi('build')
      pushToast(`Repaired ${BUILD_MAP[broken.type].name}!`)
    }
  }

  // Bind HUD buttons
  container.querySelector('#ow-copy-code')?.addEventListener('click', () => {
    navigator.clipboard?.writeText(session.code).then(
      () => pushToast(`Copied world code: ${session.code}`),
      () => pushToast(`World code: ${session.code}`),
    )
  })
  container.querySelector('#ow-btn-build')?.addEventListener('click', () => setBuildMode(!buildMode))
  container.querySelector('#ow-btn-silent')?.addEventListener('click', toggleSilent)
  container.querySelector('#ow-btn-map')?.addEventListener('click', openMap)
  container.querySelector('#ow-btn-menu')?.addEventListener('click', openMenu)
  container.querySelector('#ow-rot-btn')?.addEventListener('click', () => {
    buildRot = (buildRot + 1) % 4
    audio.playUi('click')
  })
  container.querySelector('#ow-del-btn')?.addEventListener('click', dismantleNearest)
  photoExitBtn.addEventListener('click', () => {
    photoMode = false
    hud.classList.remove('hidden')
    photoExitBtn.hidden = true
  })
  container.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
    btn.onclick = () => {
      activeCat = btn.dataset.cat as BuildCategory
      container.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)))
      renderPalette()
      audio.playUi('click')
    }
  })
  container.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.onclick = () => {
      const preset = btn.dataset.preset as 'hideout' | 'outpost' | 'sanctum'
      const px = local.renderX - Math.sin(local.yaw) * 14
      const pz = local.renderZ - Math.cos(local.yaw) * 14
      void apiWorld({ kind: 'preset', preset, x: px, z: pz })
      audio.playUi('preset')
      pushToast(`Deploying ${preset.toUpperCase()} blueprint!`)
    }
  })
  container.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => {
    b.onpointerdown = () => keys.add(b.dataset.t!)
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => keys.delete(b.dataset.t!)
  })

  // Skip intro on click/space
  const finishIntro = () => {
    introProgress = 1
    introEl.style.display = 'none'
    hud.classList.remove('intro-active')
    cameraRig.snapNextFrame()
  }
  introEl.addEventListener('click', (e) => {
    if (e.isTrusted) registerUserGesture()
    finishIntro()
  })

  // Look controls (drag + click build)
  let dragging = false
  let movedDrag = 0
  let px = 0
  let py = 0
  const canvas = renderer.domElement
  const onDown = (e: PointerEvent) => {
    if (e.isTrusted) registerUserGesture()
    if (modal !== 'none') return
    if (introProgress < 1) {
      finishIntro()
      return
    }
    dragging = true
    movedDrag = 0
    px = e.clientX
    py = e.clientY
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  const onMove = (e: PointerEvent) => {
    if (!dragging || modal !== 'none') return
    const dx = e.clientX - px
    const dy = e.clientY - py
    movedDrag += Math.hypot(dx, dy)
    local.yaw -= dx * camCfg.yawSensitivity
    local.pitch = T.MathUtils.clamp(local.pitch - dy * camCfg.pitchSensitivity, camCfg.pitchMin, camCfg.pitchMax)
    px = e.clientX
    py = e.clientY
  }
  const onUp = (e: PointerEvent) => {
    if (dragging && movedDrag < 6 && buildMode && modal === 'none' && e.button === 0) {
      placeGhost()
    }
    dragging = false
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (e.isTrusted && !e.repeat && k !== 'shift' && k !== 'control' && k !== 'alt' && k !== 'meta' && k !== 'escape') {
      registerUserGesture()
    }
    if (introProgress < 1 && (k === ' ' || k === 'enter' || k === 'escape')) {
      finishIntro()
      return
    }
    if (k === 'escape') {
      if (modal !== 'none') closeModal()
      else openMenu()
      return
    }
    if (k === 'v') {
      openMap()
      return
    }
    if (modal !== 'none') return
    if (k === 'b' && !e.repeat) return setBuildMode(!buildMode)
    if (k === 'g' && !e.repeat) return toggleSilent()
    if (k === 'q' && !e.repeat) return triggerScan()
    if (k === 'r' && !e.repeat && buildMode) {
      buildRot = (buildRot + 1) % 4
      return audio.playUi('click')
    }
    if (k === 'x' && !e.repeat) return dismantleNearest()
    if (k === 'f' && !e.repeat) return repairNearest()
    if (k === 'c' && !e.repeat) {
      firstPerson = !firstPerson
      cameraRig.snapNextFrame()
      return audio.playUi('click')
    }
    if (k === 'p' && !e.repeat) {
      photoMode = !photoMode
      hud.classList.toggle('hidden', photoMode)
      photoExitBtn.hidden = !photoMode
      return
    }
    if (k === 'e' && !e.repeat && local.dashCooldown <= 0 && local.stasisTimer <= 0) {
      local.dashCooldown = physCfg.dashCooldownSec
      local.dashTimer = physCfg.dashDurationSec
      local.dashDx = -Math.sin(local.yaw) * physCfg.dashSpeed
      local.dashDz = -Math.cos(local.yaw) * physCfg.dashSpeed
      audio.playUi('dash')
    }
    if (k === 'control' && !e.repeat) local.crouch = !local.crouch
    if (/^[1-9]$/.test(k)) {
      const match = BUILD_CATALOG.find((b) => b.keyHint === k)
      if (match) {
        selectedBuild = match.type
        activeCat = match.category
        if (!buildMode) setBuildMode(true)
        rebuildGhost()
        renderPalette()
        container
          .querySelectorAll('[data-cat]')
          .forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.cat === activeCat)))
      }
    }
    if (k === ' ' && !e.repeat && local.stasisTimer <= 0) {
      local.jumpQueued = true
    }
    keys.add(k)
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)

  // Resize observer
  const resize = () => {
    const w = Math.max(1, host.clientWidth)
    const h = Math.max(1, host.clientHeight)
    renderer.setSize(w, h, false)
    lighting.resize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  // Main SceneTree loop (fixed 1/60s physics accumulator + variable-step visuals)
  let prev = performance.now()
  let frameCost = 16
  let lastDprAdjust = 0

  function frame(now: number) {
    if (disposed) return
    const ms = now - prev
    const rawDt = Math.max(0.001, ms / 1000)
    prev = now
    currentFrameNow = now
    currentFrameSec = now / 1000

    // Adaptive DPR scaling when Graphics Quality is set to Auto
    if (activeGfx.adaptiveDpr) {
      frameCost += 0.08 * (ms - frameCost)
      if (now - lastDprAdjust > 1200) {
        const cur = renderer.getPixelRatio()
        const next = T.MathUtils.clamp(
          cur + (frameCost > 28 ? -0.14 : frameCost < 17 ? 0.06 : 0),
          activeGfx.minDpr,
          maxDpr,
        )
        if (Math.abs(next - cur) > 0.02) renderer.setPixelRatio(next)
        lastDprAdjust = now
      }
    }

    tree.physicsPaused = modal !== 'none' || introProgress < 1
    tree.step(rawDt)

    lighting.render()
  }

  renderer.setAnimationLoop(frame)

  return () => {
    disposed = true
    clearInterval(pollTimer)
    renderer.setAnimationLoop(null)
    ro.disconnect()
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    canvas.removeEventListener('pointerdown', onDown)
    canvas.removeEventListener('pointermove', onMove)
    canvas.removeEventListener('pointerup', onUp)
    canvas.removeEventListener('pointercancel', onUp)
    tree.dispose()
    bus.clearAll()
    audio.dispose()
    if (krotharGlb) disposeCharacterGlbInstance(krotharGlb)
    for (const rec of playerMeshes.values()) {
      if (rec.glb) disposeCharacterGlbInstance(rec.glb)
    }
    for (const mesh of pingBeams.values()) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as T.Material).dispose()
    }
    pingBeams.clear()
    kAura.geometry.dispose()
    kAuraMat.dispose()
    kAo.geometry.dispose()
    wingGeo.dispose()
    wingMat.dispose()
    lighting.dispose()
    env.dispose()
    mats.dispose()
    sky.mesh.geometry.dispose()
    ;(sky.mesh.material as T.Material).dispose()
    ghostGroup.clear()
    renderer.dispose()
    container.replaceChildren()
  }
}
