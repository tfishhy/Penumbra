// The public API (frozen at v0.1; see docs/api.md and ADR 0006).
// Everything else in src/ is internal and may change in any release.

export type { DayTime } from "./day.ts";
export { EMBOSS_STEP, embossShadows, keyShadowDirection } from "./emboss.ts";
export {
  type AmbientLight,
  type AreaLight,
  type BeamLight,
  type BeamShape,
  type CursorLight,
  DEFAULT_AMBIENT_LIGHT,
  DEFAULT_AREA_LIGHT,
  DEFAULT_BEAM_LIGHT,
  DEFAULT_CURSOR_LIGHT,
  DEFAULT_EDGE_LIGHT,
  DEFAULT_LIGHT,
  DEFAULT_OVERHEAD_LIGHT,
  DEFAULT_POINT_LIGHT,
  DEFAULT_SPOT_LIGHT,
  DEFAULT_TUBE_LIGHT,
  type DirectionalLight,
  type EdgeLight,
  kelvinColor,
  type Light,
  type LightInput,
  type LightPattern,
  MAX_LIGHTS,
  type OverheadLight,
  type PointLight,
  type Side,
  type SpotLight,
  type TubeLight,
} from "./light.ts";
export { MATERIAL_NAMES, MATERIALS, type Material, type MaterialName } from "./material.ts";
export { PRESET_NAMES, type Preset, type PresetName, presetLights } from "./presets.ts";
export type { Quality, QualityLevel } from "./quality.ts";
export type { FrameStats, SceneStats } from "./renderer.ts";
export {
  type BounceOptions,
  createScene,
  DEFAULT_BOUNCE,
  type FloorOptions,
  preload,
  type Scene,
  type SceneMode,
  type SceneOptions,
  type TransitionOptions,
} from "./scene.ts";
export type { GpuTimings } from "./shadow-pass.ts";
export type { Slab } from "./slab.ts";
export { THEME_LIGHTS, type Theme, type ThemeOption } from "./theme.ts";
export { sunAt } from "./time-of-day.ts";
