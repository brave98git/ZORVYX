import { soundEnabled } from './audio'

export type BgmMode = 'off' | 'home' | 'lobby'
export type BgmTrack = 'mystery' | 'aether' | 'chaos'

export const BGM_TRACKS: Array<{ id: BgmTrack; label: string; desc: string }> = [
  { id: 'mystery', label: 'Oakwood', desc: 'Dark orchestral mystery' },
  { id: 'aether', label: 'Aether', desc: 'Futuristic sci-fi pulse' },
  { id: 'chaos', label: 'Chaos', desc: 'Heavy industrial Krothar mayhem' },
]

// ── Track 1: Oakwood Mystery (Dm9 -> Bbmaj7 -> Fmaj7 -> C6/E) ───────────────
const MYSTERY_CHORDS = [
  { root: 73.42, pad: [146.83, 174.61, 220.0, 261.63, 329.63], arp: [293.66, 349.23, 440.0, 523.25, 659.25] },
  { root: 58.27, pad: [116.54, 146.83, 174.61, 220.0, 293.66], arp: [233.08, 293.66, 349.23, 440.0, 587.33] },
  { root: 87.31, pad: [174.61, 220.0, 261.63, 329.63], arp: [261.63, 329.63, 349.23, 440.0, 523.25] },
  { root: 82.41, pad: [130.81, 164.81, 196.0, 220.0, 261.63], arp: [261.63, 329.63, 392.0, 440.0, 523.25] },
]
const MYSTERY_MELODY: Array<number | null> = [
  587.33, null, 523.25, null, 440.0, null, null, 349.23,
  392.0, null, 440.0, null, 523.25, null, null, null,
  659.25, null, 587.33, null, 523.25, null, 440.0, null,
  392.0, null, 329.63, null, 293.66, null, null, null,
]

// ── Track 2: Aether Sci-Fi Pulse (Am -> Fmaj7 -> G6 -> Em7) ─────────────────
const AETHER_CHORDS = [
  { root: 55.0, pad: [110.0, 164.81, 220.0, 261.63, 329.63], arp: [220.0, 261.63, 329.63, 440.0, 523.25, 659.25] },
  { root: 43.65, pad: [130.81, 174.61, 220.0, 261.63, 329.63], arp: [261.63, 329.63, 349.23, 440.0, 523.25] },
  { root: 49.0, pad: [146.83, 196.0, 246.94, 329.63], arp: [246.94, 293.66, 392.0, 493.88, 587.33] },
  { root: 41.2, pad: [123.47, 164.81, 196.0, 246.94, 293.66], arp: [246.94, 293.66, 329.63, 392.0, 493.88] },
]

// ── Track 3: Krothar Chaos (D Phrygian Dominant + tritones!) ────────────────
const CHAOS_BASS = [73.42, 73.42, 77.78, 73.42, 103.83, 73.42, 77.78, 92.5]
const CHAOS_STABS = [
  [146.83, 155.56, 207.65, 293.66], // D + Eb + Ab tritone!
  [146.83, 185.0, 220.0, 311.13],   // D + F# + A + Eb!
  [155.56, 207.65, 233.08, 311.13], // Eb + Ab + Bb + Eb!
]

let mode: BgmMode = 'off'
const savedTrack = localStorage.getItem('zorvyx-bgm-track') as BgmTrack | null
let track: BgmTrack = savedTrack && ['mystery', 'aether', 'chaos'].includes(savedTrack) ? savedTrack : 'mystery'
let ctx: AudioContext | null = null
let master: GainNode | null = null
let padFilter: BiquadFilterNode | null = null
let delayIn: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
let unlocked = false
let bgmEnabled = localStorage.getItem('zorvyx-bgm') !== 'off'
let stepTimer: number | undefined
let stepIdx = 0
let chordIdx = 0
let padNodes: OscillatorNode[] = []
let menuOpen = false
let dockEl: HTMLDivElement | null = null
let toggleBtn: HTMLButtonElement | null = null
let popoverEl: HTMLDivElement | null = null

export function isBgmEnabled() {
  return bgmEnabled
}

export function getBgmTrack(): BgmTrack {
  return track
}

export function setBgmEnabled(on: boolean) {
  bgmEnabled = on
  localStorage.setItem('zorvyx-bgm', on ? 'on' : 'off')
  syncGain()
  updateUi()
}

