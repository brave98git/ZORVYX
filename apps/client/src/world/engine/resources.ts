/**
 * Immutable data-driven Resource definitions modeled after Godot Resources (.tres).
 * Shared across SceneNodes without duplicating runtime objects.
 */

export interface CameraConfigResource {
  readonly fovDefault: number
  readonly fovGlide: number
  readonly fovDash: number
  readonly fovLerpRate: number
  readonly near: number
  readonly far: number
  readonly thirdPersonDistance: number
  readonly thirdPersonGlideDistance: number
  readonly shoulderOffset: number
  readonly heightOffset: number
  readonly minGroundClearance: number
  readonly firstPersonHeight: number
  readonly firstPersonCrouchHeight: number
  readonly lookAheadDistance: number
  readonly lookTargetHeight: number
  readonly lookPitchInfluence: number
  readonly yawSensitivity: number
  readonly pitchSensitivity: number
  readonly pitchMin: number
  readonly pitchMax: number
  readonly springStiffness: number
  readonly lookTargetStiffness: number
  readonly landingBobMaxDip: number
  readonly landingBobStiffness: number
  readonly landingBobDamping: number
  readonly landingImpactScale: number
  readonly landingMinSpeed: number
  readonly introDurationSec: number
  readonly shakeDecayRate: number
  readonly shakeAmplitude: number
}

export const DEFAULT_CAMERA_CONFIG: Readonly<CameraConfigResource> = Object.freeze({
  fovDefault: 72,
  fovGlide: 81,
  fovDash: 88,
  fovLerpRate: 8,
  near: 0.15,
  far: 1900,
  thirdPersonDistance: 7.4,
  thirdPersonGlideDistance: 9.5,
  shoulderOffset: 0.9,
  heightOffset: 2.75,
  minGroundClearance: 1.2,
  firstPersonHeight: 1.68,
  firstPersonCrouchHeight: 1.15,
  lookAheadDistance: 3.5,
  lookTargetHeight: 1.6,
  lookPitchInfluence: 2.2,
  yawSensitivity: 0.0052,
  pitchSensitivity: 0.0038,
  pitchMin: -0.82,
  pitchMax: 0.92,
  springStiffness: 18,
  lookTargetStiffness: 22,
  landingBobMaxDip: 0.42,
  landingBobStiffness: 95,
  landingBobDamping: 14,
  landingImpactScale: 0.022,
  landingMinSpeed: 4.5,
  introDurationSec: 3.4,
  shakeDecayRate: 1.4,
  shakeAmplitude: 0.48,
})

export interface PhysicsConfigResource {
  readonly fixedStepSec: number
  readonly maxFrameDtSec: number
  readonly maxSubSteps: number
  readonly crouchSpeed: number
  readonly walkSpeed: number
  readonly runSpeed: number
  readonly glideSpeed: number
  readonly jumpVelocity: number
  readonly relayBoostVelocity: number
  readonly gravity: number
  readonly glideGravity: number
  readonly maxGlideFallSpeed: number
  readonly dashSpeed: number
  readonly dashDurationSec: number
  readonly dashCooldownSec: number
  readonly worldEdgePadding: number
  readonly waterFloorOffset: number
  readonly relayCooldownMs: number
  readonly relayRadius: number
  readonly relayVerticalTolerance: number
  readonly foundationHalfExtent: number
  readonly foundationTopOffset: number
  readonly towerRadius: number
  readonly towerDeckMinOffset: number
  readonly towerDeckTopOffset: number
  readonly buildHitDistance: number
  readonly moveSendIdleMs: number
  readonly moveSendActiveMs: number
  readonly stasisDurationSec: number
}

