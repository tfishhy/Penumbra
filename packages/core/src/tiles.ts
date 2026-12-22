/**
 * Tile binning, CPU reference (the GPU version is shaders/bin.wgsl).
 *
 * Without binning, every pixel tests every slab: O(pixels × slabs). Instead
 * the screen is cut into TILE×TILE-pixel tiles, and each tile gets a short
 * list of the slabs that can affect any pixel in it. A slab can affect a
 * pixel by being the surface there, or by shadowing it. Its *influence box*
 * bounds both.
 */

import { MAX_SHADOW_SCALE } from "./light.ts";
import { sdRoundedBox } from "./sdf.ts";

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

/** What tiled light culling needs to know about one light (bin.wgsl). */
export interface TileLight {
  /** An element light (data-light, data-backlight): it has an owner slab. */
  element: boolean;
  /** Its reach radius, CSS px (0 = unlimited). */
  radius: number;
  /** Its glare (a halo of its own, drawn whatever the reach). */
  glare: number;
  /** Its shape's box, document px (a panel's or a point's). */
  shape: Box;
}

/**
 * Tiled light culling (tileLights in bin.wgsl, roadmap 17.4): one bit per
 * light the tile's pixels must visit. Element lights light nothing past
 * their radius and, unlike lamps, have no day pool away from it, so a tile
 * outside their reach (the shape's box widened by the radius) leaves them
 * off; at night every positioned light also lights the room past its reach,
 * and a light with glare draws its own halo, so those stay on.
 */
export function tileLightMask(tile: Box, lights: readonly TileLight[], night: number): number {
  let mask = 0;
  for (const [i, l] of lights.entries()) {
    if (l.element && l.radius > 0 && night <= 0 && l.glare <= 0) {
      const r = l.radius;
      const reach = {
        minX: l.shape.minX - r,
        minY: l.shape.minY - r,
        maxX: l.shape.maxX + r,
        maxY: l.shape.maxY + r,
      };
      if (!boxesOverlap(reach, tile)) continue;
    }
    mask |= 1 << i;
  }
  return mask;
}

/**
 * Which quarters of a tile (bit 0 top left, 1 top right, 2 and 3 below) the
 * outline of an unrotated slab passes near enough for the composite to shade
 * some of their pixels itself (edgeCells in bin.wgsl, which explains it).
 * `texel`: CSS px per lighting px; `bevel`: the widest bevel in the tile.
 */
export function edgeCells(
  slab: { cx: number; cy: number; halfW: number; halfH: number; radius: number },
  tile: Box,
  texel: number,
  bevel: number,
): number {
  const size = tile.maxX - tile.minX;
  const reach = texel + bevel;
  const half = size / 4 + texel;
  let cells = 0;
  for (let q = 0; q < 4; q++) {
    const x = Math.abs(tile.minX + size * (0.25 + 0.5 * (q & 1)) - slab.cx);
    const y = Math.abs(tile.minY + size * (0.25 + 0.5 * (q >> 1)) - slab.cy);
    const sd = (px: number, py: number) =>
      sdRoundedBox(px, py, slab.halfW, slab.halfH, slab.radius);
    if (sd(Math.max(x - half, 0), Math.max(y - half, 0)) < reach && sd(x + half, y + half) > -reach)
      cells |= 1 << q;
  }
  return cells;
}