export function setBgmTrack(next: BgmTrack) {
  track = next
  localStorage.setItem('zorvyx-bgm-track', next)
  stepIdx = 0
  chordIdx = 0
  stopPad()
  if (!bgmEnabled) {
    bgmEnabled = true
    localStorage.setItem('zorvyx-bgm', 'on')
  }
  unlockFromGesture()
  syncGain()
  updateUi()
  if (mode !== 'off') scheduleLoop()
}

function shouldPlay() {
  return bgmEnabled && soundEnabled() && mode !== 'off' && !document.hidden
}

function syncGain() {
  if (!ctx || !master) return
  const base = track === 'chaos' ? 0.34 : track === 'aether' ? 0.33 : 0.32
  const target = shouldPlay() ? (mode === 'lobby' ? base + 0.04 : base) : 0
  master.gain.setTargetAtTime(target, ctx.currentTime, 0.25)
}

function ensureUi() {
  if (dockEl) return dockEl
  const dock = document.createElement('div')
  dock.id = 'zorvyx-bgm-dock'
  Object.assign(dock.style, {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    zIndex: '50',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '8px',
    fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
  })

  const pop = document.createElement('div')
  pop.id = 'zorvyx-bgm-pop'
  Object.assign(pop.style, {
    display: 'none',
    flexDirection: 'column',
    gap: '6px',
    minWidth: '210px',
    padding: '10px',
    borderRadius: '14px',
    border: '1px solid rgba(112, 224, 255, 0.32)',
    background: 'rgba(8, 17, 28, 0.92)',
    backdropFilter: 'blur(14px)',
    boxShadow: '0 14px 36px rgba(0,0,0,0.5)',
    color: '#eaf6ff',
  })

  const title = document.createElement('div')
  title.textContent = 'SOUNDTRACK'
  Object.assign(title.style, {
    fontSize: '9px',
    fontWeight: '800',
    letterSpacing: '0.16em',
    color: '#88dcf4',
    padding: '2px 4px',
  })
  pop.append(title)

  for (const t of BGM_TRACKS) {
    const row = document.createElement('button')
    row.type = 'button'
    row.dataset.bgmTrack = t.id
    Object.assign(row.style, {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: '2px',
      padding: '8px 10px',
      borderRadius: '9px',
      border: '1px solid rgba(255,255,255,0.14)',
      background: 'rgba(20, 36, 54, 0.72)',
      color: '#eaf6ff',
      cursor: 'pointer',
      textAlign: 'left',
    })
    row.innerHTML = `<strong style="font-size:12px">${t.label}</strong><small style="font-size:10px;color:#9fc6d8">${t.desc}</small>`
    row.onclick = (e) => {
      e.stopPropagation()
      setBgmTrack(t.id)
    }
    pop.append(row)
  }

  const muteBtn = document.createElement('button')
  muteBtn.type = 'button'
  muteBtn.id = 'zorvyx-bgm-mute'
  Object.assign(muteBtn.style, {
    marginTop: '2px',
    padding: '7px 10px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.18)',
    background: 'rgba(255,255,255,0.06)',
    color: '#dff4ff',
    fontSize: '11px',
    fontWeight: '700',
    cursor: 'pointer',
  })
  muteBtn.onclick = (e) => {
    e.stopPropagation()
    unlockFromGesture()
    setBgmEnabled(!bgmEnabled)
  }
  pop.append(muteBtn)

  const btn = document.createElement('button')
  btn.id = 'zorvyx-bgm-btn'
  btn.type = 'button'
  btn.setAttribute('aria-label', 'Soundtrack and music selector')
  Object.assign(btn.style, {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    padding: '8px 14px',
    borderRadius: '999px',
    border: '1px solid rgba(112, 224, 255, 0.38)',
    background: 'rgba(9, 19, 32, 0.84)',
    backdropFilter: 'blur(12px)',
    color: '#eaf6ff',
    font: '700 12px "Plus Jakarta Sans", system-ui, sans-serif',
    letterSpacing: '0.03em',
    cursor: 'pointer',
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  })
  btn.onclick = (e) => {
    e.stopPropagation()
    unlockFromGesture()
    menuOpen = !menuOpen
    updateUi()
  }

  document.addEventListener('click', (e) => {
    if (menuOpen && dockEl && !dockEl.contains(e.target as Node)) {
      menuOpen = false
      updateUi()
    }
  })

  dock.append(pop, btn)
  document.body.append(dock)
  dockEl = dock
  popoverEl = pop
  toggleBtn = btn
  updateUi()
  return dock
}