export const DEFAULT_PHYSICS_CONFIG: Readonly<PhysicsConfigResource> = Object.freeze({
  fixedStepSec: 1 / 60,
  maxFrameDtSec: 0.05,
  maxSubSteps: 5,
  crouchSpeed: 3.5,
  walkSpeed: 5.2,
  runSpeed: 9.4,
  glideSpeed: 11.4,
  jumpVelocity: 10.6,
  relayBoostVelocity: 20.5,
  gravity: 24.5,
  glideGravity: 3.2,
  maxGlideFallSpeed: -3.4,
  dashSpeed: 26,
  dashDurationSec: 0.22,
  dashCooldownSec: 2.0,
  worldEdgePadding: 14,
  waterFloorOffset: -0.55,
  relayCooldownMs: 900,
  relayRadius: 2.6,
  relayVerticalTolerance: 2.4,
  foundationHalfExtent: 2.1,
  foundationTopOffset: 0.45,
  towerRadius: 2.8,
  towerDeckMinOffset: 6.5,
  towerDeckTopOffset: 7.4,
  buildHitDistance: 14,
  moveSendIdleMs: 850,
  moveSendActiveMs: 220,
  stasisDurationSec: 0.65,
})

export type GraphicsPresetId = 'auto' | 'balanced' | 'ultra'

export interface GraphicsPresetResource {
  readonly id: GraphicsPresetId
  readonly label: string
  readonly description: string
  readonly adaptiveDpr: boolean
  readonly minDpr: number
  readonly maxDprCap: number
  readonly initialDprCap: number
  readonly shadowMapSize: 1024 | 2048 | 4096
  readonly shadowExtent: number
  readonly shadowBias: number
  readonly shadowNormalBias: number
  readonly enablePostProcessing: boolean
}

export const GRAPHICS_PRESET_ORDER: readonly GraphicsPresetId[] = Object.freeze(['auto', 'balanced', 'ultra'])

export const GRAPHICS_PRESETS: Readonly<Record<GraphicsPresetId, GraphicsPresetResource>> = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    label: 'Auto',
    description: 'Adaptive DPR with tight 42m soft shadows.',
    adaptiveDpr: true,
    minDpr: 0.65,
    maxDprCap: 1.35,
    initialDprCap: 1.0,
    shadowMapSize: 2048,
    shadowExtent: 42,
    shadowBias: -0.00035,
    shadowNormalBias: 0.042,
    enablePostProcessing: false,
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced',
    description: 'Steady DPR, 58m shadows, and subtle bloom.',
    adaptiveDpr: false,
    minDpr: 1.0,
    maxDprCap: 1.25,
    initialDprCap: 1.25,
    shadowMapSize: 2048,
    shadowExtent: 58,
    shadowBias: -0.00035,
    shadowNormalBias: 0.042,
    enablePostProcessing: true,
  }),
  ultra: Object.freeze({
    id: 'ultra',
    label: 'Ultra',
    description: 'Full 2x DPR, 74m 4K shadows, and HDR bloom.',
    adaptiveDpr: false,
    minDpr: 1.5,
    maxDprCap: 2.0,
    initialDprCap: 2.0,
    shadowMapSize: 4096,
    shadowExtent: 74,
    shadowBias: -0.00032,
    shadowNormalBias: 0.038,
    enablePostProcessing: true,
  }),
})

export function isGraphicsPresetId(value: string | null | undefined): value is GraphicsPresetId {
  return value === 'auto' || value === 'balanced' || value === 'ultra'
}

export type LightingBandId = 'night' | 'dusk' | 'golden' | 'day' | 'eclipse'

export interface LightingStateParams {
  readonly fogColor: number
  readonly fogDensity: number
  readonly sunColor: number
  readonly sunIntensity: number
  readonly ambientColor: number
  readonly hemiSkyColor: number
  readonly hemiGroundColor: number
  readonly hemiIntensity: number
  readonly bounceColor: number
  readonly bounceIntensity: number
  readonly exposure: number
  readonly envIntensity: number
  readonly practicalScale: number
}

export interface LightingRigResource {
  readonly golden: Readonly<LightingStateParams>
  readonly day: Readonly<LightingStateParams>
  readonly dusk: Readonly<LightingStateParams>
  readonly night: Readonly<LightingStateParams>
  readonly eclipse: Readonly<LightingStateParams>
  readonly sunAzimuth: readonly [number, number]
}

