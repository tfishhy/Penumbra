/**
 * Radiance-cascade layout: the CPU side of the bounce-light maths, shared by
 * bounce.ts (which sizes buffers and dispatches) and the unit tests. The
 * same formulas are written out in shaders/bounce.wgsl.
 *
 * Bounce light is gathered on a *probe grid* over the viewport, one probe
 * every `spacing` CSS px. Cascade i:
 *   - places a probe every 2^i grid texels (centred in its 2^i block);
 *   - casts 4·2^i rays per probe, evenly spread over the full circle;
 *   - each ray covers distances [2^i − 1, 2^(i+1) − 1] texels from its probe,
 *     so consecutive cascades' intervals join end to end.
 *
 * Why ×2 everything: a probe can only stand in for its neighbours (spacing)
 * as long as what it sees doesn't change much between them, and a ray can
 * only stand in for its neighbouring directions (angular step) as long as
 * the gap between them stays under a texel. Both get easier with distance,
 * linearly: the *penumbra condition*. Doubling the interval's distance,
 * the spacing and the number of directions together keeps both satisfied at
 * every cascade. And each cascade then costs the same:
 *   (texels / 4^i probes) × (4·2^i rays) × (2^i steps) = 4 samples per texel.
 */

/** Grid spacing (CSS px per probe of cascade 0) for a lighting scale. */
export function bounceSpacing(lightingScale: number): number {
  // high (scale 1) → 2 px, medium (½) → 4 px, low (¼) → 8 px.
  return 2 / lightingScale;
}

/** Grid size (cascade-0 probes per axis) covering a viewport of CSS px. */
export function gridSize(viewportW: number, viewportH: number, spacing: number): [number, number] {
  return [Math.max(1, Math.ceil(viewportW / spacing)), Math.max(1, Math.ceil(viewportH / spacing))];
}

/**
 * How many cascades reach `reach` CSS px: the last interval must end at or
 * beyond it, 2^n − 1 ≥ reach / spacing.
 */
export function cascadeCount(reach: number, spacing: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(reach, 0) / spacing + 1)));
}

export interface Cascade {
  index: number;
  /** Probe spacing, grid texels. */
  spacing: number;
  probesX: number;
  probesY: number;
  /** Ray directions per probe. */
  directions: number;
  /** Ray interval, grid texels from the probe centre: [start, end). */
  start: number;
  end: number;
  /** probesX × probesY × directions: one stored result per ray. */
  rays: number;
}

export function cascade(index: number, gridW: number, gridH: number): Cascade {
  const spacing = 2 ** index;
  const probesX = Math.ceil(gridW / spacing);
  const probesY = Math.ceil(gridH / spacing);
  const directions = 4 * spacing;
  return {
    index,
    spacing,
    probesX,
    probesY,
    directions,
    start: spacing - 1,
    end: 2 * spacing - 1,
    rays: probesX * probesY * directions,
  };
}

/** Angle (radians) of ray `d` of a cascade with `directions` rays: centred in its arc. */
export function rayAngle(d: number, directions: number): number {
  return (2 * Math.PI * (d + 0.5)) / directions;
}

/**
 * Bilinear neighbours in cascade i+1 for a point given in grid texels: the
 * 4 probes around it, clamped to the grid, with their weights (summing to 1).
 */
export function upperProbes(
  x: number,
  y: number,
  upper: Pick<Cascade, "spacing" | "probesX" | "probesY">,
): { x: number; y: number; w: number }[] {
  // Upper probe j sits at (j + ½)·spacing: invert that.
  const u = x / upper.spacing - 0.5;
  const v = y / upper.spacing - 0.5;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const cx = (i: number) => Math.min(Math.max(i, 0), upper.probesX - 1);
  const cy = (j: number) => Math.min(Math.max(j, 0), upper.probesY - 1);
  return [
    { x: cx(x0), y: cy(y0), w: (1 - fx) * (1 - fy) },
    { x: cx(x0 + 1), y: cy(y0), w: fx * (1 - fy) },
    { x: cx(x0), y: cy(y0 + 1), w: (1 - fx) * fy },
    { x: cx(x0 + 1), y: cy(y0 + 1), w: fx * fy },
  ];
}
