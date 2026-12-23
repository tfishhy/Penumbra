import { zoomOf } from "./anchor.ts";
import type { Components } from "./components.ts";
import { glowCap } from "./contrast.ts";
import type { Frame } from "./frame.ts";
import type { Lamp } from "./lamp-attributes.ts";
import type { MaskImage, MaskRegistry } from "./mask.ts";
import {
  EMISSIVE,
  inStyle,
  type MaterialKnobs,
  materialId,
  parseColor,
  parseUnit,
} from "./material.ts";
import type { MediaWatcher } from "./media-light.ts";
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
  read(seen?: boolean): readonly Slab[] | null;
  /** True if some elements must be re-read every frame (animated ones). */
  readonly animating: boolean;
  /** Force a full rescan next frame (for layout changes no observer sees). */
  refresh(): void;
  /**
   * Tell the sync something scrolled: the page (sticky elements need
   * re-reading) or, with `inner`, a scroll container inside it (the
   * elements inside scroll containers do).
   */
  scrolled(inner?: boolean): void;
  /**
   * The page's background colour (0..1 RGB): the body's, else the root's,
   * else white (a canvas's default). Read at each rescan.
   */
  readonly pageColor: readonly [number, number, number];
  /** The code for what the elements are (lights, web components): then read again. */
  readonly loaded: Promise<unknown> | undefined;
  /** Alpha masks rasterised since the last call, to upload (see mask.ts). */
  takeMasks(): MaskImage[];
  destroy(): void;
}

/** A lit element and everything about it that's costly to compute. */
interface Entry {
  el: HTMLElement;
  /** The box it is drawn as: itself, or one inside it (a web component's). */
  box: HTMLElement;
  /** The nearest lit element it is in. */
  on: HTMLElement | null;
  /** It has something for lift.ts to follow. */
  lifts: boolean;
  /** Absolute height (data-depth plus the nearest lit ancestor's). */
  z: number;
  /** Its own data-depth: below 0 it is cut into what it is on. */
  depth: number;
  /** data-bevel and data-texture. */
  bevel: number;
  texture: string;
  /**
   * Corner radii, CSS order (top-left, top-right, bottom-right,
   * bottom-left), as computed: "12px", "50%", or elliptical "10px 20px".
   */
  radii: string[];
  /** CSS zoom on it (zoomOf). */
  zoom: number;
  /** Its outline may be no rounded box: data-depth-shape, clip-path, mask, corner-shape, elliptical corners. */
  odd: boolean;
  /** Its own 2D rotation and scale (CSS transform / rotate), if any. */
  frame: Frame | null;
  /**
   * position: fixed itself or via an ancestor, with no transformed (or
   * filtered, contained…) ancestor above it: rect stays in viewport space.
   */
  fixed: boolean;
  /** Inside position: sticky: its document position changes with scroll. */
  sticky: boolean;
  /**
   * Ancestors that clip it (overflow other than visible), nearest first.
   * Its slab is cut to their visible boxes, and dropped where they hide it
   * entirely: content scrolled out of a scroll box casts no shadow.
   */
  clippers: Element[];
  /** The height of the lit element that clips it (popups.ts), or 0. */
  floor?: number | undefined;
  /** One of its clippers can scroll: re-read it when a scroll box scrolls. */
  scrolls: boolean;
  /** Inside content-visibility: auto: it has no box while the browser skips that. */
  skipped: boolean;
  /** data-depth-animated itself or via an ancestor: re-read every frame. */
  animated: boolean;
  /** Material table index, from data-material. */
  material: number;
  /** Computed background colour (0..1 RGB), or white if it has none. */
  albedo: [number, number, number];
  /** CSS opacity, its ancestors' included. */
  opacity: number;
  /** Its text colour, if it has text of its own (else null). */
  ink: [number, number, number] | null;
  /** Its own opaque background colour, or null if transparent. */
  surface: [number, number, number] | null;
  /** The colour its text is on: that, or that of what it is on. */
  under: [number, number, number];
  /** The glow cap for its text (contrast.ts), worked out once per scan. */
  glowCap: number;
  /** It is a light (data-light…), or null; also until the code that reads it is here. */
  lamp: Lamp | null;
  /** data-roughness / data-metalness / data-transmission, if any is set. */
  knobs: MaterialKnobs | undefined;
  /**
   * The lifts that move this element: its own (data-depth-hover/-press) and
   * its lit ancestors', as their elements. Its z is z plus their offsets.
   */
  chain: HTMLElement[];
}

/**
 * Whether an element shows any text: the first non-blank text node in it,
 * found without building its whole textContent.
 */
