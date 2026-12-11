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
 * the mip level whose texel matches the shadow's blur (maskCover() in
 * common.wgsl).
 */

/** How many shapes fit in the atlas. Later ones cast box shadows. */
export const MASK_SLOTS = 8;
/** One slot, px, at mip 0. */
export const MASK_SLOT_PX = 256;
/** The element's box within its slot, px (the rest is blur padding). */
export const MASK_CONTENT_PX = 128;
/** Atlas layout: 4 × 2 slots. */
export const MASK_COLUMNS = 4;
export const MASK_ROWS = 2;
/** Mip levels: down to 4 px per slot, so no level mixes two slots. */
export const MASK_MIPS = 7;

/** One rasterised slot: its mip chain, largest first. */
export interface MaskImage {
  slot: number;
  /** Mip chain, largest first: canvases, or bitmaps once sent to a worker. */
  levels: (OffscreenCanvas | ImageBitmap)[];
}

export interface MaskRegistry {
  /**
   * The slot of an element's shape, once rasterised; undefined while it
   * loads, if the atlas is full, or if it can't be drawn (a cross-origin
   * image without CORS). The first call starts rasterising it.
   */
  slotFor(el: Element): number | undefined;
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
