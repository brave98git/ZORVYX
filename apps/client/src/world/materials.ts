import * as T from 'three'

function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function makeCanvas(size = 256, hSize = size) {
  const c = document.createElement('canvas')
  c.width = size
  c.height = hSize
  return { canvas: c, ctx: c.getContext('2d')! }
}

/**
 * Tileable deterministic value noise in [0, 1] with periodic wrapping so every procedural PBR map tiles seamlessly.
 */
function tileHash(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period
  const wy = ((iy % period) + period) % period
  let n = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function tileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period
  const y = v * period
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = tileHash(ix, iy, period, seed)
  const b = tileHash(ix + 1, iy, period, seed)
  const c = tileHash(ix, iy + 1, period, seed)
  const d = tileHash(ix + 1, iy + 1, period, seed)
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy
}

function tileFbm(u: number, v: number, basePeriod: number, seed: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let p = basePeriod
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, p, seed + i * 131) * amp
    norm += amp
    amp *= 0.5
    p *= 2
  }
  return sum / norm
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

/**
 * Generates a tileable tangent-space normal map from a grayscale height canvas using Sobel gradients.
 */
function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.6): T.CanvasTexture {
  const w = heightCanvas.width
  const h = heightCanvas.height
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data
  const out = makeCanvas(w, h)
  const img = out.ctx.createImageData(w, h)
  const sample = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1)
      const t = sample(x, y - 1)
      const tr = sample(x + 1, y - 1)
      const l = sample(x - 1, y)
      const r = sample(x + 1, y)
      const bl = sample(x - 1, y + 1)
      const b = sample(x, y + 1)
      const br = sample(x + 1, y + 1)

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const dz = 1.0
      const inv = 1 / Math.hypot(dx, dy, dz)
      const idx = (y * w + x) * 4
      img.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      img.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      img.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255)
      img.data[idx + 3] = 255
    }
  }
  out.ctx.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(out.canvas)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

function finalizeTexture(canvas: HTMLCanvasElement, srgb = false, repeat = 1, clamp = false): T.CanvasTexture {
  const tex = new T.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping
  if (!clamp) tex.repeat.set(repeat, repeat)
  tex.anisotropy = 4
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  return tex
}

/**
 * Injects gentle GPU wind-sway animation driven by a shared uTime uniform so instanced
 * foliage, grass, ferns, and reeds ripple organically at zero CPU matrix-upload cost per frame.
 */
function attachWindSway(
  mat: T.MeshStandardMaterial,
  windUniforms: { uTime: { value: number } },
  cacheKey: string,
  ampXZ: number,
  speed: number,
  mode: 'blade' | 'bough',
) {
  mat.customProgramCacheKey = () => `ow-wind-${cacheKey}`
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uTime
    shader.vertexShader =
      `uniform float uWindTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 _wOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 _wOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        #ifdef USE_UV
          float _wMask = clamp(uv.y, 0.0, 1.0);
        #else
          float _wMask = 0.5;
        #endif
        float _wWeight = ${mode === 'blade' ? '_wMask * _wMask' : '_wMask * (0.4 + 0.6 * clamp(transformed.y / 11.0, 0.0, 1.0))'};
        float _wPhase = _wOrigin.x * 0.23 + _wOrigin.z * 0.19 + position.x * 0.7 + position.z * 0.5;
        float _wGust = sin(uWindTime * ${speed.toFixed(2)} + _wPhase) * 0.7 + sin(uWindTime * ${(speed * 2.13).toFixed(2)} + _wPhase * 1.7 + _wOrigin.z * 0.09) * 0.3;
        transformed.x += _wGust * ${ampXZ.toFixed(3)} * _wWeight;
        transformed.z += cos(uWindTime * ${(speed * 0.87).toFixed(2)} + _wPhase * 1.3) * ${(ampXZ * 0.65).toFixed(3)} * _wWeight;
        ${mode === 'bough' ? `transformed.y += sin(uWindTime * ${(speed * 1.45).toFixed(2)} + _wPhase) * ${(ampXZ * 0.32).toFixed(3)} * _wMask;` : ''}
        `,
      )
  }
}

export interface WorldMaterialPack {
  hull: T.MeshStandardMaterial
  panel: T.MeshStandardMaterial
  trim: T.MeshStandardMaterial
  stone: T.MeshStandardMaterial
  obsidian: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  bark: T.MeshStandardMaterial
  foliage: T.MeshStandardMaterial
  hazard: T.MeshStandardMaterial
  needleBough: T.MeshStandardMaterial
  grassBlade: T.MeshStandardMaterial
  fernBlade: T.MeshStandardMaterial
  rockCliff: T.MeshStandardMaterial
  reed: T.MeshStandardMaterial
  windUniforms: { uTime: { value: number } }
  aoDecalMat: T.MeshBasicMaterial
  scorchDecalMat: T.MeshBasicMaterial
  mossDecalMat: T.MeshBasicMaterial
  stencilDecalMat: T.MeshBasicMaterial
  glowPoolMat: T.MeshBasicMaterial
  textures: T.Texture[]
  materials: T.Material[]
  dispose: () => void
}

