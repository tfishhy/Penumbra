/**
 * Highlights, CPU reference: the bevel normal and the darken/lighten
 * composite used by shaders/shadows.wgsl ("Highlights" and `compose`).
 * Unit tests in highlight.test.ts.
 */

/**
 * Surface normal on an element's rounded rim.
 *
 * Every element gets a bevel of width `bevel` along its outline, shaped as a
 * quarter circle. At distance t inside the outline the surface tilts outward
 * by θ with sin θ = 1 − t/bevel: vertical at the very edge (t = 0), flat at
 * t = bevel. (gx, gy) is the outward direction (the SDF gradient). Returns
 * [nx, ny, nz] (unit length) and sin θ, the "steepness".
 */
export function bevelNormal(
  t: number,
  bevel: number,
  gx: number,
  gy: number,
): { normal: [number, number, number]; steepness: number } {
  if (bevel <= 0 || t >= bevel) return { normal: [0, 0, 1], steepness: 0 };
  const sin = Math.min(Math.max(1 - Math.max(t, 0) / bevel, 0), 1);
  return { normal: [gx * sin, gy * sin, Math.sqrt(1 - sin * sin)], steepness: sin };
}

/**
 * Pack "multiply the page by k, then screen L over it" into one
 * premultiplied RGBA for ordinary "over" compositing: rgb = L,
 * a = 1 − k(1 − max L). See `compose` in shadows.wgsl for the derivation.
 */
export function compose(
  k: number,
  L: readonly [number, number, number],
): [number, number, number, number] {
  const lmax = Math.max(...L);
  return [L[0], L[1], L[2], 1 - k * (1 - lmax)];
}

/** Premultiplied "over": out = src.rgb + dst × (1 − src.a), per channel. */
export function over(
  src: readonly [number, number, number, number],
  dst: readonly [number, number, number],
): [number, number, number] {
  return [
    src[0] + dst[0] * (1 - src[3]),
    src[1] + dst[1] * (1 - src[3]),
    src[2] + dst[2] * (1 - src[3]),
  ];
}

/**
 * How much of a glass's Fresnel rim shows at `night` (0..1), given the lamps'
 * light `lamps` reaching the point (without the sky's fill): the day's share
 * plus, of the night's, what the lamps light, on the night room's curve
 * (NIGHT_GAIN 2): (1 − n) + n · (1 − exp(−2·E)). The `fresnel` scale in
 * shadows.wgsl (roadmap 16.3).
 */
export function fresnelAtNight(night: number, lamps: number): number {
  const n = Math.min(Math.max(night, 0), 1);
  return 1 - n + n * (1 - Math.exp(-2 * Math.max(lamps, 0)));
}
