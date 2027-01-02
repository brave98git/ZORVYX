import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  biomeAt,
  BIOME_META,
  terrainHeight,
  WATER_LEVEL,
  WORLD_SIZE,
} from '../../../../packages/game/src/open-world'
import type { WorldMaterialPack } from './materials'
import { createBeamMaterial, createTerrainMaterial, createWaterMaterial } from './shaders'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function valueNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const sz = fz * fz * (3 - 2 * fz)
  const c000 = hash3(ix, iy, iz, seed)
  const c100 = hash3(ix + 1, iy, iz, seed)
  const c010 = hash3(ix, iy + 1, iz, seed)
  const c110 = hash3(ix + 1, iy + 1, iz, seed)
  const c001 = hash3(ix, iy, iz + 1, seed)
  const c101 = hash3(ix + 1, iy, iz + 1, seed)
  const c011 = hash3(ix, iy + 1, iz + 1, seed)
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed)
  const x00 = c000 + (c100 - c000) * sx
  const x10 = c010 + (c110 - c010) * sx
  const x01 = c001 + (c101 - c001) * sx
  const x11 = c011 + (c111 - c011) * sx
  const y0 = x00 + (x10 - x00) * sy
  const y1 = x01 + (x11 - x01) * sy
  return y0 + (y1 - y0) * sz
}

function fbm3(x: number, y: number, z: number, seed: number): number {
  return (
    valueNoise3(x, y, z, seed) * 0.55 +
    valueNoise3(x * 2.08, y * 2.08, z * 2.08, seed + 53) * 0.3 +
    valueNoise3(x * 4.21, y * 4.21, z * 4.21, seed + 131) * 0.15
  )
}

function withAo<G extends T.BufferGeometry>(geo: G): G {
  if (geo.attributes.uv && !geo.attributes.uv1) geo.setAttribute('uv1', geo.attributes.uv.clone())
  return geo
}

function normalizeForMerge(geo: T.BufferGeometry): T.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone()
  geo.dispose()
  if (!g.attributes.normal) g.computeVertexNormals()
  if (!g.attributes.uv) {
    const count = g.attributes.position.count
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2), 2))
  }
  if (g.attributes.uv1) g.deleteAttribute('uv1')
  if (g.attributes.color) g.deleteAttribute('color')
  return g
}

function safeMerge(parts: T.BufferGeometry[]): T.BufferGeometry {
  const normalized = parts.map(normalizeForMerge)
  const merged = mergeGeometries(normalized, false)
  normalized.forEach((p) => p.dispose())
  if (!merged) throw new Error('Failed to merge procedural terrain geometry')
  return merged
}

/**
 * Generates a realistic branching conifer skeleton: gently curved tapered bark trunk,
 * 4 flared anchoring buttress roots, and angled primary woody limbs beneath the upper crown.
 */
function buildConiferTrunkGeometry(archetypeSeed: number, height: number, lean: number): T.BufferGeometry {
  const rand = seeded(archetypeSeed)
  const parts: T.BufferGeometry[] = []

  // Main curved tapered trunk
  const segH = 9
  const trunk = new T.CylinderGeometry(0.065, 0.38, height, 8, segH)
  trunk.translate(0, height * 0.5 - 0.18, 0)
  const tp = trunk.attributes.position as T.BufferAttribute
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i)
    const t = Math.max(0, Math.min(1, y / height))
    // Subtle graceful curve + root flare near base
    const flare = Math.exp(-t * 9.5) * 0.32
    const x = tp.getX(i)
    const z = tp.getZ(i)
    const curveX = Math.sin(t * Math.PI * 0.9) * lean
    const curveZ = Math.cos(t * Math.PI * 0.7) * lean * 0.45 * t
    tp.setXYZ(i, x * (1 + flare) + curveX, y, z * (1 + flare) + curveZ)
  }
  trunk.computeVertexNormals()
  parts.push(trunk)

  // 4 flared root buttresses anchoring the tree naturally on sloped ground
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + (rand() - 0.5) * 0.45
    const root = new T.CylinderGeometry(0.09, 0.22, 1.35, 6)
    root.rotateZ(0.88)
    root.rotateY(-a)
    root.translate(Math.cos(a) * 0.42, 0.12, Math.sin(a) * 0.42)
    parts.push(root)
  }

  // Slender dead/lower primary woody branch limbs emerging below & inside the needle canopy
  const limbCount = 12
  for (let i = 0; i < limbCount; i++) {
    const t = 0.22 + (i / limbCount) * 0.56
    const y = t * height
    const a = i * 2.39996 + rand() * 0.35
    const len = (1 - t * 0.65) * 2.35 + 0.45
    const limb = new T.CylinderGeometry(0.025, 0.068, len, 5)
    limb.translate(0, len * 0.5, 0)
    limb.rotateZ(-1.32 - (rand() - 0.5) * 0.2) // droop outward/downward slightly
    limb.rotateY(-a)
    const curveX = Math.sin(t * Math.PI * 0.9) * lean
    const curveZ = Math.cos(t * Math.PI * 0.7) * lean * 0.45 * t
    limb.translate(curveX, y, curveZ)
    parts.push(limb)
  }

  return withAo(safeMerge(parts))
}

/**
 * Generates arched, V-folded drooping needle-bough cards arranged in irregular alpine conifer whorls
 * (zero cones! full organic silhouette from eye-level, horizon, and overhead views!).
 * UV.y = 0 stays anchored at the trunk, UV.y = 1 is the drooping sunlit needle tip.
 */