function buildHullSet(seed: number, baseRgb: [number, number, number], wearAmount: number) {
  const size = 256
  const rand = rng(seed)
  const albedo = makeCanvas(size)
  const height = makeCanvas(size)
  const rough = makeCanvas(size)
  const ao = makeCanvas(size)

  // Base plate with subtle FBM mottled surface grain so alloy never looks flat plastic
  const aImg = albedo.ctx.createImageData(size, size)
  const hImg = height.ctx.createImageData(size, size)
  const rImg = rough.ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const mottle = tileFbm(u, v, 8, seed + 17, 3) - 0.5
      const grain = (tileNoise(u, v, 32, seed + 59) - 0.5) * 0.5
      const idx = (y * size + x) * 4
      const shift = mottle * 18 + grain * 8
      aImg.data[idx] = clampByte(baseRgb[0] + shift)
      aImg.data[idx + 1] = clampByte(baseRgb[1] + shift * 1.02)
      aImg.data[idx + 2] = clampByte(baseRgb[2] + shift * 1.06)
      aImg.data[idx + 3] = 255
      const hv = clampByte(168 + mottle * 16 + grain * 10)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255
      const rv = clampByte(120 + mottle * 44 + grain * 18)
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  albedo.ctx.putImageData(aImg, 0, 0)
  height.ctx.putImageData(hImg, 0, 0)
  rough.ctx.putImageData(rImg, 0, 0)
  ao.ctx.fillStyle = 'rgb(245,245,245)'
  ao.ctx.fillRect(0, 0, size, size)

  // Brushed directional metal micro-streaks
  for (let i = 0; i < 620; i++) {
    const x = rand() * size
    const y = rand() * size
    const len = 18 + rand() * 58
    const bright = rand() > 0.5
    albedo.ctx.strokeStyle = bright ? 'rgba(220,242,255,0.065)' : 'rgba(10,16,24,0.085)'
    albedo.ctx.lineWidth = 0.7 + rand() * 1.05
    albedo.ctx.beginPath()
    albedo.ctx.moveTo(x, y)
    albedo.ctx.lineTo(x + len, y)
    albedo.ctx.stroke()

    rough.ctx.strokeStyle = bright ? 'rgba(72,72,72,0.22)' : 'rgba(186,186,186,0.22)'
    rough.ctx.beginPath()
    rough.ctx.moveTo(x, y)
    rough.ctx.lineTo(x + len, y)
    rough.ctx.stroke()
  }

  // Modular armor panel seams + beveled highlights + chipped edge wear + crevice AO
  const panels = [
    [0, 0, 128, 128],
    [128, 0, 128, 128],
    [0, 128, 128, 128],
    [128, 128, 128, 128],
  ]
  for (const [px, py, pw, ph] of panels) {
    const delta = Math.round((rand() - 0.5) * 18)
    albedo.ctx.fillStyle = `rgba(${delta > 0 ? 255 : 0},${delta > 0 ? 255 : 0},${delta > 0 ? 255 : 0},${Math.abs(delta) / 255})`
    albedo.ctx.fillRect(px + 3, py + 3, pw - 6, ph - 6)

    // Seam recess in albedo, height, rough, AO
    albedo.ctx.strokeStyle = 'rgba(8,14,22,0.78)'
    albedo.ctx.lineWidth = 4
    albedo.ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4)

    // Crisp worn metallic bevel highlight + delicate edge chip specks
    albedo.ctx.strokeStyle = `rgba(218,238,252,${0.18 + wearAmount * 0.22})`
    albedo.ctx.lineWidth = 1.5
    albedo.ctx.strokeRect(px + 5, py + 5, pw - 10, ph - 10)
    for (let k = 0; k < 18 * wearAmount; k++) {
      const side = Math.floor(rand() * 4)
      const cx = side < 2 ? px + 5 + rand() * (pw - 10) : side === 2 ? px + 4.5 : px + pw - 5.5
      const cy = side >= 2 ? py + 5 + rand() * (ph - 10) : side === 0 ? py + 4.5 : py + ph - 5.5
      albedo.ctx.fillStyle = 'rgba(225,240,255,0.42)'
      albedo.ctx.fillRect(cx, cy, 1.4 + rand() * 3.2, 1.2 + rand() * 2.0)
      rough.ctx.fillStyle = 'rgba(54,54,54,0.65)'
      rough.ctx.fillRect(cx, cy, 1.8 + rand() * 3, 1.4 + rand() * 2)
    }

    // Subtle secondary maintenance hatch line
    albedo.ctx.strokeStyle = 'rgba(12,18,26,0.34)'
    albedo.ctx.lineWidth = 1.2
    albedo.ctx.strokeRect(px + 22, py + 22, pw - 44, ph - 44)
    height.ctx.strokeStyle = 'rgb(112,112,112)'
    height.ctx.lineWidth = 1.5
    height.ctx.strokeRect(px + 22, py + 22, pw - 44, ph - 44)

    height.ctx.strokeStyle = 'rgb(36,36,36)'
    height.ctx.lineWidth = 5
    height.ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4)
    height.ctx.strokeStyle = 'rgb(224,224,224)'
    height.ctx.lineWidth = 2
    height.ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12)

    rough.ctx.strokeStyle = 'rgb(224,224,224)'
    rough.ctx.lineWidth = 5
    rough.ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4)
    rough.ctx.strokeStyle = 'rgb(58,58,58)'
    rough.ctx.lineWidth = 2
    rough.ctx.strokeRect(px + 5, py + 5, pw - 10, ph - 10)

    ao.ctx.strokeStyle = 'rgb(68,68,68)'
    ao.ctx.lineWidth = 11
    ao.ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4)

    // Corner rivets / bolts with recessed washers
    for (const bx of [px + 12, px + pw - 12]) {
      for (const by of [py + 12, py + ph - 12]) {
        albedo.ctx.fillStyle = 'rgba(14,20,30,0.85)'
        albedo.ctx.beginPath()
        albedo.ctx.arc(bx, by, 3.2, 0, Math.PI * 2)
        albedo.ctx.fill()
        albedo.ctx.fillStyle = 'rgba(224,240,255,0.48)'
        albedo.ctx.beginPath()
        albedo.ctx.arc(bx - 0.8, by - 0.8, 1.4, 0, Math.PI * 2)
        albedo.ctx.fill()
        height.ctx.fillStyle = 'rgb(248,248,248)'
        height.ctx.beginPath()
        height.ctx.arc(bx, by, 3, 0, Math.PI * 2)
        height.ctx.fill()
        ao.ctx.fillStyle = 'rgb(148,148,148)'
        ao.ctx.beginPath()
        ao.ctx.arc(bx, by, 5.2, 0, Math.PI * 2)
        ao.ctx.fill()
      }
    }
  }

  // Weathering rain/grime drip streaks from panel seams
  for (let i = 0; i < 62 * wearAmount; i++) {
    const x = rand() * size
    const y = rand() * size * 0.65
    const h = 18 + rand() * 64
    const g = albedo.ctx.createLinearGradient(0, y, 0, y + h)
    g.addColorStop(0, 'rgba(14,20,18,0.32)')
    g.addColorStop(1, 'rgba(14,20,18,0)')
    albedo.ctx.fillStyle = g
    albedo.ctx.fillRect(x, y, 1.6 + rand() * 4.2, h)
    rough.ctx.fillStyle = 'rgba(212,212,212,0.34)'
    rough.ctx.fillRect(x, y, 1.8 + rand() * 3.2, h * 0.82)
  }

  return {
    map: finalizeTexture(albedo.canvas, true),
    normalMap: heightToNormal(height.canvas, 3.0),
    roughnessMap: finalizeTexture(rough.canvas, false),
    aoMap: finalizeTexture(ao.canvas, false),
  }
}

