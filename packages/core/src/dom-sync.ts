import { glowCap } from "./contrast.ts";
import { type MaskImage, type MaskRegistry, wantsMask } from "./mask.ts";
import { type MaterialKnobs, materialId, parseColor } from "./material.ts";
import type { MediaWatcher } from "./media-light.ts";
import type { Slab } from "./slab.ts";

type Media = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
const isMedia = (el: Element): el is Media =>
  el instanceof HTMLVideoElement ||
  el instanceof HTMLImageElement ||
  el instanceof HTMLCanvasElement;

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
  /** One of its clippers can scroll: re-read it when a scroll box scrolls. */
  scrolls: boolean;
  /** data-depth-animated itself or via an ancestor: re-read every frame. */
  animated: boolean;
  /** Material table index, from data-material. */
  material: number;
  /** Computed background colour (0..1 RGB), or white if it has none. */
  albedo: [number, number, number];
  /** Its text colour, if it has text of its own (else null). */
  ink: [number, number, number] | null;
  /** Its own opaque background colour, or null if transparent. */
  surface: [number, number, number] | null;
  /** The glow cap for its text (contrast.ts), worked out once per scan. */
  glowCap: number;
  /** data-light: the colour it shines (its own value, else albedo), or null. */
  light: [number, number, number] | null;
  /** data-backlight: the light hides under the element instead of over it. */
  lightBehind: boolean;
  /**
   * A <video>, <img> or <canvas> with a bare data-light: it shines in the
   * average colour of what it shows (media-light.ts), re-sampled while live.
   */
  media: Media | null;
  /** data-glare / data-warmth on a light (0..1), else 0. */
  lightGlare: number;
  lightWarmth: number;
  /** data-roughness / data-metalness / data-transmission, if any is set. */
  knobs: MaterialKnobs | undefined;
  /**
   * The lifts that move this element: its own (data-depth-hover/-press) and
   * its lit ancestors', as their elements. Its z is z plus their offsets.
   */
  chain: HTMLElement[];
}

/** A hover/press lift's state: the offset from its resting depth, eased toward target. */
interface Lift {
  offset: number;
  target: number;
}

/** Time constant of the hover/press ease, ms: 95% there after ~180 ms. */
export const LIFT_TAU = 60;

/** An element's lift target for its state: press, else hover or keyboard focus, else rest. */
/** A 0..1 attribute value ("" or missing: 0; "" alone means fully on). */
function unitOf(value: string | undefined): number {
  if (value === undefined) return 0;
  if (value.trim() === "") return 1;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0;
}

/**
 * Whether an element shows any text: the first non-blank text node in it,
 * found without building its whole textContent.
 */
function hasText(el: Element): boolean {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.textContent?.trim()) return true;
  }
  return false;
}

export function liftTarget(
  rest: number,
  hover: number | undefined,
  press: number | undefined,
  state: { hovered: boolean; pressed: boolean },
): number {
  if (state.pressed && press !== undefined) return press - rest;
  if (state.hovered && hover !== undefined) return hover - rest;
  return 0;
}

/** One step of the lift ease: exponential toward the target, snapping when close. */
export function stepLift(l: Lift, dt: number, instant: boolean): boolean {
  if (l.offset === l.target) return false;
  const next = instant ? l.target : l.target + (l.offset - l.target) * Math.exp(-dt / LIFT_TAU);
  l.offset = Math.abs(next - l.target) < 0.05 ? l.target : next;
  return true;
}

