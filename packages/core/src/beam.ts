// Beams (BeamLight): how they are packed for the shader, and the CPU
// reference for beam.wgsl, which explains the maths. Loaded with that
// shader, the first time a page has a beam.
import { type BeamLight, LIGHT_SHAPE_FLOATS, MAX_LIGHTS } from "./light.ts";
import { type Outline, outlineOf } from "./outline.ts";
import { sdRoundedBox } from "./sdf.ts";

/**
 * How fast a beam's edges soften: at feather 1, the fade reaches this far
 * to each side of the edge per px from the opening. BEAM_SOFT in beam.wgsl.
 */
export const BEAM_SOFT = 0.35;

/** Shapes on the GPU (spot.z). BEAM_* in beam.wgsl; from RING on, they are lit from their middle. */
export const BEAM_KIND = { wedge: 1, half: 2, ring: 3, rect: 4, custom: 5 } as const;
const kindOf = (l: BeamLight): number =>
  l.outline ? BEAM_KIND.custom : (BEAM_KIND[l.shape as keyof typeof BEAM_KIND] ?? BEAM_KIND.wedge);

/** The most points one outline keeps, and all outlines of a page together. */
export const OUTLINE_POINTS = 64;
/** Records after the lights' own that hold outlines, eight points each. OUTLINE_SLOTS in common.wgsl. */
export const OUTLINE_SLOTS = 16;

// The last outlines worked out: a light is packed again on every change.
const outlines = new Map<string, Outline | null>();
function outlineFor(l: BeamLight, max: number): Outline | null {
  if (!l.outline) return null;
  const key = `${max},${l.opening},${l.outline}`;
  let found = outlines.get(key);
  if (found === undefined) {
    if (outlines.size > 32) outlines.clear();
    found = outlineOf(l.outline, l.opening, max);
    outlines.set(key, found);
  }
  return found;
}

/** A beam's numbers, as the shader has them. */
export function beamShape(l: BeamLight, max = OUTLINE_POINTS) {
  const angle = (l.angle * Math.PI) / 180;
  const kind = kindOf(l);
  const outline = outlineFor(l, max);
  const half = Math.max(outline ? outline.width : l.opening, 1) / 2;
  const length = Math.max(
    outline?.height ?? l.length ?? (kind === BEAM_KIND.half ? half : 2 * half),
    1,
  );
  return {
    kind,
    /** Across the opening × half its width: turned so that (−y, x) of it is the way the light goes. */
    along: [-Math.cos(angle) * half, -Math.sin(angle) * half] as [number, number],
    half,
    length,
    /** Tangent of half the spread. */
    tan: Math.tan((Math.min(Math.max(l.spread, 0), 170) * Math.PI) / 360),
    reach: Math.max(l.radius, 0),
    feather: Math.min(Math.max(l.feather, 0), 1),
    /** The ring's thickness, or the rectangle's corner radius. */
    detail:
      kind === BEAM_KIND.ring
        ? Math.min(Math.max(l.thickness ?? half / 4, 1), half)
        : Math.min(Math.max(l.corner ?? 16, 0), half, length / 2),
    outline,
  };
}

/**
 * Writes beam `l`, light `index`, into the light shapes (common.wgsl):
 *   bar   xy = along, z = detail (an outline: its first point + 1024 × how
 *         many it has), w = length
 *   spot  x = tan, y = reach, z = kind, w = feather
 * An outline's points go after the lights' own records, from point `used`.
 * Returns how many are used then, or −1 if its outline can't be drawn.
 */
export function packBeam(l: BeamLight, index: number, shapes: Float32Array, used: number): number {
  const start = MAX_LIGHTS * LIGHT_SHAPE_FLOATS;
  // (Up to the points of a pattern's holes, which fill the same records from their end.)
  const next = shapes.subarray(start + 2 * used).findIndex(Boolean);
  const free = next < 0 ? (shapes.length - start) / 2 - used : Math.floor(next / 2);
  const room = Math.min(OUTLINE_POINTS, Math.max(free, 0));
  if (l.outline && room < 3) return -1;
  const s = beamShape(l, room || OUTLINE_POINTS);
  if (l.outline && !s.outline) return -1;
  const points = s.outline?.points ?? [];
  const detail = s.outline ? used + 1024 * points.length : s.detail;
  shapes.set(
    [...s.along, detail, s.length, s.tan, s.reach, s.kind, s.feather],
    index * LIGHT_SHAPE_FLOATS,
  );
  shapes.set(points.flat(), start + 2 * used);
  return used + points.length;
}