function buildStoneSet(seed: number, baseRgb: [number, number, number], mossAmount: number) {
  const size = 256
  const rand = rng(seed)
  const albedo = makeCanvas(size)
  const height = makeCanvas(size)
  const rough = makeCanvas(size)

  const aImg = albedo.ctx.createImageData(size, size)
  const hImg = height.ctx.createImageData(size, size)
  const rImg = rough.ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const f = tileFbm(u, v, 8, seed + 23, 4) - 0.5
      const g = tileNoise(u, v, 32, seed + 71) - 0.5
      const idx = (y * size + x) * 4
      const shift = f * 38 + g * 18
      aImg.data[idx] = clampByte(baseRgb[0] + shift)
      aImg.data[idx + 1] = clampByte(baseRgb[1] + shift * 1.02)
      aImg.data[idx + 2] = clampByte(baseRgb[2] + shift * 0.96)
      aImg.data[idx + 3] = 255
      const hv = clampByte(150 + f * 68 + g * 28)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255
      const rv = clampByte(208 + f * 48 + g * 22)
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  albedo.ctx.putImageData(aImg, 0, 0)
  height.ctx.putImageData(hImg, 0, 0)
  rough.ctx.putImageData(rImg, 0, 0)

  // Ashlar stone blocks with mortar grooves & beveled inner rim
  const rows = 4
  const rowH = size / rows
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32
    for (let c = -1; c < 4; c++) {
      const bx = c * 64 + offset
      const by = r * rowH
      const shade = Math.round((rand() - 0.5) * 30)
      albedo.ctx.fillStyle = `rgba(${shade > 0 ? 235 : 22},${shade > 0 ? 235 : 24},${shade > 0 ? 225 : 20},${Math.abs(shade) / 220})`
      albedo.ctx.fillRect(bx + 2, by + 2, 60, rowH - 4)
      albedo.ctx.strokeStyle = 'rgba(205,212,202,0.16)'
      albedo.ctx.lineWidth = 1.5
      albedo.ctx.strokeRect(bx + 3.5, by + 3.5, 57, rowH - 7)
      albedo.ctx.strokeStyle = 'rgba(16,20,18,0.74)'
      albedo.ctx.lineWidth = 3.2
      albedo.ctx.strokeRect(bx + 1, by + 1, 62, rowH - 2)
      height.ctx.strokeStyle = 'rgb(44,44,44)'
      height.ctx.lineWidth = 4.5
      height.ctx.strokeRect(bx + 1, by + 1, 62, rowH - 2)
    }
  }

  // Hairline weathering fractures & mineral pits
  for (let i = 0; i < 24; i++) {
    let cx = rand() * size
    let cy = rand() * size
    albedo.ctx.strokeStyle = 'rgba(18,22,20,0.45)'
    albedo.ctx.lineWidth = 0.9 + rand() * 0.9
    height.ctx.strokeStyle = 'rgb(52,52,52)'
    height.ctx.lineWidth = 1.6
    albedo.ctx.beginPath()
    height.ctx.beginPath()
    albedo.ctx.moveTo(cx, cy)
    height.ctx.moveTo(cx, cy)
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 18
      cy += (rand() - 0.5) * 18
      albedo.ctx.lineTo(cx, cy)
      height.ctx.lineTo(cx, cy)
    }
    albedo.ctx.stroke()
    height.ctx.stroke()
  }
  for (let i = 0; i < 720; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 0.9 + rand() * 2.4
    const dark = rand() > 0.35
    albedo.ctx.fillStyle = dark ? 'rgba(12,15,14,0.22)' : 'rgba(222,226,216,0.16)'
    albedo.ctx.fillRect(x, y, r, r)
    height.ctx.fillStyle = dark ? 'rgba(58,58,58,0.44)' : 'rgba(232,232,232,0.34)'
    height.ctx.fillRect(x, y, r, r)
  }

  // Layered lichen & moss weathering along joints
  for (let i = 0; i < 48 * mossAmount; i++) {
    const x = rand() * size
    const y = rand() < 0.65 ? Math.floor(rand() * rows) * rowH + (rand() - 0.5) * 12 : rand() * size
    const rad = 5 + rand() * 18
    const g = albedo.ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, rand() > 0.3 ? 'rgba(38,94,54,0.46)' : 'rgba(104,132,86,0.28)')
    g.addColorStop(1, 'rgba(38,94,54,0)')
    albedo.ctx.fillStyle = g
    albedo.ctx.beginPath()
    albedo.ctx.arc(x, y, rad, 0, Math.PI * 2)
    albedo.ctx.fill()
    rough.ctx.fillStyle = 'rgba(246,246,246,0.52)'
    rough.ctx.beginPath()
    rough.ctx.arc(x, y, rad * 0.72, 0, Math.PI * 2)
    rough.ctx.fill()
  }

  return {
    map: finalizeTexture(albedo.canvas, true),
    normalMap: heightToNormal(height.canvas, 3.6),
    roughnessMap: finalizeTexture(rough.canvas, false),
  }
}

/**
 * Natural weathered cliff & boulder rock strata texture with layered sedimentary bedding,
 * fracture fissures, grit roughness variation, and subtle mossy crevices.
 */
function buildRockCliffSet(seed: number) {
  const size = 256
  const a = makeCanvas(size)
  const h = makeCanvas(size)
  const r = makeCanvas(size)
  const aImg = a.ctx.createImageData(size, size)
  const hImg = h.ctx.createImageData(size, size)
  const rImg = r.ctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const warp = (tileFbm(u, v, 4, seed + 11, 3) - 0.5) * 0.16
      const strata = Math.sin((v + warp) * Math.PI * 2 * 7) * 0.5 + 0.5
      const fine = tileFbm(u, v, 16, seed + 43, 3)
      const cracks = Math.pow(Math.max(0, 1 - Math.abs(tileNoise(u * 2, v, 6, seed + 97) - 0.5) * 14), 2.5)
      const mossMask = Math.max(0, (tileFbm(u, v, 6, seed + 181, 3) - 0.56) * 2.4) * Math.max(0, strata - 0.45)

      const base = 66 + strata * 34 + (fine - 0.5) * 32 - cracks * 40
      const warm = (tileNoise(u, v, 4, seed + 221) - 0.5) * 16
      const cr = base + warm * 0.8 + mossMask * -14
      const cg = base + 3 + warm * 0.4 + mossMask * 28
      const cb = base + 8 - warm * 0.4 - mossMask * 12

      const idx = (y * size + x) * 4
      aImg.data[idx] = clampByte(cr)
      aImg.data[idx + 1] = clampByte(cg)
      aImg.data[idx + 2] = clampByte(cb)
      aImg.data[idx + 3] = 255

      const hv = clampByte(95 + strata * 76 + (fine - 0.5) * 65 - cracks * 88)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255

      const rv = clampByte(192 + (1 - strata) * 36 + (fine - 0.5) * 38 + mossMask * 35)
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  a.ctx.putImageData(aImg, 0, 0)
  h.ctx.putImageData(hImg, 0, 0)
  r.ctx.putImageData(rImg, 0, 0)

  return {
    map: finalizeTexture(a.canvas, true),
    normalMap: heightToNormal(h.canvas, 4.2),
    roughnessMap: finalizeTexture(r.canvas, false),
  }
}

