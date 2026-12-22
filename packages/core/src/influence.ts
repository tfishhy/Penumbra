// What a slab can affect: the CPU twin of influenceBox() in common.wgsl. Apart
// from tiles.ts so that the renderer's file doesn't carry it: only the layer for
// fixed elements uses it (fixed-layer.ts), and the tests.
import { MAX_SHADOW_SCALE } from "./light.ts";

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** What binning needs to know about one light (positions in document px). */
export type LightReach =
  | { kind: "directional"; stepX: number; stepY: number; softness: number }
  | { kind: "point"; lx: number; ly: number; height: number; size: number };

/**
 * Bounding box (document CSS px) of everything a slab can influence: its own
 * rect (it is the surface there), and its shadow under every light.
 *
 * Directional light: the shadow is the rect slid by `step × Δz`. Δz ranges
 * from 0 (a receiver just below it) to z (the page), so every copy lies
 * between the rect itself and the rect slid by `step × z`; their combined
 * bounding box covers all of those.
 *
 * Point light: the shadow is the rect scaled about the light's footprint by
 * s, from 1 (receiver just below) to its largest on the page (see
 * pointShadow in light.ts). Each corner moves in a straight line as s grows,
 * so again the two extremes bound every copy.
 *
 * The Gaussian blur adds its largest sigma on every side; beyond 3σ it is
 * below 0.3% and invisible. One extra px covers the anti-aliased edge.
 */
export function influenceBox(
  slab: { cx: number; cy: number; halfW: number; halfH: number; z: number },
  lights: readonly LightReach[],
): Box {
  const { cx, cy, halfW, halfH, z } = slab;
  const box = {
    minX: cx - halfW - 1,
    minY: cy - halfH - 1,
    maxX: cx + halfW + 1,
    maxY: cy + halfH + 1,
  };
  const include = (x0: number, y0: number, x1: number, y1: number, margin: number) => {
    box.minX = Math.min(box.minX, x0 - margin);
    box.minY = Math.min(box.minY, y0 - margin);
    box.maxX = Math.max(box.maxX, x1 + margin);
    box.maxY = Math.max(box.maxY, y1 + margin);
  };
  for (const l of lights) {
    if (l.kind === "directional") {
      const offX = l.stepX * z;
      const offY = l.stepY * z;
      const margin = 3 * Math.max(z * l.softness, 0.5) + 1;
      include(
        cx - halfW + Math.min(offX, 0),
        cy - halfH + Math.min(offY, 0),
        cx + halfW + Math.max(offX, 0),
        cy + halfH + Math.max(offY, 0),
        margin,
      );
    } else {
      if (l.height <= z) continue; // a light below the slab can't be blocked by it
      const denom = Math.max(l.height - z, l.height / MAX_SHADOW_SCALE);
      const s = l.height / denom; // the shadow on the page (receiver z = 0)
      const sx = l.lx + (cx - l.lx) * s;
      const sy = l.ly + (cy - l.ly) * s;
      const margin = 3 * Math.max((l.size * z) / denom, 0.5) + 1;
      include(
        Math.min(cx - halfW, sx - halfW * s),
        Math.min(cy - halfH, sy - halfH * s),
        Math.max(cx + halfW, sx + halfW * s),
        Math.max(cy + halfH, sy + halfH * s),
        margin,
      );
    }
  }
  return box;
}