function updateUi() {
  if (!dockEl || !toggleBtn || !popoverEl) return
  const show = mode === 'home' || mode === 'lobby'
  dockEl.style.display = show ? 'flex' : 'none'
  if (!show) menuOpen = false
  popoverEl.style.display = menuOpen && show ? 'flex' : 'none'
  const active = bgmEnabled && soundEnabled()
  const meta = BGM_TRACKS.find((t) => t.id === track) ?? BGM_TRACKS[0]
  toggleBtn.textContent = active ? `♪ ${meta.label} ▾` : '♪ Music Off ▾'
  toggleBtn.style.borderColor =
    active && track === 'chaos' ? 'rgba(255, 86, 102, 0.72)' : 'rgba(112, 224, 255, 0.38)'
  toggleBtn.style.opacity = active ? '1' : '0.72'

  popoverEl.querySelectorAll<HTMLButtonElement>('[data-bgm-track]').forEach((row) => {
    const sel = row.dataset.bgmTrack === track && active
    const chaos = row.dataset.bgmTrack === 'chaos'
    row.style.borderColor = sel ? (chaos ? '#ff5a6e' : '#38e8ff') : 'rgba(255,255,255,0.14)'
    row.style.background = sel
      ? chaos
        ? 'rgba(110, 20, 34, 0.85)'
        : 'rgba(18, 68, 92, 0.85)'
      : 'rgba(20, 36, 54, 0.72)'
  })
  const muteBtn = popoverEl.querySelector<HTMLButtonElement>('#zorvyx-bgm-mute')
  if (muteBtn) muteBtn.textContent = active ? 'Mute Music' : 'Unmute Music'
}

function buildGraph() {
  if (ctx) return
  try {
    const c = new AudioContext()
    const m = c.createGain()
    m.gain.value = 0

    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.knee.value = 10
    comp.ratio.value = 6

    const dIn = c.createGain()
    dIn.gain.value = 0.42
    const delayL = c.createDelay(1.0)
    delayL.delayTime.value = 0.375
    const delayR = c.createDelay(1.0)
    delayR.delayTime.value = 0.5
    const fbL = c.createGain()
    fbL.gain.value = 0.34
    const fbR = c.createGain()
    fbR.gain.value = 0.32
    const dFilt = c.createBiquadFilter()
    dFilt.type = 'lowpass'
    dFilt.frequency.value = 1850

    dIn.connect(delayL)
    delayL.connect(dFilt)
    dFilt.connect(fbL)
    fbL.connect(delayR)
    delayR.connect(fbR)
    fbR.connect(delayL)

    const panL = c.createStereoPanner()
    panL.pan.value = -0.55
    const panR = c.createStereoPanner()
    panR.pan.value = 0.55
    delayL.connect(panL).connect(m)
    delayR.connect(panR).connect(m)

    const pFilt = c.createBiquadFilter()
    pFilt.type = 'lowpass'
    pFilt.frequency.value = 560
    pFilt.Q.value = 0.9
    const pGain = c.createGain()
    pGain.gain.value = 0.28
    pFilt.connect(pGain).connect(m)

    m.connect(comp).connect(c.destination)

    // White noise buffer for chaotic industrial percussion & metal hits
    const nb = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate)
    const ch = nb.getChannelData(0)
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1

    ctx = c
    master = m
    padFilter = pFilt
    delayIn = dIn
    noiseBuf = nb
  } catch {
    // Web Audio unavailable
  }
}

function stopPad() {
  for (const osc of padNodes) {
    try {
      osc.stop()
      osc.disconnect()
    } catch {
      // ignore
    }
  }
  padNodes = []
}