function buildRustSet(seed: number) {
  const base = buildHullSet(seed, [106, 98, 92], 1.45)
  const size = 256
  const rand = rng(seed + 91)
  const c = makeCanvas(size)
  c.ctx.drawImage(base.map.image as HTMLCanvasElement, 0, 0)
  const r = makeCanvas(size)
  r.ctx.drawImage(base.roughnessMap.image as HTMLCanvasElement, 0, 0)

  for (let i = 0; i < 95; i++) {
    const x = rand() * size
    const y = rand() * size
    const rad = 5 + rand() * 28
    const pick = rand()
    const g = c.ctx.createRadialGradient(x, y, 1, x, y, rad)
    if (pick > 0.6) {
      g.addColorStop(0, 'rgba(156,78,34,0.56)')
      g.addColorStop(0.55, 'rgba(116,52,24,0.34)')
      g.addColorStop(1, 'rgba(92,42,20,0)')
    } else if (pick > 0.25) {
      g.addColorStop(0, 'rgba(84,42,22,0.54)')
      g.addColorStop(1, 'rgba(84,42,22,0)')
    } else {
      g.addColorStop(0, 'rgba(176,102,38,0.32)')
      g.addColorStop(1, 'rgba(130,68,26,0)')
    }
    c.ctx.fillStyle = g
    c.ctx.beginPath()
    c.ctx.arc(x, y, rad, 0, Math.PI * 2)
    c.ctx.fill()

    r.ctx.fillStyle = 'rgba(244,244,244,0.48)'
    r.ctx.beginPath()
    r.ctx.arc(x, y, rad * 0.85, 0, Math.PI * 2)
    r.ctx.fill()
  }

  base.map.dispose()
  base.roughnessMap.dispose()
  return {
    ...base,
    map: finalizeTexture(c.canvas, true),
    roughnessMap: finalizeTexture(r.canvas, false),
  }
}

function buildObsidianSet(seed: number) {
  const size = 256
  const rand = rng(seed)
  const a = makeCanvas(size)
  const h = makeCanvas(size)
  const r = makeCanvas(size)
  const aImg = a.ctx.createImageData(size, size)
  const hImg = h.ctx.createImageData(size, size)
  const rImg = r.ctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const f = tileFbm(u, v, 8, seed + 5, 4)
      const glint = Math.pow(Math.max(0, tileNoise(u, v, 16, seed + 61)), 4)
      const idx = (y * size + x) * 4
      aImg.data[idx] = clampByte(26 + f * 30 + glint * 18)
      aImg.data[idx + 1] = clampByte(30 + f * 34 + glint * 28)
      aImg.data[idx + 2] = clampByte(42 + f * 44 + glint * 42)
      aImg.data[idx + 3] = 255
      const hv = clampByte(115 + f * 85)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255
      const rv = clampByte(70 + (1 - f) * 95 - glint * 45)
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  a.ctx.putImageData(aImg, 0, 0)
  h.ctx.putImageData(hImg, 0, 0)
  r.ctx.putImageData(rImg, 0, 0)

  // Angular conchoidal volcanic glass fracture facets
  for (let i = 0; i < 72; i++) {
    const x1 = rand() * size
    const y1 = rand() * size
    const x2 = x1 + (rand() - 0.5) * 96
    const y2 = y1 + (rand() - 0.5) * 96
    a.ctx.strokeStyle = rand() > 0.5 ? 'rgba(98,128,176,0.24)' : 'rgba(6,8,14,0.56)'
    a.ctx.lineWidth = 1 + rand() * 3.2
    a.ctx.beginPath()
    a.ctx.moveTo(x1, y1)
    a.ctx.lineTo(x2, y2)
    a.ctx.stroke()

    h.ctx.strokeStyle = rand() > 0.5 ? 'rgb(224,224,224)' : 'rgb(38,38,38)'
    h.ctx.lineWidth = 2 + rand() * 3
    h.ctx.beginPath()
    h.ctx.moveTo(x1, y1)
    h.ctx.lineTo(x2, y2)
    h.ctx.stroke()

    r.ctx.strokeStyle = rand() > 0.5 ? 'rgb(42,42,42)' : 'rgb(184,184,184)'
    r.ctx.beginPath()
    r.ctx.moveTo(x1, y1)
    r.ctx.lineTo(x2, y2)
    r.ctx.stroke()
  }

  return {
    map: finalizeTexture(a.canvas, true),
    normalMap: heightToNormal(h.canvas, 3.8),
    roughnessMap: finalizeTexture(r.canvas, false),
  }
}

