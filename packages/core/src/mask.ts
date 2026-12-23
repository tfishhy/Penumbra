/**
 * Alpha-shaped shadows (`data-depth-shape="alpha"`): icons that cast the
 * shadow of their real silhouette instead of their box. See ADR 0011.
 *
 * The rule from the brief stands: the engine never reads the page's
 * pixels. A shape is rasterised from the element's own *source*: an
 * `<img>`'s image, an inline `<svg>` serialised and loaded as an image, or
 * (`data-depth-shape="text"`) the element's own text drawn again with its
 * font (mask-text.ts).
 *
 * Each shape gets a slot in a small atlas (MASK_SLOTS of MASK_SLOT_PX²).
 * The shape is drawn stretched over the slot's middle MASK_CONTENT_PX²,
 * matching the element's box, with padding around it so the blurred shadow
 * has room to spread. Each slot comes with its mip chain (halvings drawn
 * with smoothing ≈ box filtering), and the shader blurs a shadow by sampling
 * the mip levels whose texels match the shadow's blur (maskCover() in
 * mask.wgsl).
 */

import type { Slab } from "./slab.ts";

/** How many shapes fit in the atlas. Later ones cast box shadows. */
export const MASK_SLOTS = 32;
/** One slot, px, at mip 0. */
export const MASK_SLOT_PX = 256;
/** The element's box within its slot, px (the rest is blur padding). */
export const MASK_CONTENT_PX = 128;
/** Atlas layout: 4 × 8 slots (mask.wgsl has these numbers too). */
export const MASK_COLUMNS = 4;
export const MASK_ROWS = 8;
/** Mip levels: down to 4 px per slot, so no level mixes two slots. */
export const MASK_MIPS = 7;

/**
 * How many atlas cells side by side a shape of this size (CSS px) takes:
 * 1, 2 or 4 (roadmap 27.1). One cell gives the box MASK_CONTENT_PX texels
 * across whatever its width, so a 900 px heading got one texel per 7 px
 * across and one per 1 px down: its letters' shadows came out grainy and
 * smeared sideways. Doubled until a texel is about as wide as it is tall,
 * and never past one texel per CSS px, which small shapes (icons) already
 * have in one cell.
 */
export function maskSpan(width: number, height: number): number {
  const target = Math.max(height / MASK_CONTENT_PX, 1); // CSS px per texel, down
  let span = 1;
  while (span < MASK_COLUMNS && width / (MASK_CONTENT_PX * span) > target * 1.5) span *= 2;
  return span;
}

/**
 * A shape's place in the atlas as one number, the slab's `mask`: its first
 * cell, plus MASK_SLOTS × log2(cells). maskCover() in common.wgsl undoes it.
 */
export const maskCode = (cell: number, span: number) => cell + MASK_SLOTS * Math.log2(span);

/**
 * Added to the code of a shape that was asked for (`data-depth-shape`): it casts
 * nothing until the shaders know shapes. Its box's shadow is a grey slab behind
 * a word. (A card cut by CSS keeps its box's until then, which is nearly right.)
 */
export const SHAPE_ONLY = 128;

/** One rasterised slot: its mip chain, largest first. */
export interface MaskImage {
  /** Its first cell in the atlas. */
  slot: number;
  /** Mip chain, largest first: canvases, or bitmaps once sent to a worker. */
  levels: (OffscreenCanvas | ImageBitmap)[];
}

export interface MaskRegistry {
  /**
   * Give an element's slab its shape, once rasterised: what
   * `data-depth-shape` asks for, or the outline CSS gives its `box` (clip-path, mask,
   * corner-shape, elliptical corners, several lines: mask-outline.ts), drawn
   * again when that changes. The slab stays a box if the atlas is full, if it
   * can't be drawn (a cross-origin image without CORS), or while the outline
   * CSS gives it loads. The first call starts rasterising it. False: it casts
   * nothing for now: a shape that was asked for and isn't there yet, or a word
   * there is no room for.
   */
  shape(slab: Slab, el: Element, box: Element): boolean;
  /** Slots rasterised since the last call, to upload. */
  takeReady(): MaskImage[];
  /** Free the slots of elements no longer in the scene. */
  retain(els: ReadonlySet<Element>): void;
  /**
   * Draw a text shape again (its text changed), or, with no element, every
   * text shape (a refresh). Other shapes keep their image.
   */
  redraw(el?: Element): void;
}

/** Whether an element asks for an alpha-shaped shadow and can have one. */
export function wantsMask(el: Element): boolean {
  const shape = (el as HTMLElement).dataset?.depthShape;
  return (
    shape === "text" ||
    (shape === "alpha" && (el instanceof HTMLImageElement || el instanceof SVGSVGElement))
  );
}
