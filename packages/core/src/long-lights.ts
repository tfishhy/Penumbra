// Lights with a length: bars along an edge of the screen, panels and tubes.
// Their shapes, and how they are packed for the GPU (packLights in light.ts).
import type { AreaLight, EdgeLight, LightShape, OverheadLight, Side, TubeLight } from "./light.ts";

/**
 * Half the length of a bar light that spans the viewport (overhead and edge
 * lights): far longer than any screen, so its ends are never seen.
 */
export const BAR_HALF_LENGTH = 1e5;

/**
 * An area light's panel as a light shape: `along` = its width direction ×
 * half its width, half its depth across. A zero width is nudged to 0.01 px,
 * so the shape still has a direction for its depth.
 */
export function areaShape(light: AreaLight): LightShape {
  const a = (light.angle * Math.PI) / 180;
  const half = Math.max(light.width, 0.02) / 2;
  return {
    c: [light.x, light.y],
    along: [Math.cos(a) * half, Math.sin(a) * half],
    halfWidth: Math.max(light.depth, 0) / 2,
  };
}

/**
 * A tube light as a light shape: centred between its ends, `along` = half
 * the segment. A zero-length tube is nudged to 0.01 px, so it stays a bar
 * (and the pass still treats it as shaped).
 */
export function tubeShape(light: TubeLight): LightShape {
  const dx = (light.x2 - light.x1) / 2;
  const dy = (light.y2 - light.y1) / 2;
  return {
    c: [(light.x1 + light.x2) / 2, (light.y1 + light.y2) / 2],
    along: dx === 0 && dy === 0 ? [0.01, 0] : [dx, dy],
    halfWidth: 0,
  };
}

/**
 * An area light's penumbra size (the `size` of a lamp): its own `size` if
 * set, else the panel's mean half-extent, (width + depth) / 4.
 */
export function areaSize(light: AreaLight): number {
  return light.size > 0 ? light.size : (Math.max(light.width, 0) + Math.max(light.depth, 0)) / 4;
}

/**
 * A bar along a viewport edge, `offset` outside it: its centre (viewport
 * px) and its half-length vector. Right and bottom edges need the
 * viewport's size; null without it.
 */
export function edgeBar(
  side: Side,
  offset: number,
  viewport: { width: number; height: number } | null,
): { c: [number, number]; along: [number, number] } | null {
  const o = Math.max(offset, 0);
  const out = o > 0 ? -o : 0; // (not −0)
  switch (side) {
    case "top":
      return { c: [0, out], along: [BAR_HALF_LENGTH, 0] };
    case "left":
      return { c: [out, 0], along: [0, BAR_HALF_LENGTH] };
    case "right":
      return viewport ? { c: [viewport.width + o, 0], along: [0, BAR_HALF_LENGTH] } : null;
    default:
      return viewport ? { c: [0, viewport.height + o], along: [BAR_HALF_LENGTH, 0] } : null;
  }
}

/** What packLights needs of one; null where an edge's place isn't known. */
export function packLong(
  light: OverheadLight | EdgeLight | AreaLight | TubeLight,
  viewport: { width: number; height: number } | null,
): (LightShape & { size: number; fixed: number }) | null {
  const size = Math.max(light.size, 0);
  if (light.type === "tube") return { ...tubeShape(light), size, fixed: 0 };
  if (light.type === "area") return { ...areaShape(light), size: areaSize(light), fixed: 0 };
  // A bar along a viewport edge (overhead: the top), fixed to the viewport,
  // `offset` outside it.
  const bar = edgeBar(light.type === "overhead" ? "top" : light.side, light.offset, viewport);
  return bar && { ...bar, halfWidth: 0, size, fixed: 1 };
}
