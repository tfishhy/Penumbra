// The alpha-shape registry (see mask.ts): slots in the atlas, and the
// rasterising of each shape into its slot. Loaded the first time a page has
// an element with data-depth-shape (dom-sync.ts), so pages without shapes
// don't carry it.
import { skewOf } from "./frame.ts";
import {
  MASK_COLUMNS,
  MASK_CONTENT_PX,
  MASK_MIPS,
  MASK_SLOT_PX,
  MASK_SLOTS,
  type MaskImage,
  type MaskRegistry,
  maskCode,
  maskSpan,
  SHAPE_ONLY,
  wantsMask,
} from "./mask.ts";
import { outlineOf } from "./mask-outline.ts";
import { EMISSIVE } from "./material.ts";
import type { Slab } from "./slab.ts";

type Corners = NonNullable<Slab["radii"]>;

/**
 * A shape's first cell and how many it takes side by side; `drawn` once its
 * first image is ready; `ticket` names its latest draw.
 */
interface Shape {
  slot: number;
  span: number;
  drawn: boolean;
  ticket: number;
  /** Its layout's size when it was drawn: letters wrap anew in another. */
  size?: string;
}

const WRITTEN: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  attributeFilter: ["class", "dir", "lang"],
};

/** `onReady` runs when a shape has been rasterised (re-read the slabs). */
export function createMaskRegistry(onReady: () => void): MaskRegistry {
  // null: it can't be drawn (keep the box shadow).
  const shapes = new Map<Element, Shape | null>();
  const free = new Set(Array.from({ length: MASK_SLOTS }, (_, i) => i));
  const cells = (slot: number, span: number) => Array.from({ length: span }, (_, i) => slot + i);
  const release = (s: Shape) => {
    for (const c of cells(s.slot, s.span)) free.add(c);
  };
  // The first run of `span` free cells within a row, or a shorter run when
  // the atlas has no room for that many: coarser, but still its shape.
  const take = (span: number, least = 1): { slot: number; span: number } | null => {
    for (let slot = 0; slot < MASK_SLOTS; slot += span) {
      if ((slot % MASK_COLUMNS) + span > MASK_COLUMNS) continue;
      const run = cells(slot, span);
      if (!run.every((c) => free.has(c))) continue;
      for (const c of run) free.delete(c);
      return { slot, span };
    }
    return span > least ? take(span / 2, least) : null;
  };
  let ready: MaskImage[] = [];
  /** How far above or below the window an element is, in heights of the window. */
  const farOff = (el: Element) => {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.max(-bottom, top - innerHeight, 0) / innerHeight;
  };
  // A page may have more words than the atlas has room for, but it doesn't show
  // them all at once: one near the window takes the place of those furthest
  // from it, which ask for one again when they come near.
  const makeRoom = (el: Element, span: number) => {
    if (farOff(el) >= 1) return null;
    const far = [...shapes]
      .flatMap(([e, s]) => (s ? [[farOff(e), e, s] as const] : []))
      .filter(([d]) => d >= 1)
      .sort((a, b) => b[0] - a[0]);
    for (const [, e, s] of far) {
      shapes.delete(e);
      release(s);
      const place = take(span, span);
      if (place) return place;
    }
    return null;
  };

  // Outlines (mask-outline.ts), by the SVG they are drawn from: cards cut
  // alike share a place. `wants` is what an element's style asks for now;
  // `has` what is drawn of it, kept until the new one is (it is resized, or
  // its clip-path moves).
  const outlines = new Map<string, Shape>();
  const wants = new Map<Element, string>();
  const has = new Map<Element, Shape>();
  const pending = new Set<string>();
  const shownAt = (el: Element) => {
    const shown = has.get(el);
    return shown && maskCode(shown.slot, shown.span);
  };
  const sweep = () => {
    const wanted = new Set(wants.values());
    const shown = new Set(has.values());
    for (const [svg, s] of outlines) {
      if (wanted.has(svg) || shown.has(s)) continue;
      outlines.delete(svg);
      release(s);
    }
  };
  const drawOutline = async (svg: string, s: Shape) => {
    pending.add(svg);
    try {
      const image = await svgImage(svg).finally(() => pending.delete(svg));
      if (outlines.get(svg) !== s) return; // given up meanwhile
      ready.push({ slot: s.slot, levels: mipChain(image, s.span) });
      s.drawn = true;
      onReady();
    } catch {
      // It keeps its box's shadow.
    }
  };
  const isText = (el: Element) => (el as HTMLElement).dataset.depthShape === "text";

  const rasterise = async (el: Element, s: Shape, w = 1, h = 1) => {
    const ticket = ++s.ticket;
    // Removed, or drawn again meanwhile: this image is stale.
    const stale = () => shapes.get(el) !== s || s.ticket !== ticket;
    try {
      const image = await sourceOf(el, w, h);
      if (stale()) return;
      ready.push({ slot: s.slot, levels: mipChain(image, s.span) });
      s.drawn = true;
      onReady();
    } catch {
      // Unloadable or tainted: keep the box shadow, give the slot back. (A
      // redraw that fails keeps the shape it had.)
      if (!stale() && !s.drawn) {
        shapes.set(el, null);
        release(s);
      }
    }
  };

  const redraw = (el?: Element) => {
    // The old letters stay in the slot until the new ones are ready.
    for (const [e, s] of shapes) {
      if ((el && e !== el) || !isText(e)) continue;
      if (s) void rasterise(e, s);
      else shapes.delete(e); // failed before: try again on its next read
    }
  };
  // New text in an element, or a class that may change its font: its letters again.
  const texts = new MutationObserver((records) => {
    const changed = (el: Element) => records.some((r) => el.contains(r.target));
    for (const el of [...shapes.keys()].filter(changed)) redraw(el);
  });

  /** The place of a `data-depth-shape` element's shape. */
  const slotFor = (el: Element, width: number, height: number): number | undefined => {
    const known = shapes.get(el);
    const { offsetWidth, offsetHeight } = el as HTMLElement;
    const size = `${offsetWidth} ${offsetHeight}`;
    if (known && isText(el) && known.size !== size) {
      known.size = size;
      void rasterise(el, known);
    }
    if (known !== undefined) return known?.drawn ? maskCode(known.slot, known.span) : undefined;
    const span = maskSpan(width, height);
    const place = take(span, span) ?? makeRoom(el, span) ?? take(span);
    if (!place) return undefined; // atlas full
    const s = { ...place, drawn: false, ticket: 0, size };
    shapes.set(el, s);
    void rasterise(el, s, width, height);
    if (isText(el)) texts.observe(el, WRITTEN);
    return undefined;
  };

  /** The place of the outline a box has by its CSS. */
  const outlineFor = (el: Element, svg: string, w: number, h: number): number | undefined => {
    // One that is being drawn is finished first: a clip-path that moves asks
    // for another at every frame, and none was ever ready. (Once it is, the
    // element is read again, and asks for what it is by then.)
    if (pending.has(wants.get(el) ?? "")) return shownAt(el);
    if (wants.get(el) !== svg) {
      wants.set(el, svg);
      sweep();
    }
    let s = outlines.get(svg);
    if (!s) {
      const span = maskSpan(w, h);
      let place = take(span);
      // No room beside the shape it had: in its place, and a box until then.
      if (!place && has.delete(el)) {
        sweep();
        place = take(span);
      }
      if (place) {
        s = { ...place, drawn: false, ticket: 0 };
        outlines.set(svg, s);
        void drawOutline(svg, s);
      }
    }
    if (s?.drawn) has.set(el, s);
    return shownAt(el);
  };

  return {
    shape(slab, el, box) {
      let slot: number | undefined;
      if (wantsMask(el)) slot = slotFor(el, slab.width, slab.height);
      else if (box instanceof HTMLElement) {
        const outline = outlineOf(box, skewOf(box));
        if (outline.svg) {
          slot = outlineFor(el, outline.svg, box.offsetWidth, box.offsetHeight);
          // The bright rim a box has comes from its formula. A shape gets
          // one from the code for round edges, 1 px wide: about as bright.
          // (Not a frame: it is mostly thinner than two such edges, like letters.)
          if (
            slot !== undefined &&
            !slab.bevel &&
            !slab.sunk &&
            slab.material !== EMISSIVE &&
            box.dataset.depthShape !== "frame"
          )
            slab.bevel = 1;
        } else if (slab.radii) {
          // Small squircles: a box with the round corners that come nearest.
          const { round } = outline;
          slab.radii = slab.radii.map((r, i) => r * (round[i] ?? 1)) as unknown as Corners;
        }
      }
      // (One that isn't drawn yet, or a word that there is no room for, casts
      // nothing: the shadow of its box is a grey slab behind it.)
      const asked = !!(el as HTMLElement).dataset.depthShape;
      if (slot === undefined)
        return !(
          isText(el) ||
          shapes.get(el)?.drawn === false ||
          (asked && pending.has(wants.get(el) ?? ""))
        );
      slab.mask = slot + (asked ? SHAPE_ONLY : 0);
      slab.radii = [0, 0, 0, 0]; // (its corners are in its shape)
      return true;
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
        if (s) release(s);
      }
      for (const el of wants.keys()) {
        if (els.has(el)) continue;
        wants.delete(el);
        has.delete(el);
      }
      sweep();
    },
    redraw,
  };
}

