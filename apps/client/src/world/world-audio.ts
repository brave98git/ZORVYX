export type RecordedSfx = 'beast' | 'snarl' | 'door'

export class WorldAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private ambientGain: GainNode | null = null
  private ambientOscA: OscillatorNode | null = null
  private ambientOscB: OscillatorNode | null = null
  private ambientFilter: BiquadFilterNode | null = null
  private enabled = localStorage.getItem('zorvyx-sound') !== 'off'
  private unlocked = false
  private playRecorded?: (kind: RecordedSfx, volume: number, pan: number, rate: number) => void

  constructor(playRecorded?: (kind: RecordedSfx, volume: number, pan: number, rate: number) => void) {
    this.playRecorded = playRecorded
  }

  isEnabled() {
    return this.enabled
  }

  setEnabled(on: boolean) {
    this.enabled = on
    localStorage.setItem('zorvyx-sound', on ? 'on' : 'off')
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, 0.04)
    }
    if (on) this.playUi('click')
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {})
      return
    }
    try {
      const ctx = new AudioContext()
      const master = ctx.createGain()
      master.gain.value = this.enabled ? 0.85 : 0
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -12
      comp.ratio.value = 8
      master.connect(comp).connect(ctx.destination)

      // Subtle futuristic evolving ambient drone (shifts smoothly with biome & Eclipse!)
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 260
      const ambGain = ctx.createGain()
      ambGain.gain.value = 0.055
      const oscA = ctx.createOscillator()
      oscA.type = 'sine'
      oscA.frequency.value = 55
      const oscB = ctx.createOscillator()
      oscB.type = 'triangle'
      oscB.frequency.value = 82.41
      oscA.connect(filter)
      oscB.connect(filter)
      filter.connect(ambGain).connect(master)
      oscA.start()
      oscB.start()

      this.ctx = ctx
      this.master = master
      this.ambientGain = ambGain
      this.ambientFilter = filter
      this.ambientOscA = oscA
      this.ambientOscB = oscB
      this.unlocked = true
    } catch {
      // Restricted audio context
    }
  }

  updateAmbience(
    biome: string,
    eclipse: boolean,
    silent: boolean,
    cloaked: boolean,
  ) {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain || !this.ambientOscA || !this.ambientOscB) return
    const t = this.ctx.currentTime
    const freqMap: Record<string, [number, number]> = {
      canopy: [55, 82.41],
      basin: [61.74, 92.5],
      foundry: [49, 73.42],
      monoliths: [65.41, 98],
      caldera: [41.2, 61.74],
    }
    const [a, b] = eclipse ? [38.89, 55] : (freqMap[biome] ?? [55, 82.41])
    this.ambientOscA.frequency.setTargetAtTime(a, t, 0.8)
    this.ambientOscB.frequency.setTargetAtTime(b, t, 0.8)
    const cutoff = eclipse ? 420 : cloaked || silent ? 160 : 280
    this.ambientFilter.frequency.setTargetAtTime(cutoff, t, 0.35)
    this.ambientGain.gain.setTargetAtTime(eclipse ? 0.11 : silent ? 0.03 : 0.052, t, 0.4)
  }

  playSpatial(kind: 'roar' | 'snarl' | 'breach', x: number, z: number, lx: number, lz: number, yaw: number, volume = 1) {
    if (!this.enabled) return
    const dist = Math.hypot(x - lx, z - lz)
    if (dist > 185) return
    const att = Math.max(0.08, 1 - dist / 185)
    const dx = x - lx
    const dz = z - lz
    const rightX = Math.cos(yaw)
    const rightZ = -Math.sin(yaw)
    const pan = dist > 1 ? Math.max(-1, Math.min(1, (dx * rightX + dz * rightZ) / dist)) : 0
    const mapped: RecordedSfx = kind === 'roar' ? 'beast' : kind === 'breach' ? 'door' : 'snarl'
    if (this.playRecorded) {
      this.playRecorded(mapped, volume * att, pan, 0.92 + Math.random() * 0.14)
    } else {
      this.playUi('alert')
    }
  }

  playUi(kind: 'click' | 'build' | 'preset' | 'scan' | 'dash' | 'jump' | 'silentOn' | 'silentOff' | 'flare' | 'emp' | 'heartbeat' | 'alert') {
    if (!this.enabled || !this.ctx || !this.master) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const playTone = (freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now + delay)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + delay + dur)
      g.gain.setValueAtTime(0.0001, now + delay)
      g.gain.linearRampToValueAtTime(vol, now + delay + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur)
      osc.connect(g).connect(this.master!)
      osc.start(now + delay)
      osc.stop(now + delay + dur + 0.02)
    }

    if (kind === 'click') playTone(560, 420, 0.06, 'sine', 0.14)
    else if (kind === 'build') {
      playTone(440, 660, 0.12, 'triangle', 0.18)
      playTone(880, 1174, 0.18, 'sine', 0.12, 0.04)
    } else if (kind === 'preset') {
      playTone(220, 440, 0.25, 'triangle', 0.18)
      playTone(330, 659, 0.3, 'sine', 0.15, 0.08)
      playTone(440, 880, 0.38, 'sine', 0.14, 0.16)
    } else if (kind === 'scan') {
      playTone(1080, 320, 0.52, 'sine', 0.16)
      playTone(540, 210, 0.45, 'triangle', 0.09, 0.04)
    } else if (kind === 'dash') {
      playTone(320, 85, 0.2, 'sawtooth', 0.11)
      playTone(720, 220, 0.18, 'sine', 0.1)
    } else if (kind === 'jump') {
      playTone(180, 620, 0.28, 'sine', 0.18)
      playTone(360, 980, 0.22, 'triangle', 0.1, 0.05)
    } else if (kind === 'silentOn') {
      playTone(240, 62, 0.36, 'sine', 0.2)
    } else if (kind === 'silentOff') {
      playTone(78, 340, 0.26, 'triangle', 0.15)
    } else if (kind === 'flare') {
      playTone(960, 140, 0.55, 'sawtooth', 0.22)
      playTone(1320, 440, 0.48, 'sine', 0.18)
    } else if (kind === 'emp') {
      playTone(780, 110, 0.3, 'square', 0.12)
      playTone(1220, 240, 0.24, 'triangle', 0.12, 0.05)
    } else if (kind === 'heartbeat') {
      playTone(68, 34, 0.16, 'sine', 0.24)
      playTone(60, 30, 0.14, 'sine', 0.17, 0.16)
    } else if (kind === 'alert') {
      playTone(180, 120, 0.42, 'sawtooth', 0.15)
    }
  }

  dispose() {
    try {
      this.ambientOscA?.stop()
      this.ambientOscB?.stop()
      void this.ctx?.close()
    } catch {
      // ignore
    }
    this.ctx = null
    this.unlocked = false
  }
}