/**
 * Physically grounded Kelvin-inspired outdoor lighting presets:
 * warm key sun against cool Rayleigh sky bounce and earthy ground bounce.
 * No synthetic neon-cyan rim light.
 */
export const DEFAULT_LIGHTING_RIG: Readonly<LightingRigResource> = Object.freeze({
  golden: Object.freeze({
    fogColor: 0x9ab2c6,
    fogDensity: 0.00165,
    sunColor: 0xffd7a3,
    sunIntensity: 3.4,
    ambientColor: 0x6f92b3,
    hemiSkyColor: 0x8cbce8,
    hemiGroundColor: 0x4a4032,
    hemiIntensity: 0.72,
    bounceColor: 0xe6be94,
    bounceIntensity: 0.22,
    exposure: 1.04,
    envIntensity: 0.75,
    practicalScale: 0.55,
  }),
  day: Object.freeze({
    fogColor: 0x97b9d4,
    fogDensity: 0.0015,
    sunColor: 0xfff5e4,
    sunIntensity: 3.2,
    ambientColor: 0x7ba7d2,
    hemiSkyColor: 0x8ac4ff,
    hemiGroundColor: 0x544c3c,
    hemiIntensity: 0.85,
    bounceColor: 0xe4d6c2,
    bounceIntensity: 0.18,
    exposure: 1.0,
    envIntensity: 0.8,
    practicalScale: 0.25,
  }),
  dusk: Object.freeze({
    fogColor: 0x564854,
    fogDensity: 0.00205,
    sunColor: 0xff9c5e,
    sunIntensity: 2.2,
    ambientColor: 0x4d5d85,
    hemiSkyColor: 0x55689e,
    hemiGroundColor: 0x2c2420,
    hemiIntensity: 0.5,
    bounceColor: 0xd98a5f,
    bounceIntensity: 0.2,
    exposure: 1.08,
    envIntensity: 0.65,
    practicalScale: 1.15,
  }),
  night: Object.freeze({
    fogColor: 0x0f1826,
    fogDensity: 0.00215,
    sunColor: 0x9cb8e8,
    sunIntensity: 1.15,
    ambientColor: 0x2a3e60,
    hemiSkyColor: 0x25385c,
    hemiGroundColor: 0x0f1217,
    hemiIntensity: 0.36,
    bounceColor: 0x425676,
    bounceIntensity: 0.14,
    exposure: 1.18,
    envIntensity: 0.55,
    practicalScale: 1.45,
  }),
  eclipse: Object.freeze({
    fogColor: 0x2b1518,
    fogDensity: 0.00285,
    sunColor: 0xff5a38,
    sunIntensity: 1.5,
    ambientColor: 0x3b1f24,
    hemiSkyColor: 0x381d22,
    hemiGroundColor: 0x130e10,
    hemiIntensity: 0.42,
    bounceColor: 0x8f3a2e,
    bounceIntensity: 0.22,
    exposure: 1.04,
    envIntensity: 0.6,
    practicalScale: 1.55,
  }),
  // 3/4 cross-forward azimuth relative to spawn (-74,78) -> Nexus (0,0) for dramatic diagonal shadows.
  sunAzimuth: Object.freeze([0.88, -0.22] as const),
})

export interface SampledLighting {
  fogColor: number
  fogDensity: number
  sunColor: number
  sunIntensity: number
  ambientColor: number
  hemiSkyColor: number
  hemiGroundColor: number
  hemiIntensity: number
  bounceColor: number
  bounceIntensity: number
  exposure: number
  envIntensity: number
  practicalScale: number
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function lerpHexColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff
  const ag = (a >> 8) & 0xff
  const ab = a & 0xff
  const br = (b >> 16) & 0xff
  const bg = (b >> 8) & 0xff
  const bb = b & 0xff
  const r = Math.round(lerpNum(ar, br, t))
  const g = Math.round(lerpNum(ag, bg, t))
  const bl = Math.round(lerpNum(ab, bb, t))
  return (r << 16) | (g << 8) | bl
}

