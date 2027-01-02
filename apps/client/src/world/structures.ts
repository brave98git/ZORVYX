import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  BUILD_MAP,
  EMPIRE_COLORS,
  terrainHeight,
  type BuildType,
  type EmpireColor,
  type WorldStructure,
} from '../../../../packages/game/src/open-world'
import type { WorldMaterialPack } from './materials'
import { createBeamMaterial, createCloakDomeMaterial } from './shaders'

export interface StructureVisual {
  group: T.Group
  data: WorldStructure
  glowMat?: T.MeshBasicMaterial
  cloak?: ReturnType<typeof createCloakDomeMaterial>
  beam?: T.ShaderMaterial
  spinner?: T.Object3D
  doorLeft?: T.Mesh
  doorRight?: T.Mesh
  scorchDecal?: T.Mesh
  spawnAnim: number
}

// Copy primary UV -> uv1 so Three.js 0.181 aoMap actually samples panel crevice AO!
function withAo<G extends T.BufferGeometry>(geo: G): G {
  if (geo.attributes.uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', geo.attributes.uv.clone())
  }
  return geo
}

// Shared chamfered/beveled geometry cache (ultra low memory & GPU overhead!)
const geoCache = new Map<string, T.BufferGeometry>()
function rbox(w: number, h: number, d: number, r = 0.08): T.BufferGeometry {
  const key = `rb:${w}:${h}:${d}:${r}`
  let g = geoCache.get(key)
  if (!g) {
    g = withAo(new RoundedBoxGeometry(w, h, d, 2, r))
    geoCache.set(key, g)
  }
  return g
}
function cyl(rt: number, rb: number, h: number, seg = 10): T.BufferGeometry {
  const key = `cy:${rt}:${rb}:${h}:${seg}`
  let g = geoCache.get(key)
  if (!g) {
    g = withAo(new T.CylinderGeometry(rt, rb, h, seg))
    geoCache.set(key, g)
  }
  return g
}
const planeGeo = new T.PlaneGeometry(1, 1)

function shadowMesh(geo: T.BufferGeometry, mat: T.Material, cast = true): T.Mesh {
  const m = new T.Mesh(geo, mat)
  m.castShadow = cast
  m.receiveShadow = true
  return m
}

function addDecal(g: T.Group, mat: T.Material, size: number, y = 0.05): T.Mesh {
  const d = new T.Mesh(planeGeo, mat)
  d.rotation.x = -Math.PI / 2
  d.position.y = y
  d.scale.set(size, size, 1)
  g.add(d)
  return d
}

function buildBracedPillars(g: T.Group, x: number, y: number, z: number, seed: number, mats: WorldMaterialPack) {
  const ground = terrainHeight(x, z, seed)
  const drop = Math.max(0, y - ground) + 1.25
  if (drop <= 0.35) return
  const pillarGeo = cyl(0.17, 0.22, drop, 8)
  const footGeo = rbox(0.68, 0.22, 0.68, 0.05)
  const collarGeo = rbox(0.5, 0.16, 0.5, 0.04)
  for (const sx of [-1.62, 1.62]) {
    for (const sz of [-1.62, 1.62]) {
      const p = shadowMesh(pillarGeo, mats.trim)
      p.position.set(sx, -drop / 2, sz)
      g.add(p)
      const collar = shadowMesh(collarGeo, mats.hull)
      collar.position.set(sx, -0.18, sz)
      g.add(collar)
      const foot = shadowMesh(footGeo, mats.stone)
      foot.position.set(sx, -drop + 0.15, sz)
      g.add(foot)
    }
  }
  // Diagonal cross-brace bar if elevated noticeably
  if (drop > 2.2) {
    const braceLen = Math.hypot(3.24, Math.min(2.6, drop - 0.6))
    const brace = shadowMesh(rbox(0.12, braceLen, 0.12, 0.03), mats.trim)
    brace.position.set(0, -1.35, -1.62)
    brace.rotation.z = Math.atan2(3.24, Math.min(2.6, drop - 0.6))
    g.add(brace)
  }
}

