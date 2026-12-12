/**
 * CPU reference for the shadow maths in shaders/shadows.wgsl.
 *
 * The shader runs this exact algorithm per pixel. Keeping a TypeScript copy
 * lets unit tests pin its behaviour down, and gives an oracle for debugging
 * the GPU. If you change one, change the other.
 *
 * Technique: Evan Wallace, "Fast Rounded Rectangle Shadows" (2015).
 * A shadow is the occluder's shape convolved with (blurred by) the light's
 * shape. We model the light as a Gaussian, so a shadow is a Gaussian-blurred
 * rounded rectangle, and that has a near-closed form.
 */

import { type LightShape, MAX_SHADOW_SCALE } from "./light.ts";

// Moved from light.ts (roadmap 21.3): only the CSS fallback (a lazy chunk)
// and tests use these, and a module the core imports keeps every export
// some chunk uses in the core.

/**
 * The point of a light's shape nearest to p: where p is lit from (the
 * "representative point" approximation for lights with extent). CPU
 * reference for lightPoint() in common.wgsl.
 */
export function lightPoint(shape: LightShape, p: readonly [number, number]): [number, number] {
  const [cx, cy] = shape.c;
  const [ax, ay] = shape.along;
  const len2 = ax * ax + ay * ay;
  if (len2 <= 0) return [cx, cy];
  const dx = p[0] - cx;
  const dy = p[1] - cy;
  const clamp = (v: number) => Math.min(Math.max(v, -1), 1);
  const t = clamp((dx * ax + dy * ay) / len2);
  let qx = cx + ax * t;
  let qy = cy + ay * t;
  if (shape.halfWidth > 0) {
    const k = shape.halfWidth / Math.sqrt(len2);
    const bx = -ay * k;
    const by = ax * k;
    const u = clamp((dx * bx + dy * by) / (shape.halfWidth * shape.halfWidth));
    qx += bx * u;
    qy += by * u;
  }
  return [qx, qy];
}

/** A cast shadow: a rounded rect (centre, half size, corner radius) blurred by sigma. */
export interface CastShadow {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  radius: number;
  sigma: number;
}

/**
 * The shadow an occluder (rounded rect at height `occluderZ`) casts on a
 * surface at height `receiverZ` under a point light at (lx, ly, height).
 * Null if this light can't cast one (it isn't above both surfaces).
 *
 * Similar triangles: a ray from the light through an occluder point that is
 * d sideways from the light's footprint reaches the receiver at d × s, with
 *
 *     s = (height − receiverZ) / (height − occluderZ)
 *
 * The same scale applies to every point, so the shadow is the occluder's
 * shape *scaled by s about the light's footprint*: still a rounded rect, and
 * the blurred-rounded-rect formula applies unchanged.
 *
 * The penumbra: a lamp of radius `size` seen from the receiver spreads each
 * shadow edge over size × (occluderZ − receiverZ) / (height − occluderZ).
 */
export function pointShadow(
  light: { lx: number; ly: number; height: number; size: number },
  occluder: { cx: number; cy: number; halfW: number; halfH: number; radius: number },
  occluderZ: number,
  receiverZ: number,
): CastShadow | null {
  const { lx, ly, height, size } = light;
  if (height <= occluderZ || occluderZ <= receiverZ) return null;
  const denom = Math.max(height - occluderZ, height / MAX_SHADOW_SCALE);
  const s = (height - receiverZ) / denom;
  return {
    cx: lx + (occluder.cx - lx) * s,
    cy: ly + (occluder.cy - ly) * s,
    halfW: occluder.halfW * s,
    halfH: occluder.halfH * s,
    radius: occluder.radius * s,
    sigma: Math.max((size * (occluderZ - receiverZ)) / denom, 0.5),
  };
}

/**
 * Error function, Abramowitz & Stegun 7.1.27 (max error ≈ 5e-4).
 * erf is the integral of a Gaussian: the "how much of the bell curve lies
 * to the left of x" function, rescaled to −1..1.
 */
export function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  let t = 1 + (0.278393 + (0.230389 + 0.078108 * a * a) * a) * a;
  t *= t;
  return s - s / (t * t);
}

/** Normal-distribution density at x, standard deviation sigma. */
export function gaussian(x: number, sigma: number): number {
  return Math.exp(-(x * x) / (2 * sigma * sigma)) / (Math.sqrt(2 * Math.PI) * sigma);
}

