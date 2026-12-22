/**
 * Tile binning, CPU reference (the GPU version is shaders/bin.wgsl).
 *
 * Without binning, every pixel tests every slab: O(pixels × slabs). Instead
 * the screen is cut into TILE×TILE-pixel tiles, and each tile gets a short
 * list of the slabs that can affect any pixel in it. A slab can affect a
 * pixel by being the surface there, or by shadowing it. Its *influence box*
 * bounds both.
 */

import type { Box } from "./influence.ts";
import { sdRoundedBox } from "./sdf.ts";

/** Tile edge length, in lighting-buffer pixels. */
export const TILE_SIZE = 16;
/** Max slabs listed per tile. Must match MAX_PER_TILE in the shaders. */
export const MAX_PER_TILE = 64;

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