function hasText(el: Element): boolean {
  // A field's words are not in the page's text, and an icon's strokes are ink too.
  if ("value" in el || el.querySelector("svg,input")) return true;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.textContent?.trim()) return true;
  }
  return false;
}

/** The most of an emitter's colour on what stands on it. */
const ON_EMITTER = 0.15;
const SELECTOR = "[data-depth]";
const MOVING = "[data-depth-animated]";
/** Less of an element than this is not there. */
const FAINT = 0.02;
/** What of an element rises, sinks or shines by itself, or by the pointer (lift.ts)… */
const MOVES =
  "depth-hover depth-press light-hover light-start light-switch light-chase light-colors".split(
    " ",
  );
const LIFTS = MOVES.map((name) => `[data-${name}]`).join();
/** …and all that is said of its light. */
const ATTRIBUTES = [
  ...MOVES,
  ..."depth depth-animated depth-shape material bevel texture emission light backlight glare warmth roughness metalness transmission".split(
    " ",
  ),
];
/** Elements that are lights. */
const LAMPS = "[data-light], [data-backlight], [data-light-hover]";

/** A 0..1 number attribute (a bare number or a percentage), or undefined. */
const unit = parseUnit;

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
 * `masks`: rasterise `data-depth-shape` shapes (alpha and text) for the
 * renderer to upload (takeMasks): the main-thread renderer uploads them
 * directly, the worker renderer sends them over as bitmaps. Without it,
 * shaped elements cast their box's shadow.
 */
