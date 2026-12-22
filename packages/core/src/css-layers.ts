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
}

/** The shade each light leaves in a shape `deep` px deep whose middle is at `at`, document px. */
export function cutLayers(
  deep: number,
  lights: readonly Light[],
  at: { cx: number; cy: number },
): CutLayer[] {
  const out: CutLayer[] = [];
  for (const l of lights) {
    let [dx, dy, sigma, alpha] = [0, 0, 0, l.strength];
    if (l.type === "directional") {
      [dx, dy] = shadowStep(l);
      sigma = l.softness;
    } else if (l.type === "ambient") {
      dy = skyShift(l);
      sigma = l.spread;
    } else if ("x" in l) {
      // A lamp: away from it, by similar triangles.
      const [x, y] = [at.cx - l.x, at.cy - l.y];
      [dx, dy, sigma] = [x / l.height, y / l.height, l.size / l.height];
      const share = "radius" in l && l.radius > 0 ? 1 - (x * x + y * y) / l.radius ** 2 : 1;
      alpha *= Math.max(share, 0) ** 2;
    } else continue; // the cursor, the screen's edges
    if (alpha < 0.01) continue;
    const [r, g, b] = parseColor(l.shadowColor) ?? [0, 0, 0];
    out.push({
      dx: round(dx * deep),
      dy: round(dy * deep),
      sigma: round(Math.max(sigma * deep, 0.4)),
      alpha: Math.round(alpha * 100) / 100,
      rgb: [r, g, b].map((v) => Math.round(v * 255)).join(" "),
    });
  }
  return out;
}
