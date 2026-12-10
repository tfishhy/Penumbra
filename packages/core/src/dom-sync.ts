import { createMaskRegistry, type MaskImage, wantsMask } from "./mask.ts";
import { type MaterialKnobs, materialId, parseColor } from "./material.ts";
import type { Slab } from "./slab.ts";

/**
 * Keeps a list of slabs in sync with the `[data-depth]` elements under a root.
 *
 * The cost model (budget: ≤ 1 ms main-thread JS per frame, ~0 when idle):
 *
 *  - **Observers only mark dirty.** Mutation, resize, font and image events
 *    set a flag and ask for a frame. They never read layout themselves.
 *  - **One batched read phase per frame.** `read()` is called at the start
 *    of the frame. It reads every rect it needs in one go, then the caller
 *    uploads to the GPU. There are no DOM writes in between, so the browser
 *    computes layout at most once (no "layout thrashing").
 *  - **Expensive things are cached at scan time.** Element list, depths,
 *    corner-radius specs, fixed/sticky ancestry: these need
 *    `getComputedStyle`. They are recomputed (a *rescan*) only when a change
 *    can affect them: lit elements added, removed or restyled, a stylesheet
 *    added. Anything else (text edits, unlit elements coming and going) can
 *    still reflow the page, so it triggers a plain *re-read* of the rects,
 *    which is several times cheaper.
 *  - **Nothing runs when nothing changes.** Only elements marked
 *    `data-depth-animated` (and their lit descendants) are re-read every
 *    frame, and only while some exist. Scrolling changes a GPU uniform; only
 *    sticky-positioned elements need a re-read then.
 */

export interface DomSync {
  /**
   * Bring the slabs up to date. Call once per frame, before rendering.
   * Returns the slab list if anything was re-read, or null if nothing changed.
   */
  read(): readonly Slab[] | null;
  /** True if some elements must be re-read every frame (animated ones). */
  readonly animating: boolean;
  /** Force a full rescan next frame (for layout changes no observer sees). */
  refresh(): void;
  /** Tell the sync the page scrolled (sticky elements need re-reading). */
  scrolled(): void;
  /**
   * The page's background colour (0..1 RGB): the body's, else the root's,
   * else white (a canvas's default). Read at each rescan.
   */
  readonly pageColor: readonly [number, number, number];
  /** Alpha masks rasterised since the last call, to upload (see mask.ts). */
  takeMasks(): MaskImage[];
  destroy(): void;
}

/** A lit element and everything about it that's costly to compute. */
interface Entry {
  el: HTMLElement;
  /** Absolute height (data-depth plus the nearest lit ancestor's). */
  z: number;
  /**
   * Corner radii, CSS order (top-left, top-right, bottom-right,
   * bottom-left): a px value, or a percentage of the shorter side.
   */
  radii: CornerRadius[];
  /** Whether the corners differ (then the slab carries all four). */
  uneven: boolean;
  /** Its own 2D rotation and scale (CSS transform / rotate), if any. */
  frame: Frame | null;
  /** position: fixed itself or via an ancestor: rect stays in viewport space. */
  fixed: boolean;
  /** Inside position: sticky: its document position changes with scroll. */
  sticky: boolean;
  /** data-depth-animated itself or via an ancestor: re-read every frame. */
  animated: boolean;
  /** Material table index, from data-material. */
  material: number;
  /** Computed background colour (0..1 RGB), or white if it has none. */
  albedo: [number, number, number];
  /** data-light: the colour it shines (its own value, else albedo), or null. */
  light: [number, number, number] | null;
  /** data-roughness / data-metalness / data-transmission, if any is set. */
  knobs: MaterialKnobs | undefined;
}

const SELECTOR = "[data-depth]";

/** A 0..1 number attribute (a bare number or a percentage), or undefined. */
function unit(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const t = raw.trim();
  const v = Number.parseFloat(t);
  if (!Number.isFinite(v)) return undefined;
  return Math.min(Math.max(t.endsWith("%") ? v / 100 : v, 0), 1);
}

/** An element's material knobs (data-roughness, -metalness, -transmission). */
function knobsOf(el: HTMLElement): MaterialKnobs | undefined {
  const knobs: MaterialKnobs = {};
  const roughness = unit(el.dataset.roughness);
  const metalness = unit(el.dataset.metalness);
  const transmission = unit(el.dataset.transmission);
  if (roughness !== undefined) knobs.roughness = roughness;
  if (metalness !== undefined) knobs.metalness = metalness;
  if (transmission !== undefined) knobs.transmission = transmission;
  return Object.keys(knobs).length > 0 ? knobs : undefined;
}

