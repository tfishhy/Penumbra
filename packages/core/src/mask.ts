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
}

/** Whether an element asks for an alpha-shaped shadow and can have one. */
export function wantsMask(el: Element): boolean {
  const shape = (el as HTMLElement).dataset?.depthShape;
  return (
    shape === "text" ||
    (shape === "alpha" && (el instanceof HTMLImageElement || el instanceof SVGSVGElement))
  );
}

/** `onReady` runs when a shape has been rasterised (re-read the slabs). */
export function createMaskRegistry(onReady: () => void): MaskRegistry {
  const slots = new Map<Element, number | "loading" | "failed">();
  const free = Array.from({ length: MASK_SLOTS }, (_, i) => i);
  let ready: MaskImage[] = [];

  const rasterise = async (el: Element, slot: number) => {
    try {
      const image = await sourceOf(el);
      if (slots.get(el) !== "loading") return; // removed meanwhile
      ready.push({ slot, levels: mipChain(image) });
      slots.set(el, slot);
      onReady();
    } catch {
      // Unloadable or tainted: keep the box shadow, give the slot back.
      if (slots.get(el) === "loading") {
        slots.set(el, "failed");
        free.push(slot);
      }
    }
  };

  return {
    slotFor(el) {
      const known = slots.get(el);
      if (typeof known === "number") return known;
      if (known !== undefined) return undefined; // loading or failed
      const slot = free.shift();
      if (slot === undefined) return undefined; // atlas full
      slots.set(el, "loading");
      void rasterise(el, slot);
      return undefined;
    },
    takeReady() {
      const out = ready;
      ready = [];
      return out;
    },
    retain(els) {
      for (const [el, slot] of slots) {
        if (els.has(el)) continue;
        slots.delete(el);
        if (typeof slot === "number") free.push(slot);
      }
    },
  };
}

/** The element's own image, decoded. */
async function sourceOf(el: Element): Promise<ImageBitmap> {
  // Its letters (data-depth-shape="text"): mask-text.ts, loaded on demand.
  if ((el as HTMLElement).dataset.depthShape === "text") {
    return (await import("./mask-text.ts")).textImage(el);
  }
  if (el instanceof HTMLImageElement) {
    await el.decode();
    return createImageBitmap(el);
  }
  // An inline SVG: serialise it with its laid-out size and load it as an
  // image. Only its alpha is used, so colours (currentColor) don't matter.
  const box = el.getBoundingClientRect();
  const clone = el.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(box.width));
  clone.setAttribute("height", String(box.height));
  // Its page placement (position, left, transform…) would move the drawing
  // inside its own image: the clone is drawn at the origin, unstyled.
  clone.removeAttribute("style");
  clone.removeAttribute("class");
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
    type: "image/svg+xml",
  });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The slot's mip chain: the shape in the middle of level 0, then halvings. */
function mipChain(image: ImageBitmap): OffscreenCanvas[] {
  const levels: OffscreenCanvas[] = [];
  const pad = (MASK_SLOT_PX - MASK_CONTENT_PX) / 2;
  const base = new OffscreenCanvas(MASK_SLOT_PX, MASK_SLOT_PX);
  base.getContext("2d")?.drawImage(image, pad, pad, MASK_CONTENT_PX, MASK_CONTENT_PX);
  levels.push(base);
  for (let l = 1; l < MASK_MIPS; l++) {
    const size = MASK_SLOT_PX >> l;
    const level = new OffscreenCanvas(size, size);
    const ctx = level.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(levels[l - 1] as OffscreenCanvas, 0, 0, size, size);
    }
    levels.push(level);
  }
  return levels;
}
