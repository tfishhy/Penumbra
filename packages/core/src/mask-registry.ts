// The alpha-shape registry (see mask.ts): slots in the atlas, and the
// rasterising of each shape into its slot. Loaded the first time a page has
// an element with data-depth-shape (dom-sync.ts), so pages without shapes
// don't carry it.
import {
  MASK_CONTENT_PX,
  MASK_MIPS,
  MASK_SLOT_PX,
  MASK_SLOTS,
  type MaskImage,
  type MaskRegistry,
} from "./mask.ts";

/** A shape's slot; `drawn` once its first image is ready; `ticket` names its latest draw. */
interface Shape {
  slot: number;
  drawn: boolean;
  ticket: number;
}

/** `onReady` runs when a shape has been rasterised (re-read the slabs). */
export function createMaskRegistry(onReady: () => void): MaskRegistry {
  // null: it can't be drawn (keep the box shadow).
  const shapes = new Map<Element, Shape | null>();
  const free = Array.from({ length: MASK_SLOTS }, (_, i) => i);
  let ready: MaskImage[] = [];
  const isText = (el: Element) => (el as HTMLElement).dataset.depthShape === "text";

  const rasterise = async (el: Element, s: Shape) => {
    const ticket = ++s.ticket;
    // Removed, or drawn again meanwhile: this image is stale.
    const stale = () => shapes.get(el) !== s || s.ticket !== ticket;
    try {
      const image = await sourceOf(el);
      if (stale()) return;
      ready.push({ slot: s.slot, levels: mipChain(image) });
      s.drawn = true;
      onReady();
    } catch {
      // Unloadable or tainted: keep the box shadow, give the slot back. (A
      // redraw that fails keeps the shape it had.)
      if (!stale() && !s.drawn) {
        shapes.set(el, null);
        free.push(s.slot);
      }
    }
  };

  return {
    slotFor(el) {
      const known = shapes.get(el);
      if (known !== undefined) return known?.drawn ? known.slot : undefined;
      const slot = free.shift();
      if (slot === undefined) return undefined; // atlas full
      const s = { slot, drawn: false, ticket: 0 };
      shapes.set(el, s);
      void rasterise(el, s);
      return undefined;
    },
    takeReady() {
      const out = ready;
      ready = [];
      return out;
    },
    retain(els) {
      for (const [el, s] of shapes) {
        if (els.has(el)) continue;
        shapes.delete(el);
        if (s) free.push(s.slot);
      }
    },
    redraw(el) {
      // The old letters stay in the slot until the new ones are ready.
      for (const [e, s] of shapes) {
        if ((el && e !== el) || !isText(e)) continue;
        if (s) void rasterise(e, s);
        else shapes.delete(e); // failed before: try again on its next read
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