function blendParams(a: LightingStateParams, b: LightingStateParams, t: number, out: SampledLighting): SampledLighting {
  out.fogColor = lerpHexColor(a.fogColor, b.fogColor, t)
  out.fogDensity = lerpNum(a.fogDensity, b.fogDensity, t)
  out.sunColor = lerpHexColor(a.sunColor, b.sunColor, t)
  out.sunIntensity = lerpNum(a.sunIntensity, b.sunIntensity, t)
  out.ambientColor = lerpHexColor(a.ambientColor, b.ambientColor, t)
  out.hemiSkyColor = lerpHexColor(a.hemiSkyColor, b.hemiSkyColor, t)
  out.hemiGroundColor = lerpHexColor(a.hemiGroundColor, b.hemiGroundColor, t)
  out.hemiIntensity = lerpNum(a.hemiIntensity, b.hemiIntensity, t)
  out.bounceColor = lerpHexColor(a.bounceColor, b.bounceColor, t)
  out.bounceIntensity = lerpNum(a.bounceIntensity, b.bounceIntensity, t)
  out.exposure = lerpNum(a.exposure, b.exposure, t)
  out.envIntensity = lerpNum(a.envIntensity, b.envIntensity, t)
  out.practicalScale = lerpNum(a.practicalScale, b.practicalScale, t)
  return out
}

function copyParams(src: LightingStateParams, out: SampledLighting): SampledLighting {
  out.fogColor = src.fogColor
  out.fogDensity = src.fogDensity
  out.sunColor = src.sunColor
  out.sunIntensity = src.sunIntensity
  out.ambientColor = src.ambientColor
  out.hemiSkyColor = src.hemiSkyColor
  out.hemiGroundColor = src.hemiGroundColor
  out.hemiIntensity = src.hemiIntensity
  out.bounceColor = src.bounceColor
  out.bounceIntensity = src.bounceIntensity
  out.exposure = src.exposure
  out.envIntensity = src.envIntensity
  out.practicalScale = src.practicalScale
  return out
}

const _baseScratch: SampledLighting = {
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

export function classifyLightingBand(sunElevation: number, eclipse: number): LightingBandId {
  if (eclipse > 0.45) return 'eclipse'
  if (sunElevation > 0.55) return 'day'
  if (sunElevation >= 0.15) return 'golden'
  if (sunElevation >= -0.12) return 'dusk'
  return 'night'
}

/**
 * Evaluates blended lighting parameters across Night -> Dusk -> Golden Hour -> Day -> Eclipse
 * based on `sunElevation`, with zero per-frame heap allocations when `out` is reused.
 */
export function sampleLightingRig(
  rig: LightingRigResource,
  sunElevation: number,
  eclipse: number,
  out: SampledLighting = { ..._baseScratch },
): SampledLighting {
  const e = Math.max(0, Math.min(1, eclipse))
  let base: SampledLighting
  if (sunElevation <= -0.22) {
    base = copyParams(rig.night, _baseScratch)
  } else if (sunElevation < 0.02) {
    base = blendParams(rig.night, rig.dusk, smooth01((sunElevation + 0.22) / 0.24), _baseScratch)
  } else if (sunElevation < 0.28) {
    base = blendParams(rig.dusk, rig.golden, smooth01((sunElevation - 0.02) / 0.26), _baseScratch)
  } else if (sunElevation <= 0.5) {
    base = copyParams(rig.golden, _baseScratch)
  } else if (sunElevation < 0.72) {
    base = blendParams(rig.golden, rig.day, smooth01((sunElevation - 0.5) / 0.22), _baseScratch)
  } else {
    base = copyParams(rig.day, _baseScratch)
  }

  if (e <= 0.001) {
    return copyParams(base, out)
  }
  return blendParams(base, rig.eclipse, e, out)
}
