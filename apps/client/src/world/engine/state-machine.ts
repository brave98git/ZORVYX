import type { KrotharState, PlayerMotion } from '../../../../../packages/game/src/open-world'
import { SceneNode } from './node-tree'
import { Signal } from './signals'

export interface StateDefinition<TContext> {
  enter?: (ctx: TContext) => void
  exit?: (ctx: TContext) => void
  physicsUpdate?: (ctx: TContext, fixedDt: number) => void
  update?: (ctx: TContext, dt: number) => void
}

export interface StateChangedPayload<TState extends string> {
  from: TState | null
  to: TState
}

/**
 * Typed Godot-style StateMachine SceneNode managing mutually exclusive states
 * with explicit enter/exit/physicsUpdate/update hooks and transition signals.
 */
export class StateMachine<TState extends string, TContext> extends SceneNode {
  readonly changed = new Signal<StateChangedPayload<TState>>()

  private readonly _ctx: TContext
  private readonly _states: Readonly<Record<TState, StateDefinition<TContext>>>
  private _current: TState
  private _previous: TState | null = null
  private _elapsed = 0
  private _enteredInitial = false

  constructor(
    name: string,
    context: TContext,
    states: Readonly<Record<TState, StateDefinition<TContext>>>,
    initial: TState,
  ) {
    super(name)
    this._ctx = context
    this._states = states
    this._current = initial
  }

  override _ready(): void {
    if (!this._enteredInitial) {
      this._enteredInitial = true
      this._states[this._current]?.enter?.(this._ctx)
    }
  }

  override _physicsProcess(fixedDt: number): void {
    this.physicsUpdate(fixedDt)
  }

  override _process(dt: number): void {
    this.update(dt)
  }

  override _exitTree(): void {
    this.changed.clear()
  }

  get current(): TState {
    return this._current
  }

  get previous(): TState | null {
    return this._previous
  }

  get elapsed(): number {
    return this._elapsed
  }

  transition(next: TState, force = false): boolean {
    if (!force && next === this._current) return false
    const from = this._current
    this._states[from]?.exit?.(this._ctx)
    this._previous = from
    this._current = next
    this._elapsed = 0
    this._states[next]?.enter?.(this._ctx)
    this.changed.emit({ from, to: next })
    return true
  }

  physicsUpdate(fixedDt: number): void {
    if (!this._enteredInitial) {
      this._enteredInitial = true
      this._states[this._current]?.enter?.(this._ctx)
    }
    this._states[this._current]?.physicsUpdate?.(this._ctx, fixedDt)
  }

  update(dt: number): void {
    if (!this._enteredInitial) {
      this._enteredInitial = true
      this._states[this._current]?.enter?.(this._ctx)
    }
    this._elapsed += dt
    this._states[this._current]?.update?.(this._ctx, dt)
  }
}

/* -------------------------------------------------------------------------- */
/*  Player Locomotion StateMachine                                            */
/* -------------------------------------------------------------------------- */

export type PlayerLocomotionState = 'idle' | 'walk' | 'run' | 'crouch' | 'air' | 'glide' | 'dash' | 'stasis'

export interface PlayerLocomotionContext {
  motion: PlayerMotion
  isMoving: boolean
  isCrouching: boolean
  isWalking: boolean
  animSpeedTarget: number
  fovTarget: number
  wingsVisible: boolean
}

