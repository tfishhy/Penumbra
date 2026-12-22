import { type BeamLight, beamShape } from "./light.ts";

/**
 * How fast a beam's edges soften: at feather 1, the fade reaches this far
 * to each side of the edge per px from the opening. BEAM_SOFT in beam.wgsl.
 */
export const BEAM_SOFT = 0.35;

const smoothstep = (lo: number, hi: number, v: number) => {
  const t = Math.min(Math.max((v - lo) / (hi - lo), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Point (x, y) in a beam's own frame: `a` px along it from the opening, `b` across. */
function inBeam(light: BeamLight, x: number, y: number) {
  const { along, ...shape } = beamShape(light);
  const h = Math.hypot(...along);
  const dx = x - light.x;
  const dy = y - light.y;
  return {
    ...shape,
    along,
    h,
    a: (dy * along[0] - dx * along[1]) / h,
    b: (dx * along[0] + dy * along[1]) / h,
  };
}

/**
 * Where on its opening the ray of a beam that reaches (x, y) comes from:
 * the same share of the opening's width as the point is across the beam.
 * CPU reference for the beam part of lightPoint() in common.wgsl.
 */
export function beamPoint(light: BeamLight, x: number, y: number): [number, number] {
  const { along, tan, h, a, b } = inBeam(light, x, y);
  const t = Math.min(Math.max(b / (h + Math.max(a, 0) * tan), -1), 1);
  return [light.x + along[0] * t, light.y + along[1] * t];
}

/**
 * How much of a beam's light lands at (x, y), 0..1: its fading with
 * distance times whether the point is inside. `px` is the size of a
 * lighting pixel, CSS px. CPU reference for beamReach() in beam.wgsl, which
 * explains it.
 */
export function beamReach(light: BeamLight, x: number, y: number, px = 1): number {
  const { tan, reach, feather, h, a, b } = inBeam(light, x, y);
  if (a <= -px) return 0;
  const f = px + BEAM_SOFT * feather * Math.max(a, 0);
  const edge = h + Math.max(a, 0) * tan;
  const cos = 1 / Math.sqrt(1 + tan * tan);
  const inside = smoothstep(-f, f, (edge - b) * cos) * smoothstep(-f, f, (edge + b) * cos);
  const [qx, qy] = beamPoint(light, x, y);
  const far = reach > 0 ? Math.max(1 - Math.hypot(x - qx, y - qy) / reach, 0) : 1;
  return inside * far * far * smoothstep(-px, px, a);
}