function triggerPadChord(chord: { root: number; pad: number[] }, durSec: number, bright = false) {
  if (!ctx || !padFilter) return
  stopPad()
  const now = ctx.currentTime
  padFilter.frequency.cancelScheduledValues(now)
  padFilter.frequency.setValueAtTime(bright ? 480 : 340, now)
  padFilter.frequency.linearRampToValueAtTime(bright ? 1150 : mode === 'lobby' ? 900 : 680, now + durSec * 0.5)
  padFilter.frequency.linearRampToValueAtTime(bright ? 500 : 360, now + durSec)

  const sub = ctx.createOscillator()
  const subG = ctx.createGain()
  sub.type = 'sine'
  sub.frequency.value = chord.root
  subG.gain.setValueAtTime(0.0001, now)
  subG.gain.linearRampToValueAtTime(0.55, now + 0.65)
  subG.gain.exponentialRampToValueAtTime(0.0001, now + durSec + 0.35)
  sub.connect(subG).connect(padFilter)
  sub.start(now)
  sub.stop(now + durSec + 0.4)
  padNodes.push(sub)

  for (const freq of chord.pad) {
    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = bright ? 'sawtooth' : detune < 0 ? 'triangle' : 'sine'
      osc.frequency.value = freq
      osc.detune.value = detune
      const peak = bright ? 0.045 : 0.075
      g.gain.setValueAtTime(0.0001, now)
      g.gain.linearRampToValueAtTime(peak, now + 0.8)
      g.gain.exponentialRampToValueAtTime(0.0001, now + durSec + 0.5)
      osc.connect(g).connect(padFilter)
      osc.start(now)
      osc.stop(now + durSec + 0.55)
      padNodes.push(osc)
    }
  }
}

function playBellNote(freq: number, vol: number, dur: number, pan = 0, type: OscillatorType = 'sine') {
  if (!ctx || !master || !delayIn) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const over = ctx.createOscillator()
  const g = ctx.createGain()
  const oG = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  over.type = 'triangle'
  over.frequency.value = freq * 2
  oG.gain.value = 0.14
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(vol, now + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  osc.connect(g)
  over.connect(oG).connect(g)
  const sp = ctx.createStereoPanner()
  sp.pan.value = pan
  g.connect(sp).connect(master)
  g.connect(delayIn)
  osc.start(now)
  over.start(now)
  osc.stop(now + dur + 0.05)
  over.stop(now + dur + 0.05)
}

function playKick(heavy = false) {
  if (!ctx || !master) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = heavy ? 'sawtooth' : 'sine'
  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.frequency.value = heavy ? 280 : 180
  osc.frequency.setValueAtTime(heavy ? 135 : 92, now)
  osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.18 : 0.22))
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(heavy ? 0.42 : 0.26, now + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.22 : 0.32))
  osc.connect(filt).connect(g).connect(master)
  osc.start(now)
  osc.stop(now + 0.34)
}

function playChaosNoise(vol: number, highpass = 1200, dur = 0.08, pan = 0) {
  if (!ctx || !master || !noiseBuf) return
  const now = ctx.currentTime
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  const filt = ctx.createBiquadFilter()
  filt.type = highpass > 800 ? 'highpass' : 'bandpass'
  filt.frequency.value = highpass
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, now)
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  const sp = ctx.createStereoPanner()
  sp.pan.value = pan
  src.connect(filt).connect(g).connect(sp).connect(master)
  src.start(now)
  src.stop(now + dur + 0.02)
}

function playChaosStab(notes: number[], vol = 0.095) {
  if (!ctx || !master || !delayIn) return
  const now = ctx.currentTime
  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.frequency.setValueAtTime(2400, now)
  filt.frequency.exponentialRampToValueAtTime(340, now + 0.26)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(vol, now + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.29)
  filt.connect(g).connect(master)
  g.connect(delayIn)
  for (const f of notes) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    o.detune.value = (Math.random() - 0.5) * 28 // gritty unstable detune!
    o.connect(filt)
    o.start(now)
    o.stop(now + 0.32)
  }
}