function buildBarkSet(seed: number) {
  const size = 256
  const rand = rng(seed)
  const a = makeCanvas(size)
  const h = makeCanvas(size)
  const r = makeCanvas(size)
  const aImg = a.ctx.createImageData(size, size)
  const hImg = h.ctx.createImageData(size, size)
  const rImg = r.ctx.createImageData(size, size)

  // Deep organic conifer bark furrows (stretched vertically via anisotropic frequency)
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const warp = (tileNoise(u, v, 8, seed + 13) - 0.5) * 0.04
      const furrow = tileFbm(u + warp, v * 0.25, 16, seed + 37, 4)
      const plate = tileNoise(u, v, 12, seed + 89)
      const ridge = Math.pow(furrow, 0.85)
      const lichen = Math.max(0, (tileFbm(u, v, 8, seed + 149, 3) - 0.64) * 3.0) * ridge
      const idx = (y * size + x) * 4
      aImg.data[idx] = clampByte(34 + ridge * 58 + plate * 14 - lichen * 8)
      aImg.data[idx + 1] = clampByte(26 + ridge * 46 + plate * 10 + lichen * 42)
      aImg.data[idx + 2] = clampByte(20 + ridge * 34 + plate * 8 + lichen * 18)
      aImg.data[idx + 3] = 255
      const hv = clampByte(36 + ridge * 190 + (plate - 0.5) * 30)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255
      const rv = clampByte(212 + (1 - ridge) * 38)
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }
  a.ctx.putImageData(aImg, 0, 0)
  h.ctx.putImageData(hImg, 0, 0)
  r.ctx.putImageData(rImg, 0, 0)

  for (let i = 0; i < 65; i++) {
    const x = rand() * size
    const y = rand() * size
    const len = 24 + rand() * 80
    a.ctx.strokeStyle = rand() > 0.35 ? 'rgba(16,10,8,0.58)' : 'rgba(104,84,64,0.34)'
    a.ctx.lineWidth = 1.2 + rand() * 2.8
    a.ctx.beginPath()
    a.ctx.moveTo(x, y)
    a.ctx.lineTo(x + (rand() - 0.5) * 8, y + len)
    a.ctx.stroke()
    h.ctx.strokeStyle = rand() > 0.35 ? 'rgb(28,28,28)' : 'rgb(225,225,225)'
    h.ctx.lineWidth = 1.8 + rand() * 2.4
    h.ctx.beginPath()
    h.ctx.moveTo(x, y)
    h.ctx.lineTo(x + (rand() - 0.5) * 8, y + len)
    h.ctx.stroke()
  }

  return {
    map: finalizeTexture(a.canvas, true),
    normalMap: heightToNormal(h.canvas, 4.0),
    roughnessMap: finalizeTexture(r.canvas, false),
  }
}

/**
 * Procedural opaque mottled pine foliage texture (preserves backwards-compatible mats.foliage).
 */
function buildOpaqueFoliageSet(seed: number) {
  const size = 256
  const a = makeCanvas(size)
  const h = makeCanvas(size)
  const aImg = a.ctx.createImageData(size, size)
  const hImg = h.ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const f = tileFbm(x / size, y / size, 12, seed, 4)
      const idx = (y * size + x) * 4
      aImg.data[idx] = clampByte(18 + f * 32)
      aImg.data[idx + 1] = clampByte(48 + f * 66)
      aImg.data[idx + 2] = clampByte(34 + f * 44)
      aImg.data[idx + 3] = 255
      const hv = clampByte(60 + f * 170)
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv
      hImg.data[idx + 3] = 255
    }
  }
  a.ctx.putImageData(aImg, 0, 0)
  h.ctx.putImageData(hImg, 0, 0)
  return {
    map: finalizeTexture(a.canvas, true),
    normalMap: heightToNormal(h.canvas, 2.8),
  }
}

/**
 * High-detail alpha-cutout conifer pine-needle bough spray!
 * Base woody stem is anchored at the BOTTOM (uv.y = 0) radiating upward/outward (uv.y = 1)
 * with layered dark inner needles transitioning to sunlit emerald-pine outer tips.
 */
function buildNeedleBoughSet(seed: number) {
  const size = 256
  const rand = rng(seed)
  const c = makeCanvas(size)
  const h = makeCanvas(size)
  const ctx = c.ctx
  const hctx = h.ctx

  ctx.clearRect(0, 0, size, size)
  hctx.fillStyle = 'rgb(120,120,120)'
  hctx.fillRect(0, 0, size, size)

  const drawNeedleFan = (ox: number, oy: number, dirAngle: number, len: number, count: number, depthFade: number) => {
    for (let i = 0; i < count; i++) {
      const spread = ((i / Math.max(1, count - 1)) - 0.5) * 1.65 + (rand() - 0.5) * 0.25
      const a = dirAngle + spread
      const nLen = len * (0.62 + rand() * 0.52)
      const ex = ox + Math.cos(a) * nLen
      const ey = oy + Math.sin(a) * nLen
      const cx = ox + Math.cos(a + (rand() - 0.5) * 0.22) * nLen * 0.52
      const cy = oy + Math.sin(a + (rand() - 0.5) * 0.22) * nLen * 0.52

  // Layered natural alpine spruce / Douglas-fir needles (warm olive-green shadow core -> rich sunlit forest green tips)
      const r0 = Math.round(18 + depthFade * 18 + rand() * 8)
      const g0 = Math.round(32 + depthFade * 30 + rand() * 11)
      const b0 = Math.round(12 + depthFade * 10 + rand() * 5)
      const r1 = Math.round(42 + depthFade * 32 + rand() * 10)
      const g1 = Math.round(66 + depthFade * 40 + rand() * 14)
      const b1 = Math.round(22 + depthFade * 14 + rand() * 7)

      const grad = ctx.createLinearGradient(ox, oy, ex, ey)
      grad.addColorStop(0, `rgba(${r0},${g0},${b0},1)`)
      grad.addColorStop(0.65, `rgba(${Math.round((r0 + r1) * 0.5)},${Math.round((g0 + g1) * 0.5)},${Math.round((b0 + b1) * 0.5)},1)`)
      grad.addColorStop(1, `rgba(${r1},${g1},${b1},1)`)

      ctx.strokeStyle = grad
      ctx.lineWidth = 2.6 + rand() * 2.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(ox, oy)
      ctx.quadraticCurveTo(cx, cy, ex, ey)
      ctx.stroke()

      const hb = Math.round(105 + depthFade * 110)
      hctx.strokeStyle = `rgb(${hb},${hb},${hb})`
      hctx.lineWidth = 2.8
      hctx.beginPath()
      hctx.moveTo(ox, oy)
      hctx.quadraticCurveTo(cx, cy, ex, ey)
      hctx.stroke()
    }
  }

  // Secondary lateral woody twigs branching symmetrically from the central spine
  const twigs: Array<{ x0: number; y0: number; ang: number; len: number; t: number }> = []
  const spineBaseX = size * 0.5
  const spineBaseY = size - 6
  for (let i = 0; i < 8; i++) {
    const t = 0.1 + (i / 8) * 0.78
    const y0 = spineBaseY - t * (size - 38)
    const maxLen = (1 - t * 0.62) * (size * 0.44)
    twigs.push({ x0: spineBaseX, y0, ang: -Math.PI * 0.5 - (0.72 + rand() * 0.25) * (1 - t * 0.3), len: maxLen * (0.85 + rand() * 0.2), t })
    twigs.push({ x0: spineBaseX, y0, ang: -Math.PI * 0.5 + (0.72 + rand() * 0.25) * (1 - t * 0.3), len: maxLen * (0.85 + rand() * 0.2), t })
  }

  // Draw dense dark inner needles first for rich layered volume
  for (const tw of twigs) {
    for (let s = 0; s <= 4; s++) {
      const f = s / 4
      const bx = tw.x0 + Math.cos(tw.ang) * tw.len * f
      const by = tw.y0 + Math.sin(tw.ang) * tw.len * f
      drawNeedleFan(bx, by, tw.ang, 22 + (1 - f) * 12, 12, tw.t * 0.55 + f * 0.32)
    }
  }

  // Woody central stem + twig ribs painted over root joints
  ctx.strokeStyle = '#3b2b20'
  ctx.lineWidth = 7.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(spineBaseX, spineBaseY)
  ctx.lineTo(spineBaseX, 24)
  ctx.stroke()
  for (const tw of twigs) {
    ctx.lineWidth = 3.2 * (1 - tw.t * 0.45)
    ctx.beginPath()
    ctx.moveTo(tw.x0, tw.y0)
    ctx.lineTo(tw.x0 + Math.cos(tw.ang) * tw.len * 0.86, tw.y0 + Math.sin(tw.ang) * tw.len * 0.86)
    ctx.stroke()
  }

  // Brighter sunlit top needle tufts along spine & branch tips
  for (const tw of twigs) {
    const ex = tw.x0 + Math.cos(tw.ang) * tw.len * 0.92
    const ey = tw.y0 + Math.sin(tw.ang) * tw.len * 0.92
    drawNeedleFan(ex, ey, tw.ang, 22, 11, 0.78 + tw.t * 0.2)
  }
  for (let s = 0; s < 10; s++) {
    const f = 0.08 + (s / 9) * 0.88
    drawNeedleFan(spineBaseX, spineBaseY - f * (size - 34), -Math.PI * 0.5, 28 * (1 - f * 0.35), 14, 0.42 + f * 0.58)
  }

  return {
    map: finalizeTexture(c.canvas, true, 1, true),
    normalMap: heightToNormal(h.canvas, 2.2),
  }
}

