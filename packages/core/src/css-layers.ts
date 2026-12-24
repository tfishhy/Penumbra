/**
 * What each light's shadow looks like, for the SVG filters of the CSS
 * fallback: of letters and icons cut in (css-cut.ts), of cut-out elements
 * (css-outline.ts).
 */
import { type Light, shadowStep, skyShift } from "./light.ts";
import { parseColor } from "./material.ts";

export const round = (v: number) => Math.round(v * 10) / 10 + 0; // (never −0)

export interface CutLayer {
  dx: number;
  dy: number;
  sigma: number;
  alpha: number;
  rgb: string;
  /** How much larger the shadow is than what casts it (a lamp's, not a sun's). */
  scale?: number;
  /** The light, if it shines only so far to each side: the shadow is only there. */
  cone?: Light;
}

/** What css-renderer.ts knows of its lamps, and this doesn't. */
export interface Lamps {
  /** Where a lamp lights the point `at` from: itself, or the nearest point of a tube or a bar. */
  footOf(
    light: Light,
    at: { cx: number; cy: number },
  ): { lx: number; ly: number; height: number; size: number } | null;
  /** How dark its shadow is by day at `at`, among the other lights, where `reach` of it gets to. */
  full(light: Light, reach: number, at: { cx: number; cy: number }): number;
  /** How much of a spotlight or a beam there is at a point; 1 for any other. */
  inCone(light: Light, at: { cx: number; cy: number }): number;
  /** How dark the shadow is by now of what is `day` dark by day. */
  dark(light: Light, day: number, at: { cx: number; cy: number }): number;
}

/** The shade each light leaves in a shape `deep` px deep whose middle is at `at`, document px. */
export function cutLayers(
  deep: number,
  lights: readonly Light[],
  at: { cx: number; cy: number },
  /** Without them only lamps with a place of their own are known. */
  lamps?: Lamps,
  /** How high the shape is over the page: nearer to a lamp, its shadow is longer. */
  z = 0,
): CutLayer[] {
  const out: CutLayer[] = [];
  for (const l of lights) {
    let [dx, dy, sigma, alpha] = [0, 0, 0, lamps?.full(l, 1, at) ?? l.strength];
    let scale: number | undefined;
    let cone: Light | undefined;
    if (l.type === "directional") {
      [dx, dy] = shadowStep(l);
      sigma = l.softness;
    } else if (l.type === "ambient") {
      dy = skyShift(l);
      sigma = l.spread;
    } else {
      // A lamp: away from it, by similar triangles, and as much larger.
      const foot = lamps
        ? lamps.footOf(l, at)
        : "x" in l && { lx: l.x, ly: l.y, height: l.height, size: l.size };
      if (!foot || foot.height <= z) continue;
      const [x, y] = [at.cx - foot.lx, at.cy - foot.ly];
      const up = foot.height - z;
      [dx, dy, sigma] = [x / up, y / up, foot.size / up];
      const share = "radius" in l && l.radius > 0 ? 1 - (x * x + y * y) / l.radius ** 2 : 1;
      const reach = Math.max(share, 0) ** 2;
      if (lamps && /spot|beam/.test(l.type)) cone = l;
      else alpha = lamps?.full(l, reach, at) ?? alpha * reach;
      if (lamps) {
        alpha = lamps.dark(l, alpha, at);
        // (Only what has a place of its own makes it larger both ways.)
        if (/point|cursor|spot/.test(l.type)) scale = 1 + deep / up;
      }
    }
    if (alpha < 0.01) continue;
    const [r, g, b] = parseColor(l.shadowColor) ?? [0, 0, 0];
    out.push({
      dx: round(dx * deep),
      dy: round(dy * deep),
      sigma: round(Math.max(sigma * deep, 0.4)),
      alpha: Math.round(alpha * 100) / 100,
      rgb: [r, g, b].map((v) => Math.round(v * 255)).join(" "),
      ...(scale && { scale: Math.round(scale * 1000) / 1000 }),
      ...(cone && { cone }),
    });
  }
  return out;
}
