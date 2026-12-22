// The part of a light's GPU record only some lights have: its pattern, its
// glare and its second colour. Loaded with the first shader that reads any.
import { chaseOf, endOf, type Light, type LightPattern, type TubeLight } from "./light.ts";
import { parseColor } from "./material.ts";

/** Pattern shapes on the GPU (gobo.x). Must match GOBO_* in shadows.wgsl. */
export const PATTERN_SHAPE = { window: 1, blinds: 2, leaves: 3, water: 4 } as const;
/** Default cell size per pattern, px. */
export const PATTERN_SIZE = { window: 160, blinds: 28, leaves: 70, water: 90 } as const;

/** A light's pattern as the shader's gobo vec4 (see LightShape in common.wgsl). */
export function packPattern(pattern: LightPattern, by = 0): [number, number, number, number] {
  const turn = (((((pattern.angle ?? 0) + by) / 360) % 1) + 1) % 1;
  return [
    PATTERN_SHAPE[pattern.shape] + Math.min(turn, 0.999),
    Math.max(pattern.size ?? PATTERN_SIZE[pattern.shape], 2),
    Math.max(pattern.distance ?? 300, 0),
    pattern.phase ?? 0,
  ];
}

/**
 * Writes them into the light's shape record, which starts at `at` and is
 * zeroed. `size` is the light's own; `element`: it is an element's.
 */
export function packExtras(
  light: Light,
  size: number,
  element: boolean,
  shapes: Float32Array,
  at: number,
): void {
  if (light.type === "ambient") return;
  if (light.pattern) {
    // Across a beam, a pattern turns with it (as drawn, the light goes down).
    const by = light.type === "beam" ? light.angle - 180 : 0;
    shapes.set(packPattern(light.pattern, by), at + 8);
  }
  if (light.type !== "directional" && (light.glare ?? 0) > 0) {
    // An element glows from its outline, so its core is a thin rim.
    const core = element ? 8 : Math.max(size / 2, 6);
    const falloff = Math.min(Math.max(light.glareFalloff ?? 3, 0.5), 8);
    shapes.set([core, Math.max(light.glareSize ?? 40 + 5 * core, 1), falloff / 2], at + 12);
  }
  // (An element's is in spot.x: its bar.w says which element it is.)
  if ((light.type === "tube" || element) && chaseOf(light) > 0)
    shapes[at + (element ? 4 : 3)] = 1 + ((light as TubeLight).chasePhase ?? 0);
  const end = parseColor(endOf(light));
  if (end) shapes[at + 15] = 1 + end.reduce((code, v) => code * 256 + Math.round(v * 255), 0);
}