/** The element's own image, decoded; an SVG at the size it has before it is turned. */
async function sourceOf(el: Element, width: number, height: number): Promise<ImageBitmap> {
  // Its letters (data-depth-shape="text"): mask-text.ts, loaded on demand.
  if ((el as HTMLElement).dataset.depthShape === "text") {
    return (await import("./mask-text.ts")).textImage(el);
  }
  return (await import("./mask-image.ts")).alphaImage(el, width, height, svgImage);
}

/** An SVG, drawn. */
export async function svgImage(svg: string): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The slot's mip chain: the shape in the middle of level 0 (`span` cells
 * wide), then halvings. Every level is drawn with high-quality smoothing,
 * the first above all: it shrinks the shape's own image, often several
 * times over, and the default reads only a few of the pixels under each
 * texel, which left grain in the letters' edges.
 *
 * The canvases are kept out of the GPU (`willReadFrequently`), as the letters'
 * own is: they are drawn while the shaders compile, and copying one that is on
 * the GPU waits for all that is before it there. One glowing heading held up
 * its page for 1.6 s (software rendering).
 */
function mipChain(image: ImageBitmap, span: number): OffscreenCanvas[] {
  const levels: OffscreenCanvas[] = [];
  const pad = (MASK_SLOT_PX - MASK_CONTENT_PX) / 2;
  const base = new OffscreenCanvas(MASK_SLOT_PX * span, MASK_SLOT_PX);
  const ctx = base.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, pad * span, pad, MASK_CONTENT_PX * span, MASK_CONTENT_PX);
  }
  levels.push(base);
  for (let l = 1; l < MASK_MIPS; l++) {
    const size = MASK_SLOT_PX >> l;
    const level = new OffscreenCanvas(size * span, size);
    const ctx = level.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(levels[l - 1] as OffscreenCanvas, 0, 0, size * span, size);
    }
    levels.push(level);
  }
  return levels;
}