function buildConiferCanopyGeometry(archetypeSeed: number, height: number, maxRad: number, lean: number): T.BufferGeometry {
  const rand = seeded(archetypeSeed + 77)
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const addCurvedCard = (
    origin: T.Vector3,
    yaw: number,
    pitch: number,
    roll: number,
    length: number,
    width: number,
    droop: number,
    vFold: number,
  ) => {
    const q = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'))
    const baseIdx = positions.length / 3
    // 2 length segments x 2 width segments = 9 verts, 8 tris (droops smoothly + V-fold volume!)
    const cols = 3
    const rows = 3
    const tmpV = new T.Vector3()
    const tmpN = new T.Vector3()
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1) // 0 at trunk -> 1 at outer tip
      const localZ = v * length
      const archY = -droop * v * v + Math.sin(v * Math.PI) * 0.14 * length
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1)
        const s = (u - 0.5) * 2 // -1..1
        const localX = s * width * 0.5 * (0.42 + 0.58 * (1 - v * 0.25))
        const foldY = Math.abs(s) * vFold * (1 - v * 0.35)
        tmpV.set(localX, archY - foldY, localZ).applyQuaternion(q).add(origin)
        positions.push(tmpV.x, tmpV.y, tmpV.z)
        // Soft upward-biased normal so light wraps organically across bough clusters
        tmpN.set(s * 0.25, 0.92, v * 0.28).normalize().applyQuaternion(q)
        normals.push(tmpN.x, tmpN.y, tmpN.z)
        uvs.push(u, v)
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = baseIdx + r * cols + c
        const b = a + 1
        const d = a + cols
        const e = d + 1
        indices.push(a, d, b, b, d, e)
      }
    }
  }

  // 10 irregular tapering whorls rising smoothly to a crisp natural alpine spire
  const whorls = 10
  for (let w = 0; w < whorls; w++) {
    const wt = w / (whorls - 1) // 0 bottom -> 1 near crown
    const y = height * (0.21 + wt * 0.72)
    const curveX = Math.sin(((0.21 + wt * 0.72) * Math.PI) * 0.9) * lean
    const curveZ = Math.cos(((0.21 + wt * 0.72) * Math.PI) * 0.7) * lean * 0.45 * (0.21 + wt * 0.72)
    const cardsInWhorl = Math.max(3, Math.round(6.6 - wt * 3.4))
    const radScale = Math.pow(1 - wt * 0.88, 0.88)
    const cardLen = maxRad * radScale * (0.85 + rand() * 0.24)
    const cardWidth = cardLen * (0.78 + rand() * 0.2)
    const whorlYawOffset = w * 1.18 + rand() * 0.4

    for (let i = 0; i < cardsInWhorl; i++) {
      const yaw = whorlYawOffset + (i / cardsInWhorl) * Math.PI * 2 + (rand() - 0.5) * 0.35
      const pitch = 0.24 - wt * 0.74 + (rand() - 0.5) * 0.14 // lower boughs droop, upper boughs taper up naturally!
      const roll = (rand() - 0.5) * 0.22
      const droop = (0.48 - wt * 0.36) * cardLen * 0.52
      const orig = new T.Vector3(curveX, y + (rand() - 0.5) * 0.38, curveZ)
      addCurvedCard(orig, yaw, pitch, roll, cardLen, cardWidth, droop, 0.22 * cardWidth * 0.55)
    }
  }

  // Slender tapered alpine leader tip (3 narrow diagonal shoots instead of a blocky vertical slab)
  const topCurveX = Math.sin(0.95 * Math.PI * 0.9) * lean
  const topCurveZ = Math.cos(0.95 * Math.PI * 0.7) * lean * 0.45 * 0.95
  for (let i = 0; i < 3; i++) {
    addCurvedCard(
      new T.Vector3(topCurveX, height * 0.92, topCurveZ),
      (i * Math.PI * 2) / 3 + rand() * 0.25,
      -0.96,
      0,
      height * 0.085,
      0.42,
      0.03,
      0.08,
    )
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

/**
 * Generates a sculpted multi-faceted boulder outcrop perturbed by 3D deterministic FBM noise,
 * flattened on the underside so it sits firmly rooted in slopes.
 */
function buildBoulderGeometry(seed: number, flatten = 0.65, angularity = 0.42): T.BufferGeometry {
  const geo = new T.IcosahedronGeometry(1.0, 2)
  const p = geo.attributes.position as T.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i)
    const vy = p.getY(i)
    const vz = p.getZ(i)
    const n = fbm3(vx * 1.45 + 3.1, vy * 1.45 - 1.7, vz * 1.45 + 5.3, seed)
    // Sharp stepped strata ridges for natural fractured granite/basalt planes
    const terrace = Math.sin(vy * 5.2 + n * 3.0) * 0.055
    const disp = 0.74 + n * angularity + terrace
    let nx = vx * disp
    let ny = vy * disp * flatten
    let nz = vz * disp
    // Flatten underside slightly so boulders look heavy and embedded
    if (ny < -0.22 * flatten) ny = -0.22 * flatten + (ny + 0.22 * flatten) * 0.25
    p.setXYZ(i, nx, ny, nz)
  }
  geo.computeVertexNormals()
  return withAo(geo)
}

/**
 * Generates a crossed 3-plane curved tuft geometry for grass, ferns, or reeds.
 * Bottom vertices sit at y = 0 with uv.y = 0 (strictly anchored during GPU wind sway!).
 */
function buildTuftGeometry(width: number, height: number, planes = 3, archOut = 0.14): T.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI + (i * 0.13)
    const dx = Math.cos(a) * width * 0.5
    const dz = Math.sin(a) * width * 0.5
    const nx = -Math.sin(a)
    const nz = Math.cos(a)
    const base = positions.length / 3
    // 2 rows (bottom, mid, top) for gentle natural arch
    for (const [v, hMul, flare] of [[0, 0, 1.0], [0.5, 0.52, 1.0 + archOut * 0.5], [1, 1, 1.0 + archOut]] as const) {
      positions.push(-dx * flare, height * hMul, -dz * flare)
      normals.push(nx * 0.22, 0.96, nz * 0.22)
      uvs.push(0, v)
      positions.push(dx * flare, height * hMul, dz * flare)
      normals.push(nx * 0.22, 0.96, nz * 0.22)
      uvs.push(1, v)
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    indices.push(base + 2, base + 3, base + 4, base + 3, base + 5, base + 4)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

/**
 * Generates a weathered stepping-stone flagstone with beveled irregular edges.
 */
function buildFlagstoneGeometry(seed: number): T.BufferGeometry {
  const geo = new T.CylinderGeometry(1.0, 1.12, 0.28, 7, 1)
  const p = geo.attributes.position as T.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const n = 0.8 + valueNoise3(x * 1.4, y, z * 1.4, seed) * 0.36
    p.setXYZ(i, x * n, y + (valueNoise3(x * 2, 1, z * 2, seed + 17) - 0.5) * 0.05, z * n * 0.86)
  }
  geo.computeVertexNormals()
  return withAo(geo)
}

/**
 * Generates a jagged volcanic basalt chimney vent for Obsidian Caldera fumaroles.
 */
function buildBasaltVentGeometry(seed: number): T.BufferGeometry {
  const geo = new T.CylinderGeometry(0.62, 1.55, 2.2, 9, 4, false)
  geo.translate(0, 0.9, 0)
  const p = geo.attributes.position as T.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const n = fbm3(x * 1.2 + 1.3, y * 0.9, z * 1.2 - 2.1, seed)
    const scale = 0.82 + n * 0.44
    p.setXYZ(i, x * scale, y + (y > 1.7 ? (n - 0.5) * 0.55 : 0), z * scale)
  }
  geo.computeVertexNormals()
  return withAo(geo)
}

/**
 * Generates a soft fallen log with subtle curvature and two short stub branches.
 */
function buildFallenLogGeometry(seed: number): T.BufferGeometry {
  const parts: T.BufferGeometry[] = []
  const body = new T.CylinderGeometry(0.28, 0.42, 4.6, 8, 5)
  body.rotateZ(Math.PI / 2)
  const bp = body.attributes.position as T.BufferAttribute
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i)
    const y = bp.getY(i)
    const z = bp.getZ(i)
    const bend = Math.sin((x / 2.3) * Math.PI * 0.5) * 0.16
    const gn = (valueNoise3(x * 1.3, y * 2, z * 2, seed) - 0.5) * 0.08
    bp.setXYZ(i, x, y + gn, z + bend + gn)
  }
  body.computeVertexNormals()
  parts.push(body)

  const stub = new T.CylinderGeometry(0.06, 0.13, 0.85, 6)
  stub.rotateZ(-0.7)
  stub.rotateX(0.45)
  stub.translate(0.9, 0.42, 0.25)
  parts.push(stub)

  return withAo(safeMerge(parts))
}