function scheduleLoop() {
  if (stepTimer !== undefined) {
    window.clearTimeout(stepTimer)
    stepTimer = undefined
  }
  if (!unlocked || !ctx || mode === 'off') return

  const tick = () => {
    if (!ctx || mode === 'off') return
    const bpm =
      track === 'chaos'
        ? mode === 'lobby'
          ? 146
          : 132
        : track === 'aether'
          ? mode === 'lobby'
            ? 106
            : 94
          : mode === 'lobby'
            ? 86
            : 70
    const stepMs = (60 / bpm / 2) * 1000 // eighth notes

    if (shouldPlay() && ctx.state === 'running') {
      if (track === 'mystery') {
        const chordSteps = 16
        const local = stepIdx % chordSteps
        const chord = MYSTERY_CHORDS[chordIdx % MYSTERY_CHORDS.length]
        if (local === 0) triggerPadChord(chord, (stepMs * chordSteps) / 1000, false)
        if (mode === 'lobby' || local % 2 === 0) {
          const n = chord.arp[(stepIdx + Math.floor(stepIdx / 4)) % chord.arp.length]
          playBellNote(n * (mode === 'lobby' && local % 4 === 2 ? 2 : 1), mode === 'lobby' ? 0.08 : 0.068, 1.35, Math.sin(stepIdx * 0.8) * 0.5)
        }
        if (mode === 'home') {
          const mel = MYSTERY_MELODY[stepIdx % MYSTERY_MELODY.length]
          if (mel) playBellNote(mel, 0.095, 2.2, Math.cos(stepIdx * 0.5) * 0.3)
        }
        if (mode === 'lobby' && (local % 8 === 0 || local % 8 === 3)) playKick(false)
        stepIdx++
        if (stepIdx % chordSteps === 0) chordIdx = (chordIdx + 1) % MYSTERY_CHORDS.length
      } else if (track === 'aether') {
        const chordSteps = 16
        const local = stepIdx % chordSteps
        const chord = AETHER_CHORDS[chordIdx % AETHER_CHORDS.length]
        if (local === 0) triggerPadChord(chord, (stepMs * chordSteps) / 1000, true)
        const n = chord.arp[stepIdx % chord.arp.length]
        playBellNote(n * (local % 4 === 3 ? 2 : 1), 0.072, 0.65, Math.sin(stepIdx * 1.1) * 0.65, 'triangle')
        if (local % 4 === 0) playKick(false)
        if (local % 2 === 1) playChaosNoise(0.032, 4200, 0.045, Math.cos(stepIdx) * 0.4)
        stepIdx++
        if (stepIdx % chordSteps === 0) chordIdx = (chordIdx + 1) % AETHER_CHORDS.length
      } else {
        // ── CHAOS: aggressive Phrygian tritone stabs, heavy kicks & erratic industrial hits!
        const barStep = stepIdx % 16
        if ([0, 3, 6, 8, 11, 14].includes(barStep)) playKick(true)
        if (barStep % 2 === 1 || Math.random() < 0.25) {
          playChaosNoise(0.11, 2400 + Math.random() * 2800, 0.055 + Math.random() * 0.05, (Math.random() - 0.5) * 1.4)
        }
        if (barStep === 4 || barStep === 12) playChaosNoise(0.22, 620, 0.14, 0)
        // Driving gritty bassline
        const bf = CHAOS_BASS[stepIdx % CHAOS_BASS.length]
        playBellNote(bf, 0.16, 0.24, 0, 'sawtooth')
        // Menacing tritone brass stabs
        if ([0, 6, 10, 14].includes(barStep) || Math.random() < 0.18) {
          const stab = CHAOS_STABS[chordIdx % CHAOS_STABS.length]
          playChaosStab(stab, 0.088)
        }
        // Occasional eerie dissonant high shriek ping
        if (barStep === 15 || (Math.random() < 0.1 && barStep % 3 === 0)) {
          playBellNote(880 + Math.random() * 540, 0.06, 0.55, (Math.random() - 0.5) * 1.6, 'sawtooth')
        }
        stepIdx++
        if (stepIdx % 16 === 0) chordIdx = (chordIdx + 1) % CHAOS_STABS.length
      }
    }
    stepTimer = window.setTimeout(tick, stepMs)
  }

  tick()
}

function unlockFromGesture() {
  if (unlocked) {
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
    syncGain()
    return
  }
  unlocked = true
  buildGraph()
  if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
  syncGain()
  if (mode !== 'off') scheduleLoop()
}

export function setBgmMode(next: BgmMode) {
  ensureUi()
  if (next === mode) {
    syncGain()
    updateUi()
    return
  }
  mode = next
  updateUi()
  if (next === 'off') {
    if (stepTimer !== undefined) {
      window.clearTimeout(stepTimer)
      stepTimer = undefined
    }
    if (ctx && master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.22)
    return
  }
  if (unlocked) {
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
    syncGain()
    if (stepTimer === undefined) scheduleLoop()
  }
}

document.addEventListener('pointerdown', unlockFromGesture, { passive: true })
document.addEventListener('keydown', unlockFromGesture, { passive: true })
document.addEventListener('visibilitychange', () => syncGain())
