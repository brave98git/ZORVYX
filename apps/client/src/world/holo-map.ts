import {
  biomeAt,
  BIOME_META,
  EMPIRE_COLORS,
  terrainHeight,
  WATER_LEVEL,
  WORLD_HALF,
  WORLD_LANDMARKS,
  WORLD_SIZE,
  type OpenWorldPublicState,
} from '../../../../packages/game/src/open-world'

export function renderHoloMap(
  canvas: HTMLCanvasElement,
  state: OpenWorldPublicState,
  selfPos: { x: number; y: number; z: number; yaw: number },
  cache: { terrain?: HTMLCanvasElement; seed?: number },
  now: number,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Pre-render deterministic biome elevation map once per seed (fast!)
  if (!cache.terrain || cache.seed !== state.seed) {
    const off = document.createElement('canvas')
    off.width = 160
    off.height = 160
    const octx = off.getContext('2d')!
    const img = octx.createImageData(160, 160)
    const colorMap: Record<string, [number, number, number]> = {
      canopy: [22, 66, 54],
      foundry: [68, 52, 42],
      basin: [24, 62, 82],
      monoliths: [48, 42, 78],
      caldera: [68, 28, 34],
    }
    for (let j = 0; j < 160; j++) {
      for (let i = 0; i < 160; i++) {
        const wx = (i / 159) * WORLD_SIZE - WORLD_HALF
        const wz = (j / 159) * WORLD_SIZE - WORLD_HALF
        const y = terrainHeight(wx, wz, state.seed)
        const b = biomeAt(wx, wz, state.seed)
        const [r, g, bl] = y <= WATER_LEVEL ? [14, 74, 102] : colorMap[b]
        const shade = Math.max(0.6, Math.min(1.38, 0.72 + y * 0.028))
        const contour = Math.abs(Math.sin(y * 1.4)) > 0.96 ? 18 : 0
        const idx = (j * 160 + i) * 4
        img.data[idx] = Math.min(255, r * shade + contour)
        img.data[idx + 1] = Math.min(255, g * shade + contour * 1.2)
        img.data[idx + 2] = Math.min(255, bl * shade + contour * 1.4)
        img.data[idx + 3] = 255
      }
    }
    octx.putImageData(img, 0, 0)
    cache.terrain = off
    cache.seed = state.seed
  }

  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(cache.terrain, 0, 0, w, h)

  // Subtle holographic radar grid
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.14)'
  ctx.lineWidth = 1
  for (let i = 1; i < 8; i++) {
    const p = (i / 8) * w
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, h)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(w, p)
    ctx.stroke()
  }

  const toX = (x: number) => ((x + WORLD_HALF) / WORLD_SIZE) * w
  const toZ = (z: number) => ((z + WORLD_HALF) / WORLD_SIZE) * h
  const scale = w / WORLD_SIZE

  // Empire sector rings, cloak domes, and decoys
  for (const s of state.structures) {
    if (s.fracturedAt > 0) continue
    const sx = toX(s.x)
    const sz = toZ(s.z)
    const css = EMPIRE_COLORS[s.color].css
    if (s.type === 'beacon') {
      ctx.save()
      ctx.fillStyle = `${css}1a`
      ctx.strokeStyle = css
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(sx, sz, 36 * scale, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = css
      ctx.beginPath()
      ctx.arc(sx, sz, 4.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    } else if (s.type === 'cloak_dome') {
      ctx.save()
      ctx.setLineDash([4, 3])
      ctx.strokeStyle = `${css}cc`
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(sx, sz, 15 * scale, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    } else if (s.type === 'decoy') {
      const pulse = ((now / 700) % 1) * 18 * scale
      ctx.strokeStyle = 'rgba(255, 179, 71, 0.8)'
      ctx.beginPath()
      ctx.arc(sx, sz, pulse + 3, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      ctx.fillStyle = `${css}cc`
      ctx.fillRect(sx - 1.5, sz - 1.5, 3, 3)
    }
  }

  // Landmarks
  ctx.font = '600 10px "Plus Jakarta Sans", sans-serif'
  ctx.textAlign = 'center'
  for (const lm of WORLD_LANDMARKS) {
    const lx = toX(lm.x)
    const lz = toZ(lm.z)
    const acc = BIOME_META[lm.biome].accent
    ctx.fillStyle = 'rgba(6, 12, 20, 0.78)'
    const tw = ctx.measureText(lm.name).width + 10
    ctx.beginPath()
    ctx.roundRect(lx - tw / 2, lz + 6, tw, 15, 4)
    ctx.fill()
    ctx.fillStyle = acc
    ctx.beginPath()
    ctx.arc(lx, lz, 3.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillText(lm.name, lx, lz + 16.5)
  }

  // Squad pings
  for (const pg of state.pings) {
    const px = toX(pg.x)
    const pz = toZ(pg.z)
    const css = EMPIRE_COLORS[pg.color].css
    const r = 6 + ((now / 500) % 1) * 14
    ctx.strokeStyle = css
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(px, pz, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = css
    ctx.fillText(pg.label, px, pz - 8)
  }

  // Krothar last-heard disturbance ripple (fair audio intel — not cheap wallhack!)
  const age = now - state.krothar.lastPulseAt
  if (age < 12000) {
    const alpha = Math.max(0.15, 1 - age / 12000)
    const kx = toX(state.krothar.lastPulseX)
    const kz = toZ(state.krothar.lastPulseZ)
    const ring = 8 + ((now / 900) % 1) * (state.isEclipse ? 34 : 24)
    ctx.strokeStyle = `rgba(255, 74, 88, ${alpha * 0.9})`
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(kx, kz, ring, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = `rgba(255, 90, 108, ${alpha})`
    ctx.fillText('KROTHAR SIGNAL', kx, kz - 10)
  }

  // Allied players
  for (const p of state.players) {
    if (p.id === state.selfId) continue
    const px = toX(p.x)
    const pz = toZ(p.z)
    ctx.fillStyle = EMPIRE_COLORS[p.empireColor].css
    ctx.beginPath()
    ctx.arc(px, pz, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#eaf6ff'
    ctx.fillText(p.name, px, pz - 7)
  }

  // Self player + heat radius + view cone
  const me = state.players.find((p) => p.id === state.selfId)
  const mx = toX(selfPos.x)
  const mz = toZ(selfPos.z)
  if (me && me.heat > 5) {
    ctx.strokeStyle = me.cloaked ? 'rgba(56, 232, 255, 0.5)' : 'rgba(255, 179, 71, 0.65)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(mx, mz, (10 + me.heat * 0.45) * scale, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.save()
  ctx.translate(mx, mz)
  ctx.rotate(-selfPos.yaw)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, 26, -Math.PI * 0.5 - 0.48, -Math.PI * 0.5 + 0.48)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#38e8ff'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