export function createDomSync(root: Element, onDirty: () => void, masks = false): DomSync {
  let entries: Entry[] = [];
  // One per entry, parallel to `entries`; null where clippers hide it.
  let slabs: (Slab | null)[] = [];
  let needsRescan = true;
  // What the next rescan must look at again (roadmap 7.4). A full rescan
  // re-reads every lit element's computed style (~10 ms at 1,200); most
  // mutations touch one subtree, so only the lit elements inside the
  // subtrees in `rescanRoots` are re-read, and the rest keep their cached
  // entries. `rescanAll` (stylesheets, refresh(), the first scan) re-reads all.
  let rescanAll = true;
  const rescanRoots = new Set<Node>();
  /** Past this many touched subtrees, one full pass is cheaper. */
  const MAX_RESCAN_ROOTS = 32;
  // Every lit element seen by the last scan: its z, and its entry (null if
  // hidden). Reused for elements outside the touched subtrees.
  let scanned = new Map<Element, { z: number; entry: Entry | null }>();
  let needsRead = true;
  let tokens = false;
  let scrollDirty = false;
  let innerScrollDirty = false;
  let animatedCount = 0;
  let pageColor: [number, number, number] = [1, 1, 1];

  const markDirty = () => {
    needsRead = true;
    onDirty();
  };
  const markRescan = () => {
    needsRescan = true;
    rescanAll = true;
    markDirty();
  };
  /**
   * Rescan only the lit elements inside `node` (none: only drop removed ones).
   */
  const markRescanIn = (node: Node | null) => {
    needsRescan = true;
    if (node) rescanRoots.add(node);
    if (rescanRoots.size > MAX_RESCAN_ROOTS) rescanAll = true;
    markDirty();
  };
  // A shape that finishes rasterising changes its slab (box → mask).
  // Loaded (mask-registry.ts) the first time an element wants a shape.
  let maskRegistry: MaskRegistry | null = null;
  let maskLoading = false;
  const shapes = () => {
    if (masks && !maskRegistry && !maskLoading) {
      maskLoading = true;
      void import("./mask-registry.ts").then((m) => {
        maskRegistry = m.createMaskRegistry(markDirty);
        markDirty();
      });
    }
    return maskRegistry;
  };

  // Elements that are lights: how they are read (lamp-attributes.ts), loaded
  // the first time a scan finds one. Those that shine in the colour of what
  // they show (media-light.ts) are sampled, and mark dirty when it moves.
  let lamps: typeof import("./lamp-attributes.ts") | null = null;
  let media: MediaWatcher | undefined;
  let loaded: Promise<unknown> | undefined;
  const asked = new Set<unknown>();
  const load = <T>(what: () => Promise<T>, then: (code: T) => void) => {
    if (asked.has(what)) return;
    asked.add(what);
    loaded = Promise.all([
      loaded,
      what().then((code) => {
        then(code);
        markRescan();
      }),
    ]);
  };
  const lampCode = () => import("./lamp-attributes.ts");

  // How elements are turned (frame.ts), loaded with the first that is.
  let frames: typeof import("./frame.ts") | null = null;
  const frameCode = () => import("./frame.ts");
  const matrixOf = (style: CSSStyleDeclaration, within?: boolean): DOMMatrix | null => {
    const { transform, rotate, scale, perspective } = style;
    // ("none", all of them, as a rule.)
    if (!/\d/.test(transform + rotate + scale + (within ? perspective : ""))) return null;
    if (frames) return frames.matrixOf(style, within);
    load(frameCode, (m) => {
      frames = m;
    });
    return null;
  };

  // Web components (components.ts), loaded by follow.ts with the first.
  let parts: Components | undefined;
  const up = (a: Element) => (parts ? parts.up(a) : a.parentElement);
  /** How an element is turned: by itself, and by all that it is in. */
  const frameOf = (
    el: HTMLElement,
    box: HTMLElement,
    turns: (a: Element) => DOMMatrix | null = (a) => matrixOf(getComputedStyle(a), true),
  ): Frame | null => {
    let m = matrixOf(getComputedStyle(el));
    for (let a = up(el); a; a = up(a)) {
      const turn = turns(a);
      if (turn) m = m ? turn.multiply(m) : turn;
    }
    return (m && frames?.frameOf(m, box)) ?? null;
  };
  const above = (el: Element, selector = SELECTOR) =>
    parts ? parts.above(el, selector) : (el.parentElement?.closest<HTMLElement>(selector) ?? null);

  // What moves by itself (follow.ts), loaded once the page is read.
  let follow: import("./follow.ts").Follow | undefined;
  const loadFollow = () => {
    if (following || !document.getAnimations) return;
    following = true;
    const code = import("./follow.ts").then((m) => {
      if (destroyed) return;
      follow = m.createFollow(root, containsLit, markRescanIn, markDirty, watch, (found) => {
        parts = found;
        markRescan();
      });
      markDirty();
      return follow.ready;
    });
    loaded = Promise.all([loaded, code]);
  };
  let following = false;

  // --- Triggers: each only marks dirty --------------------------------------

  // Structure, attribute and text changes. Each record is classified:
  //  - ignore: it only concerns the engine's own overlay canvas (or creating
  //    the overlay would trigger a pointless rescan);
  //  - rescan: it can change which elements are lit or their cached styles;
  //  - re-read: anything else, since it can still move lit elements.
  // (A removed subtree keeps its children, so `containsLit` works on it.)
  const isOverlay = (n: Node) => n instanceof HTMLCanvasElement && "penumbraOverlay" in n.dataset;
  const containsLit = (n: Node) =>
    n instanceof Element &&
    (n.matches(SELECTOR) || n.querySelector(SELECTOR) !== null || !!parts?.matters(n));
  const isStylesheet = (n: Node) =>
    n instanceof HTMLStyleElement || (n instanceof HTMLLinkElement && n.rel === "stylesheet");
  //  A rescan is "all" when CSS itself changed (it can restyle anything),
  //  else "subtree": the lit elements under the returned nodes (none, for a
  //  removal: the removed elements are simply dropped).
  type Kind = "ignore" | "reread" | "all" | { subtree: Node[] };
  const classify = (r: MutationRecord): Kind => {
    if (isOverlay(r.target)) return "ignore";
    switch (r.type) {
      case "attributes":
        // data-depth* and data-light* change membership or z (even when the attribute was
        // just removed, so the target no longer matches). data-material,
        // class, style and hidden restyle the target and its subtree only
        // (sibling and :has() selectors aside: see refresh()).
        if (r.target === document.documentElement && r.target !== root)
          return r.attributeName === "style" ? "ignore" : "all";
        // (Every data- attribute that is watched is about the lighting.)
        return r.attributeName?.startsWith("data-") || containsLit(r.target)
          ? { subtree: [r.target] }
          : "reread";
      case "characterData":
        // Text inside a <style> element is CSS.
        return r.target.parentNode instanceof HTMLStyleElement ? "all" : "reread";
      default: {
        const nodes = [...r.addedNodes, ...r.removedNodes];
        if (nodes.length > 0 && nodes.every(isOverlay)) return "ignore";
        if (r.target instanceof HTMLStyleElement || nodes.some(isStylesheet)) return "all";
        if (!nodes.some(containsLit)) return "reread";
        return { subtree: [...r.addedNodes].filter(containsLit) };
      }
    }
  };
  const mutations = new MutationObserver((records) => {
    let dirty = false;
    for (const r of records) {
      const kind = classify(r);
      if (kind === "all") return markRescan();
      if (kind === "reread") dirty = true;
      else if (kind !== "ignore") {
        markRescanIn(null);
        for (const n of kind.subtree) markRescanIn(n);
      }
    }
    if (dirty) markDirty();
  });
  const changes = {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      ...ATTRIBUTES.map((name) => `data-${name}`),
      "class",
      "style",
      "hidden",
      "open", // a dialog shown modally is fixed from then on
    ],
  };
  mutations.observe(root, changes);
  // Stylesheets added to <head> at runtime (CSS-in-JS, lazy-loaded routes)
  // can restyle lit elements. (Rules inserted with CSSOM's insertRule fire no
  // event at all: call scene.refresh() after those.)
  if (!root.contains(document.head)) {
    mutations.observe(document.head, { subtree: true, childList: true, characterData: true });
  }

  // The page's theme is often a class or an attribute of <html>, over the root.
  // (Its inline style is left out: the engine writes variables there.)
  const { documentElement } = document;
  if (root !== documentElement) mutations.observe(documentElement, { attributes: true });

  // Size changes of the root (content reflow) and of each lit element.
  const resizes = new ResizeObserver(markDirty);
  resizes.observe(root);

  // Window size, web fonts finishing (text reflows), images loading (they
  // grow), CSS transitions/animations finishing (elements end up somewhere
  // new; follow.ts follows them on the way).
  // These events don't bubble, so listen in the capture phase, on the whole
  // document: an image loading *above* the root shifts it too. A stylesheet
  // finishing loading can restyle lit elements, so it rescans.
  const ended = new AbortController();
  const capture = { capture: true, passive: true, signal: ended.signal };
  // (A media query may have changed a height that is a CSS variable.)
  const onResize = () => (tokens ? markRescan() : markDirty());
  window.addEventListener("resize", onResize, capture);
  // A font arriving late also reshapes the letters of text shapes.
  const onFonts = () => {
    maskRegistry?.redraw();
    markDirty();
  };
  document.fonts?.addEventListener("loadingdone", onFonts, capture);
  // So does what a fade out ends with: `visibility: hidden` or `display:
  // none` after a delay is not there yet when the class that asks for it is.
  const onLoadish = (e: Event) => {
    const { target } = e;
    const faded = (e as TransitionEvent).propertyName ?? "";
    if (target instanceof HTMLLinkElement || /^(visib|disp)/.test(faded)) markRescan();
    // The colours it is lit by, or the page's own; how much of it there is.
    else if (/color$|^opacity/.test(faded) && containsLit(target as Node))
      markRescanIn(target as Node);
    else markDirty();
  };
  const listen = (to: Node) => {
    for (const type of [
      "load",
      "transitionend",
      "animationend",
      "contentvisibilityautostatechange",
    ])
      to.addEventListener(type, onLoadish, capture);
  };
  listen(document);
  /** None of these leave a shadow root, and neither does its scrolling. */
  const watch = (inner: ShadowRoot) => {
    mutations.observe(inner, changes);
    listen(inner);
    const onScroll = () => {
      innerScrollDirty = true;
      onDirty();
    };
    inner.addEventListener("scroll", onScroll, capture);
  };

  // --- Hover and press (data-depth-hover, data-depth-press) ----------------
  //
  // lift.ts, loaded when a scan first finds a lifted element (roadmap 20.4).
  let lifts: import("./lift.ts").Lifts | null = null;
  let liftsLoading = false;
  let liftEls = new Set<HTMLElement>();
  let destroyed = false;
  const syncLifts = () => {
    if (lifts) lifts.set(liftEls);
    else if (liftEls.size > 0 && !liftsLoading) {
      liftsLoading = true;
      void import("./lift.ts").then(
        (m) => {
          if (destroyed) return;
          lifts = m.createLifts(onDirty);
          lifts.set(liftEls);
        },
        () => {
          liftsLoading = false; // a failed chunk load: try again on the next scan
        },
      );
    }
  };
  /**
   * An entry's current height: its resting z plus its chain's lifts. And how
   * far it is cut into what it is on, by its own depth (or a press).
   */
  const heights = (e: Entry) => {
    let z = e.z + (follow?.raised(e.el) ?? 0);
    if (lifts) for (const el of e.chain) z += lifts.offset(el);
    return { z, sunk: Math.max(-e.depth - (lifts?.offset(e.el) ?? 0), 0) };
  };

  // --- Scan: find elements and cache their costly properties ----------------

  const rescan = () => {
    const els = [
      ...(parts?.find(SELECTOR) ?? [
        ...(root.matches(SELECTOR) ? [root] : []),
        ...root.querySelectorAll(SELECTOR),
      ]),
      ...(follow?.outside() ?? []),
    ] as HTMLElement[];
    const roots = rescanAll ? null : [...rescanRoots];
    const nextScanned = new Map<Element, { z: number; entry: Entry | null }>();

    // Ancestors are looked up per element up to the root; what they answer
    // is kept, so shared ones are only asked once.
    const once = <T>(read: (style: CSSStyleDeclaration) => T) => {
      const known = new Map<Element, T>();
      return (el: Element) => {
        if (!known.has(el)) known.set(el, read(getComputedStyle(el)));
        return known.get(el) as T;
      };
    };
    const position = once((s) => s.position);
    const opacity = once((s) => Number(s.opacity));
    const turns = once((s) => matrixOf(s, true));
    const skips = once((s) => s.contentVisibility === "auto");
    // Overflow, folded to one value: "visible" unless either axis clips;
    // "auto"/"scroll" if either scrolls.
    const overflow = once((s): string => {
      const axes = [s.overflowX, s.overflowY];
      return axes.every((v) => v === "visible")
        ? "visible"
        : (axes.find((v) => v === "auto" || v === "scroll" || v === "overlay") ?? "hidden");
    });
    // Whether an ancestor holds its fixed descendants (see holdsFixed).
    // Only asked above fixed elements.
    const holds = once(holdsFixed);

    const zOf = new Map<Element, number>();
    const next: Entry[] = [];
    for (const el of els) {
      // Outside every touched subtree: nothing that decides its entry has
      // changed (its own attributes and style, and its ancestors', would
      // have made one of them a root), so keep it.
      const old = roots ? scanned.get(el) : undefined;
      if (old && roots && !roots.some((r) => (parts ? parts.within(r, el) : r.contains(el)))) {
        zOf.set(el, old.z);
        nextScanned.set(el, old);
        if (old.entry) next.push(old.entry);
        continue;
      }
      // querySelectorAll returns document order, so a lit ancestor has
      // already been processed and its z is known.
      const litParent = above(el);
      const parentZ = litParent ? (zOf.get(litParent) ?? 0) : 0;
      const own = getComputedStyle(el);
      const depth = el.dataset.depth ?? "";
      const rise = Number.parseFloat(inStyle(depth, own)) || 0;
      const z = parentZ + rise;
      const { bevel = "", texture = "" } = el.dataset;
      if (/var\(/.test(depth + bevel + texture)) tokens = true;
      zOf.set(el, z);
      nextScanned.set(el, { z, entry: null });

      const box = parts?.boxOf(el) ?? el;
      if (own.display === "none" || own.visibility === "hidden") continue;

      let fixed = false;
      let sticky = false;
      const clippers: Element[] = [];
      let scrolls = false;
      let skipped = false;
      let shown = 1;
      for (let a: Element | null = box; a && a !== document.documentElement; a = up(a)) {
        // A transformed (filtered, contained…) ancestor of a fixed element
        // is its containing block: it then scrolls (and clips) with that
        // ancestor, as any element in it does.
        if (fixed && holds(a)) fixed = false;
        // Clipping ancestors above a fixed element don't clip it (it
        // escapes to the viewport); the body's overflow is the viewport's.
        if (a !== box && !fixed && a !== document.body) {
          const o = overflow(a);
          if (o !== "visible") {
            clippers.push(a);
            if (o !== "hidden" && o !== "clip") scrolls = true;
          }
        }
        shown *= opacity(a);
        if (a !== box && skips(a)) skipped = true;
        const p = position(a);
        if (p === "fixed") fixed = true;
        if (p === "sticky") sticky = true;
      }

      // Faded out, by itself or with what it is in: nothing there to light.
      if (shown < FAINT) continue;

      const style = box === el ? own : getComputedStyle(box);
      // Its outline, if that is no rounded box: a shape, cut by CSS, or with corners that aren't round (mask-registry.ts sees to it).
      // (And a fieldset: its legend stands half out of it.)
      const odd =
        /alpha|text|frame|FIELDSET/.test(el.dataset.depthShape + box.tagName) ||
        style.clipPath + style.maskImage !== "nonenone" ||
        style.borderRadius.includes("/") ||
        // (Round, or a browser without it.)
        !/^$|^\S+\(1\)$/.test((style as { cornerShape?: string }).cornerShape ?? "");
      const radii = cornersOf(style);
      const frame = frameOf(el, box, turns);
      // (On something that leans: it casts its shadow along that.)
      if (frame?.lean && litParent && nextScanned.get(litParent)?.entry?.frame?.lean)
        frame.lean[3] = 1;
      next.push({
        el,
        box,
        on: litParent,
        lifts: el.matches(LIFTS),
        z,
        depth: rise,
        bevel: Number(inStyle(bevel, own)) || 0,
        texture: inStyle(texture, own),
        radii,
        zoom: zoomOf(el),
        odd: odd || !!frame?.skewed,
        fixed,
        sticky,
        clippers,
        scrolls,
        skipped,
        animated: el.matches(MOVING) || !!above(el, MOVING),
        material: materialId(el.dataset.material),
        // An emitter's colour is the light it gives off: data-emission if
        // set, else its background, like any other element's albedo.
        albedo: parseColor(inStyle(el.dataset.emission ?? "", style)) ??
          parseColor(style.backgroundColor) ?? [1, 1, 1],
        // Any text on it: its own colour, which unlit children (a heading,
        // a paragraph) inherit unless they set their own.
        ink: hasText(el) ? parseColor(style.color) : null,
        surface: parseColor(style.backgroundColor),
        glowCap: -1,
        under: pageColor,
        opacity: shown,
        frame,
        lamp: null,
        knobs: knobsOf(el),
        chain: [],
      });
      const entry = next[next.length - 1] as Entry;
      nextScanned.set(el, { z, entry });
      if (el.matches(LAMPS)) {
        if (lamps) entry.lamp = lamps.readLamp(el, style, entry.albedo);
        else
          load(lampCode, (m) => {
            lamps = m;
          });
      }
    }

    // Re-target the per-element ResizeObserver to the new set.
    const before = new Set(entries.map((e) => e.box));
    const after = new Set(next.map((e) => e.box));
    for (const el of before) if (!after.has(el)) resizes.unobserve(el);
    for (const el of after) if (!before.has(el)) resizes.observe(el);
    maskRegistry?.retain(new Set(els));

    // Hover/press lifts: each element's chain is its own lift (if any) and
    // its lit ancestors'. Their state survives rescans (keyed by element).
    // And their glow caps, for new entries (reused ones keep theirs: a page
    // colour change restyles the body, whose subtree is then rescanned). A
    // transparent element's text sits on its nearest lit ancestor's surface,
    // or the page. What stands on a glowing element is higher than its light:
    // that gets at its sides, and hardly on its face.
    pageColor = backgroundOf(document.body) ?? backgroundOf(document.documentElement) ?? [1, 1, 1];
    liftEls = new Set<HTMLElement>();
    for (const e of next) {
      // (In the page's order: what it is on has its own already.)
      const on = nextScanned.get(e.on as Element)?.entry;
      e.chain = [...(e.lifts ? [e.el] : []), ...(on?.chain ?? [])];
      if (e.lifts) liftEls.add(e.el);
      e.under = e.surface ?? on?.under ?? pageColor;
      if (e.glowCap < 0)
        e.glowCap = Math.min(
          e.ink ? glowCap(e.under, e.ink) : 1,
          on?.material === EMISSIVE ? ON_EMITTER : 1,
        );
    }
    syncLifts();

    entries = next;
    follow?.raise(next);
    animatedCount = next.filter((e) => e.animated).length;
    const shown = next.flatMap((e) => (e.lamp?.media ? e.lamp : []));
    if (shown.length) media ??= lamps?.createMediaWatcher(markDirty);
    media?.watch(shown);
    needsRescan = false;
    rescanAll = false;
    rescanRoots.clear();
    scanned = nextScanned;
    loadFollow();
  };

  // --- Read: one batched pass over getBoundingClientRect --------------------

  // `scrollX`/`scrollY` are read once per read phase and passed in: each
  // window.scrollX access is a call into the browser, and reading them per
  // element cost more than the rects themselves (0.4 ms for 500 elements).
  type Box = { left: number; top: number; right: number; bottom: number };
  // A box as its sides, in the order left, top, right, bottom: then corner i of
  // `border-radius` (from the top left, clockwise) is between sides i and i + 1.
  type Sides = [number, number, number, number];
  const sidesOf = (b: Box): Sides => [b.left, b.top, b.right, b.bottom];
  /**
   * What a clipping ancestor shows (its padding box, inside its borders and
   * scrollbars): its sides in viewport px, and its corners' radii in there.
   * Cached for one read phase.
   */
  let clips = new Map<Element, [sides: Sides, radii: number[]]>();
  const clipOf = (c: Element) => {
    let clip = clips.get(c);
    if (!clip) {
      const sides = sidesOf(c.getBoundingClientRect());
      const k = zoomOf(c);
      const [left, top] = sides;
      const x = left + c.clientLeft * k;
      const y = top + c.clientTop * k;
      clip = [
        // clientWidth is 0 for inline elements, which don't clip.
        c.clientWidth > 0 || c.clientHeight > 0
          ? [x, y, x + c.clientWidth * k, y + c.clientHeight * k]
          : sides,
        cornersOf(getComputedStyle(c)).map(
          (css) => (radiusIn(css, c.clientWidth) - c.clientLeft) * k,
        ),
      ];
      clips.set(c, clip);
    }
    return clip;
  };

  // A sticky element is stuck while the page scrolls and it doesn't: then it
  // is fixed to the screen, like the elements that always are. Remembered
  // by element, since a rescan makes new entries: where it was, at which
  // scroll, and whether it was stuck.
  const held = new WeakMap<Element, [left: number, top: number, scroll: number, stuck: boolean]>();
  const isStuck = (el: Element, left: number, top: number, scroll: number) => {
    const was = held.get(el);
    const stuck =
      !!was &&
      (scroll === was[2] ? was[3] : Math.abs(left - was[0]) + Math.abs(top - was[1]) < 0.5);
    held.set(el, [left, top, scroll, stuck]);
    return stuck;
  };

  const toSlab = (e: Entry, scrollX: number, scrollY: number): Slab | null => {
    // Asked for its box, the browser would lay out what it is skipping.
    if (e.skipped && !e.box.checkVisibility({ contentVisibilityAuto: true })) return null;
    // Text over several lines has a box on each, and so has a card that goes on
    // in the next column. (A table's caption is a second one, beside it.)
    const pieces = e.box.getClientRects();
    let r: Box & { width: number; height: number } =
      follow?.place(e.box) ??
      (pieces.length === 1 ? (pieces[0] as DOMRect) : e.box.getBoundingClientRect());
    // Its corners where a rounded one of what the element is in cuts them (as
    // round as that), and those that aren't there, a side being cut off.
    const within = [0, 0, 0, 0];
    const odd = e.odd || (pieces.length > 1 && e.box.tagName !== "TABLE");
    let cut: boolean[] = [];
    if (e.clippers.length > 0) {
      // Cut the box to what its clipping ancestors show. Nothing visible:
      // no slab. Rotated and shaped elements are kept whole when partly
      // visible (their shape can't be cut to a box).
      let { left, top, right, bottom } = r;
      for (const c of e.clippers) {
        const [clip] = clipOf(c);
        left = Math.max(left, clip[0]);
        top = Math.max(top, clip[1]);
        right = Math.min(right, clip[2]);
        bottom = Math.min(bottom, clip[3]);
      }
      if (right - left < 0.5 || bottom - top < 0.5) return null;
      if (!(e.frame || odd)) {
        const sides = [left, top, right, bottom];
        const own = sidesOf(r);
        for (const c of e.clippers) {
          const [clip, radii] = clipOf(c);
          // How far each side is from the clip's own.
          const off = sides.map((v, i) => Math.abs(v - (clip[i] as number)));
          radii.forEach((radius, i) => {
            // Off its corner, along a side, less of its arc is left.
            within[i] = Math.max(
              within[i] as number,
              radius - 1.7 * ((off[i] as number) + (off[(i + 1) % 4] as number)),
            );
          });
        }
        cut = sides.map((v, i) => v !== own[i]);
        r = new DOMRect(left, top, right - left, bottom - top);
      }
    }
    // Document space for normal elements (so scrolling changes nothing);
    // viewport space for fixed ones (the shader adds scroll back).
    const fixed = e.fixed || (e.sticky && isStuck(e.el, r.left, r.top, scrollX + scrollY));
    const sx = fixed ? 0 : scrollX;
    const sy = fixed ? 0 : scrollY;
    // An animated element's transform can change every frame: re-read it.
    const frame = e.animated ? frameOf(e.el, e.box) : e.frame;
    let width = r.width;
    let height = r.height;
    if (frame && frames) {
      // getBoundingClientRect is the box around the rotated element; its
      // centre is the element's centre, but its size isn't the element's.
      // The layout size times the transform's scale is.
      const [w, h] = frames.sizeOf(e.box);
      width = w * frame.scaleX * e.zoom;
      height = h * frame.scaleY * e.zoom;
    }
    const scale = (frame ? Math.min(frame.scaleX, frame.scaleY) : 1) * e.zoom;
    // (In the element's own px, so a percentage counts in those.)
    const px = (css: string | undefined) => radiusIn(css, Math.min(width, height) / scale) * scale;
    const radius = px(e.radii[0]);
    const slab: Slab = {
      x: r.left + r.width / 2 - width / 2 + sx + (frame?.offset[0] ?? 0),
      y: r.top + r.height / 2 - height / 2 + sy + (frame?.offset[1] ?? 0),
      width,
      height,
      radius,
      ...heights(e),
      floor: e.floor,
      fixed,
      material: e.material,
      albedo: e.albedo,
    };
    if (e.glowCap < 1) slab.glowCap = e.glowCap;
    if (e.opacity < 1) slab.opacity = e.opacity;
    if (frame && frame.angle !== 0) slab.rotation = frame.angle;
    if (frame?.lean) slab.lean = frame.lean;
    slab.bevel = e.bevel;
    slab.texture = e.texture;
    if (e.lamp) lamps?.lampOn(slab, e.lamp, e.el, lifts);
    if (e.knobs) slab.knobs = e.knobs;
    slab.radii = e.radii.map((c, i) =>
      Math.max(within[i] as number, cut[i] || cut[(i + 1) % 4] ? 0 : px(c)),
    ) as unknown as NonNullable<Slab["radii"]>;
    if (masks) {
      // (A percentage on an oblong is an ellipse.)
      if (odd || (e.radii[0]?.includes("%") && Math.abs(width - height) > 4))
        if (shapes()?.shape(slab, e.el, e.box) === false) return null;
    }
    return slab;
  };

  return {
    read(seen = true) {
      follow?.step();
      if (needsRescan) rescan();
      const { scrollX, scrollY } = window;
      clips = new Map();

      const lifted = lifts?.step(seen) ?? false;
      if (needsRead) {
        slabs = entries.map((e) => toSlab(e, scrollX, scrollY));
      } else if (animatedCount > 0 || scrollDirty || innerScrollDirty || lifted) {
        // Partial re-read: only the elements that can have moved. A lift
        // changes only z, so those slabs are copied with the new height.
        let changed = false;
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i] as Entry;
          if (
            e.animated ||
            (lifted && e.lamp?.moves) ||
            (scrollDirty && e.sticky) ||
            (innerScrollDirty && e.scrolls)
          ) {
            slabs[i] = toSlab(e, scrollX, scrollY);
            changed = true;
          } else if (lifted && e.chain.length > 0 && slabs[i]) {
            slabs[i] = { ...(slabs[i] as Slab), ...heights(e) };
            changed = true;
          }
        }
        if (!changed) {
          scrollDirty = false;
          innerScrollDirty = false;
          return null;
        }
      } else {
        return null;
      }
      needsRead = false;
      scrollDirty = false;
      innerScrollDirty = false;
      // Entries hidden by their clippers have no slab.
      return slabs.filter((s): s is Slab => s !== null);
    },

    get pageColor() {
      return pageColor;
    },

    get animating() {
      return animatedCount > 0 || !!lifts?.moving || !!follow?.moving;
    },

    refresh() {
      parts?.forget();
      maskRegistry?.redraw();
      markRescan();
    },

    get loaded() {
      return loaded;
    },

    takeMasks() {
      return maskRegistry?.takeReady() ?? [];
    },

    scrolled(inner) {
      if (inner) {
        if (entries.some((e) => e.scrolls)) innerScrollDirty = true;
      } else if (entries.some((e) => e.sticky)) {
        scrollDirty = true;
      }
    },

    destroy() {
      media?.watch([]);
      follow?.destroy();
      mutations.disconnect();
      resizes.disconnect();
      ended.abort();
      parts?.destroy();
      destroyed = true;
      lifts?.destroy();
    },
  };
}