function buildMistTexture(): T.CanvasTexture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const rand = seeded(9931)
  ctx.clearRect(0, 0, size, size)
  for (let i = 0; i < 18; i++) {
    const x = size * 0.5 + (rand() - 0.5) * size * 0.42
    const y = size * 0.5 + (rand() - 0.5) * size * 0.42
    const r = size * (0.18 + rand() * 0.22)
    const g = ctx.createRadialGradient(x, y, 2, x, y, r)
    g.addColorStop(0, 'rgba(218,240,248,0.18)')
    g.addColorStop(0.55, 'rgba(195,228,240,0.08)')
    g.addColorStop(1, 'rgba(195,228,240,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function buildSoftSporeTexture(): T.CanvasTexture {
  const size = 64
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0.5, 32, 32, 26)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.2, 'rgba(220,255,244,0.72)')
  g.addColorStop(0.55, 'rgba(180,240,228,0.12)')
  g.addColorStop(1, 'rgba(180,240,228,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

/**
 * Bakes Echoing Basin bathymetry depth (WATER_LEVEL - terrainHeight) into a compact 128x128 RGBA DataTexture
 * so the water shader hugs every real island shoreline, causeway edge, and shallow beach with crisp foam & depth absorption!
 */
function buildBasinDepthTexture(seed: number): T.DataTexture {
  const size = 128
  const minX = -92
  const minZ = -92
  const span = 184
  const data = new Uint8Array(size * size * 4)
  for (let iz = 0; iz < size; iz++) {
    const wz = minZ + (iz / (size - 1)) * span
    for (let ix = 0; ix < size; ix++) {
      const wx = minX + (ix / (size - 1)) * span
      const h = terrainHeight(wx, wz, seed)
      const depth = Math.max(0, Math.min(2.2, WATER_LEVEL - h))
      const idx = (iz * size + ix) * 4
      data[idx] = Math.round((depth / 2.2) * 255)
      data[idx + 1] = depth < 0.32 ? 255 : 0
      data[idx + 2] = 0
      data[idx + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

export interface WorldEnvironment {
  terrainUniforms: ReturnType<typeof createTerrainMaterial>['uniforms']
  waterUniforms: ReturnType<typeof createWaterMaterial>['uniforms']
  update: (time: number, eclipse: number, day: number, cameraPos: T.Vector3) => void
  dispose: () => void
}

export function buildWorldEnvironment(scene: T.Scene, seed: number, mats: WorldMaterialPack): WorldEnvironment {
  const rand = seeded(seed ^ 0x5f3759df)
  const root = new T.Group()
  scene.add(root)

  // ── 1. High-resolution inner terrain mesh with real baked Laplacian Curvature AO ──
  const segs = 180
  const stride = segs + 1
  const geo = new T.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as T.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const heights = new Float32Array(pos.count)
  const aoAttr = new Float32Array(pos.count)
  const tmpColor = new T.Color()
  const altColor = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const y = terrainHeight(x, z, seed)
    heights[i] = y
    pos.setY(i, y)
    const biome = biomeAt(x, z, seed)
    const meta = BIOME_META[biome]
    tmpColor.setHex(meta.ground)
    altColor.setHex(meta.altGround)
    const blend = Math.min(1, Math.max(0, (y - 2) / 14 + Math.sin(x * 0.055) * Math.cos(z * 0.055) * 0.25))
    tmpColor.lerp(altColor, blend)
    colors[i * 3] = tmpColor.r
    colors[i * 3 + 1] = tmpColor.g
    colors[i * 3 + 2] = tmpColor.b
  }
  for (let iz = 0; iz < stride; iz++) {
    for (let ix = 0; ix < stride; ix++) {
      const i = iz * stride + ix
      const hC = heights[i]
      const hL = heights[iz * stride + Math.max(0, ix - 1)]
      const hR = heights[iz * stride + Math.min(segs, ix + 1)]
      const hU = heights[Math.max(0, iz - 1) * stride + ix]
      const hD = heights[Math.min(segs, iz + 1) * stride + ix]
      const lap = (hL + hR + hU + hD) * 0.25 - hC // positive in concave valleys/crevices
      aoAttr[i] = Math.max(0.56, Math.min(1.08, 1.0 - lap * 0.55))
    }
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.setAttribute('aAO', new T.BufferAttribute(aoAttr, 1))
  geo.computeVertexNormals()

  const terrain = createTerrainMaterial()
  terrain.uniforms.uWaterLevel.value = WATER_LEVEL
  terrain.uniforms.uUseCurvatureAO.value = 1
  const terrainMesh = new T.Mesh(geo, terrain.material)
  terrainMesh.receiveShadow = true
  root.add(terrainMesh)

  // ── 2. Layered Distant Horizon Mountain Silhouette Rings + Drifting Valley Mist ──
  const buildMountainRing = (rTop: number, rBot: number, seg: number, peakBase: number, peakAmp: number, phase: number, botCol: number, topCol: number) => {
    const mGeo = new T.CylinderGeometry(rTop, rBot, 110, seg, 1, true)
    const vp = mGeo.attributes.position as T.BufferAttribute
    const vc = new Float32Array(vp.count * 3)
    const cBot = new T.Color(botCol)
    const cTop = new T.Color(topCol)
    const cMix = new T.Color()
    for (let i = 0; i < vp.count; i++) {
      const isTop = vp.getY(i) > 0
      const a = Math.atan2(vp.getZ(i), vp.getX(i))
      if (isTop) {
        const ridge = Math.sin(a * 6 + phase) * 0.45 + Math.cos(a * 13 + phase * 1.7) * 0.3 + Math.sin(a * 25 - phase) * 0.18 + Math.cos(a * 37) * 0.12
        vp.setY(i, peakBase + ridge * peakAmp)
        cMix.copy(cTop)
      } else {
        vp.setY(i, -26)
        cMix.copy(cBot)
      }
      vc[i * 3] = cMix.r
      vc[i * 3 + 1] = cMix.g
      vc[i * 3 + 2] = cMix.b
    }
    mGeo.setAttribute('color', new T.BufferAttribute(vc, 3))
    mGeo.computeVertexNormals()
    return mGeo
  }

  const vistaNearMat = new T.MeshBasicMaterial({ vertexColors: true, color: 0x8eaabb, fog: true, side: T.DoubleSide })
  const vistaNear = new T.Mesh(buildMountainRing(335, 430, 72, 26, 30, seed * 0.17, 0x162634, 0x3b5868), vistaNearMat)
  const vistaFarMat = new T.MeshBasicMaterial({ vertexColors: true, color: 0x7b98ad, fog: true, side: T.DoubleSide })
  const vistaFar = new T.Mesh(buildMountainRing(505, 760, 84, 52, 48, seed * 0.31 + 1.4, 0x1b2d40, 0x5c7c92), vistaFarMat)
  root.add(vistaNear, vistaFar)

  // Ultra-soft sunlit valley haze planes that blend seamlessly into Rayleigh/Mie horizon scatter
  const mistTex = buildMistTexture()
  const mistGroup1 = new T.Group()
  const mistGroup2 = new T.Group()
  const mistPlaneGeo = new T.PlaneGeometry(1, 1)
  mistPlaneGeo.rotateX(-Math.PI / 2)
  const mistMat1 = new T.MeshBasicMaterial({
    map: mistTex,
    color: 0xd8cdb8,
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const mistMat2 = new T.MeshBasicMaterial({
    map: mistTex,
    color: 0xc2d2e0,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const mistMatrices1: T.Matrix4[] = []
  const mistMatrices2: T.Matrix4[] = []
  const tmp = new T.Object3D()
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand() * 0.28
    const dist = 58 + rand() * 140
    const mx = Math.cos(a) * dist
    const mz = Math.sin(a) * dist
    const my = Math.max(WATER_LEVEL + 1.0, terrainHeight(mx, mz, seed) + 1.8) + rand() * 2.5
    tmp.position.set(mx, my, mz)
    tmp.rotation.set(0, rand() * Math.PI * 2, 0)
    const ms = 58 + rand() * 64
    tmp.scale.set(ms, 1, ms * (0.72 + rand() * 0.4))
    tmp.updateMatrix()
    ;(i % 2 === 0 ? mistMatrices1 : mistMatrices2).push(tmp.matrix.clone())
  }
  const addMistInstanced = (parent: T.Group, mat: T.Material, matrices: T.Matrix4[]) => {
    if (!matrices.length) return
    const im = new T.InstancedMesh(mistPlaneGeo, mat, matrices.length)
    matrices.forEach((m, i) => im.setMatrixAt(i, m))
    im.instanceMatrix.needsUpdate = true
    im.renderOrder = 2
    parent.add(im)
  }
  addMistInstanced(mistGroup1, mistMat1, mistMatrices1)
  addMistInstanced(mistGroup2, mistMat2, mistMatrices2)
  root.add(mistGroup1, mistGroup2)

  // ── 3. Reflective Echoing Basin Water with Real Baked Shoreline Bathymetry ──
  const depthTex = buildBasinDepthTexture(seed)
  const water = createWaterMaterial()
  water.uniforms.uWaterLevel.value = WATER_LEVEL
  water.uniforms.uDepthMap.value = depthTex
  water.uniforms.uHasDepthMap.value = 1
  water.uniforms.uDepthBounds.value.set(-92, -92, 184, 184)
  const waterGeo = new T.CircleGeometry(86, 72)
  waterGeo.rotateX(-Math.PI / 2)
  const waterMesh = new T.Mesh(waterGeo, water.material)
  waterMesh.position.y = WATER_LEVEL
  root.add(waterMesh)

  // ── 4. Glow accent materials (restrained atmospheric accents) ──
  const cyanGlow = new T.MeshBasicMaterial({ color: 0x38b4d8 })
  const mintGlow = new T.MeshBasicMaterial({ color: 0x4cc492 })
  const amberGlow = new T.MeshBasicMaterial({ color: 0xffb35c })
  const violetGlow = new T.MeshBasicMaterial({ color: 0x9470cc })
  const magmaGlow = new T.MeshBasicMaterial({ color: 0xff461a })
  const crystalMat = new T.MeshStandardMaterial({
    color: 0x4aa8c8,
    emissive: 0x165e78,
    emissiveIntensity: 0.36,
    roughness: 0.18,
    metalness: 0.25,
  })
  const decalPlane = new T.PlaneGeometry(1, 1)

  const spinners: Array<{ obj: T.Object3D; ry?: number; rx?: number; floatBase?: number; amp?: number; spd?: number }> = []
  const cast = (m: T.Mesh) => {
    m.castShadow = true
    m.receiveShadow = true
    return m
  }

  // ── 5. Five Iconic Beveled & Modular Biome Landmarks ──
  // (a) Central Aether Nexus Spire (0, 0)
  const nexus = new T.Group()
  nexus.position.set(0, terrainHeight(0, 0, seed), 0)
  const dais1 = cast(new T.Mesh(withAo(new T.CylinderGeometry(11.4, 14.5, 1.4, 12)), mats.stone))
  dais1.position.y = 0.5
  const dais2 = cast(new T.Mesh(withAo(new T.CylinderGeometry(8.2, 9.8, 1.0, 12)), mats.hull))
  dais2.position.y = 1.45
  const daisRim = new T.Mesh(new T.TorusGeometry(11.6, 0.24, 8, 36), cyanGlow)
  daisRim.rotation.x = Math.PI / 2
  daisRim.position.y = 1.25
  nexus.add(dais1, dais2, daisRim)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    const fin = cast(new T.Mesh(withAo(new RoundedBoxGeometry(1.1, 14, 3.2, 2, 0.14)), mats.trim))
    fin.position.set(Math.cos(a) * 6.8, 6.2, Math.sin(a) * 6.8)
    fin.rotation.y = -a + Math.PI / 2
    fin.rotation.x = 0.22
    const strip = new T.Mesh(new T.BoxGeometry(0.22, 11.2, 0.35), cyanGlow)
    strip.position.set(0, 0, -1.6)
    fin.add(strip)
    nexus.add(fin)
  }
  const spire = cast(new T.Mesh(withAo(new T.OctahedronGeometry(4.0, 0)), mats.obsidian))
  spire.scale.set(0.65, 5.4, 0.65)
  spire.position.y = 16.5
  nexus.add(spire)
  const coreCrystal = new T.Mesh(new T.OctahedronGeometry(2.4, 0), cyanGlow)
  coreCrystal.position.y = 13.5
  nexus.add(coreCrystal)
  spinners.push({ obj: coreCrystal, ry: 0.9, floatBase: 13.5, amp: 0.9, spd: 1.5 })
  for (let i = 0; i < 3; i++) {
    const ring = new T.Mesh(new T.TorusGeometry(7.6 + i * 2.9, 0.25, 8, 48), i === 1 ? violetGlow : cyanGlow)
    ring.position.y = 13 + i * 3.3
    ring.rotation.set(0.45 * (i + 1), 0.3 * i, 0)
    nexus.add(ring)
    spinners.push({ obj: ring, ry: 0.45 * (i % 2 ? -1 : 1), rx: 0.28 * (i === 1 ? 1 : -0.6) })
  }
  const nexusBeamMat = createBeamMaterial(0x38e8ff)
  nexusBeamMat.uniforms.uStrength.value = 0.4
  const nexusBeam = new T.Mesh(new T.CylinderGeometry(0.95, 2.2, 165, 16, 1, true), nexusBeamMat)
  nexusBeam.position.y = 82
  nexus.add(nexusBeam)
  root.add(nexus)

  // (b) Overgrown Grand Oakwood Manor Ruin (SW -108, 96)
  const ruin = new T.Group()
  ruin.position.set(-108, terrainHeight(-108, 96, seed), 96)
  ruin.rotation.y = Math.PI * 0.25
  const ruinMoss = new T.Mesh(decalPlane, mats.mossDecalMat)
  ruinMoss.rotation.x = -Math.PI / 2
  ruinMoss.position.y = 0.08
  ruinMoss.scale.set(28, 24, 1)
  ruin.add(ruinMoss)
  for (const sx of [-7.2, -2.6, 2.6, 7.2]) {
    const h = Math.abs(sx) > 5 ? 10.2 : 7.8
    const col = cast(new T.Mesh(withAo(new RoundedBoxGeometry(1.25, h, 1.25, 2, 0.14)), mats.stone))
    col.position.set(sx, h / 2, -2)
    const cap = cast(new T.Mesh(withAo(new RoundedBoxGeometry(1.65, 0.45, 1.65, 2, 0.09)), mats.stone))
    cap.position.set(sx, h, -2)
    const plinth = cast(new T.Mesh(withAo(new RoundedBoxGeometry(1.72, 0.65, 1.72, 2, 0.08)), mats.stone))
    plinth.position.set(sx, 0.32, -2)
    ruin.add(col, cap, plinth)
  }
  const lintel = cast(new T.Mesh(withAo(new RoundedBoxGeometry(16.4, 1.45, 1.65, 2, 0.14)), mats.stone))
  lintel.position.set(0, 8.2, -2)
  const gableL = cast(new T.Mesh(withAo(new RoundedBoxGeometry(8.6, 1.0, 1.35, 2, 0.12)), mats.obsidian))
  gableL.position.set(-3.4, 10.6, -2)
  gableL.rotation.z = 0.48
  const gableR = gableL.clone()
  gableR.position.x = 3.4
  gableR.rotation.z = -0.48
  ruin.add(lintel, gableL, gableR)
  for (const [rx, rz, rs] of [[-5, 3, 1.1], [4.5, 2.2, 0.85], [7.8, 3.6, 1.3], [-8.5, 1.4, 0.9]]) {
    const rub = cast(new T.Mesh(withAo(new RoundedBoxGeometry(rs * 1.4, rs * 0.8, rs, 2, 0.12)), mats.stone))
    rub.position.set(rx, rs * 0.32, rz)
    rub.rotation.set(0.18 * rs, rx, 0.24)
    ruin.add(rub)
  }
  const portal = new T.Mesh(new T.TorusGeometry(2.85, 0.24, 10, 32), mintGlow)
  portal.position.set(0, 3.6, -2)
  ruin.add(portal)
  spinners.push({ obj: portal, ry: 0.35 })
  const ruinGlow = new T.Mesh(
    new T.CircleGeometry(2.55, 24),
    new T.MeshBasicMaterial({ color: 0x1ee8b6, transparent: true, opacity: 0.3, side: T.DoubleSide }),
  )
  ruinGlow.position.set(0, 3.6, -2)
  ruin.add(ruinGlow)
  root.add(ruin)

  // (c) Sunken Foundry Reactor Trench (SE 108, 86)
  const foundry = new T.Group()
  foundry.position.set(108, terrainHeight(108, 86, seed), 86)
  const pad = cast(new T.Mesh(withAo(new RoundedBoxGeometry(22, 0.45, 22, 2, 0.12)), mats.hazard))
  pad.position.y = 0.2
  foundry.add(pad)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4
    const arch = cast(new T.Mesh(withAo(new T.TorusGeometry(11.2, 1.15, 8, 22, Math.PI)), mats.rust))
    arch.position.set(Math.cos(a) * 14, 1, Math.sin(a) * 14)
    arch.rotation.y = a
    foundry.add(arch)
  }
  const turbCore = cast(new T.Mesh(withAo(new T.CylinderGeometry(3.4, 4.3, 14.5, 12)), mats.rust))
  turbCore.position.y = 7.0
  const turbCap = cast(new T.Mesh(withAo(new T.CylinderGeometry(4.2, 3.6, 1.4, 12)), mats.trim))
  turbCap.position.y = 14.2
  const turbGlow = new T.Mesh(new T.CylinderGeometry(3.75, 3.75, 0.9, 16), amberGlow)
  turbGlow.position.y = 9.5
  foundry.add(turbCore, turbCap, turbGlow)
  spinners.push({ obj: turbGlow, ry: 0.7 })
  root.add(foundry)

  // (d) Shattered Monoliths (NW -96, -98)
  const monoGroup = new T.Group()
  monoGroup.position.set(-96, terrainHeight(-96, -98, seed), -98)
  const ringBase = new T.Mesh(new T.TorusGeometry(18, 0.45, 8, 48), violetGlow)
  ringBase.rotation.x = Math.PI / 2
  ringBase.position.y = 0.6
  monoGroup.add(ringBase)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const rad = 16 + (i % 2) * 8
    const pillar = cast(new T.Mesh(withAo(new T.OctahedronGeometry(2.6, 0)), mats.obsidian))
    pillar.scale.set(1.1, 4.5 + (i % 3) * 1.8, 0.85)
    const fy = 13 + (i % 3) * 6.5
    pillar.position.set(Math.cos(a) * rad, fy, Math.sin(a) * rad)
    pillar.rotation.set(0.18, a, 0.12)
    const rune = new T.Mesh(new T.BoxGeometry(0.62, 6.2, 0.62), violetGlow)
    pillar.add(rune)
    monoGroup.add(pillar)
    spinners.push({ obj: pillar, ry: 0.22 * (i % 2 ? 1 : -1), floatBase: fy, amp: 1.4, spd: 0.9 + i * 0.15 })
  }
  root.add(monoGroup)

  // (e) Krothar's Caldera Crown Gate (NE 104, -104)
  const caldera = new T.Group()
  caldera.position.set(104, terrainHeight(104, -104, seed), -104)
  const magmaPool = new T.Mesh(new T.CircleGeometry(22.5, 32), magmaGlow)
  magmaPool.rotation.x = -Math.PI / 2
  magmaPool.position.y = 0.55
  caldera.add(magmaPool)
  const calScorch = new T.Mesh(decalPlane, mats.scorchDecalMat)
  calScorch.rotation.x = -Math.PI / 2
  calScorch.position.y = 0.45
  calScorch.scale.set(58, 58, 1)
  caldera.add(calScorch)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const horn = cast(new T.Mesh(withAo(new T.ConeGeometry(3.3, 23 + (i % 2) * 8, 6)), mats.obsidian))
    horn.position.set(Math.cos(a) * 26, 9, Math.sin(a) * 26)
    horn.rotation.z = Math.cos(a) * -0.28
    horn.rotation.x = Math.sin(a) * 0.28
    const vein = new T.Mesh(new T.ConeGeometry(0.68, 16.5, 4), magmaGlow)
    horn.add(vein)
    caldera.add(horn)
  }
  const calBeamMat = createBeamMaterial(0xff3e2e)
  calBeamMat.uniforms.uStrength.value = 0.34
  const calBeam = new T.Mesh(new T.CylinderGeometry(2.5, 9, 130, 14, 1, true), calBeamMat)
  calBeam.position.y = 65
  caldera.add(calBeam)
  root.add(caldera)

  // ── 6. Realistic Instanced Ecosystem (Branching Conifers, Sculpted Boulders, Meadows, Reeds, Logs, Vents) ──
  const coniferTallTrunkGeo = buildConiferTrunkGeometry(1301, 13.0, 0.32)
  const coniferTallCanopyGeo = buildConiferCanopyGeometry(1301, 13.0, 3.65, 0.32)
  const coniferWideTrunkGeo = buildConiferTrunkGeometry(2719, 10.2, -0.24)
  const coniferWideCanopyGeo = buildConiferCanopyGeometry(2719, 10.2, 4.1, -0.24)

  const boulderCliffGeo = buildBoulderGeometry(4003, 0.68, 0.44)
  const boulderObsidianGeo = buildBoulderGeometry(5011, 0.82, 0.56)
  const grassTuftGeo = buildTuftGeometry(1.45, 0.95, 3, 0.16)
  const fernTuftGeo = buildTuftGeometry(1.9, 1.05, 3, 0.26)
  const reedTuftGeo = buildTuftGeometry(0.95, 2.25, 2, 0.12)
  const flagstoneGeo = buildFlagstoneGeometry(6101)
  const basaltVentGeo = buildBasaltVentGeometry(7207)
  const fallenLogGeo = buildFallenLogGeometry(8311)

  const tallTreeMats: T.Matrix4[] = []
  const tallTreeCols: T.Color[] = []
  const wideTreeMats: T.Matrix4[] = []
  const wideTreeCols: T.Color[] = []
  const canopyGlowMats: T.Matrix4[] = []
  const cliffRockMats: T.Matrix4[] = []
  const obsidianRockMats: T.Matrix4[] = []
  const crystalMats: T.Matrix4[] = []
  const crateMats: T.Matrix4[] = []
  const grassMats: T.Matrix4[] = []
  const grassCols: T.Color[] = []
  const fernMats: T.Matrix4[] = []
  const fernCols: T.Color[] = []
  const reedMats: T.Matrix4[] = []
  const logMats: T.Matrix4[] = []
  const stoneMats: T.Matrix4[] = []
  const ventMats: T.Matrix4[] = []
  const ventGlowMats: T.Matrix4[] = []
  const aoMats: T.Matrix4[] = []
  const mossMats: T.Matrix4[] = []

  const clearLandmark = (x: number, z: number) => {
    const r = Math.hypot(x, z)
    if (r < 26) return true
    if (r < 84 && (Math.abs(x) < 6.4 || Math.abs(z) < 6.4)) return true // preserve causeways
    if (Math.hypot(x + 74, z - 78) < 18.5) return true // spawn pad
    if (Math.hypot(x + 84, z - 84) < 19) return true // starter outpost
    if (Math.hypot(x + 64, z - 68) < 19) return true // clear default outpost stamp clearing
    if (Math.hypot(x + 108, z - 96) < 20) return true // Oakwood ruin
    if (Math.hypot(x - 108, z - 86) < 24) return true // Foundry
    if (Math.hypot(x + 96, z + 98) < 26) return true // Monoliths
    if (Math.hypot(x - 104, z + 104) < 34) return true // Caldera
    // Keep natural scenic meadow corridor clear from spawn (-74,78) toward Echoing Basin & Nexus (0,0)
    const distLine = Math.abs(x + z) * Math.SQRT1_2
    if (x < -16 && x > -84 && z > 16 && z < 84 && distLine < 13.5) return true
    return false
  }

  const pushAo = (x: number, y: number, z: number, radius: number) => {
    tmp.position.set(x, y + 0.08, z)
    tmp.rotation.set(-Math.PI / 2, 0, 0)
    tmp.scale.set(radius, radius, 1)
    tmp.updateMatrix()
    aoMats.push(tmp.matrix.clone())
  }

  const pushFernCluster = (cx: number, cy: number, cz: number, count: number, spread: number) => {
    for (let f = 0; f < count; f++) {
      if (fernMats.length >= 420) return
      const fx = cx + (rand() - 0.5) * spread
      const fz = cz + (rand() - 0.5) * spread
      const fy = terrainHeight(fx, fz, seed)
      if (fy < WATER_LEVEL + 0.25) continue
      const fs = 0.72 + rand() * 0.78
      tmp.position.set(fx, fy - 0.05, fz)
      tmp.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
      tmp.scale.set(fs, fs * (0.85 + rand() * 0.35), fs)
      tmp.updateMatrix()
      fernMats.push(tmp.matrix.clone())
      fernCols.push(new T.Color().setHSL(0.24 + (rand() - 0.5) * 0.05, 0.26 + rand() * 0.16, 0.58 + rand() * 0.22))
    }
  }

  // Main scatter across world biomes
  for (let i = 0; i < 1900; i++) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 42)
    const z = (rand() - 0.5) * (WORLD_SIZE - 42)
    if (clearLandmark(x, z)) continue
    const y = terrainHeight(x, z, seed)
    if (y < WATER_LEVEL + 0.35) continue
    const biome = biomeAt(x, z, seed)
    const s = 0.74 + rand() * 0.88

    if (biome === 'canopy' && tallTreeMats.length + wideTreeMats.length < 270) {
      const slopeCheck = Math.max(
        Math.abs(terrainHeight(x + 2, z, seed) - y),
        Math.abs(terrainHeight(x, z + 2, seed) - y),
      )
      if (slopeCheck > 2.2) continue
      const useWide = rand() > 0.52
      tmp.position.set(x, y - 0.12, z)
      tmp.rotation.set((rand() - 0.5) * 0.05, rand() * Math.PI * 2, (rand() - 0.5) * 0.05)
      tmp.scale.set(s * (0.9 + rand() * 0.2), s * (0.85 + rand() * 0.42), s * (0.9 + rand() * 0.2))
      tmp.updateMatrix()
      const shade = new T.Color().setHSL(0.24 + (rand() - 0.5) * 0.06, 0.20 + rand() * 0.14, 0.54 + rand() * 0.22)
      if (useWide) {
        wideTreeMats.push(tmp.matrix.clone())
        wideTreeCols.push(shade)
      } else {
        tallTreeMats.push(tmp.matrix.clone())
        tallTreeCols.push(shade)
      }
      pushAo(x, y, z, 5.2 * s)
      pushFernCluster(x, y, z, 2, 4.4 * s)

      if (rand() > 0.62 && canopyGlowMats.length < 95) {
        tmp.position.set(x + (rand() - 0.5) * 2.2, y + 0.85 * s, z + (rand() - 0.5) * 2.2)
        tmp.scale.setScalar(0.18 + rand() * 0.2)
        tmp.updateMatrix()
        canopyGlowMats.push(tmp.matrix.clone())
      }
      if (rand() > 0.68 && mossMats.length < 130) {
        tmp.position.set(x, y + 0.07, z)
        tmp.rotation.set(-Math.PI / 2, rand() * 6.28, 0)
        tmp.scale.set(6.0 * s, 6.0 * s, 1)
        tmp.updateMatrix()
        mossMats.push(tmp.matrix.clone())
      }
    } else if (biome === 'basin' && tallTreeMats.length + wideTreeMats.length < 270 && Math.hypot(x, z) > 58 && rand() > 0.72) {
      // Sparse framing pines on outer Basin ridges
      tmp.position.set(x, y - 0.12, z)
      tmp.rotation.set((rand() - 0.5) * 0.04, rand() * Math.PI * 2, (rand() - 0.5) * 0.04)
      tmp.scale.set(s * 0.86, s * 0.92, s * 0.86)
      tmp.updateMatrix()
      tallTreeMats.push(tmp.matrix.clone())
      tallTreeCols.push(new T.Color().setHSL(0.25 + (rand() - 0.5) * 0.05, 0.22, 0.56 + rand() * 0.20))
      pushAo(x, y, z, 4.5 * s)
    } else if (biome === 'foundry' && crateMats.length < 135) {
      tmp.position.set(x, y + 0.82 * s, z)
      tmp.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.08)
      tmp.scale.set(1.3 + rand() * 1.4, 1.4 + rand() * 2.0, 1.3 + rand() * 1.4)
      tmp.updateMatrix()
      crateMats.push(tmp.matrix.clone())
      pushAo(x, y, z, 3.8 * s)
    } else if ((biome === 'monoliths' || biome === 'basin') && crystalMats.length < 105 && rand() > 0.35) {
      tmp.position.set(x, y + 0.75 * s, z)
      tmp.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3)
      tmp.scale.set(0.5 * s, (1.6 + rand() * 2.6) * s, 0.5 * s)
      tmp.updateMatrix()
      crystalMats.push(tmp.matrix.clone())
      pushAo(x, y, z, 2.8 * s)
    } else if (biome === 'caldera' || biome === 'monoliths') {
      if (obsidianRockMats.length < 115) {
        tmp.position.set(x, y + 0.1 * s, z)
        tmp.rotation.set((rand() - 0.5) * 0.38, rand() * Math.PI * 2, (rand() - 0.5) * 0.38)
        tmp.scale.set((1.4 + rand() * 1.4) * s, (1.0 + rand() * 1.6) * s, (1.2 + rand() * 1.3) * s)
        tmp.updateMatrix()
        obsidianRockMats.push(tmp.matrix.clone())
        pushAo(x, y, z, 4.2 * s)
      }
    } else if (cliffRockMats.length < 125) {
      tmp.position.set(x, y + 0.05 * s, z)
      tmp.rotation.set((rand() - 0.5) * 0.32, rand() * Math.PI * 2, (rand() - 0.5) * 0.32)
      tmp.scale.set((1.3 + rand() * 1.6) * s, (0.85 + rand() * 1.15) * s, (1.2 + rand() * 1.4) * s)
      tmp.updateMatrix()
      cliffRockMats.push(tmp.matrix.clone())
      pushAo(x, y, z, 4.0 * s)
    }
  }

  // Meadow grass tufts clustered richly across Whispering Canopy & Echoing Basin meadows (1 draw call!)
  for (let i = 0; i < 3200 && grassMats.length < 1300; i++) {
    const x = (rand() - 0.5) * 320
    const z = (rand() - 0.5) * 320
    const biome = biomeAt(x, z, seed)
    if (biome !== 'canopy' && biome !== 'basin') continue
    if (Math.hypot(x, z) < 16 || Math.hypot(x + 84, z - 84) < 11) continue
    const y = terrainHeight(x, z, seed)
    if (y < WATER_LEVEL + 0.25 || y > 16) continue
    const gs = 0.65 + rand() * 0.85
    tmp.position.set(x, y - 0.04, z)
    tmp.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
    tmp.scale.set(gs, gs * (0.72 + rand() * 0.62), gs)
    tmp.updateMatrix()
    grassMats.push(tmp.matrix.clone())
    const gHue = biome === 'basin' ? 0.25 + (rand() - 0.5) * 0.06 : 0.21 + (rand() - 0.5) * 0.07
    grassCols.push(new T.Color().setHSL(gHue, 0.26 + rand() * 0.18, 0.58 + rand() * 0.26))
  }

  // Fallen mossy logs framing Oakwood Ruin & Canopy glades
  for (let i = 0; i < 26 && logMats.length < 18; i++) {
    const a = rand() * Math.PI * 2
    const rad = 19 + rand() * 58
    const lx = -102 + Math.cos(a) * rad
    const lz = 90 + Math.sin(a) * rad
    if (Math.hypot(lx + 74, lz - 78) < 14 || Math.hypot(lx + 84, lz - 84) < 16) continue
    const ly = terrainHeight(lx, lz, seed)
    if (ly < WATER_LEVEL + 0.5) continue
    const ls = 0.8 + rand() * 0.65
    tmp.position.set(lx, ly + 0.18 * ls, lz)
    tmp.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
    tmp.scale.setScalar(ls)
    tmp.updateMatrix()
    logMats.push(tmp.matrix.clone())
    pushAo(lx, ly, lz, 4.8 * ls)
    pushFernCluster(lx, ly, lz, 3, 3.8 * ls)
  }

  // Glowing shoreline reeds hugging Echoing Basin water edges
  for (let i = 0; i < 1100 && reedMats.length < 230; i++) {
    const a = rand() * Math.PI * 2
    const rad = 17 + rand() * 68
    const rx = Math.cos(a) * rad
    const rz = Math.sin(a) * rad
    if (Math.abs(rx) < 6.2 || Math.abs(rz) < 6.2) continue // keep causeways clear
    const ry = terrainHeight(rx, rz, seed)
    if (ry < WATER_LEVEL - 0.38 || ry > WATER_LEVEL + 0.52) continue
    const rs = 0.72 + rand() * 0.75
    tmp.position.set(rx, Math.min(ry, WATER_LEVEL) - 0.12, rz)
    tmp.rotation.set((rand() - 0.5) * 0.1, rand() * Math.PI * 2, (rand() - 0.5) * 0.1)
    tmp.scale.set(rs, rs * (0.85 + rand() * 0.55), rs)
    tmp.updateMatrix()
    reedMats.push(tmp.matrix.clone())
  }

  // Weathered stepping stones lining all 4 Echoing Basin causeways toward biomes!
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (const [dx, dz] of dirs) {
    for (let d = 17; d <= 78; d += 3.1) {
      const jitter = (rand() - 0.5) * 1.4
      const sx = dx * d + dz * jitter
      const sz = dz * d + dx * jitter
      const sy = terrainHeight(sx, sz, seed)
      tmp.position.set(sx, sy - 0.02, sz)
      tmp.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08)
      const stS = 0.85 + rand() * 0.65
      tmp.scale.set(stS * 1.25, 0.85 + rand() * 0.35, stS)
      tmp.updateMatrix()
      stoneMats.push(tmp.matrix.clone())
    }
  }

  // Volcanic basalt vents ringing Obsidian Caldera inner crater
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + (rand() - 0.5) * 0.25
    const rad = 18 + rand() * 24
    const vx = 104 + Math.cos(a) * rad
    const vz = -104 + Math.sin(a) * rad
    const vy = terrainHeight(vx, vz, seed)
    const vs = 0.85 + rand() * 1.15
    tmp.position.set(vx, vy - 0.2, vz)
    tmp.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
    tmp.scale.set(vs, vs * (0.85 + rand() * 0.65), vs)
    tmp.updateMatrix()
    ventMats.push(tmp.matrix.clone())
    tmp.position.set(vx, vy + 1.55 * vs, vz)
    tmp.rotation.set(-Math.PI / 2, 0, 0)
    tmp.scale.set(vs * 0.55, vs * 0.55, 1)
    tmp.updateMatrix()
    ventGlowMats.push(tmp.matrix.clone())
  }

  const addInstanced = (
    geometry: T.BufferGeometry,
    material: T.Material,
    matrices: T.Matrix4[],
    castSh = false,
    colorsList?: T.Color[],
  ) => {
    if (!matrices.length) return
    const im = new T.InstancedMesh(geometry, material, matrices.length)
    im.castShadow = castSh
    im.receiveShadow = true
    matrices.forEach((mat, i) => {
      im.setMatrixAt(i, mat)
      if (colorsList && colorsList[i]) im.setColorAt(i, colorsList[i])
    })
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    root.add(im)
  }

  // Tall alpine spruce archetype + fuller wide cedar pine archetype (only 4 draw calls for 270 realistic trees!)
  addInstanced(coniferTallTrunkGeo, mats.bark, tallTreeMats, true)
  addInstanced(coniferTallCanopyGeo, mats.needleBough, tallTreeMats, true, tallTreeCols)
  addInstanced(coniferWideTrunkGeo, mats.bark, wideTreeMats, true)
  addInstanced(coniferWideCanopyGeo, mats.needleBough, wideTreeMats, true, wideTreeCols)

  // Sculpted outcrops, basalt vents, logs, meadows, ferns, reeds, causeway flagstones
  addInstanced(boulderCliffGeo, mats.rockCliff, cliffRockMats, true)
  addInstanced(boulderObsidianGeo, mats.obsidian, obsidianRockMats, true)
  addInstanced(fallenLogGeo, mats.bark, logMats, true)
  addInstanced(flagstoneGeo, mats.stone, stoneMats, false)
  addInstanced(basaltVentGeo, mats.obsidian, ventMats, true)
  addInstanced(new T.CircleGeometry(0.95, 12), magmaGlow, ventGlowMats, false)
  addInstanced(grassTuftGeo, mats.grassBlade, grassMats, false, grassCols)
  addInstanced(fernTuftGeo, mats.fernBlade, fernMats, false, fernCols)
  addInstanced(reedTuftGeo, mats.reed, reedMats, false)

  // Subtle bioluminescent canopy dew orbs, crystals, foundry crates, decals
  addInstanced(new T.SphereGeometry(0.45, 7, 5), mintGlow, canopyGlowMats, false)
  addInstanced(new T.OctahedronGeometry(1.0, 0), crystalMat, crystalMats, false)
  addInstanced(withAo(new RoundedBoxGeometry(1, 1, 1, 2, 0.08)), mats.rust, crateMats, true)
  addInstanced(decalPlane, mats.aoDecalMat, aoMats, false)
  addInstanced(decalPlane, mats.mossDecalMat, mossMats, false)

  // ── 7. Delicate Ambient Fireflies / Pollen / Rising Ash Particles ──
  const sporeTex = buildSoftSporeTexture()
  const pCount = 460
  const pPos = new Float32Array(pCount * 3)
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (rand() - 0.5) * 145
    pPos[i * 3 + 1] = rand() * 34
    pPos[i * 3 + 2] = (rand() - 0.5) * 145
  }
  const pGeo = new T.BufferGeometry()
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3))
  const pMat = new T.PointsMaterial({
    color: 0xb8f0c8,
    map: sporeTex,
    size: 0.19,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const particles = new T.Points(pGeo, pMat)
  particles.frustumCulled = false
  root.add(particles)

  return {
    terrainUniforms: terrain.uniforms,
    waterUniforms: water.uniforms,
    update(time: number, eclipse: number, day: number, cameraPos: T.Vector3) {
      terrain.uniforms.uTime.value = time
      terrain.uniforms.uEclipse.value = eclipse
      water.uniforms.uTime.value = time
      water.uniforms.uEclipse.value = eclipse
      water.uniforms.uDay.value = day
      water.uniforms.uSunDir.value.copy(terrain.uniforms.uSunDir.value)
      mats.windUniforms.uTime.value = time

      nexusBeamMat.uniforms.uTime.value = time
      nexusBeamMat.uniforms.uStrength.value = eclipse > 0.3 ? 0.32 : day > 0.3 ? 0.10 : 0.28
      calBeamMat.uniforms.uTime.value = time
      calBeamMat.uniforms.uStrength.value = eclipse > 0.3 ? 0.36 : day > 0.3 ? 0.12 : 0.28

      // Layered horizon mountain tint harmonizes with Rayleigh sky haze
      vistaNearMat.color.setHex(eclipse > 0.3 ? 0x4c201b : day > 0.45 ? 0x9ab0c4 : day > 0.2 ? 0x9aa4b4 : 0x26384e)
      vistaFarMat.color.setHex(eclipse > 0.3 ? 0x3b1815 : day > 0.45 ? 0xb4c8d8 : day > 0.2 ? 0xbcbbc0 : 0x2e425a)
      mistMat1.color.setHex(eclipse > 0.3 ? 0x7c2a1e : day > 0.45 ? 0xcfe0ee : day > 0.2 ? 0xe0ccb2 : 0x3d5472)
      mistMat2.color.setHex(eclipse > 0.3 ? 0x963a28 : day > 0.45 ? 0xdbe6f0 : day > 0.2 ? 0xd6d8e0 : 0x4c627f)
      mistMat1.opacity = eclipse > 0.3 ? 0.09 : day > 0.2 ? 0.055 : 0.08
      mistMat2.opacity = eclipse > 0.3 ? 0.065 : day > 0.2 ? 0.04 : 0.06
      mistGroup1.rotation.y = time * 0.006
      mistGroup2.rotation.y = -time * 0.0045

      for (const s of spinners) {
        if (s.ry) s.obj.rotation.y += s.ry * 0.016
        if (s.rx) s.obj.rotation.x += s.rx * 0.016
        if (s.floatBase !== undefined && s.amp && s.spd) {
          s.obj.position.y = s.floatBase + Math.sin(time * s.spd) * s.amp
        }
      }

      particles.position.set(cameraPos.x, 0, cameraPos.z)
      pMat.color.setHex(eclipse > 0.35 ? 0xff7042 : day > 0.3 ? 0xf6ebd0 : 0x9ce2be)
      pMat.opacity = eclipse > 0.35 ? 0.56 : day > 0.3 ? 0.24 : 0.44
      const arr = pGeo.attributes.position as T.BufferAttribute
      for (let i = 0; i < pCount; i++) {
        let y = arr.getY(i) + (eclipse > 0.35 ? 0.068 : 0.016)
        if (y > 34) y = 0.5
        arr.setY(i, y)
      }
      arr.needsUpdate = true
    },
    dispose() {
      const disposedGeos = new Set<T.BufferGeometry>()
      const disposedMats = new Set<T.Material>()
      root.traverse((obj) => {
        if (obj instanceof T.Mesh || obj instanceof T.InstancedMesh || obj instanceof T.Points) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry)
            obj.geometry.dispose()
          }
          const matField = obj.material
          const list = Array.isArray(matField) ? matField : [matField]
          for (const m of list) {
            if (m && !mats.materials.includes(m) && !disposedMats.has(m)) {
              disposedMats.add(m)
              m.dispose()
            }
          }
        }
      })
      depthTex.dispose()
      mistTex.dispose()
      sporeTex.dispose()
      root.removeFromParent()
    },
  }
}