/**
 * `masks`: rasterise `data-depth-shape="alpha"` shapes (needs a renderer that
 * uploads them; the worker path doesn't yet, so it casts box shadows).
 */
export function createDomSync(root: Element, onDirty: () => void, masks = false): DomSync {
  let entries: Entry[] = [];
  let slabs: Slab[] = [];
  let needsRescan = true;
  let needsRead = true;
  let scrollDirty = false;
  let animatedCount = 0;
  let pageColor: [number, number, number] = [1, 1, 1];

  const markDirty = () => {
    needsRead = true;
    onDirty();
  };
  const markRescan = () => {
    needsRescan = true;
    markDirty();
  };
  // A shape that finishes rasterising changes its slab (box → mask).
  const maskRegistry = masks ? createMaskRegistry(markDirty) : null;

  // --- Triggers: each only marks dirty --------------------------------------

  // Structure, attribute and text changes. Each record is classified:
  //  - ignore: it only concerns the engine's own overlay canvas (or creating
  //    the overlay would trigger a pointless rescan);
  //  - rescan: it can change which elements are lit or their cached styles;
  //  - re-read: anything else, since it can still move lit elements.
  // (A removed subtree keeps its children, so `containsLit` works on it.)
  const isOverlay = (n: Node) => n instanceof HTMLCanvasElement && "penumbraOverlay" in n.dataset;
  const containsLit = (n: Node) =>
    n instanceof Element && (n.matches(SELECTOR) || n.querySelector(SELECTOR) !== null);
  const isStylesheet = (n: Node) =>
    n instanceof HTMLStyleElement || (n instanceof HTMLLinkElement && n.rel === "stylesheet");
  const classify = (r: MutationRecord): "ignore" | "rescan" | "reread" => {
    if (isOverlay(r.target)) return "ignore";
    switch (r.type) {
      case "attributes":
        // data-depth* changes membership or z (even when the attribute was
        // just removed, so the target no longer matches). data-material,
        // class, style and hidden restyle the target and its subtree only.
        return r.attributeName?.startsWith("data-depth") ||
          r.attributeName === "data-light" ||
          containsLit(r.target)
          ? "rescan"
          : "reread";
      case "characterData":
        // Text inside a <style> element is CSS.
        return r.target.parentNode instanceof HTMLStyleElement ? "rescan" : "reread";
      default: {
        const nodes = [...r.addedNodes, ...r.removedNodes];
        if (nodes.length > 0 && nodes.every(isOverlay)) return "ignore";
        return r.target instanceof HTMLStyleElement ||
          nodes.some((n) => containsLit(n) || isStylesheet(n))
          ? "rescan"
          : "reread";
      }
    }
  };
  const mutations = new MutationObserver((records) => {
    let dirty = false;
    for (const r of records) {
      const kind = classify(r);
      if (kind === "rescan") return markRescan();
      if (kind === "reread") dirty = true;
    }
    if (dirty) markDirty();
  });
  mutations.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "data-depth",
      "data-depth-animated",
      "data-material",
      "data-emission",
      "data-light",
      "data-roughness",
      "data-metalness",
      "data-transmission",
      "class",
      "style",
      "hidden",
    ],
  });
  // Stylesheets added to <head> at runtime (CSS-in-JS, lazy-loaded routes)
  // can restyle lit elements. (Rules inserted with CSSOM's insertRule fire no
  // event at all: call scene.refresh() after those.)
  if (!root.contains(document.head)) {
    mutations.observe(document.head, { subtree: true, childList: true, characterData: true });
  }

  // Size changes of the root (content reflow) and of each lit element.
  const resizes = new ResizeObserver(markDirty);
  resizes.observe(root);

  // Window size, web fonts finishing (text reflows), images loading (they
  // grow), CSS transitions/animations finishing (elements end up somewhere
  // new; for intermediate frames, mark the element data-depth-animated).
  // These events don't bubble, so listen in the capture phase, on the whole
  // document: an image loading *above* the root shifts it too. A stylesheet
  // finishing loading can restyle lit elements, so it rescans.
  window.addEventListener("resize", markDirty);
  document.fonts?.addEventListener("loadingdone", markDirty);
  const onLoadish = (e: Event) =>
    e.target instanceof HTMLLinkElement ? markRescan() : markDirty();
  const capture = { capture: true, passive: true } as const;
  for (const type of ["load", "transitionend", "animationend"]) {
    document.addEventListener(type, onLoadish, capture);
  }

  // --- Scan: find elements and cache their costly properties ----------------

  const rescan = () => {
    const els = [
      ...(root.matches(SELECTOR) ? [root] : []),
      ...root.querySelectorAll(SELECTOR),
    ] as HTMLElement[];

    // Ancestor positioning is looked up per element up to the root; cache
    // the answer per ancestor so shared ancestors are only checked once.
    const positionOf = new Map<Element, string>();
    const position = (el: Element) => {
      let p = positionOf.get(el);
      if (p === undefined) {
        p = getComputedStyle(el).position;
        positionOf.set(el, p);
      }
      return p;
    };

    const zOf = new Map<Element, number>();
    const next: Entry[] = [];
    for (const el of els) {
      // querySelectorAll returns document order, so a lit ancestor has
      // already been processed and its z is known.
      const litParent = el.parentElement?.closest(SELECTOR);
      const parentZ = litParent ? (zOf.get(litParent) ?? 0) : 0;
      const z = parentZ + (Number.parseFloat(el.dataset.depth ?? "") || 0);
      zOf.set(el, z);

      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;

      let fixed = false;
      let sticky = false;
      for (let a: Element | null = el; a && a !== document.documentElement; a = a.parentElement) {
        const p = position(a);
        if (p === "fixed") fixed = true;
        if (p === "sticky") sticky = true;
      }

      // Each corner can be "12px", "50%", or elliptical "10px 20px": take
      // its first value (slab corners are circular).
      const radii = [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ].map(parseRadius);
      const [r0] = radii;
      next.push({
        el,
        z,
        radii,
        uneven: radii.some((r) => r.value !== r0?.value || r.percent !== r0?.percent),
        fixed,
        sticky,
        animated: el.closest("[data-depth-animated]") !== null,
        material: materialId(el.dataset.material),
        // An emitter's colour is the light it gives off: data-emission if
        // set, else its background, like any other element's albedo.
        albedo: parseColor(el.dataset.emission) ?? parseColor(style.backgroundColor) ?? [1, 1, 1],
        frame: frameOf(style),
        light: null,
        knobs: knobsOf(el),
      });
      const entry = next[next.length - 1] as Entry;
      if (el.dataset.light !== undefined) {
        entry.light = parseColor(el.dataset.light) ?? entry.albedo;
      }
    }

    // Re-target the per-element ResizeObserver to the new set.
    const before = new Set(entries.map((e) => e.el));
    const after = new Set(next.map((e) => e.el));
    for (const el of before) if (!after.has(el)) resizes.unobserve(el);
    for (const el of after) if (!before.has(el)) resizes.observe(el);
    maskRegistry?.retain(after);

    entries = next;
    animatedCount = next.filter((e) => e.animated).length;
    pageColor = backgroundOf(document.body) ?? backgroundOf(document.documentElement) ?? [1, 1, 1];
    needsRescan = false;
  };

  // --- Read: one batched pass over getBoundingClientRect --------------------

  // `scrollX`/`scrollY` are read once per read phase and passed in: each
  // window.scrollX access is a call into the browser, and reading them per
  // element cost more than the rects themselves (0.4 ms for 500 elements).
  const toSlab = (e: Entry, scrollX: number, scrollY: number): Slab => {
    const r = e.el.getBoundingClientRect();
    // Document space for normal elements (so scrolling changes nothing);
    // viewport space for fixed ones (the shader adds scroll back).
    const sx = e.fixed ? 0 : scrollX;
    const sy = e.fixed ? 0 : scrollY;
    // An animated element's transform can change every frame: re-read it.
    const frame = e.animated ? frameOf(getComputedStyle(e.el)) : e.frame;
    let width = r.width;
    let height = r.height;
    if (frame && e.el instanceof HTMLElement) {
      // getBoundingClientRect is the box around the rotated element; its
      // centre is the element's centre, but its size isn't the element's.
      // The layout size times the transform's scale is.
      width = e.el.offsetWidth * frame.scaleX;
      height = e.el.offsetHeight * frame.scaleY;
    }
    const scale = frame ? Math.min(frame.scaleX, frame.scaleY) : 1;
    const px = (r: CornerRadius | undefined) =>
      !r ? 0 : r.percent ? (r.value / 100) * Math.min(width, height) : r.value * scale;
    const radius = px(e.radii[0]);
    const slab: Slab = {
      x: r.left + r.width / 2 - width / 2 + sx,
      y: r.top + r.height / 2 - height / 2 + sy,
      width,
      height,
      radius,
      z: e.z,
      fixed: e.fixed,
      material: e.material,
      albedo: e.albedo,
    };
    if (frame && frame.angle !== 0) slab.rotation = frame.angle;
    if (e.light) slab.light = e.light;
    if (e.knobs) slab.knobs = e.knobs;
    if (e.uneven) {
      const [tl, tr, br, bl] = e.radii.map(px);
      slab.radii = [tl ?? 0, tr ?? 0, br ?? 0, bl ?? 0];
    }
    if (maskRegistry && wantsMask(e.el)) {
      const slot = maskRegistry.slotFor(e.el);
      if (slot !== undefined) slab.mask = slot;
    }
    return slab;
  };

  return {
    read() {
      if (needsRescan) rescan();
      const { scrollX, scrollY } = window;

      if (needsRead) {
        slabs = entries.map((e) => toSlab(e, scrollX, scrollY));
      } else if (animatedCount > 0 || scrollDirty) {
        // Partial re-read: only the elements that can have moved.
        let changed = false;
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i] as Entry;
          if (e.animated || (scrollDirty && e.sticky)) {
            slabs[i] = toSlab(e, scrollX, scrollY);
            changed = true;
          }
        }
        if (!changed) {
          scrollDirty = false;
          return null;
        }
      } else {
        return null;
      }
      needsRead = false;
      scrollDirty = false;
      return slabs;
    },

    get pageColor() {
      return pageColor;
    },

    get animating() {
      return animatedCount > 0;
    },

    refresh: markRescan,

    takeMasks() {
      return maskRegistry?.takeReady() ?? [];
    },

    scrolled() {
      if (entries.some((e) => e.sticky)) {
        scrollDirty = true;
      }
    },

    destroy() {
      mutations.disconnect();
      resizes.disconnect();
      window.removeEventListener("resize", markDirty);
      document.fonts?.removeEventListener("loadingdone", markDirty);
      for (const type of ["load", "transitionend", "animationend"]) {
        document.removeEventListener(type, onLoadish, capture);
      }
    },
  };
}

