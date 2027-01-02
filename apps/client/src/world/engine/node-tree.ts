/**
 * Lightweight SceneNode & SceneTree runner modeled after Godot's Node tree lifecycle:
 * - `_enterTree()` -> `_ready()` (once per node when entering an active tree)
 * - `_physicsProcess(fixedDt)` (fixed 1/60s accumulator with sub-step cap)
 * - `_process(dt)` (variable timestep for visuals, animation, camera, HUD)
 * - `queueFree()` (safe deferred deletion outside active traversal)
 * - Groups (`addToGroup` / `getNodesInGroup`) for decoupled batch queries
 */

let nextNodeId = 1

export class SceneNode {
  readonly id: number = nextNodeId++
  readonly name: string
  active = true

  /** @internal */
  _tree: SceneTree | null = null
  /** @internal */
  _parent: SceneNode | null = null
  /** @internal */
  readonly _children: SceneNode[] = []
  /** @internal */
  readonly _groups = new Set<string>()
  private _readyCalled = false
  private _queuedForFree = false

  constructor(name?: string) {
    this.name = name ?? this.constructor.name
  }

  _enterTree(): void {}
  _ready(): void {}
  _physicsProcess(_fixedDt: number): void {}
  _process(_dt: number): void {}
  _exitTree(): void {}

  getTree(): SceneTree | null {
    return this._tree
  }

  getParent(): SceneNode | null {
    return this._parent
  }

  getChildren(): readonly SceneNode[] {
    return this._children
  }

  getChild<T extends SceneNode = SceneNode>(name: string): T | null {
    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i]
      if (child.name === name) return child as T
    }
    return null
  }

  addChild<T extends SceneNode>(child: T): T {
    if (child._parent === this) return child
    if (child._parent) child._parent.removeChild(child)
    child._parent = this
    this._children.push(child)
    if (this._tree) {
      this._tree._attachSubtree(child)
    }
    return child
  }

  removeChild(child: SceneNode): boolean {
    const idx = this._children.indexOf(child)
    if (idx === -1) return false
    this._children.splice(idx, 1)
    if (child._tree) {
      child._tree._detachSubtree(child)
    }
    child._parent = null
    return true
  }

  addToGroup(group: string): void {
    this._groups.add(group)
    this._tree?._registerGroup(group, this)
  }

  removeFromGroup(group: string): void {
    this._groups.delete(group)
    this._tree?._unregisterGroup(group, this)
  }

  isInGroup(group: string): boolean {
    return this._groups.has(group)
  }

  queueFree(): void {
    if (this._queuedForFree) return
    this._queuedForFree = true
    if (this._tree) {
      this._tree._enqueueFree(this)
    } else if (this._parent) {
      this._parent.removeChild(this)
    }
  }

  isQueuedForFree(): boolean {
    return this._queuedForFree
  }

  /** @internal */
  _ensureReady(): void {
    if (this._readyCalled) return
    this._readyCalled = true
    this._ready()
  }
}

export interface SceneTreeOptions {
  fixedStepSec?: number
  maxFrameDtSec?: number
  maxSubSteps?: number
}

export interface SceneTreeStepResult {
  dt: number
  fixedSteps: number
  alpha: number
}

export class SceneTree {
  readonly fixedStepSec: number
  readonly maxFrameDtSec: number
  readonly maxSubSteps: number
  readonly root: SceneNode

  paused = false
  physicsPaused = false

  private _accumulator = 0
  private _disposed = false
  private readonly _groups = new Map<string, Set<SceneNode>>()
  private readonly _freeQueue: SceneNode[] = []

  constructor(options: SceneTreeOptions = {}) {
    this.fixedStepSec = options.fixedStepSec ?? 1 / 60
    this.maxFrameDtSec = options.maxFrameDtSec ?? 0.05
    this.maxSubSteps = options.maxSubSteps ?? 5
    this.root = new SceneNode('Root')
    this.root._tree = this
    this.root._enterTree()
    this.root._ensureReady()
  }

