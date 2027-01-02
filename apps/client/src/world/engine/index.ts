export { Signal, WorldSignalBus } from './signals'
export type {
  BiomeChangedPayload,
  EclipseToggledPayload,
  HeatChangedPayload,
  KrotharAlertPayload,
  ScanPulsePayload,
  SignalListener,
  StasisRebootPayload,
  StructureEventPayload,
  StructureRemovedPayload,
  ToastPayload,
  ToastTone,
  WorldEventCoordsPayload,
} from './signals'

export {
  DEFAULT_CAMERA_CONFIG,
  DEFAULT_LIGHTING_RIG,
  DEFAULT_PHYSICS_CONFIG,
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_ORDER,
  isGraphicsPresetId,
  sampleLightingRig,
} from './resources'
export type {
  CameraConfigResource,
  GraphicsPresetId,
  GraphicsPresetResource,
  LightingRigResource,
  LightingStateParams,
  PhysicsConfigResource,
  SampledLighting,
} from './resources'

export { SceneNode, SceneTree } from './node-tree'
export type { SceneTreeOptions, SceneTreeStepResult } from './node-tree'

export { StateMachine, createKrotharStateMachine, createPlayerLocomotionMachine } from './state-machine'
export type {
  KrotharBehaviorContext,
  KrotharBehaviorState,
  PlayerLocomotionContext,
  PlayerLocomotionState,
  StateChangedPayload,
  StateDefinition,
} from './state-machine'
