import type { BiomeId, KrotharState, WorldStructure } from '../../../../../packages/game/src/open-world'

export type ToastTone = 'cyan' | 'crimson' | 'amber'

export type SignalListener<T> = [T] extends [void] ? () => void : (payload: T) => void

/**
 * Lightweight typed observer signal modeled after Godot's Signal pattern.
 * Safe against mutation during emit (iterates over a snapshot of listeners).
 */
export class Signal<T = void> {
  private readonly _listeners = new Set<(...args: unknown[]) => void>()

  connect(listener: SignalListener<T>): () => void {
    const fn = listener as (...args: unknown[]) => void
    this._listeners.add(fn)
    return () => {
      this._listeners.delete(fn)
    }
  }

  connectOnce(listener: SignalListener<T>): () => void {
    const fn = listener as (...args: unknown[]) => void
    const wrapper = (...args: unknown[]) => {
      this._listeners.delete(wrapper)
      fn(...args)
    }
    this._listeners.add(wrapper)
    return () => {
      this._listeners.delete(wrapper)
    }
  }

  disconnect(listener: SignalListener<T>): void {
    this._listeners.delete(listener as (...args: unknown[]) => void)
  }

  emit(...args: [T] extends [void] ? [] : [payload: T]): void {
    if (this._listeners.size === 0) return
    const snapshot = Array.from(this._listeners)
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i](...args)
    }
  }

  clear(): void {
    this._listeners.clear()
  }

  get listenerCount(): number {
    return this._listeners.size
  }
}

export interface BiomeChangedPayload {
  previous: BiomeId | null
  next: BiomeId
}

export interface HeatChangedPayload {
  heat: number
  cloaked: boolean
  silent: boolean
}

export interface EclipseToggledPayload {
  active: boolean
}

export interface KrotharAlertPayload {
  state: KrotharState
  distance: number
  hunted: boolean
}

export interface WorldEventCoordsPayload {
  x: number
  y: number
  z: number
  text?: string
}

export interface StructureEventPayload {
  structure: WorldStructure
}

export interface StructureRemovedPayload {
  id: string
}

export interface StasisRebootPayload {
  x: number
  y: number
  z: number
}

export interface ToastPayload {
  text: string
  tone: ToastTone
}

export interface ScanPulsePayload {
  x: number
  y: number
  z: number
  timeSec: number
}

/**
 * Decoupled open-world signal bus so simulation, rendering, audio, and HUD
 * communicate via typed events instead of reaching across nodes.
 */
export class WorldSignalBus {
  readonly biomeChanged = new Signal<BiomeChangedPayload>()
  readonly heatChanged = new Signal<HeatChangedPayload>()
  readonly eclipseToggled = new Signal<EclipseToggledPayload>()
  readonly krotharAlert = new Signal<KrotharAlertPayload>()
  readonly krotharRoar = new Signal<WorldEventCoordsPayload>()
  readonly krotharBreach = new Signal<WorldEventCoordsPayload>()
  readonly structurePlaced = new Signal<StructureEventPayload>()
  readonly structureRepaired = new Signal<StructureEventPayload>()
  readonly structureRemoved = new Signal<StructureRemovedPayload>()
  readonly playerStasisReboot = new Signal<StasisRebootPayload>()
  readonly toast = new Signal<ToastPayload>()
  readonly scanPulse = new Signal<ScanPulsePayload>()

  clearAll(): void {
    this.biomeChanged.clear()
    this.heatChanged.clear()
    this.eclipseToggled.clear()
    this.krotharAlert.clear()
    this.krotharRoar.clear()
    this.krotharBreach.clear()
    this.structurePlaced.clear()
    this.structureRepaired.clear()
    this.structureRemoved.clear()
    this.playerStasisReboot.clear()
    this.toast.clear()
    this.scanPulse.clear()
  }
}