const depthNumber = (raw: string | undefined) => {
  const v = Number.parseFloat(raw ?? "");
  return Number.isFinite(v) ? v : undefined;
};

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

  // Media lights (roadmap 12.2): media-light.ts, loaded the first time a
  // page has one, samples their colours and marks dirty when one moves.
  let mediaEntries: Entry[] = [];
  let media: MediaWatcher | undefined;
  const watchMedia = (next: Entry[]) => {
    mediaEntries = next;
    if (media) media.watch(next);
    else if (next.length > 0) {
      void import("./media-light.ts").then((m) => {
        media ??= m.createMediaWatcher(markDirty);
        media.watch(mediaEntries);
      });
    }
  };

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
  //  A rescan is "all" when CSS itself changed (it can restyle anything),
  //  else "subtree": the lit elements under the returned nodes (none, for a
  //  removal: the removed elements are simply dropped).
  type Kind = "ignore" | "reread" | "all" | { subtree: Node[] };
  const classify = (r: MutationRecord): Kind => {
    if (isOverlay(r.target)) return "ignore";
    switch (r.type) {
      case "attributes":
        // data-depth* changes membership or z (even when the attribute was
        // just removed, so the target no longer matches). data-material,
        // class, style and hidden restyle the target and its subtree only
        // (sibling and :has() selectors aside: see refresh()).
        return r.attributeName?.startsWith("data-depth") ||
          r.attributeName === "data-light" ||
          r.attributeName === "data-backlight" ||
          r.attributeName === "data-glare" ||
          r.attributeName === "data-warmth" ||
          containsLit(r.target)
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
      // New text in a data-depth-shape="text" element: draw its letters
      // again. (Only once a page has shapes: no registry, no lookup.)
      if (maskRegistry && r.type !== "attributes") {
        const t = r.target instanceof Element ? r.target : r.target.parentElement;
        const shaped = t?.closest('[data-depth-shape="text"]');
        if (shaped) maskRegistry.redraw(shaped);
      }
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
  mutations.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "data-depth",
      "data-depth-animated",
      "data-depth-hover",
      "data-depth-press",
      "data-material",
      "data-emission",
      "data-light",
      "data-backlight",
      "data-glare",
      "data-warmth",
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
  // A font arriving late also reshapes the letters of text shapes.
  const onFonts = () => {
    maskRegistry?.redraw();
    markDirty();
  };
  document.fonts?.addEventListener("loadingdone", onFonts);
  const onLoadish = (e: Event) =>
    e.target instanceof HTMLLinkElement ? markRescan() : markDirty();
  const capture = { capture: true, passive: true } as const;
  for (const type of ["load", "transitionend", "animationend"]) {
    document.addEventListener(type, onLoadish, capture);
  }

  // --- Hover and press (data-depth-hover, data-depth-press) ----------------
  //
  // A lifted element rises (or sinks) to another depth while hovered (or
  // keyboard-focused) and pressed. The browser already knows those states
  // (:hover, :focus-visible, :active, touch included), so pointer and focus
  // events only ask it again, for the few lifted elements. The offset eases
  // toward its target in read(), one step per frame, and the renderer keeps
  // drawing while one moves. Under reduced motion it jumps.
  const lifts = new Map<HTMLElement, Lift>();
  let liftsMoving = false;
  let lastStep = 0;
  const reducedMotion = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const updateLiftTargets = () => {
    let changed = false;
    for (const [el, l] of lifts) {
      const target = liftTarget(
        depthNumber(el.dataset.depth) ?? 0,
        depthNumber(el.dataset.depthHover),
        depthNumber(el.dataset.depthPress),
        { hovered: el.matches(":hover, :focus-visible"), pressed: el.matches(":active") },
      );
      if (target !== l.target) {
        l.target = target;
        changed = true;
      }
    }
    if (changed && !liftsMoving) {
      liftsMoving = true;
      lastStep = performance.now();
      onDirty();
    }
  };
  const onLiftEvent = () => {
    if (lifts.size > 0) updateLiftTargets();
  };
  const liftEvents = [
    "pointerover",
    "pointerout",
    "pointerdown",
    "pointerup",
    "pointercancel",
    "focusin",
    "focusout",
  ];
  for (const type of liftEvents)
    document.addEventListener(type, onLiftEvent, { capture: true, passive: true });
  /** An entry's current height: its resting z plus its chain's lifts. */
  const zNow = (e: Entry) => {
    let z = e.z;
    for (const el of e.chain) z += lifts.get(el)?.offset ?? 0;
    return z;
  };
  /** Advance every moving lift by one frame; whether any moved. */
  const stepLifts = () => {
    if (!liftsMoving) return false;
    const now = performance.now();
    const dt = Math.min(now - lastStep, 100);
    lastStep = now;
    const instant = reducedMotion();
    let moved = false;
    let moving = false;
    for (const l of lifts.values()) {
      if (stepLift(l, dt, instant)) moved = true;
      if (l.offset !== l.target) moving = true;
    }
    liftsMoving = moving;
    return moved;
  };

  // --- Scan: find elements and cache their costly properties ----------------

  const rescan = () => {
    const els = [
      ...(root.matches(SELECTOR) ? [root] : []),
      ...root.querySelectorAll(SELECTOR),
    ] as HTMLElement[];
    const roots = rescanAll ? null : [...rescanRoots];
    const nextScanned = new Map<Element, { z: number; entry: Entry | null }>();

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

    // An ancestor's overflow, folded to one value: "visible" unless either
    // axis clips; "auto"/"scroll" if either scrolls. Cached like position.
    const overflowOf = new Map<Element, string>();
    const overflow = (el: Element) => {
      let o = overflowOf.get(el);
      if (o === undefined) {
        const st = getComputedStyle(el);
        const axes = [st.overflowX, st.overflowY];
        o = axes.every((v) => v === "visible")
          ? "visible"
          : (axes.find((v) => v === "auto" || v === "scroll" || v === "overlay") ?? "hidden");
        overflowOf.set(el, o);
      }
      return o;
    };

    // Whether an ancestor holds its fixed descendants (see holdsFixed).
    // Only asked above fixed elements, and cached like position.
    const holdsOf = new Map<Element, boolean>();
    const holds = (el: Element) => {
      let h = holdsOf.get(el);
      if (h === undefined) {
        h = holdsFixed(getComputedStyle(el));
        holdsOf.set(el, h);
      }
      return h;
    };

    const zOf = new Map<Element, number>();
    const next: Entry[] = [];
    for (const el of els) {
      // Outside every touched subtree: nothing that decides its entry has
      // changed (its own attributes and style, and its ancestors', would
      // have made one of them a root), so keep it.
      const old = roots ? scanned.get(el) : undefined;
      if (old && roots && !roots.some((r) => r.contains(el))) {
        zOf.set(el, old.z);
        nextScanned.set(el, old);
        if (old.entry) {
          old.entry.chain = [];
          next.push(old.entry);
        }
        continue;
      }
      // querySelectorAll returns document order, so a lit ancestor has
      // already been processed and its z is known.
      const litParent = el.parentElement?.closest(SELECTOR);
      const parentZ = litParent ? (zOf.get(litParent) ?? 0) : 0;
      const z = parentZ + (Number.parseFloat(el.dataset.depth ?? "") || 0);
      zOf.set(el, z);
      nextScanned.set(el, { z, entry: null });

      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;

      let fixed = false;
      let sticky = false;
      const clippers: Element[] = [];
      let scrolls = false;
      for (let a: Element | null = el; a && a !== document.documentElement; a = a.parentElement) {
        // A transformed (filtered, contained…) ancestor of a fixed element
        // is its containing block: it then scrolls (and clips) with that
        // ancestor, as any element in it does.
        if (fixed && holds(a)) fixed = false;
        // Clipping ancestors above a fixed element don't clip it (it
        // escapes to the viewport); the body's overflow is the viewport's.
        if (a !== el && !fixed && a !== document.body) {
          const o = overflow(a);
          if (o !== "visible") {
            clippers.push(a);
            if (o !== "hidden" && o !== "clip") scrolls = true;
          }
        }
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
        clippers,
        scrolls,
        animated: el.closest("[data-depth-animated]") !== null,
        material: materialId(el.dataset.material),
        // An emitter's colour is the light it gives off: data-emission if
        // set, else its background, like any other element's albedo.
        albedo: parseColor(el.dataset.emission) ?? parseColor(style.backgroundColor) ?? [1, 1, 1],
        // Any text on it: its own colour, which unlit children (a heading,
        // a paragraph) inherit unless they set their own.
        ink: hasText(el) ? parseColor(style.color) : null,
        surface: parseColor(style.backgroundColor),
        glowCap: -1,
        frame: frameOf(style),
        light: null,
        lightBehind: false,
        media: null,
        lightGlare: 0,
        lightWarmth: 0,
        knobs: knobsOf(el),
        chain: [],
      });
      const entry = next[next.length - 1] as Entry;
      nextScanned.set(el, { z, entry });
      // data-backlight: a light hidden under the element (an underglow); it
      // shines its own value, else the element's colour. data-light wins.
      const behind = el.dataset.light === undefined && el.dataset.backlight !== undefined;
      if (el.dataset.light !== undefined || behind) {
        const value = behind ? el.dataset.backlight : el.dataset.light;
        entry.light = parseColor(value ?? "") ?? entry.albedo;
        entry.lightBehind = behind;
        if (!value && isMedia(el)) {
          // Its own colour until the first sample (media-light.ts).
          entry.media = el;
        }
        entry.lightGlare = unitOf(el.dataset.glare);
        entry.lightWarmth = unitOf(el.dataset.warmth);
      }
    }

    // Re-target the per-element ResizeObserver to the new set.
    const before = new Set(entries.map((e) => e.el));
    const after = new Set(next.map((e) => e.el));
    for (const el of before) if (!after.has(el)) resizes.unobserve(el);
    for (const el of after) if (!before.has(el)) resizes.observe(el);
    maskRegistry?.retain(after);

    // Hover/press lifts: each element's chain is its own lift (if any) and
    // its lit ancestors'. Their state survives rescans (keyed by element).
    const liftEls = new Set<HTMLElement>();
    for (const e of next) {
      for (
        let a: HTMLElement | null = e.el;
        a;
        a = a.parentElement?.closest<HTMLElement>(SELECTOR) ?? null
      ) {
        if (a.dataset.depthHover !== undefined || a.dataset.depthPress !== undefined) {
          e.chain.push(a);
          liftEls.add(a);
        }
      }
    }
    for (const el of lifts.keys()) if (!liftEls.has(el)) lifts.delete(el);
    for (const el of liftEls) if (!lifts.has(el)) lifts.set(el, { offset: 0, target: 0 });
    updateLiftTargets();

    entries = next;
    animatedCount = next.filter((e) => e.animated).length;
    watchMedia(next.filter((e) => e.media !== null));
    pageColor = backgroundOf(document.body) ?? backgroundOf(document.documentElement) ?? [1, 1, 1];
    // Glow caps for new entries (reused ones keep theirs: a page colour
    // change restyles the body, whose subtree is then rescanned). A
    // transparent element's text sits on its nearest lit ancestor's
    // surface, or the page.
    const surfaceOf = new Map<Element, [number, number, number]>();
    for (const e of next) {
      const parent = e.el.parentElement?.closest(SELECTOR);
      const surface = e.surface ?? (parent && surfaceOf.get(parent)) ?? pageColor;
      surfaceOf.set(e.el, surface);
      if (e.glowCap < 0) e.glowCap = e.ink ? glowCap(surface, e.ink) : 1;
    }
    needsRescan = false;
    rescanAll = false;
    rescanRoots.clear();
    scanned = nextScanned;
  };

  // --- Read: one batched pass over getBoundingClientRect --------------------

  // `scrollX`/`scrollY` are read once per read phase and passed in: each
  // window.scrollX access is a call into the browser, and reading them per
  // element cost more than the rects themselves (0.4 ms for 500 elements).
  /**
   * The visible box of a clipping ancestor (its padding box, inside its
   * borders and scrollbars), in viewport px; cached for one read phase.
   */
  type Box = { left: number; top: number; right: number; bottom: number };
  let clipBoxes = new Map<Element, Box>();
  const clipBox = (c: Element): Box => {
    let b = clipBoxes.get(c);
    if (!b) {
      const r = c.getBoundingClientRect();
      const left = r.left + c.clientLeft;
      const top = r.top + c.clientTop;
      // clientWidth is 0 for inline elements, which don't clip.
      b =
        c.clientWidth > 0 || c.clientHeight > 0
          ? { left, top, right: left + c.clientWidth, bottom: top + c.clientHeight }
          : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      clipBoxes.set(c, b);
    }
    return b;
  };

  const toSlab = (e: Entry, scrollX: number, scrollY: number): Slab | null => {
    let r: Box & { width: number; height: number } = e.el.getBoundingClientRect();
    if (e.clippers.length > 0) {
      // Cut the box to what its clipping ancestors show. Nothing visible:
      // no slab. Rotated and shaped elements are kept whole when partly
      // visible (their shape can't be cut to a box).
      let { left, top, right, bottom } = r;
      for (const c of e.clippers) {
        const b = clipBox(c);
        left = Math.max(left, b.left);
        top = Math.max(top, b.top);
        right = Math.min(right, b.right);
        bottom = Math.min(bottom, b.bottom);
      }
      if (right - left < 0.5 || bottom - top < 0.5) return null;
      const whole = e.frame !== null || wantsMask(e.el);
      if (!whole) r = { left, top, right, bottom, width: right - left, height: bottom - top };
    }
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
      z: zNow(e),
      fixed: e.fixed,
      material: e.material,
      albedo: e.albedo,
    };
    if (e.glowCap < 1) slab.glowCap = e.glowCap;
    if (frame && frame.angle !== 0) slab.rotation = frame.angle;
    if (e.light) {
      slab.light = e.light;
      if (e.lightBehind) slab.lightBehind = true;
      if (e.lightGlare > 0) slab.lightGlare = e.lightGlare;
      if (e.lightWarmth > 0) slab.lightWarmth = e.lightWarmth;
    }
    if (e.knobs) slab.knobs = e.knobs;
    if (e.uneven) {
      const [tl, tr, br, bl] = e.radii.map(px);
      slab.radii = [tl ?? 0, tr ?? 0, br ?? 0, bl ?? 0];
    }
    if (masks && wantsMask(e.el)) {
      const slot = shapes()?.slotFor(e.el);
      if (slot !== undefined) slab.mask = slot;
    }
    return slab;
  };

  return {
    read() {
      if (needsRescan) rescan();
      const { scrollX, scrollY } = window;
      clipBoxes = new Map();

      const lifted = stepLifts();
      if (needsRead) {
        slabs = entries.map((e) => toSlab(e, scrollX, scrollY));
      } else if (animatedCount > 0 || scrollDirty || innerScrollDirty || lifted) {
        // Partial re-read: only the elements that can have moved. A lift
        // changes only z, so those slabs are copied with the new height.
        let changed = false;
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i] as Entry;
          if (e.animated || (scrollDirty && e.sticky) || (innerScrollDirty && e.scrolls)) {
            slabs[i] = toSlab(e, scrollX, scrollY);
            changed = true;
          } else if (lifted && e.chain.length > 0 && slabs[i]) {
            slabs[i] = { ...(slabs[i] as Slab), z: zNow(e) };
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
      return animatedCount > 0 || liftsMoving;
    },

    refresh() {
      maskRegistry?.redraw();
      markRescan();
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
      mutations.disconnect();
      resizes.disconnect();
      window.removeEventListener("resize", markDirty);
      document.fonts?.removeEventListener("loadingdone", onFonts);
      for (const type of ["load", "transitionend", "animationend"]) {
        document.removeEventListener(type, onLoadish, capture);
      }
      for (const type of liftEvents)
        document.removeEventListener(type, onLiftEvent, { capture: true });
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
