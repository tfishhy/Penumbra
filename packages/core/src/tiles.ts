/**
 * Tile binning, CPU reference (the GPU version is shaders/bin.wgsl).
 *
 * Without binning, every pixel tests every slab: O(pixels × slabs). Instead
 * the screen is cut into TILE×TILE-pixel tiles, and each tile gets a short
 * list of the slabs that can affect any pixel in it. A slab can affect a
 * pixel by being the surface there, or by shadowing it. Its *influence box*
 * bounds both.
 */

/** Tile edge length, in lighting-buffer pixels. */
export const TILE_SIZE = 16;
/** Max slabs listed per tile. Must match MAX_PER_TILE in the shaders. */
export const MAX_PER_TILE = 64;

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Bounding box (document CSS px) of everything a slab can influence.
 *
 * Its shadow is its own rect slid by `step × Δz`. Δz ranges from 0 (a
 * receiver just below it) to z (the page), so every possible copy lies
 * between the rect itself and the rect slid by `step × z`. Their combined
 * bounding box covers all of those. The Gaussian blur adds σ = max(z ×
 * softness, 0.5) on every side; beyond 3σ it is below 0.3% and invisible.
 * One extra px covers the anti-aliased edge.
 */
export function influenceBox(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  z: number,
  stepX: number,
  stepY: number,
  softness: number,
): Box {
  const offX = stepX * z;
  const offY = stepY * z;
  const margin = 3 * Math.max(z * softness, 0.5) + 1;
  return {
    minX: cx - halfW + Math.min(offX, 0) - margin,
    minY: cy - halfH + Math.min(offY, 0) - margin,
    maxX: cx + halfW + Math.max(offX, 0) + margin,
    maxY: cy + halfH + Math.max(offY, 0) + margin,
  };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/**
 * Document-space box covered by tile (tx, ty), given the lighting buffer's
 * pixels per CSS px and the scroll offset.
 */
export function tileBox(
  tx: number,
  ty: number,
  pxPerCss: number,
  scrollX: number,
  scrollY: number,
): Box {
  const size = TILE_SIZE / pxPerCss;
  return {
    minX: tx * size + scrollX,
    minY: ty * size + scrollY,
    maxX: (tx + 1) * size + scrollX,
    maxY: (ty + 1) * size + scrollY,
  };
}
