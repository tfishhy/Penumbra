// The part of a light's GPU record only some lights have: its pattern, its
// glare and its second colour. Loaded with the first shader that reads any.
import {
  chaseOf,
  endOf,
  LIGHT_SHAPE_FLOATS,
  type Light,
  type LightPattern,
  MAX_LIGHTS,
  type TubeLight,
} from "./light.ts";
import { parseColor } from "./material.ts";
import { outlineOf, type Point } from "./outline.ts";

/** Pattern shapes on the GPU (gobo.x). Must match GOBO_* in shadows.wgsl. */
export const PATTERN_SHAPE = { window: 1, blinds: 2, leaves: 3, water: 4, outline: 5 } as const;
/** Default cell size per pattern, px. */
export const PATTERN_SIZE = {
  window: 160,
  blinds: 28,
  leaves: 70,
  water: 90,
  outline: 80,
} as const;

export type PatternShape = keyof typeof PATTERN_SHAPE;
/** Which of them it is: holes of its own outline go before a `shape`. */
export const shapeOf = (p: LightPattern): PatternShape =>
  p.outline ? "outline" : (p.shape ?? "window");
/** One cell of it, px. */
export const cellOf = (p: LightPattern): number => Math.max(p.size ?? PATTERN_SIZE[shapeOf(p)], 2);

/** The most points the holes of one pattern have. */
const HOLE_POINTS = 32;
/** A hole of its own outline, in cells round the middle of one, and its area. */
export interface Hole {
  points: readonly Point[];
  area: number;
}
const holes = new Map<string, Hole | null>();
/** Null: it has none, or one without an area. */
export function holeOf(p: LightPattern): Hole | null {
  if (!(typeof p.outline === "string" || Array.isArray(p.outline)) || !p.outline.length)
    return null;
  const wide = Math.min(Math.max(p.open ?? 0.7, 0.02), 1);
  const key = `${wide} ${p.outline}`;
  let hole = holes.get(key);
  if (hole === undefined) {
    // (Drawn 100 wide: `outlineOf` leaves out what is less than a quarter of one.)
    const drawn = outlineOf(p.outline, 100, HOLE_POINTS);
    hole = null;
    if (drawn) {
      const k = wide / Math.max(drawn.width, drawn.height);
      const points = drawn.points.map(([x, y]) => [x * k, y * k] as const);
      const twice = points.reduce((sum, [x, y], i) => {
        const [nx, ny] = points[(i + 1) % points.length] as Point;
        return sum + x * ny - nx * y;
      }, 0);
      hole = { points, area: Math.abs(twice) / 2 };
    }
    if (holes.size > 32) holes.clear();
    holes.set(key, hole);
  }
  return hole;
}

/** How far above the page a pattern hangs at most when it isn't said, px. */
const PATTERN_FAR = 300;
/** How much of a cell it may be blurred by, not to be washed out (goboAt). */
const PATTERN_BLUR = 0.2;

/**
 * How far above the page a light's pattern hangs, px: as said, or as far as it
 * still shows. What hangs `d` up is blurred by softness · d under a sun, and by
 * size · d / (height − d) under a lamp. At 300 px the default sun, as wide as a
 * hazy sky, blurred every pattern into an even grey; near the page it doesn't.
 */
export function patternDistance(light: Exclude<Light, { type: "ambient" }>): number {
  const { pattern } = light;
  if (!pattern) return 0;
  if (pattern.distance !== undefined) return Math.max(pattern.distance, 0);
  const blur = PATTERN_BLUR * cellOf(pattern);
  const far =
    light.type === "directional"
      ? blur / Math.max(light.softness, 1e-3)
      : "height" in light
        ? (blur * light.height) / (Math.max(light.size, 1) + blur)
        : PATTERN_FAR;
  return Math.min(far, PATTERN_FAR);
}

/**
 * A light's pattern as the shader's gobo vec4 (see LightShape in common.wgsl): its
 * shape + how far it is turned, its cell, how far up it hangs, and by its shape where
 * its motion is, how much of it is open (0: as usual), or where its outline is.
 */
export function packPattern(
  pattern: LightPattern,
  by = 0,
  distance = pattern.distance ?? PATTERN_FAR,
): [number, number, number, number] {
  const turn = (((((pattern.angle ?? 0) + by) / 360) % 1) + 1) % 1;
  return [
    PATTERN_SHAPE[shapeOf(pattern)] + Math.min(turn, 0.999),
    cellOf(pattern),
    Math.max(distance, 0),
    /window|blinds/.test(shapeOf(pattern))
      ? Math.min(Math.max(pattern.open ?? 0, 0), 1)
      : (pattern.phase ?? 0),
  ];
}

// Points of patterns' outlines so far, of the lights that are being packed: from the end
// of the records for outlines backwards, as the beams' start at the front (packBeam).
let holesUsed = 0;

/** Writes a hole's points there, and returns where they are: its first point × 1024 + how many, + its area. */
function packHole(hole: Hole, shapes: Float32Array): number {
  const all = (shapes.length - MAX_LIGHTS * LIGHT_SHAPE_FLOATS) / 2;
  const first = all - holesUsed - hole.points.length;
  // (Nor where a beam's are already: all of it is 0 before the lights are packed.)
  const at = MAX_LIGHTS * LIGHT_SHAPE_FLOATS + 2 * first;
  if (first < 0 || shapes.subarray(at, at + 2 * hole.points.length).some(Boolean)) return -1;
  holesUsed += hole.points.length;
  shapes.set(hole.points.flat(), at);
  // (In 64ths: an f32 has 24 bits, and a place may take 17 of them.)
  return first * 1024 + hole.points.length + Math.min(Math.round(hole.area * 64), 63) / 64;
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
  if (at === 0) holesUsed = 0;
  if (light.type === "ambient") return;
  if (light.pattern) {
    // Across a beam, a pattern turns with it (as drawn, the light goes down).
    const by = light.type === "beam" ? light.angle - 180 : 0;
    const packed = packPattern(light.pattern, by, patternDistance(light));
    if (light.pattern.outline) {
      const hole = holeOf(light.pattern);
      packed[3] = hole ? packHole(hole, shapes) : -1;
    }
    // (One without an area, or without room, is no pattern.)
    if (packed[3] >= 0 || !light.pattern.outline) shapes.set(packed, at + 8);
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