export function createStructureMesh(
  type: BuildType,
  colorKey: EmpireColor,
  mats: WorldMaterialPack,
  ghost = false,
  x = 0,
  y = 0,
  z = 0,
  seed = 4207,
): Omit<StructureVisual, 'data' | 'spawnAnim'> {
  const g = new T.Group()
  const hex = EMPIRE_COLORS[colorKey].hex
  const glowMat = new T.MeshBasicMaterial({
    color: hex,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  })
  // Restrained satin indicator accent for structural strips (keeps cyan/color subtle instead of flat neon!)
  const trimGlowMat = new T.MeshStandardMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: ghost ? 0.4 : 0.65,
    roughness: 0.35,
    metalness: 0.15,
    transparent: ghost,
    opacity: ghost ? 0.5 : 1,
  })
  const warmLanternMat = new T.MeshStandardMaterial({
    color: 0xffd08c,
    emissive: 0xffb95c,
    emissiveIntensity: ghost ? 0.4 : 1.45,
    roughness: 0.22,
    metalness: 0.05,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  })
  const ghostMat = new T.MeshBasicMaterial({ color: hex, wireframe: true, transparent: true, opacity: 0.48 })
  const hullMat = ghost ? ghostMat : mats.hull
  const panelMat = ghost ? ghostMat : mats.panel
  const trimMat = ghost ? ghostMat : mats.trim
  const stoneMat = ghost ? ghostMat : mats.stone
  const hazMat = ghost ? ghostMat : mats.hazard
  const cast = !ghost

  let cloak: ReturnType<typeof createCloakDomeMaterial> | undefined
  let beam: T.ShaderMaterial | undefined
  let spinner: T.Object3D | undefined
  let doorLeft: T.Mesh | undefined
  let doorRight: T.Mesh | undefined
  let scorchDecal: T.Mesh | undefined

  if (!ghost) {
    scorchDecal = addDecal(g, mats.scorchDecalMat, 5.4, 0.07)
    scorchDecal.visible = false
  }

  switch (type) {
    case 'foundation': {
      // Chamfered alloy deck with recessed cross-ribs, corner gussets, and landing stencil decal
      const slab = shadowMesh(rbox(4.02, 0.48, 4.02, 0.09), hullMat, cast)
      slab.position.y = 0.24
      const subDeck = shadowMesh(rbox(3.6, 0.14, 3.6, 0.04), trimMat, cast)
      subDeck.position.y = -0.02
      g.add(slab, subDeck)
      // Corner chamfer caps
      for (const sx of [-1.85, 1.85]) {
        for (const sz of [-1.85, 1.85]) {
          const cap = shadowMesh(rbox(0.42, 0.14, 0.42, 0.05), panelMat, cast)
          cap.position.set(sx, 0.47, sz)
          g.add(cap)
        }
      }
      // Subtle glowing trim strips on all 4 sides
      for (const sz of [-1.98, 1.98]) {
        const s = new T.Mesh(rbox(3.2, 0.05, 0.06, 0.02), trimGlowMat)
        s.position.set(0, 0.42, sz)
        g.add(s)
      }
      if (!ghost) {
        addDecal(g, mats.stencilDecalMat, 3.6, 0.495)
        addDecal(g, mats.aoDecalMat, 5.8, 0.03)
        buildBracedPillars(g, x, y, z, seed, mats)
      }
      break
    }

    case 'wall': {
      // Beveled armored wall with angled kickplate, vertical structural ribs, top fascia & corner brackets
      const body = shadowMesh(rbox(3.96, 3.56, 0.42, 0.08), hullMat, cast)
      body.position.y = 1.78
      const baseKick = shadowMesh(rbox(4.08, 0.46, 0.68, 0.08), trimMat, cast)
      baseKick.position.y = 0.23
      const topCap = shadowMesh(rbox(4.1, 0.28, 0.56, 0.07), panelMat, cast)
      topCap.position.y = 3.56
      g.add(body, baseKick, topCap)
      // 3 modular armor buttress ribs
      for (const rx of [-1.55, 0, 1.55]) {
        const rib = shadowMesh(rbox(0.28, 3.2, 0.58, 0.06), trimMat, cast)
        rib.position.set(rx, 1.75, 0)
        g.add(rib)
        const bolt = shadowMesh(rbox(0.36, 0.22, 0.64, 0.05), panelMat, cast)
        bolt.position.set(rx, 0.9, 0)
        g.add(bolt)
      }
      // Inset satin energy conduit strip + ventilation louver bars
      const strip = new T.Mesh(rbox(3.5, 0.09, 0.46, 0.03), trimGlowMat)
      strip.position.y = 2.95
      const conduit = shadowMesh(rbox(3.6, 0.1, 0.5, 0.03), trimMat, cast)
      conduit.position.y = 2.75
      g.add(strip, conduit)
      for (const lx of [-0.78, 0.78]) {
        const louver = shadowMesh(rbox(0.9, 0.42, 0.5, 0.04), trimMat, cast)
        louver.position.set(lx, 1.65, 0)
        g.add(louver)
      }
      if (!ghost) addDecal(g, mats.aoDecalMat, 4.8, 0.03)
      break
    }

    case 'glass_wall': {
      const top = shadowMesh(rbox(4.06, 0.28, 0.42, 0.06), panelMat, cast)
      top.position.y = 3.52
      const bot = shadowMesh(rbox(4.06, 0.34, 0.5, 0.06), trimMat, cast)
      bot.position.y = 0.17
      g.add(top, bot)
      for (const sx of [-1.86, 0, 1.86]) {
        const post = shadowMesh(rbox(sx === 0 ? 0.16 : 0.28, 3.6, 0.42, 0.05), trimMat, cast)
        post.position.set(sx, 1.8, 0)
        g.add(post)
      }
      // Corner gusset brackets
      for (const sx of [-1.62, 1.62]) {
        const gTop = shadowMesh(rbox(0.45, 0.16, 0.48, 0.03), hullMat, cast)
        gTop.position.set(sx, 3.25, 0)
        gTop.rotation.z = sx < 0 ? -0.65 : 0.65
        g.add(gTop)
      }
      const glass = new T.Mesh(
        new T.BoxGeometry(3.52, 3.06, 0.08),
        new T.MeshPhysicalMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.28,
          transparent: true,
          opacity: ghost ? 0.3 : 0.26,
          roughness: 0.08,
          metalness: 0.1,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      )
      glass.position.y = 1.85
      g.add(glass)
      break
    }

    case 'gate': {
      // Heavy chamfered blast archway with hazard sill, angled buttresses, sliding louvered twin doors
      const header = shadowMesh(rbox(4.18, 0.62, 0.72, 0.1), hullMat, cast)
      header.position.y = 3.45
      const sill = shadowMesh(rbox(4.12, 0.16, 0.88, 0.04), hazMat, cast)
      sill.position.y = 0.08
      g.add(header, sill)
      for (const sx of [-1.76, 1.76]) {
        const post = shadowMesh(rbox(0.56, 3.6, 0.68, 0.09), trimMat, cast)
        post.position.set(sx, 1.8, 0)
        const buttress = shadowMesh(rbox(0.32, 1.6, 0.96, 0.06), hullMat, cast)
        buttress.position.set(sx, 0.8, 0)
        const pip = new T.Mesh(rbox(0.12, 0.36, 0.72, 0.03), trimGlowMat)
        pip.position.set(sx, 2.75, 0)
        g.add(post, buttress, pip)
      }
      doorLeft = shadowMesh(rbox(1.56, 3.08, 0.2, 0.04), panelMat, cast)
      doorLeft.position.set(-0.78, 1.62, 0)
      doorRight = shadowMesh(rbox(1.56, 3.08, 0.2, 0.04), panelMat, cast)
      doorRight.position.set(0.78, 1.62, 0)
      // Recessed stripes on each door leaf
      for (const d of [doorLeft, doorRight]) {
        const bar = shadowMesh(rbox(1.2, 0.16, 0.26, 0.03), hazMat, cast)
        bar.position.y = -0.8
        d.add(bar)
      }
      const topGlow = new T.Mesh(rbox(3.0, 0.09, 0.74, 0.03), trimGlowMat)
      topGlow.position.y = 3.45
      g.add(doorLeft, doorRight, topGlow)
      if (!ghost) addDecal(g, mats.aoDecalMat, 5.2, 0.03)
      break
    }

    case 'ramp': {
      const slopeLen = 5.25
      const group = new T.Group()
      group.position.set(0, 1.62, 0)
      group.rotation.x = -0.61
      const deck = shadowMesh(rbox(3.92, 0.24, slopeLen, 0.06), hullMat, cast)
      group.add(deck)
      // Individual anti-slip beveled treads
      for (let i = -4; i <= 4; i++) {
        const tread = shadowMesh(rbox(3.45, 0.08, 0.22, 0.02), trimMat, cast)
        tread.position.set(0, 0.13, i * 0.54)
        group.add(tread)
      }
      // Side stringers + glowing guide rails
      for (const sx of [-1.84, 1.84]) {
        const stringer = shadowMesh(rbox(0.24, 0.42, slopeLen + 0.1, 0.05), panelMat, cast)
        stringer.position.set(sx, 0.14, 0)
        const rail = new T.Mesh(rbox(0.06, 0.06, slopeLen, 0.02), trimGlowMat)
        rail.position.set(sx, 0.36, 0)
        group.add(stringer, rail)
      }
      g.add(group)
      if (!ghost) buildBracedPillars(g, x, y, z, seed, mats)
      break
    }

    case 'roof': {
      const canopy = shadowMesh(rbox(4.32, 0.26, 4.32, 0.08), hullMat, cast)
      canopy.position.y = 3.68
      g.add(canopy)
      // Structural waffle ribs underneath + solar/cooling slats on top
      for (const o of [-1.3, 0, 1.3]) {
        const rib = shadowMesh(rbox(4.0, 0.18, 0.22, 0.04), trimMat, cast)
        rib.position.set(0, 3.48, o)
        const slat = shadowMesh(rbox(3.6, 0.09, 0.42, 0.03), panelMat, cast)
        slat.position.set(0, 3.84, o)
        g.add(rib, slat)
      }
      const rim = new T.Mesh(rbox(3.5, 0.06, 3.5, 0.02), trimGlowMat)
      rim.position.y = 3.55
      g.add(rim)
      break
    }

    case 'tower': {
      // Tapered steel spire column with bolted collars, 4 angled buttresses, chamfered sky-deck & 8 rail posts!
      const plinth = shadowMesh(cyl(2.1, 2.55, 0.65, 8), stoneMat, cast)
      plinth.position.y = 0.32
      const col = shadowMesh(cyl(1.05, 1.48, 6.8, 8), trimMat, cast)
      col.position.y = 3.6
      g.add(plinth, col)
      for (const ry of [1.8, 3.6, 5.4]) {
        const collar = shadowMesh(cyl(1.42, 1.42, 0.32, 8), panelMat, cast)
        collar.position.y = ry
        g.add(collar)
      }
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        const fin = shadowMesh(rbox(0.28, 3.8, 1.15, 0.06), hullMat, cast)
        fin.position.set(Math.cos(a) * 1.35, 1.85, Math.sin(a) * 1.35)
        fin.rotation.y = -a + Math.PI / 2
        g.add(fin)
      }
      const deck = shadowMesh(cyl(2.9, 2.35, 0.56, 8), hullMat, cast)
      deck.position.y = 7.12
      const rim = new T.Mesh(new T.TorusGeometry(2.85, 0.08, 8, 24), trimGlowMat)
      rim.rotation.x = Math.PI / 2
      rim.position.y = 7.42
      g.add(deck, rim)
      // Safety rail posts & top ring
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        const post = shadowMesh(cyl(0.06, 0.06, 0.92, 6), trimMat, cast)
        post.position.set(Math.cos(a) * 2.66, 7.82, Math.sin(a) * 2.66)
        g.add(post)
      }
      const topRail = shadowMesh(new T.TorusGeometry(2.66, 0.06, 6, 8), panelMat, cast)
      topRail.rotation.x = Math.PI / 2
      topRail.position.y = 8.26
      g.add(topRail)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 6.4, 0.03)
        buildBracedPillars(g, x, y, z, seed, mats)
      }
      break
    }

    case 'bunker': {
      // Armored hex vault dome with angled corner blast buttresses, recessed hatch door, vents & antenna mast
      const shell = shadowMesh(cyl(2.55, 3.15, 3.1, 6), hullMat, cast)
      shell.position.y = 1.55
      const cap = shadowMesh(cyl(1.72, 2.62, 0.95, 6), panelMat, cast)
      cap.position.y = 3.55
      g.add(shell, cap)
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        const buttress = shadowMesh(rbox(0.45, 2.3, 0.95, 0.07), trimMat, cast)
        buttress.position.set(Math.cos(a) * 2.65, 1.1, Math.sin(a) * 2.65)
        buttress.rotation.y = -a + Math.PI / 2
        buttress.rotation.x = 0.22
        g.add(buttress)
      }
      const hatchFrame = shadowMesh(rbox(1.5, 2.1, 0.45, 0.07), trimMat, cast)
      hatchFrame.position.set(0, 1.05, 2.68)
      const hatchDoor = shadowMesh(rbox(1.1, 1.7, 0.5, 0.06), hazMat, cast)
      hatchDoor.position.set(0, 1.0, 2.7)
      const slit = new T.Mesh(rbox(1.5, 0.12, 0.22, 0.03), trimGlowMat)
      slit.position.set(0, 2.38, 2.46)
      const antenna = shadowMesh(cyl(0.04, 0.08, 2.6, 6), trimMat, cast)
      antenna.position.set(0.95, 5.1, -0.5)
      const ring = new T.Mesh(new T.TorusGeometry(2.38, 0.07, 6, 6), trimGlowMat)
      ring.rotation.x = Math.PI / 2
      ring.position.y = 3.05
      g.add(hatchFrame, hatchDoor, slit, antenna, ring)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 7.6, 0.03)
        buildBracedPillars(g, x, y, z, seed, mats)
      }
      break
    }

    case 'cloak_dome': {
      // Terraced chamfered stealth generator with 3 tripod emitter arms & spinning nested crystal
      const base = shadowMesh(cyl(1.3, 1.75, 0.55, 8), trimMat, cast)
      base.position.y = 0.27
      const ped = shadowMesh(cyl(0.88, 1.15, 1.15, 8), hullMat, cast)
      ped.position.y = 1.05
      g.add(base, ped)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3
        const arm = shadowMesh(rbox(0.22, 2.0, 0.36, 0.05), panelMat, cast)
        arm.position.set(Math.cos(a) * 1.05, 1.25, Math.sin(a) * 1.05)
        arm.rotation.y = -a + Math.PI / 2
        arm.rotation.x = -0.35
        g.add(arm)
      }
      const emitterWrap = new T.Group()
      emitterWrap.position.y = 2.35
      const emitter = new T.Mesh(new T.OctahedronGeometry(0.65, 0), glowMat)
      const eRing = new T.Mesh(new T.TorusGeometry(0.95, 0.07, 6, 20), glowMat)
      emitterWrap.add(emitter, eRing)
      spinner = emitterWrap
      g.add(emitterWrap)
      const r = BUILD_MAP.cloak_dome.radius ?? 15
      cloak = createCloakDomeMaterial(hex)
      if (ghost) cloak.uniforms.uAlpha.value = 0.22
      const dome = new T.Mesh(new T.SphereGeometry(r, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.58), cloak.material)
      dome.position.y = -0.35
      g.add(dome)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 4.4, 0.03)
        addDecal(g, mats.glowPoolMat, 7.2, 0.05)
      }
      break
    }

    case 'decoy': {
      const base = shadowMesh(cyl(0.65, 1.05, 0.55, 8), trimMat, cast)
      base.position.y = 0.27
      const dish = shadowMesh(cyl(0.92, 0.45, 0.22, 12), panelMat, cast)
      dish.position.y = 0.66
      g.add(base, dish)
      const holo = new T.Group()
      const torso = new T.Mesh(new T.CapsuleGeometry(0.28, 0.82, 4, 8), glowMat)
      torso.position.y = 1.65
      const head = new T.Mesh(new T.SphereGeometry(0.26, 10, 8), glowMat)
      head.position.y = 2.48
      const pulse = new T.Mesh(new T.TorusGeometry(1.15, 0.07, 6, 24), glowMat)
      pulse.rotation.x = Math.PI / 2
      pulse.position.y = 0.9
      holo.add(torso, head, pulse)
      spinner = holo
      g.add(holo)
      if (!ghost) addDecal(g, mats.aoDecalMat, 3.0, 0.03)
      break
    }

    case 'emp_pylon': {
      const base = shadowMesh(rbox(1.75, 0.68, 1.75, 0.1), trimMat, cast)
      base.position.y = 0.34
      const mast = shadowMesh(cyl(0.22, 0.42, 4.3, 8), hullMat, cast)
      mast.position.y = 2.35
      g.add(base, mast)
      const coil = new T.Group()
      coil.position.y = 3.85
      for (const dy of [-0.55, 0, 0.55]) {
        const ring = new T.Mesh(new T.TorusGeometry(0.78 + dy * 0.28, 0.09, 8, 24), glowMat)
        ring.rotation.x = Math.PI / 2
        ring.position.y = dy
        coil.add(ring)
      }
      spinner = coil
      g.add(coil)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 3.8, 0.03)
        addDecal(g, mats.glowPoolMat, 5.2, 0.05)
      }
      break
    }

    case 'flare_trap': {
      const pad = shadowMesh(cyl(1.12, 1.38, 0.32, 8), hazMat, cast)
      pad.position.y = 0.16
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        const petal = shadowMesh(rbox(0.45, 0.22, 0.72, 0.05), trimMat, cast)
        petal.position.set(Math.cos(a) * 0.85, 0.38, Math.sin(a) * 0.85)
        petal.rotation.y = -a + Math.PI / 2
        petal.rotation.x = 0.45
        g.add(petal)
      }
      const core = new T.Mesh(new T.SphereGeometry(0.46, 14, 10), new T.MeshBasicMaterial({ color: 0xffd066 }))
      core.position.y = 0.62
      spinner = core
      g.add(pad, core)
      if (!ghost) addDecal(g, mats.aoDecalMat, 3.2, 0.03)
      break
    }

    case 'beacon': {
      // Grand multi-tiered Empire Core with chamfered dais, 4 sweeping buttress fins, nested rotating halo & sky beam!
      const tier1 = shadowMesh(cyl(2.6, 3.1, 0.56, 8), stoneMat, cast)
      tier1.position.y = 0.28
      const tier2 = shadowMesh(cyl(1.9, 2.3, 0.64, 8), trimMat, cast)
      tier2.position.y = 0.82
      g.add(tier1, tier2)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        const fin = shadowMesh(rbox(0.38, 5.8, 1.05, 0.08), hullMat, cast)
        fin.position.set(Math.cos(a) * 1.55, 3.1, Math.sin(a) * 1.55)
        fin.rotation.y = -a
        const strip = new T.Mesh(rbox(0.42, 4.4, 0.14, 0.03), glowMat)
        fin.add(strip)
        g.add(fin)
      }
      const coreWrap = new T.Group()
      coreWrap.position.y = 3.6
      const crystal = new T.Mesh(new T.OctahedronGeometry(0.75, 0), glowMat)
      crystal.scale.set(0.7, 1.55, 0.7)
      const h1 = new T.Mesh(new T.TorusGeometry(1.45, 0.09, 8, 28), glowMat)
      h1.rotation.x = Math.PI / 2
      const h2 = new T.Mesh(new T.TorusGeometry(1.12, 0.07, 8, 24), glowMat)
      h2.rotation.y = Math.PI / 3
      coreWrap.add(crystal, h1, h2)
      spinner = coreWrap
      g.add(coreWrap)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 7.6, 0.03)
        addDecal(g, mats.glowPoolMat, 10.5, 0.05)
        beam = createBeamMaterial(hex)
        beam.uniforms.uStrength.value = 0.48
        const shaft = new T.Mesh(new T.CylinderGeometry(0.45, 1.35, 145, 12, 1, true), beam)
        shaft.position.y = 72
        g.add(shaft)
      }
      break
    }

    case 'lantern': {
      const foot = shadowMesh(rbox(0.65, 0.24, 0.65, 0.05), trimMat, cast)
      foot.position.y = 0.12
      const post = shadowMesh(cyl(0.09, 0.15, 2.95, 8), hullMat, cast)
      post.position.y = 1.58
      const collar = shadowMesh(cyl(0.24, 0.2, 0.18, 8), panelMat, cast)
      collar.position.y = 2.86
      const statusRing = new T.Mesh(new T.TorusGeometry(0.22, 0.025, 6, 16), glowMat)
      statusRing.rotation.x = Math.PI / 2
      statusRing.position.y = 2.86
      const cap = shadowMesh(cyl(0.18, 0.46, 0.26, 6), trimMat, cast)
      cap.position.y = 3.68
      const lamp = new T.Mesh(new T.OctahedronGeometry(0.38, 0), warmLanternMat)
      lamp.position.y = 3.28
      spinner = lamp
      g.add(foot, post, collar, statusRing, cap, lamp)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 2.2, 0.03)
        addDecal(g, mats.glowPoolMat, 6.2, 0.05)
      }
      break
    }

    case 'relay': {
      const pad = shadowMesh(cyl(2.0, 2.35, 0.36, 12), trimMat, cast)
      pad.position.y = 0.18
      const inner = shadowMesh(cyl(1.65, 1.72, 0.4, 12), hazMat, cast)
      inner.position.y = 0.2
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        const vent = shadowMesh(rbox(0.55, 0.3, 0.72, 0.05), panelMat, cast)
        vent.position.set(Math.cos(a) * 1.9, 0.26, Math.sin(a) * 1.9)
        vent.rotation.y = -a + Math.PI / 2
        g.add(vent)
      }
      const ring = new T.Mesh(new T.TorusGeometry(1.68, 0.11, 8, 28), glowMat)
      ring.rotation.x = Math.PI / 2
      ring.position.y = 0.44
      const arrow = new T.Mesh(new T.ConeGeometry(0.65, 0.85, 4), glowMat)
      arrow.position.y = 1.1
      spinner = arrow
      g.add(pad, inner, ring, arrow)
      if (!ghost) {
        addDecal(g, mats.aoDecalMat, 5.4, 0.03)
        addDecal(g, mats.glowPoolMat, 5.6, 0.05)
      }
      break
    }

    case 'monument': {
      const base = shadowMesh(rbox(2.4, 0.48, 2.4, 0.09), stoneMat, cast)
      base.position.y = 0.24
      const plinth = shadowMesh(rbox(1.85, 0.96, 1.85, 0.08), hullMat, cast)
      plinth.position.y = 0.94
      const cap = shadowMesh(rbox(2.05, 0.22, 2.05, 0.06), trimMat, cast)
      cap.position.y = 1.48
      const crystal = new T.Mesh(new T.OctahedronGeometry(1.05, 0), glowMat)
      crystal.scale.set(0.72, 2.15, 0.72)
      crystal.position.y = 3.85
      const ring = new T.Mesh(new T.TorusGeometry(1.62, 0.08, 6, 28), glowMat)
      ring.position.y = 0
      crystal.add(ring)
      spinner = crystal
      g.add(base, plinth, cap, crystal)
      if (!ghost) addDecal(g, mats.aoDecalMat, 4.4, 0.03)
      break
    }
  }

  return { group: g, glowMat, cloak, beam, spinner, doorLeft, doorRight, scorchDecal }
}