const DEFAULT_PLAYER_STATES: Readonly<Record<PlayerLocomotionState, StateDefinition<PlayerLocomotionContext>>> = {
  idle: {
    enter: (ctx) => {
      ctx.motion = 'idle'
      ctx.animSpeedTarget = 0
      ctx.wingsVisible = false
    },
  },
  walk: {
    enter: (ctx) => {
      ctx.motion = 'walk'
      ctx.animSpeedTarget = 1.8
      ctx.wingsVisible = false
    },
  },
  run: {
    enter: (ctx) => {
      ctx.motion = 'run'
      ctx.animSpeedTarget = 4.4
      ctx.wingsVisible = false
    },
  },
  crouch: {
    enter: (ctx) => {
      ctx.motion = 'crouch'
      ctx.wingsVisible = false
    },
    physicsUpdate: (ctx) => {
      ctx.animSpeedTarget = ctx.isMoving ? 1.2 : 0
    },
  },
  air: {
    enter: (ctx) => {
      ctx.wingsVisible = false
      ctx.motion = ctx.isMoving ? (ctx.isWalking ? 'walk' : 'run') : 'idle'
      ctx.animSpeedTarget = ctx.isMoving ? 2.2 : 0
    },
    physicsUpdate: (ctx) => {
      ctx.motion = ctx.isMoving ? (ctx.isWalking ? 'walk' : 'run') : 'idle'
      ctx.animSpeedTarget = ctx.isMoving ? 2.2 : 0
    },
  },
  glide: {
    enter: (ctx) => {
      ctx.motion = 'glide'
      ctx.animSpeedTarget = 1.4
      ctx.wingsVisible = true
    },
    exit: (ctx) => {
      ctx.wingsVisible = false
    },
  },
  dash: {
    enter: (ctx) => {
      ctx.motion = 'dash'
      ctx.animSpeedTarget = 4.8
      ctx.wingsVisible = false
    },
  },
  stasis: {
    enter: (ctx) => {
      ctx.motion = 'idle'
      ctx.animSpeedTarget = 0
      ctx.wingsVisible = false
    },
  },
}

export function createPlayerLocomotionMachine(
  context: PlayerLocomotionContext,
  initial: PlayerLocomotionState = 'idle',
): StateMachine<PlayerLocomotionState, PlayerLocomotionContext> {
  return new StateMachine('PlayerLocomotionFSM', context, DEFAULT_PLAYER_STATES, initial)
}

/* -------------------------------------------------------------------------- */
/*  AI Krothar Visual Behavior StateMachine                                   */
/* -------------------------------------------------------------------------- */

export type KrotharBehaviorState = KrotharState

export interface KrotharBehaviorContext {
  auraPulseRate: number
  auraPulseScale: number
  auraColorHex: number
  preferAttackClip: boolean
}

const DEFAULT_KROTHAR_STATES: Readonly<Record<KrotharBehaviorState, StateDefinition<KrotharBehaviorContext>>> = {
  prowl: {
    enter: (ctx) => {
      ctx.auraPulseRate = 2.6
      ctx.auraPulseScale = 0.12
      ctx.auraColorHex = 0xff3b52
      ctx.preferAttackClip = false
    },
  },
  investigate: {
    enter: (ctx) => {
      ctx.auraPulseRate = 4.2
      ctx.auraPulseScale = 0.15
      ctx.auraColorHex = 0xff7043
      ctx.preferAttackClip = false
    },
  },
  stalk: {
    enter: (ctx) => {
      ctx.auraPulseRate = 5.6
      ctx.auraPulseScale = 0.18
      ctx.auraColorHex = 0xff3b52
      ctx.preferAttackClip = false
    },
  },
  hunt: {
    enter: (ctx) => {
      ctx.auraPulseRate = 8.0
      ctx.auraPulseScale = 0.22
      ctx.auraColorHex = 0xff1e3c
      ctx.preferAttackClip = false
    },
  },
  breach: {
    enter: (ctx) => {
      ctx.auraPulseRate = 10.5
      ctx.auraPulseScale = 0.26
      ctx.auraColorHex = 0xff2248
      ctx.preferAttackClip = true
    },
  },
  retreat: {
    enter: (ctx) => {
      ctx.auraPulseRate = 3.2
      ctx.auraPulseScale = 0.1
      ctx.auraColorHex = 0xff9f43
      ctx.preferAttackClip = false
    },
  },
}

export function createKrotharStateMachine(
  context: KrotharBehaviorContext,
  initial: KrotharBehaviorState = 'prowl',
): StateMachine<KrotharBehaviorState, KrotharBehaviorContext> {
  return new StateMachine('KrotharBehaviorFSM', context, DEFAULT_KROTHAR_STATES, initial)
}
