import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

export interface CharacterGlbSpec {
  url: string
  height: number
  rotateY?: number
  tint?: number
  roughnessScale?: number
}

export interface CharacterGlbStats {
  tris: number
  rigged: boolean
  clips: string[]
  width: number
  height: number
  depth: number
}

interface LoadedEntry {
  template: T.Group
  animations: T.AnimationClip[]
  stats: CharacterGlbStats
}

export const CHARACTER_GLBS: Record<number, CharacterGlbSpec> = {
  0: { url: '/assets/krothar.glb', height: 3.85, rotateY: -Math.PI / 2, tint: 0xc8beb6, roughnessScale: 0.92 },
  1: { url: '/assets/heroes/reid.glb', height: 1.82, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  2: { url: '/assets/heroes/kai.glb', height: 1.75, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  3: { url: '/assets/heroes/valerius.glb', height: 1.86, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  4: { url: '/assets/heroes/zane.glb', height: 1.90, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  5: { url: '/assets/heroes/elena.glb', height: 1.70, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.94 },
  6: { url: '/assets/heroes/lyra.glb', height: 1.68, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  7: { url: '/assets/heroes/seraphina.glb', height: 1.62, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
  8: { url: '/assets/heroes/chloe.glb', height: 1.58, rotateY: -Math.PI / 2, tint: 0xffffff, roughnessScale: 0.96 },
}

const cache = new Map<number, Promise<LoadedEntry>>()

function countTris(root: T.Object3D): number {
  let total = 0
  root.traverse(node => {
    if (node instanceof T.Mesh) {
      const geo = node.geometry
      if (geo.index) total += geo.index.count / 3
      else if (geo.attributes.position) total += geo.attributes.position.count / 3
    }
  })
  return Math.round(total)
}

export function loadCharacterEntry(id: number): Promise<LoadedEntry> {
  const spec = CHARACTER_GLBS[id]
  if (!spec) return Promise.reject(new Error(`No GLB configured for character ${id}`))
  const existing = cache.get(id)
  if (existing) return existing
  const promise = loader.loadAsync(spec.url).then(gltf => {
    const source = gltf.scene
    const box = new T.Box3().setFromObject(source)
    const size = box.getSize(new T.Vector3())
    const center = box.getCenter(new T.Vector3())
    const wrapper = new T.Group()
    wrapper.name = id === 0 ? 'Krothar' : `Hero${id}`
    const facing = new T.Group()
    source.position.set(-center.x, -box.min.y, -center.z)
    facing.rotation.y = spec.rotateY ?? 0
    facing.add(source)
    const pivot = new T.Group()
    const scale = spec.height / Math.max(size.y, 0.001)
    pivot.scale.setScalar(scale)
    pivot.add(facing)
    let hasSkinned = false
    source.traverse(node => {
      if (node instanceof T.SkinnedMesh) hasSkinned = true
      if (node instanceof T.Mesh) {
        node.castShadow = true
        node.receiveShadow = true
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const mat of mats) {
          if (mat instanceof T.MeshStandardMaterial) {
            const isEye = mat.name.toLowerCase().includes('eye')
            if (isEye) {
              mat.side = T.FrontSide
              mat.roughness = 0.08
              mat.metalness = 0.05
              mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 2.4)
              if (mat.map) {
                mat.map.colorSpace = T.SRGBColorSpace
                mat.map.anisotropy = 4
              }
              continue
            }
            mat.side = T.DoubleSide
            mat.roughness = T.MathUtils.clamp(mat.roughness * (spec.roughnessScale ?? 1), 0.25, 0.96)
            mat.metalness = T.MathUtils.clamp(mat.metalness, 0.02, 0.9)
            mat.envMapIntensity = 1.15
            if (mat.map) {
              mat.map.colorSpace = T.SRGBColorSpace
              mat.map.anisotropy = 4
              mat.color.setHex(spec.tint ?? 0xffffff)
            }
          }
        }
      }
    })
    wrapper.add(pivot)
    const scaledBox = new T.Box3().setFromObject(wrapper)
    const scaledSize = scaledBox.getSize(new T.Vector3())
    const animations = gltf.animations ?? []
    const stats: CharacterGlbStats = {
      tris: countTris(source),
      rigged: hasSkinned && animations.length > 0,
      clips: animations.map(a => a.name),
      width: Number(scaledSize.x.toFixed(2)),
      height: Number(scaledSize.y.toFixed(2)),
      depth: Number(scaledSize.z.toFixed(2)),
    }
    return { template: wrapper, animations, stats }
  }).catch(err => {
    cache.delete(id)
    throw err
  })
  cache.set(id, promise)
  return promise
}

export async function createCharacterGlbInstance(id: number): Promise<T.Group> {
  const entry = await loadCharacterEntry(id)
  const instance = entry.stats.rigged ? (cloneSkinned(entry.template) as T.Group) : entry.template.clone(true)
  instance.traverse(node => {
    if (node instanceof T.Mesh) {
      if (Array.isArray(node.material)) node.material = node.material.map(m => m.clone())
      else node.material = node.material.clone()
    }
  })
  instance.userData.glbId = id
  instance.userData.stats = entry.stats
  instance.userData.animations = entry.animations
  return instance
}

function stripHorizontalRootMotion(clip: T.AnimationClip): T.AnimationClip {
  const clone = clip.clone()
  for (const track of clone.tracks) {
    if (!(track instanceof T.VectorKeyframeTrack)) continue
    if (!track.name.endsWith('.position')) continue
    const bone = track.name.split('.')[0].toLowerCase()
    if (!['hip', 'hips', 'pelvis', 'root', 'boneroot', 'armature'].includes(bone)) continue
    const v = track.values
    if (v.length < 3) continue
    // Pin root bone position to frame 0 so rotated local rig axes (like Tripo's
    // BoneRoot/Hip basis) never drift or sink the character out of frame.
    const x0 = v[0]
    const y0 = v[1]
    const z0 = v[2]
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0
      v[i + 1] = y0
      v[i + 2] = z0
    }
  }
  return clone.optimize()
}

function pickClip(clips: T.AnimationClip[], want: 'idle' | 'walk' | 'run' | 'attack'): T.AnimationClip | undefined {
  const lower = clips.map(c => ({ c, n: c.name.toLowerCase() }))
  if (want === 'attack') return lower.find(x => x.n.includes('attack') || x.n.includes('strike') || x.n.includes('slash'))?.c
  if (want === 'run') return lower.find(x => x.n.includes('run'))?.c ?? lower.find(x => x.n.includes('walk'))?.c ?? clips[0]
  if (want === 'walk') return lower.find(x => x.n.includes('walk'))?.c ?? lower.find(x => x.n.includes('run'))?.c ?? clips[0]
  return lower.find(x => x.n.includes('idle') || x.n.includes('stand') || x.n.includes('wait'))?.c ?? clips[0]
}

export function animateCharacterGlb(root: T.Group, heavy = false) {
  const clips = (root.userData.animations ?? []) as T.AnimationClip[]
  const stats = root.userData.stats as CharacterGlbStats | undefined
  if (stats?.rigged && clips.length > 0) {
    const mixer = new T.AnimationMixer(root)
    root.userData.releaseAnimation=()=>{mixer.stopAllAction();mixer.uncacheRoot(root)}
    const idleClip = pickClip(clips, 'idle')
    const walkClip = pickClip(clips, 'walk')
    const runClip = pickClip(clips, 'run')
    const attackClip = pickClip(clips, 'attack')
    const actions: Record<'idle' | 'walk' | 'run' | 'attack', T.AnimationAction | undefined> = {
      idle: idleClip ? mixer.clipAction(stripHorizontalRootMotion(idleClip)) : undefined,
      walk: walkClip ? mixer.clipAction(stripHorizontalRootMotion(walkClip)) : undefined,
      run: runClip ? mixer.clipAction(stripHorizontalRootMotion(runClip)) : undefined,
      attack: attackClip ? mixer.clipAction(stripHorizontalRootMotion(attackClip)) : undefined,
    }
    let current: 'idle' | 'walk' | 'run' | 'attack' = 'idle'
    const fading=new Map<T.AnimationAction,number>()
    actions.idle?.play()
    return (dt: number, metresPerSecond: number, speedMult = 1) => {
      const next: 'idle' | 'walk' | 'run' | 'attack' =
        metresPerSecond < 0 && actions.attack ? 'attack' : metresPerSecond > 2.5 ? 'run' : metresPerSecond > 0.3 ? 'walk' : 'idle'
      if (next !== current && actions[next]) {
        const prevAct = actions[current]
        const nextAct = actions[next]!
        fading.delete(nextAct)
        nextAct.stopFading().setEffectiveWeight(1)
        nextAct.reset().setEffectiveTimeScale(speedMult).play()
        if (prevAct && prevAct !== nextAct) {
          prevAct.crossFadeTo(nextAct, 0.22, true)
          fading.set(prevAct,.22)
        }
        current = next
      } else if (actions[current]) {
        actions[current]!.setEffectiveTimeScale(speedMult)
      }
      mixer.update(dt)
      for(const [action,left] of fading){
        if(left<=dt){action.stop();fading.delete(action)}
        else fading.set(action,left-dt)
      }
    }
  }

  // Static unrigged GLB: keep feet planted firmly on the floor with subtle grounded
  // breathing only (never tilt/rock the entire statue like a sliding chess piece).
  const inner = root.children[0]
  if (!inner) return (_dt: number, _speed: number, _speedMult = 1) => {}
  const baseScale = inner.scale.x
  let clock = root.id % 13
  return (dt: number, _metresPerSecond: number, speedMult = 1) => {
    clock += dt * Math.max(0.25, speedMult)
    const breath = 1 + Math.sin(clock * (heavy ? 1.85 : 1.55)) * (heavy ? 0.014 : 0.008)
    inner.scale.set(baseScale, baseScale * breath, baseScale * (1 + (breath - 1) * 0.6))
  }
}

export function disposeCharacterGlbInstance(root: T.Group) {
  root.userData.releaseAnimation?.()
  delete root.userData.releaseAnimation
  const skeletons=new Set<T.Skeleton>()
  root.traverse(node => {
    if(node instanceof T.SkinnedMesh)skeletons.add(node.skeleton)
    if (node instanceof T.Mesh) {
      const mats = Array.isArray(node.material) ? node.material : [node.material]
      for (const mat of mats) mat.dispose()
    }
  })
  for(const skeleton of skeletons)skeleton.dispose()
}