/**
 * Blur along x only, for one horizontal line of the rounded rectangle.
 *
 * At height y, a rounded rect is a horizontal segment [−w, w]: the straight
 * sides give w = halfW, but near the top/bottom the corner arcs pull it in
 * (circle equation). A 1D box [−w, w] blurred by a Gaussian is exactly
 * Φ(x + w) − Φ(x − w), with Φ the Gaussian's cumulative function, written
 * here with erf.
 */
function shadowX(x: number, y: number, sigma: number, r: number, halfW: number, halfH: number) {
  const delta = Math.min(halfH - r - Math.abs(y), 0); // < 0 only inside a corner band
  const w = halfW - r + Math.sqrt(Math.max(0, r * r - delta * delta));
  const k = Math.SQRT1_2 / sigma;
  return 0.5 * (erf((x + w) * k) - erf((x - w) * k));
}

/** Samples of the y-integral. Wallace: "surprisingly few" are needed; 4 is plenty for UI. */
const SAMPLES = 4;

/**
 * Shadow coverage (0..1) at point (px, py), relative to the shadow's centre,
 * for a rounded rect of half-size (halfW, halfH), corner radius r, blurred by
 * a Gaussian of standard deviation sigma.
 *
 * The x-blur is exact (shadowX). The y-blur is a numerical integral: sum
 * shadowX over a few rows, weighted by the Gaussian. The Gaussian is ~0
 * beyond 3σ, and the shape is empty beyond ±halfH, so only the overlap of
 * those two ranges is sampled.
 */
export function roundedBoxShadow(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  r: number,
  sigma: number,
): number {
  const low = py - halfH;
  const high = py + halfH;
  const start = Math.min(Math.max(-3 * sigma, low), high);
  const end = Math.min(Math.max(3 * sigma, low), high);
  const step = (end - start) / SAMPLES;
  let y = start + step / 2; // midpoint rule
  let value = 0;
  for (let i = 0; i < SAMPLES; i++) {
    value += shadowX(px, py - y, sigma, r, halfW, halfH) * gaussian(y, sigma) * step;
    y += step;
  }
  return value;
}

/**
 * How several direct lights' shadows combine (CPU reference for shade() in
 * shaders/shadows.wgsl; ambient occlusion multiplies on top of this). Each
 * light supplies a share of the page's light,
 * weight w = s / (1 − s) for strength s (so a light alone darkens its full
 * shadow to 1 − s); a point seeing fraction v of each keeps
 *   k = 1 − Σ w·(1 − v) / (1 + Σ w).
 * Lights fill each other's shadows, and k never reaches 0.
 */
export function combineShadows(
  lights: readonly { strength: number; visibility: number }[],
): number {
  let lost = 0;
  let weights = 0;
  for (const { strength, visibility } of lights) {
    const s = Math.min(Math.max(strength, 0), MAX_SHADOW_STRENGTH);
    const w = s / (1 - s);
    lost += w * (1 - visibility);
    weights += w;
  }
  return 1 - lost / (1 + weights);
}

/** Strength cap, so weights stay finite (MAX_STRENGTH in shadows.wgsl). */
export const MAX_SHADOW_STRENGTH = 0.95;

/**
 * A lamp's pool (dayPool and nightPool in the shaders): the inverse-square,
 * cosine-weighted light of a point `height` px above the surface, at `d` px
 * from the point straight below it: 1 / (1 + d²/h²)^(3/2).
 */
export function lampPool(d: number, height: number): number {
  const h = Math.max(height, 1);
  const q = 1 + (d * d) / (h * h);
  return 1 / (q * Math.sqrt(q));
}

/** The page's share of a lamp's light by day (POOL_SHARE in shadows.wgsl). */
export const POOL_SHARE = 0.07;

/**
 * By day, how much a point keeps of the page's colour given the lamps' pools
 * (the `dim` factor in shadows.wgsl): each lamp of `intensity` whose pool is
 * `pool` here (its reach window if it has a radius, else lampPool) and which
 * reaches it unblocked by `visibility` misses i·(1 − pool·v), i = min(intensity, 1);
 * the page loses POOL_SHARE × the brightest i × the intensity-weighted mean.
 */
export function poolDim(
  lamps: readonly { intensity: number; pool: number; visibility: number }[],
): number {
  let sum = 0;
  let miss = 0;
  let peak = 0;
  for (const { intensity, pool, visibility } of lamps) {
    const i = Math.min(Math.max(intensity, 0), 1);
    sum += i;
    miss += i * (1 - pool * visibility);
    peak = Math.max(peak, i);
  }
  return 1 - (POOL_SHARE * peak * miss) / Math.max(sum, 1e-4);
}
