import * as T from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import {
  EMPIRE_COLORS,
  terrainHeight,
  type WorldStructure,
} from '../../../../../packages/game/src/open-world'
import {
  classifyLightingBand,
  sampleLightingRig,
  type GraphicsPresetResource,
  type LightingBandId,
  type LightingRigResource,
  type SampledLighting,
} from './resources'

export interface LightingUniformMap {
  [key: string]: T.IUniform<unknown>
}

export interface LightingSystemOptions {
  scene: T.Scene
  camera: T.PerspectiveCamera
  renderer: T.WebGLRenderer
  skyMesh: T.Mesh
  skyUniforms: LightingUniformMap
  terrainUniforms: LightingUniformMap
  waterUniforms: LightingUniformMap
  rig: LightingRigResource
  preset: GraphicsPresetResource
  seed: number
  initialSunElevation: number
  initialEclipse: boolean
}

interface PracticalCandidate {
  x: number
  y: number
  z: number
  distSq: number
  color: number
  intensity: number
  distance: number
  flickerPhase: number
  flickerAmp: number
}

interface LandmarkEmitter {
  x: number
  y: number
  z: number
  color: number
  intensity: number
  distance: number
  flickerPhase: number
  flickerAmp: number
}

const POOL_SIZE = 6
const IBL_REBAKE_MIN_INTERVAL_SEC = 1.5
const MAX_CANDIDATES = 96

function setUniformColor(uniforms: LightingUniformMap, key: string, hex: number): void {
  const u = uniforms[key]
  if (u && u.value instanceof T.Color) u.value.setHex(hex)
}

function copyUniformColor(uniforms: LightingUniformMap, key: string, color: T.Color): void {
  const u = uniforms[key]
  if (u && u.value instanceof T.Color) u.value.copy(color)
}

function setUniformNumber(uniforms: LightingUniformMap, key: string, value: number): void {
  const u = uniforms[key]
  if (u && typeof u.value === 'number') u.value = value
}

function copyUniformVec3(uniforms: LightingUniformMap, key: string, vec: T.Vector3): void {
  const u = uniforms[key]
  if (u && u.value instanceof T.Vector3) u.value.copy(vec)
}

/**
 * Single-responsibility photorealistic outdoor lighting pipeline:
 * - Single source of truth for sun direction, shadow frustum, fog, sky, terrain, water, and exposure
 * - Dynamic sky-matched PMREMGenerator IBL re-baked on lighting band transitions
 * - Object-pooled practical PointLights (zero runtime allocations, zero shader recompiles)
 * - Optional half-res HDR UnrealBloomPass + OutputPass composer on Balanced/Ultra presets
 */
export class LightingSystem {
  readonly sun: T.DirectionalLight
  readonly hemi: T.HemisphereLight
  readonly horizonBounce: T.DirectionalLight

  private readonly _scene: T.Scene
  private readonly _camera: T.PerspectiveCamera
  private readonly _renderer: T.WebGLRenderer
  private readonly _skyMesh: T.Mesh
  private readonly _skyUniforms: LightingUniformMap
  private readonly _terrainUniforms: LightingUniformMap
  private readonly _waterUniforms: LightingUniformMap
  private readonly _rig: LightingRigResource
  private _preset: GraphicsPresetResource

  private _sunElev: number
  private _eclipse: number
  private _bakedBand: LightingBandId | null = null
  private _lastBakeSec = -10

  // PMREM sky-bake resources (shared sky ShaderMaterial, never detached from main scene)
  private readonly _pmrem: T.PMREMGenerator
  private readonly _bakeScene = new T.Scene()
  private readonly _skyBakeGeo: T.SphereGeometry
  private readonly _groundBakeGeo: T.SphereGeometry
  private readonly _groundBakeMat: T.MeshBasicMaterial
  private _envRt: T.WebGLRenderTarget | null = null

  // Object-pooled practical PointLights
  private readonly _practicalPool: T.PointLight[] = []
  private readonly _landmarks: LandmarkEmitter[]
  private readonly _candidates: PracticalCandidate[] = []
  private readonly _topSlots: (PracticalCandidate | null)[] = new Array(POOL_SIZE).fill(null)

  // Optional progressive post-processing pipeline
  private _composer: EffectComposer | null = null
  private _bloomPass: UnrealBloomPass | null = null
  private _composerFailed = false
  private _viewportW = 1
  private _viewportH = 1