/**
 * Whether an element is the containing block of its `position: fixed`
 * descendants instead of the viewport (CSS Transforms, Filter Effects,
 * Containment): a transform, translate, rotate, scale, perspective,
 * filter or backdrop-filter, paint or layout containment (container
 * queries included), or will-change naming one of those.
 */
export function holdsFixed(
  s: Pick<
    CSSStyleDeclaration,
    | "transform"
    | "translate"
    | "rotate"
    | "scale"
    | "perspective"
    | "filter"
    | "backdropFilter"
    | "contain"
    | "willChange"
    | "containerType"
  >,
): boolean {
  return (
    [s.transform, s.translate, s.rotate, s.scale, s.perspective, s.filter, s.backdropFilter].some(
      (v) => v && v !== "none",
    ) ||
    /paint|layout|strict|content/.test(s.contain ?? "") ||
    /transform|perspective|filter|translate|rotate|scale/.test(s.willChange ?? "") ||
    (s.containerType ?? "normal") !== "normal"
  );
}

/** A computed corner radius in px (an elliptical one's first), on a box `size` across. */
const radiusIn = (css: string | undefined, size: number): number =>
  (Number.parseFloat(css ?? "") || 0) * (css?.includes("%") ? size / 100 : 1);

// The four corners' `border-radius`, from the shorthand: one style read, which
// costs about as much as measuring a box. As CSS has it, what isn't said is as
// the corner across from it, or the first. (What is after a slash makes them
// elliptical: mask-outline.ts.)
const cornersOf = (style: CSSStyleDeclaration): string[] => {
  const [a = "", b = a, c = a, d = b] = style.borderRadius.replace(/ \/.*/, "").split(" ");
  return [a, b, c, d];
};

/** An element's opaque background colour, or null if it has none (or is see-through). */
function backgroundOf(el: Element | null): [number, number, number] | null {
  if (!el) return null;
  // Transparent (or mostly): the page shows what's behind it.
  return parseColor(getComputedStyle(el).backgroundColor, 0.49);
}