/**
 * Alpha-cutout arched meadow grass blade cluster texture (base rooted at bottom uv.y = 0).
 */
function buildGrassBladeTex(seed: number) {
  const w = 256
  const h = 256
  const rand = rng(seed)
  const c = makeCanvas(w, h)
  const ctx = c.ctx
  ctx.clearRect(0, 0, w, h)

  const count = 24
  for (let i = 0; i < count; i++) {
    const bx = 26 + rand() * (w - 52)
    const lean = (bx / w - 0.5) * 95 + (rand() - 0.5) * 75
    const tipY = 18 + rand() * 110
    const bw = 6.5 + rand() * 6.5
    const g = ctx.createLinearGradient(bx, h, bx + lean, tipY)
    const tone = rand()
    g.addColorStop(0, `rgb(${18 + Math.round(tone * 12)},${44 + Math.round(tone * 18)},${26 + Math.round(tone * 10)})`)
    g.addColorStop(0.55, `rgb(${46 + Math.round(tone * 24)},${98 + Math.round(tone * 30)},${52 + Math.round(tone * 18)})`)
    g.addColorStop(1, `rgb(${102 + Math.round(tone * 38)},${146 + Math.round(tone * 28)},${76 + Math.round(tone * 22)})`)

    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(bx - bw * 0.5, h)
    ctx.quadraticCurveTo(bx + lean * 0.3, h * 0.58, bx + lean, tipY)
    ctx.quadraticCurveTo(bx + lean * 0.36 + bw * 0.35, h * 0.58, bx + bw * 0.5, h)
    ctx.closePath()
    ctx.fill()
  }

  // Subtle wild grass seed plumes on 3 tall blades
  for (let i = 0; i < 3; i++) {
    const sx = 64 + rand() * 128
    const sy = 22 + rand() * 34
    ctx.fillStyle = 'rgba(182,196,138,0.88)'
    for (let k = 0; k < 5; k++) {
      ctx.beginPath()
      ctx.ellipse(sx + (rand() - 0.5) * 10, sy + k * 7, 3.2, 6.2, (rand() - 0.5) * 0.7, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  return finalizeTexture(c.canvas, true, 1, true)
}

/**
 * Alpha-cutout botanical forest fern frond cluster texture (base rooted at bottom uv.y = 0).
 */
function buildFernTex(seed: number) {
  const size = 256
  const rand = rng(seed)
  const c = makeCanvas(size)
  const ctx = c.ctx
  ctx.clearRect(0, 0, size, size)

  const drawFrond = (baseX: number, lean: number, len: number, widthScale: number, shade: number) => {
    const tipX = baseX + lean
    const tipY = size - len
    const ctrlX = baseX + lean * 0.38
    const ctrlY = size - len * 0.58

    ctx.strokeStyle = `rgb(${26 + shade * 14},${64 + shade * 24},${34 + shade * 12})`
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(baseX, size)
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
    ctx.stroke()

    const pairs = 13
    for (let i = 1; i < pairs; i++) {
      const t = i / pairs
      const it = 1 - t
      const px = it * it * baseX + 2 * it * t * ctrlX + t * t * tipX
      const py = it * it * size + 2 * it * t * ctrlY + t * t * tipY
      const dx = 2 * it * (ctrlX - baseX) + 2 * t * (tipX - ctrlX)
      const dy = 2 * it * (ctrlY - size) + 2 * t * (tipY - ctrlY)
      const ang = Math.atan2(dy, dx)
      const pLen = Math.sin(t * Math.PI * 0.92 + 0.14) * 34 * widthScale + 5
      for (const side of [-1, 1]) {
        const pa = ang + side * (1.18 - t * 0.25)
        const ex = px + Math.cos(pa) * pLen
        const ey = py + Math.sin(pa) * pLen
        const r = Math.round(28 + shade * 22 + t * 24)
        const g = Math.round(78 + shade * 38 + t * 44)
        const b = Math.round(38 + shade * 20 + t * 18)
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.quadraticCurveTo(
          px + Math.cos(pa - side * 0.32) * pLen * 0.55,
          py + Math.sin(pa - side * 0.32) * pLen * 0.55,
          ex,
          ey,
        )
        ctx.quadraticCurveTo(
          px + Math.cos(pa + side * 0.32) * pLen * 0.55,
          py + Math.sin(pa + side * 0.32) * pLen * 0.55,
          px,
          py,
        )
        ctx.fill()
      }
    }
  }

  drawFrond(128, -58, 212, 0.92, 0.15)
  drawFrond(128, 62, 206, 0.9, 0.2)
  drawFrond(128, (rand() - 0.5) * 20, 238, 1.05, 0.65)
  return finalizeTexture(c.canvas, true, 1, true)
}

/**
 * Slender shoreline cattail reeds with subtle bioluminescent teal tips for Echoing Basin water edges.
 */
function buildReedTex(seed: number) {
  const w = 128
  const h = 256
  const rand = rng(seed)
  const c = makeCanvas(w, h)
  const ctx = c.ctx
  ctx.clearRect(0, 0, w, h)

  for (let i = 0; i < 11; i++) {
    const bx = 18 + (i / 10) * (w - 36) + (rand() - 0.5) * 10
    const lean = (bx / w - 0.5) * 28 + (rand() - 0.5) * 18
    const tipY = 14 + rand() * 88
    const g = ctx.createLinearGradient(bx, h, bx + lean, tipY)
    g.addColorStop(0, '#18382f')
    g.addColorStop(0.65, '#2b6f5c')
    g.addColorStop(1, '#5de0c4')
    ctx.strokeStyle = g
    ctx.lineWidth = 4.2 + rand() * 2.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(bx, h)
    ctx.quadraticCurveTo(bx + lean * 0.3, h * 0.55, bx + lean, tipY)
    ctx.stroke()

    if (i % 3 === 1) {
      ctx.fillStyle = '#33d8c4'
      ctx.beginPath()
      ctx.ellipse(bx + lean * 0.9, tipY + 18, 5.2, 16, lean * 0.01, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return finalizeTexture(c.canvas, true, 1, true)
}

function buildHazardStripe() {
  const c = makeCanvas(128)
  c.ctx.fillStyle = '#1b222c'
  c.ctx.fillRect(0, 0, 128, 128)
  c.ctx.fillStyle = '#d9992e'
  for (let i = -128; i < 256; i += 32) {
    c.ctx.beginPath()
    c.ctx.moveTo(i, 0)
    c.ctx.lineTo(i + 16, 0)
    c.ctx.lineTo(i - 48, 128)
    c.ctx.lineTo(i - 64, 128)
    c.ctx.closePath()
    c.ctx.fill()
  }
  const rand = rng(303)
  for (let i = 0; i < 72; i++) {
    c.ctx.fillStyle = 'rgba(18,22,26,0.32)'
    c.ctx.fillRect(rand() * 128, rand() * 128, 4 + rand() * 12, 2 + rand() * 5)
  }
  return finalizeTexture(c.canvas, true, 2)
}

function buildDecal(draw: (ctx: CanvasRenderingContext2D, s: number) => void, additive = false): {
  mat: T.MeshBasicMaterial
  tex: T.CanvasTexture
} {
  const c = makeCanvas(256)
  draw(c.ctx, 256)
  const tex = new T.CanvasTexture(c.canvas)
  tex.colorSpace = T.SRGBColorSpace
  const mat = new T.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
  })
  return { mat, tex }
}

export function createWorldMaterialPack(): WorldMaterialPack {
  const windUniforms = { uTime: { value: 0 } }

  const hullSet = buildHullSet(101, [164, 160, 152], 0.85)
  const panelSet = buildHullSet(202, [192, 188, 178], 0.55)
  const trimSet = buildHullSet(303, [74, 78, 84], 1.15)
  const stoneSet = buildStoneSet(404, [138, 134, 124], 1.1)
  const rockCliffSet = buildRockCliffSet(457)
  const obsidianSet = buildObsidianSet(505)
  const rustSet = buildRustSet(606)
  const barkSet = buildBarkSet(707)
  const opaqueFoliageSet = buildOpaqueFoliageSet(743)
  const needleSet = buildNeedleBoughSet(769)
  const grassTex = buildGrassBladeTex(811)
  const fernTex = buildFernTex(829)
  const reedTex = buildReedTex(853)
  const hazardTex = buildHazardStripe()

  const hull = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...hullSet,
    aoMapIntensity: 0.85,
    roughness: 0.48,
    metalness: 0.68,
    envMapIntensity: 1.05,
  })
  const panel = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...panelSet,
    aoMapIntensity: 0.72,
    roughness: 0.44,
    metalness: 0.56,
    envMapIntensity: 1.0,
  })
  const trim = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...trimSet,
    aoMapIntensity: 0.88,
    roughness: 0.46,
    metalness: 0.8,
    envMapIntensity: 1.12,
  })
  const stone = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...stoneSet,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.5,
  })
  const rockCliff = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...rockCliffSet,
    roughness: 0.95,
    metalness: 0.02,
    envMapIntensity: 0.46,
  })
  const obsidian = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...obsidianSet,
    roughness: 0.38,
    metalness: 0.32,
    envMapIntensity: 0.95,
  })
  const rust = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...rustSet,
    aoMapIntensity: 0.78,
    roughness: 0.86,
    metalness: 0.36,
    envMapIntensity: 0.72,
  })
  const bark = new T.MeshStandardMaterial({
    color: 0xffffff,
    ...barkSet,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.38,
  })
  const foliage = new T.MeshStandardMaterial({
    color: 0x9eb088,
    ...opaqueFoliageSet,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.28,
  })
  const needleBough = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: needleSet.map,
    normalMap: needleSet.normalMap,
    alphaTest: 0.35,
    side: T.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.26,
  })
  attachWindSway(needleBough, windUniforms, 'needle', 0.14, 1.35, 'bough')

  const grassBlade = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: grassTex,
    alphaTest: 0.3,
    side: T.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.28,
  })
  attachWindSway(grassBlade, windUniforms, 'grass', 0.2, 2.05, 'blade')

  const fernBlade = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: fernTex,
    alphaTest: 0.3,
    side: T.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.28,
  })
  attachWindSway(fernBlade, windUniforms, 'fern', 0.16, 1.65, 'blade')

  const reed = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: reedTex,
    alphaTest: 0.3,
    side: T.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    emissive: 0x163b30,
    emissiveIntensity: 0.14,
  })
  attachWindSway(reed, windUniforms, 'reed', 0.24, 1.85, 'blade')

  const hazard = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardTex,
    roughness: 0.72,
    metalness: 0.25,
  })

  // Procedural decals: Contact AO, scorch/blast weathering, moss patches, landing pad stencil, glow pool
  const aoDecal = buildDecal((ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2)
    g.addColorStop(0, 'rgba(3,6,12,0.72)')
    g.addColorStop(0.55, 'rgba(5,9,16,0.34)')
    g.addColorStop(1, 'rgba(5,9,16,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
  })
  const scorchDecal = buildDecal((ctx, s) => {
    const rand = rng(909)
    const g = ctx.createRadialGradient(s / 2, s / 2, 8, s / 2, s / 2, s / 2)
    g.addColorStop(0, 'rgba(18,8,6,0.82)')
    g.addColorStop(0.45, 'rgba(42,16,10,0.48)')
    g.addColorStop(1, 'rgba(18,8,6,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rand() * 0.3
      const len = 62 + rand() * 58
      ctx.strokeStyle = 'rgba(20,8,5,0.5)'
      ctx.lineWidth = 4 + rand() * 7
      ctx.beginPath()
      ctx.moveTo(s / 2, s / 2)
      ctx.lineTo(s / 2 + Math.cos(a) * len, s / 2 + Math.sin(a) * len)
      ctx.stroke()
    }
  })
  const mossDecal = buildDecal((ctx, s) => {
    const rand = rng(808)
    for (let i = 0; i < 26; i++) {
      const x = s / 2 + (rand() - 0.5) * 145
      const y = s / 2 + (rand() - 0.5) * 145
      const rad = 16 + rand() * 34
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad)
      g.addColorStop(0, 'rgba(32,108,68,0.44)')
      g.addColorStop(1, 'rgba(20,76,48,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  const stencilDecal = buildDecal((ctx, s) => {
    ctx.strokeStyle = 'rgba(72,232,255,0.55)'
    ctx.lineWidth = 7
    ctx.strokeRect(18, 18, s - 36, s - 36)
    ctx.strokeStyle = 'rgba(72,232,255,0.32)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(s / 2, s / 2, 74, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 4; i++) {
      ctx.save()
      ctx.translate(s / 2, s / 2)
      ctx.rotate((i * Math.PI) / 2)
      ctx.fillStyle = 'rgba(217,153,46,0.68)'
      ctx.fillRect(-18, -96, 36, 9)
      ctx.restore()
    }
  })
  const glowPool = buildDecal((ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2)
    g.addColorStop(0, 'rgba(255,212,148,0.22)')
    g.addColorStop(0.5, 'rgba(240,192,130,0.08)')
    g.addColorStop(1, 'rgba(240,192,130,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
  }, true)

  const textures = [
    hullSet.map, hullSet.normalMap, hullSet.roughnessMap, hullSet.aoMap,
    panelSet.map, panelSet.normalMap, panelSet.roughnessMap, panelSet.aoMap,
    trimSet.map, trimSet.normalMap, trimSet.roughnessMap, trimSet.aoMap,
    stoneSet.map, stoneSet.normalMap, stoneSet.roughnessMap,
    rockCliffSet.map, rockCliffSet.normalMap, rockCliffSet.roughnessMap,
    obsidianSet.map, obsidianSet.normalMap, obsidianSet.roughnessMap,
    rustSet.map, rustSet.normalMap, rustSet.roughnessMap, rustSet.aoMap,
    barkSet.map, barkSet.normalMap, barkSet.roughnessMap,
    opaqueFoliageSet.map, opaqueFoliageSet.normalMap,
    needleSet.map, needleSet.normalMap,
    grassTex, fernTex, reedTex,
    hazardTex,
    aoDecal.tex, scorchDecal.tex, mossDecal.tex, stencilDecal.tex, glowPool.tex,
  ]
  const materials: T.Material[] = [
    hull, panel, trim, stone, rockCliff, obsidian, rust, bark, foliage,
    needleBough, grassBlade, fernBlade, reed, hazard,
    aoDecal.mat, scorchDecal.mat, mossDecal.mat, stencilDecal.mat, glowPool.mat,
  ]

  return {
    hull, panel, trim, stone, rockCliff, obsidian, rust, bark, foliage,
    needleBough, grassBlade, fernBlade, reed, hazard, windUniforms,
    aoDecalMat: aoDecal.mat,
    scorchDecalMat: scorchDecal.mat,
    mossDecalMat: mossDecal.mat,
    stencilDecalMat: stencilDecal.mat,
    glowPoolMat: glowPool.mat,
    textures,
    materials,
    dispose() {
      textures.forEach((t) => t.dispose())
      materials.forEach((m) => m.dispose())
    },
  }
}