  // Reusable math scratch (zero per-frame allocations)
  private readonly _sunDir = new T.Vector3()
  private readonly _shadowDir = new T.Vector3()
  private readonly _fogColor = new T.Color()
  private readonly _azNormX: number
  private readonly _azNormZ: number
  private readonly _sampled: SampledLighting = {
    fogColor: 0,
    fogDensity: 0,
    sunColor: 0,
    sunIntensity: 0,
    ambientColor: 0,
    hemiSkyColor: 0,
    hemiGroundColor: 0,
    hemiIntensity: 0,
    bounceColor: 0,
    bounceIntensity: 0,
    exposure: 1,
    envIntensity: 0.75,
    practicalScale: 0.5,
  }

  constructor(opts: LightingSystemOptions) {
    this._scene = opts.scene
    this._camera = opts.camera
    this._renderer = opts.renderer
    this._skyMesh = opts.skyMesh
    this._skyUniforms = opts.skyUniforms
    this._terrainUniforms = opts.terrainUniforms
    this._waterUniforms = opts.waterUniforms
    this._rig = opts.rig
    this._preset = opts.preset
    this._sunElev = opts.initialSunElevation
    this._eclipse = opts.initialEclipse ? 1 : 0

    const azLen = Math.hypot(opts.rig.sunAzimuth[0], opts.rig.sunAzimuth[1]) || 1
    this._azNormX = opts.rig.sunAzimuth[0] / azLen
    this._azNormZ = opts.rig.sunAzimuth[1] / azLen

    // Single primary key sun + cool-sky/warm-ground hemisphere + subtle warm horizon bounce fill
    this.hemi = new T.HemisphereLight(opts.rig.golden.hemiSkyColor, opts.rig.golden.hemiGroundColor, opts.rig.golden.hemiIntensity)
    this.sun = new T.DirectionalLight(opts.rig.golden.sunColor, opts.rig.golden.sunIntensity)
    this.sun.castShadow = true
    this.sun.shadow.radius = 2.4
    this.sun.shadow.mapSize.set(opts.preset.shadowMapSize, opts.preset.shadowMapSize)
    this.sun.shadow.bias = opts.preset.shadowBias
    this.sun.shadow.normalBias = opts.preset.shadowNormalBias
    Object.assign(this.sun.shadow.camera, {
      left: -opts.preset.shadowExtent,
      right: opts.preset.shadowExtent,
      top: opts.preset.shadowExtent,
      bottom: -opts.preset.shadowExtent,
      near: 4,
      far: 210,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    this._scene.add(this.sun.target)

    this.horizonBounce = new T.DirectionalLight(opts.rig.golden.bounceColor, opts.rig.golden.bounceIntensity)
    this._scene.add(this.hemi, this.sun, this.horizonBounce)

    // Pre-allocate object pool of 6 practical PointLights
    for (let i = 0; i < POOL_SIZE; i++) {
      const light = new T.PointLight(0xffbd6b, 0, 24, 2)
      light.castShadow = false
      this._practicalPool.push(light)
      this._scene.add(light)
    }

    // Pre-allocate candidate slots (zero runtime object churn)
    for (let i = 0; i < MAX_CANDIDATES; i++) {
      this._candidates.push({
        x: 0,
        y: 0,
        z: 0,
        distSq: Infinity,
        color: 0xffbd6b,
        intensity: 0,
        distance: 22,
        flickerPhase: 0,
        flickerAmp: 0,
      })
    }

    // World landmark practical light anchors (matching terrain.ts landmark positions)
    this._landmarks = [
      {
        x: 108,
        y: terrainHeight(108, 86, opts.seed) + 5.2,
        z: 86,
        color: 0xffa947,
        intensity: 34,
        distance: 28,
        flickerPhase: 1.7,
        flickerAmp: 0.08,
      },
      {
        x: 104,
        y: terrainHeight(104, -104, opts.seed) + 4.0,
        z: -104,
        color: 0xff6a2c,
        intensity: 38,
        distance: 28,
        flickerPhase: 3.1,
        flickerAmp: 0.14,
      },
      {
        x: 0,
        y: terrainHeight(0, 0, opts.seed) + 6.5,
        z: 0,
        color: 0xaad4f5,
        intensity: 18,
        distance: 26,
        flickerPhase: 0.4,
        flickerAmp: 0.05,
      },
    ]

    // Sky-matched PMREMGenerator bake scene
    this._pmrem = new T.PMREMGenerator(this._renderer)
    this._pmrem.compileEquirectangularShader()
    this._skyBakeGeo = new T.SphereGeometry(50, 24, 16)
    const skyBakeMesh = new T.Mesh(this._skyBakeGeo, this._skyMesh.material)
    this._groundBakeGeo = new T.SphereGeometry(48, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)
    this._groundBakeMat = new T.MeshBasicMaterial({
      color: opts.rig.golden.hemiGroundColor,
      side: T.BackSide,
      fog: false,
      depthWrite: true,
    })
    const groundBakeMesh = new T.Mesh(this._groundBakeGeo, this._groundBakeMat)
    groundBakeMesh.renderOrder = 1
    this._bakeScene.add(skyBakeMesh, groundBakeMesh)

    // Initialize uniforms and bake initial sky-matched IBL once
    this.update(0, opts.initialSunElevation, opts.initialEclipse, 0, 0, 0, [])
  }

  applyPreset(preset: GraphicsPresetResource): void {
    this._preset = preset
    this.sun.shadow.bias = preset.shadowBias
    this.sun.shadow.normalBias = preset.shadowNormalBias
    Object.assign(this.sun.shadow.camera, {
      left: -preset.shadowExtent,
      right: preset.shadowExtent,
      top: preset.shadowExtent,
      bottom: -preset.shadowExtent,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    if (this.sun.shadow.mapSize.x !== preset.shadowMapSize || this.sun.shadow.mapSize.y !== preset.shadowMapSize) {
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
      this.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize)
    }
    if (preset.enablePostProcessing && !this._composer && !this._composerFailed) {
      this._initComposer()
    }
    this.resize(this._viewportW, this._viewportH)
  }

  resize(width: number, height: number): void {
    this._viewportW = Math.max(1, width)
    this._viewportH = Math.max(1, height)
    if (this._composer) {
      const dpr = this._renderer.getPixelRatio()
      this._composer.setPixelRatio(dpr)
      this._composer.setSize(this._viewportW, this._viewportH)
      this._bloomPass?.resolution.set(
        Math.max(1, Math.floor((this._viewportW * dpr) * 0.5)),
        Math.max(1, Math.floor((this._viewportH * dpr) * 0.5)),
      )
    }
  }

  get eclipse(): number {
    return this._eclipse
  }

  get dayFactor(): number {
    return Math.max(0, Math.min(1, (this._sunElev + 0.15) / 0.85))
  }

  update(
    dt: number,
    targetSunElev: number,
    targetEclipse: boolean,
    playerX: number,
    playerY: number,
    playerZ: number,
    structures: readonly WorldStructure[],
    timeSec = 0,
  ): void {
    if (dt > 0) {
      this._sunElev = T.MathUtils.lerp(this._sunElev, targetSunElev, Math.min(1, dt * 1.6))
      this._eclipse = T.MathUtils.lerp(this._eclipse, targetEclipse ? 1 : 0, Math.min(1, dt * 1.5))
    }

    const s = sampleLightingRig(this._rig, this._sunElev, this._eclipse, this._sampled)
    const band = classifyLightingBand(this._sunElev, this._eclipse)

    // Single source of truth for sun direction (aligned across Sky, Terrain, Water, and Shadow map)
    const elevSky = this._eclipse > 0.45 ? 0.38 : Math.max(-0.35, Math.min(0.92, this._sunElev))
    const horizSky = Math.sqrt(Math.max(0.05, 1 - elevSky * elevSky))
    this._sunDir.set(this._azNormX * horizSky, elevSky, this._azNormZ * horizSky).normalize()

    const shadowElev = this._eclipse > 0.45 ? 0.4 : this._sunElev < -0.05 ? 0.46 : Math.max(0.22, Math.min(0.86, this._sunElev))
    const shadowHoriz = Math.sqrt(Math.max(0.05, 1 - shadowElev * shadowElev))
    const flipNight = this._sunElev < -0.05 && this._eclipse <= 0.45 ? -1 : 1
    this._shadowDir
      .set(this._azNormX * shadowHoriz * flipNight, shadowElev, this._azNormZ * shadowHoriz * flipNight)
      .normalize()

    // Sky uniforms
    setUniformNumber(this._skyUniforms, 'uTime', timeSec)
    setUniformNumber(this._skyUniforms, 'uSunElev', this._sunElev)
    setUniformNumber(this._skyUniforms, 'uEclipse', this._eclipse)
    copyUniformVec3(this._skyUniforms, 'uSunDir', this._sunDir)

    // Fog, background, exposure
    this._fogColor.setHex(s.fogColor)
    this._scene.background = this._fogColor
    if (this._scene.fog instanceof T.FogExp2) {
      this._scene.fog.color.copy(this._fogColor)
      this._scene.fog.density = s.fogDensity
    }
    this._renderer.toneMappingExposure = s.exposure
    if ('environmentIntensity' in this._scene) {
      this._scene.environmentIntensity = s.envIntensity
    }

    // Terrain & Water uniforms synced to exact same sun/fog state
    copyUniformColor(this._terrainUniforms, 'uFogColor', this._fogColor)
    setUniformNumber(this._terrainUniforms, 'uFogDensity', s.fogDensity)
    setUniformColor(this._terrainUniforms, 'uSunColor', s.sunColor)
    setUniformColor(this._terrainUniforms, 'uAmbientColor', s.ambientColor)
    copyUniformVec3(this._terrainUniforms, 'uSunDir', this._shadowDir)
    setUniformNumber(this._terrainUniforms, 'uEclipse', this._eclipse)

    copyUniformColor(this._waterUniforms, 'uFogColor', this._fogColor)
    setUniformNumber(this._waterUniforms, 'uFogDensity', s.fogDensity)
    copyUniformVec3(this._waterUniforms, 'uSunDir', this._sunDir)
    setUniformColor(this._waterUniforms, 'uSunColor', s.sunColor)
    setUniformNumber(this._waterUniforms, 'uEclipse', this._eclipse)

    // Key sun, cool-sky/warm-ground hemisphere, subtle opposing horizon bounce fill
    this.sun.color.setHex(s.sunColor)
    this.sun.intensity = s.sunIntensity
    this.hemi.color.setHex(s.hemiSkyColor)
    this.hemi.groundColor.setHex(s.hemiGroundColor)
    this.hemi.intensity = s.hemiIntensity
    this.horizonBounce.color.setHex(s.bounceColor)
    this.horizonBounce.intensity = s.bounceIntensity
    this.horizonBounce.position.set(-this._shadowDir.x * 55, 22, -this._shadowDir.z * 55)

    // Texel-snapped player-tracking directional shadow frustum (zero swimming)
    const texelWorld = (this._preset.shadowExtent * 2) / this._preset.shadowMapSize
    const snapStep = Math.max(0.5, texelWorld * 4)
    const snapX = Math.round(playerX / snapStep) * snapStep
    const snapZ = Math.round(playerZ / snapStep) * snapStep
    this.sun.target.position.set(snapX, playerY, snapZ)
    this.sun.position.set(
      snapX + this._shadowDir.x * 84,
      playerY + this._shadowDir.y * 84,
      snapZ + this._shadowDir.z * 84,
    )
    this.sun.target.updateMatrixWorld()

    // Re-bake sky-matched PMREM environment when lighting band transitions (throttled)
    if (band !== this._bakedBand && timeSec - this._lastBakeSec >= IBL_REBAKE_MIN_INTERVAL_SEC) {
      this._rebakeEnvironment(band, timeSec)
    }

    // Update object-pooled practical PointLights near player
    this._updatePracticalPool(playerX, playerZ, structures, s.practicalScale, timeSec)
  }

  render(): void {
    const useComposer =
      this._preset.enablePostProcessing &&
      !this._composerFailed &&
      this._renderer.getPixelRatio() >= 0.8
    if (useComposer) {
      if (!this._composer) this._initComposer()
      if (this._composer) {
        this._composer.render()
        return
      }
    }
    this._renderer.render(this._scene, this._camera)
  }

  private _initComposer(): void {
    try {
      const dpr = this._renderer.getPixelRatio()
      const rtW = Math.max(1, Math.floor(this._viewportW * dpr))
      const rtH = Math.max(1, Math.floor(this._viewportH * dpr))
      const target = new T.WebGLRenderTarget(rtW, rtH, {
        type: T.HalfFloatType,
        colorSpace: T.LinearSRGBColorSpace,
      })
      const composer = new EffectComposer(this._renderer, target)
      composer.setPixelRatio(dpr)
      composer.setSize(this._viewportW, this._viewportH)
      composer.addPass(new RenderPass(this._scene, this._camera))
      const bloom = new UnrealBloomPass(
        new T.Vector2(Math.max(1, Math.floor(rtW * 0.5)), Math.max(1, Math.floor(rtH * 0.5))),
        0.22,
        0.4,
        0.96,
      )
      composer.addPass(bloom)
      composer.addPass(new OutputPass())
      this._bloomPass = bloom
      this._composer = composer
    } catch {
      this._composerFailed = true
      this._composer = null
      this._bloomPass = null
    }
  }

  private _rebakeEnvironment(band: LightingBandId, timeSec: number): void {
    try {
      this._groundBakeMat.color.setHex(this._sampled.hemiGroundColor)
      const nextRt = this._pmrem.fromScene(this._bakeScene, 0.02, 0.1, 200)
      const prevRt = this._envRt
      this._envRt = nextRt
      this._scene.environment = nextRt.texture
      prevRt?.dispose()
      this._bakedBand = band
      this._lastBakeSec = timeSec
    } catch {
      // Leave existing environment intact if GPU context rejects bake
    }
  }

  private _updatePracticalPool(
    playerX: number,
    playerZ: number,
    structures: readonly WorldStructure[],
    practicalScale: number,
    timeSec: number,
  ): void {
    let count = 0

    for (let i = 0; i < structures.length && count < MAX_CANDIDATES; i++) {
      const st = structures[i]
      if (st.fracturedAt > 0 || st.silent) continue
      const dx = st.x - playerX
      const dz = st.z - playerZ
      const distSq = dx * dx + dz * dz
      if (distSq > 92 * 92) continue

      const c = this._candidates[count]
      if (st.type === 'lantern') {
        c.x = st.x
        c.y = st.y + 3.1
        c.z = st.z
        c.distSq = distSq
        c.color = 0xffbd6b
        c.intensity = 20
        c.distance = 22
        c.flickerPhase = st.x * 0.37 + st.z * 0.21
        c.flickerAmp = 0.07
        count++
      } else if (st.type === 'beacon') {
        c.x = st.x
        c.y = st.y + 5.8
        c.z = st.z
        c.distSq = distSq
        c.color = EMPIRE_COLORS[st.color].hex
        c.intensity = 16
        c.distance = 28
        c.flickerPhase = st.x * 0.19 - st.z * 0.15
        c.flickerAmp = 0.05
        count++
      } else if (st.type === 'flare_trap') {
        c.x = st.x
        c.y = st.y + 1.0
        c.z = st.z
        c.distSq = distSq
        c.color = 0xffce66
        c.intensity = 14
        c.distance = 18
        c.flickerPhase = st.x * 0.63 + st.z * 0.41
        c.flickerAmp = 0.12
        count++
      }
    }

    for (let i = 0; i < this._landmarks.length && count < MAX_CANDIDATES; i++) {
      const lm = this._landmarks[i]
      const dx = lm.x - playerX
      const dz = lm.z - playerZ
      const distSq = dx * dx + dz * dz
      if (distSq > 110 * 110) continue
      const c = this._candidates[count++]
      c.x = lm.x
      c.y = lm.y
      c.z = lm.z
      c.distSq = distSq
      c.color = lm.color
      c.intensity = lm.intensity
      c.distance = lm.distance
      c.flickerPhase = lm.flickerPhase
      c.flickerAmp = lm.flickerAmp
    }

    // Insertion-select closest POOL_SIZE candidates without allocating or sorting whole array
    for (let s = 0; s < POOL_SIZE; s++) this._topSlots[s] = null
    for (let i = 0; i < count; i++) {
      const cand = this._candidates[i]
      let insertAt = -1
      for (let s = 0; s < POOL_SIZE; s++) {
        const cur = this._topSlots[s]
        if (!cur || cand.distSq < cur.distSq) {
          insertAt = s
          break
        }
      }
      if (insertAt === -1) continue
      for (let s = POOL_SIZE - 1; s > insertAt; s--) {
        this._topSlots[s] = this._topSlots[s - 1]
      }
      this._topSlots[insertAt] = cand
    }

    for (let s = 0; s < POOL_SIZE; s++) {
      const light = this._practicalPool[s]
      const pick = this._topSlots[s]
      if (!pick) {
        light.intensity = 0
        continue
      }
      const flicker = 1 + Math.sin(timeSec * 5.2 + pick.flickerPhase) * pick.flickerAmp + Math.sin(timeSec * 11.7 + pick.flickerPhase * 1.7) * (pick.flickerAmp * 0.4)
      light.position.set(pick.x, pick.y, pick.z)
      light.color.setHex(pick.color)
      light.distance = pick.distance
      light.intensity = pick.intensity * practicalScale * flicker
    }
  }

  dispose(): void {
    this._scene.remove(this.sun.target, this.hemi, this.sun, this.horizonBounce)
    for (const light of this._practicalPool) {
      this._scene.remove(light)
    }
    this._practicalPool.length = 0
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    if (this._scene.environment === this._envRt?.texture) {
      this._scene.environment = null
    }
    this._envRt?.dispose()
    this._envRt = null
    this._skyBakeGeo.dispose()
    this._groundBakeGeo.dispose()
    this._groundBakeMat.dispose()
    this._pmrem.dispose()
    if (this._composer) {
      this._bloomPass?.dispose()
      this._composer.dispose()
      this._composer = null
      this._bloomPass = null
    }
  }
}