/** An element's own 2D rotation (radians, clockwise on screen) and scale. */
interface Frame {
  angle: number;
  scaleX: number;
  scaleY: number;
}

/**
 * The rotation and scale of an element's own CSS transform: `transform`
 * (resolved by the browser to `matrix(a, b, c, d, e, f)`) and the separate
 * `rotate` and `scale` properties. Null when there is none, the common case.
 * Skew and 3D transforms are approximated by their 2D rotation and scale.
 * Ancestors' transforms aren't followed: a rotated *container* still lights
 * its children as unrotated boxes (a known limit, see docs/api.md).
 */
function frameOf(style: CSSStyleDeclaration): Frame | null {
  let angle = 0;
  let scaleX = 1;
  let scaleY = 1;
  const t = style.transform;
  if (t && t !== "none") {
    const m = t.match(/matrix(3d)?\(([^)]+)\)/);
    const v = m?.[2]?.split(",").map(Number.parseFloat) ?? [];
    // matrix(a, b, c, d, …) and matrix3d(a, b, _, _, c, d, …)
    const [a, b, c, d] = m?.[1] ? [v[0], v[1], v[4], v[5]] : [v[0], v[1], v[2], v[3]];
    if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) {
      angle = Math.atan2(b, a);
      scaleX = Math.hypot(a, b);
      scaleY = Math.hypot(c, d);
    }
  }
  // `rotate: 30deg` and `scale: 1.2` apply on top of `transform`.
  const rotate = style.rotate;
  if (rotate && rotate !== "none") {
    const deg = rotate.match(/(-?[\d.]+)deg\s*$/);
    if (deg?.[1]) angle += (Number.parseFloat(deg[1]) * Math.PI) / 180;
  }
  const scale = style.scale;
  if (scale && scale !== "none") {
    const [sx = 1, sy = sx] = scale.split(/\s+/).map(Number.parseFloat);
    scaleX *= sx;
    scaleY *= sy;
  }
  if (Math.abs(angle) < 1e-4 && scaleX === 1 && scaleY === 1) return null;
  return { angle: Math.abs(angle) < 1e-4 ? 0 : angle, scaleX, scaleY };
}

interface CornerRadius {
  value: number;
  percent: boolean;
}

/** A computed corner radius ("12px", "50%", or elliptical "10px 20px": the first value). */
function parseRadius(css: string): CornerRadius {
  const r = css.split(" ")[0] ?? "0";
  return { value: Number.parseFloat(r) || 0, percent: r.endsWith("%") };
}

/** An element's opaque background colour, or null if it has none (or is see-through). */
function backgroundOf(el: Element | null): [number, number, number] | null {
  if (!el) return null;
  const css = getComputedStyle(el).backgroundColor;
  // Transparent (or mostly): the page shows what's behind it.
  const alpha = /rgba?\([^)]*,\s*([\d.]+)\)/.exec(css)?.[1];
  if (css === "transparent" || (alpha !== undefined && Number(alpha) < 0.5)) return null;
  return parseColor(css);
}