  /** @internal */
  _attachSubtree(node: SceneNode): void {
    node._tree = this
    for (const g of node._groups) {
      this._registerGroup(g, node)
    }
    node._enterTree()
    // Children enter before parent's _ready(), matching Godot's readiness order.
    for (let i = 0; i < node._children.length; i++) {
      this._attachSubtree(node._children[i])
    }
    node._ensureReady()
  }

  /** @internal */
  _detachSubtree(node: SceneNode): void {
    for (let i = node._children.length - 1; i >= 0; i--) {
      this._detachSubtree(node._children[i])
    }
    node._exitTree()
    for (const g of node._groups) {
      this._unregisterGroup(g, node)
    }
    node._tree = null
  }

  /** @internal */
  _registerGroup(group: string, node: SceneNode): void {
    let set = this._groups.get(group)
    if (!set) {
      set = new Set()
      this._groups.set(group, set)
    }
    set.add(node)
  }

  /** @internal */
  _unregisterGroup(group: string, node: SceneNode): void {
    const set = this._groups.get(group)
    if (!set) return
    set.delete(node)
    if (set.size === 0) this._groups.delete(group)
  }

  /** @internal */
  _enqueueFree(node: SceneNode): void {
    this._freeQueue.push(node)
  }

  getNodesInGroup<T extends SceneNode = SceneNode>(group: string): T[] {
    const set = this._groups.get(group)
    if (!set) return []
    return Array.from(set) as T[]
  }

  getInterpolationAlpha(): number {
    return this._accumulator / this.fixedStepSec
  }

  flushDeferred(): void {
    if (this._freeQueue.length === 0) return
    const batch = this._freeQueue.splice(0)
    for (let i = 0; i < batch.length; i++) {
      const node = batch[i]
      if (node === this.root) continue
      if (node._parent) {
        node._parent.removeChild(node)
      } else if (node._tree === this) {
        this._detachSubtree(node)
      }
    }
  }

  step(rawFrameDt: number): SceneTreeStepResult {
    if (this._disposed) return { dt: 0, fixedSteps: 0, alpha: 0 }
    const dt = Math.min(this.maxFrameDtSec, Math.max(0.001, rawFrameDt))
    this.flushDeferred()

    let fixedSteps = 0
    if (!this.paused && !this.physicsPaused) {
      this._accumulator = Math.min(this._accumulator + dt, this.fixedStepSec * this.maxSubSteps)
      while (this._accumulator >= this.fixedStepSec && fixedSteps < this.maxSubSteps) {
        this._runPhysics(this.root, this.fixedStepSec)
        this._accumulator -= this.fixedStepSec
        fixedSteps++
      }
    }

    if (!this.paused) {
      this._runProcess(this.root, dt)
    }

    this.flushDeferred()
    return { dt, fixedSteps, alpha: this._accumulator / this.fixedStepSec }
  }

  dispose(): void {
    if (this._disposed) return
    this._disposed = true
    this.flushDeferred()
    for (let i = this.root._children.length - 1; i >= 0; i--) {
      this._detachSubtree(this.root._children[i])
    }
    this.root._children.length = 0
    this.root._exitTree()
    this._groups.clear()
    this._freeQueue.length = 0
    this.root._tree = null
  }

  private _runPhysics(node: SceneNode, fixedDt: number): void {
    if (!node.active || node.isQueuedForFree()) return
    node._physicsProcess(fixedDt)
    const count = node._children.length
    for (let i = 0; i < count; i++) {
      const child = node._children[i]
      if (child) this._runPhysics(child, fixedDt)
    }
  }

  private _runProcess(node: SceneNode, dt: number): void {
    if (!node.active || node.isQueuedForFree()) return
    node._process(dt)
    const count = node._children.length
    for (let i = 0; i < count; i++) {
      const child = node._children[i]
      if (child) this._runProcess(child, dt)
    }
  }
}