/**
 * Generates a procedural PMREM environment map with atmospheric horizon glow, sunlit clouds,
 * and muted forest/water ground bounce so metallic bevels, obsidian & glass reflect naturally.
 */
export function createProceduralEnvMap(renderer: T.WebGLRenderer): T.Texture {
  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envScene = new T.Scene()
  envScene.background = new T.Color(0x162b40)
  const skyGeo = new T.SphereGeometry(20, 24, 16)
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float y = vDir.y;
        vec3 bot = vec3(0.11, 0.095, 0.075);
        vec3 hor = vec3(0.52, 0.60, 0.70);
        vec3 top = vec3(0.12, 0.28, 0.56);
        vec3 col = y > 0.0 ? mix(hor, top, pow(max(y, 0.0001), 0.58)) : mix(hor, bot, pow(max(-y, 0.0001), 0.5));
        if (y > 0.04) {
          vec2 cp = vDir.xz / (y + 0.25) * 1.4;
          float cl = smoothstep(0.48, 0.78, vnoise(cp) * 0.65 + vnoise(cp * 2.3) * 0.35);
          col = mix(col, vec3(0.95, 0.90, 0.80), cl * 0.42 * smoothstep(0.04, 0.22, y));
        }
        vec3 sunDir = normalize(vec3(0.62, 0.46, -0.64));
        float sd = max(dot(vDir, sunDir), 0.0);
        col += vec3(1.0, 0.88, 0.68) * (pow(max(sd, 0.0001), 10.0) * 0.65 + pow(max(sd, 0.0001), 64.0) * 2.8);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  const sky = new T.Mesh(skyGeo, skyMat)
  envScene.add(sky)
  const rt = pmrem.fromScene(envScene, 0.04)
  skyGeo.dispose()
  skyMat.dispose()
  pmrem.dispose()
  return rt.texture
}