const smoothstep = (lo: number, hi: number, v: number) => {
  const t = Math.min(Math.max((v - lo) / (hi - lo), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Where a beam's light comes from for the point (x, y). From an opening:
 * the same share of its width as the point is across the beam. For the
 * shapes lit from above, their middle. CPU reference for the beam part of
 * lightPoint() in common.wgsl.
 */
export function beamPoint(light: BeamLight, x: number, y: number): [number, number] {
  const { kind, along, tan, half } = beamShape(light);
  if (kind >= BEAM_KIND.ring) return [light.x, light.y];
  const [dx, dy] = [x - light.x, y - light.y];
  const a = (dy * along[0] - dx * along[1]) / half;
  const b = (dx * along[0] + dy * along[1]) / half;
  const t = Math.min(Math.max(b / (half + Math.max(a, 0) * tan), -1), 1);
  return [light.x + along[0] * t, light.y + along[1] * t];
}

/** Signed distance to a polygon (Inigo Quilez), as sdOutline() in beam.wgsl. */
export function sdPolygon(points: Outline["points"], x: number, y: number): number {
  let d = Number.POSITIVE_INFINITY;
  let inside = false;
  let [jx, jy] = points.at(-1) ?? [0, 0];
  for (const [ix, iy] of points) {
    const [ex, ey, wx, wy] = [jx - ix, jy - iy, x - ix, y - iy];
    const t = Math.min(Math.max((wx * ex + wy * ey) / Math.max(ex * ex + ey * ey, 1e-6), 0), 1);
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    if (iy > y !== jy > y && x < ix + (ex * (y - iy)) / ey) inside = !inside;
    [jx, jy] = [ix, iy];
  }
  return Math.sqrt(d) * (inside ? -1 : 1);
}

/**
 * How much of a beam's light lands at a point, 0..1: its fading with
 * distance times whether the point is inside its shape. A function of the
 * point from the light, in the beam's own frame (`a` px along it, `b` px to
 * the right of it, seen with the light going down the page). `px` is the
 * size of a lighting pixel, CSS px. CPU reference for beamReach() in
 * beam.wgsl.
 */
export function beamField(light: BeamLight, px = 1): (a: number, b: number) => number {
  const s = beamShape(light);
  const { kind, tan, reach, feather, half, length, detail } = s;
  const points = s.outline?.points ?? [];
  const cos = 1 / Math.sqrt(1 + tan * tan);
  const centred = kind >= BEAM_KIND.ring;
  return (a, b) => {
    if (!centred && a <= -px) return 0;
    const ahead = Math.max(a, 0);
    const f = px + BEAM_SOFT * feather * (centred ? half : ahead);
    const edge = half + ahead * tan;
    let inside: number;
    if (kind === BEAM_KIND.wedge) {
      inside = smoothstep(-f, f, (edge - b) * cos) * smoothstep(-f, f, (edge + b) * cos);
    } else {
      const across = b / Math.max(1 + (a * tan) / half, 0.05);
      let sd: number;
      if (kind === BEAM_KIND.half) sd = Math.hypot(across, (a * half) / length) - half;
      else if (kind === BEAM_KIND.ring)
        sd = Math.abs(Math.hypot(across, (2 * a * half) / length) - half + detail / 2) - detail / 2;
      else {
        sd = sdRoundedBox(across, a, half, length / 2, kind === BEAM_KIND.rect ? detail : 0);
        if (kind === BEAM_KIND.custom && sd < f) sd = sdPolygon(points, across, a);
      }
      inside = smoothstep(-f, f, -sd);
    }
    if (inside === 0) return 0;
    // How far it has come: from its middle, or along its ray.
    const from = centred ? 0 : Math.min(Math.max(b / edge, -1), 1) * half;
    const far = reach > 0 ? Math.max(1 - Math.hypot(a, b - from) / reach, 0) : 1;
    return inside * far * far * (centred ? 1 : smoothstep(-px, px, a));
  };
}

/** beamField at a point of the document. */
export function beamReach(light: BeamLight, x: number, y: number, px = 1): number {
  const t = (light.angle * Math.PI) / 180;
  const [dx, dy] = [x - light.x, y - light.y];
  return beamField(light, px)(
    dx * Math.sin(t) - dy * Math.cos(t),
    -dx * Math.cos(t) - dy * Math.sin(t),
  );
}
