// What covers lit elements and isn't lit itself: a header that stays while the
// page scrolls, a sidebar, a chat button, a menu of the page's own, a picture
// laid over a card. The lighting is drawn over the whole page, so the edges and
// shadows of what is under such an element ran across it. (Without WebGPU they
// are part of the page, and the browser covers them.)
//
// Each is marked with a `data-depth` above what it covers, and lit as a plate that
// casts nothing and has no edge: whoever made the page asked for neither. What
// stands higher still casts its shadow on it. Loaded with follow.ts.
import type { Standing } from "./popups.ts";
import type { Slab } from "./slab.ts";

/** How far above the highest it covers it is, px. */
const OVER = 3;
/** The same for one laid on another as high as itself. */
const LAID = 1;
/** Overlapping by less than this is side by side, px. */
const BESIDE = 2;
const SEEN = { opacityProperty: true, visibilityProperty: true };
/** A place in the shaders' table of materials that is all zeros: no edge, no shine. */
const NOTHING = 15;
/** The lighting is over everything, unless the app has put it lower (`zIndex`). */
const TOPMOST = "2147483647";

type Style = Pick<CSSStyleDeclaration, "position" | "zIndex" | "opacity" | "transform"> &
  Partial<Pick<CSSStyleDeclaration, "rotate" | "scale" | "translate" | "filter" | "isolation">>;

/**
 * Where in a stacking context an element is painted, from the styles of what it
 * is in there, the outermost first (CSS 2.2, appendix E): at its `z-index`, at 0
 * if it is placed without one, and below that (-0.5) as a part of the flow.
 */
export function levelOf(path: readonly Style[]): number {
  let level = -0.5;
  for (const s of path) {
    const z = Number.parseInt(s.zIndex, 10);
    if (!Number.isNaN(z)) return z;
    if (s.position !== "static") level = 0;
    // A stacking context of its own: what is in it doesn't get out.
    const own = [s.transform, s.rotate, s.scale, s.translate, s.filter].some(
      (v) => (v || "none") !== "none",
    );
    if (
      /fixed|sticky/.test(s.position) ||
      Number(s.opacity) < 1 ||
      s.isolation === "isolate" ||
      own
    )
      return 0;
  }
  return level;
}

/** Whether `a` is painted over `b`, neither being in the other. */
export function paintsOver(a: Element, b: Element): boolean {
  let common = a.parentElement;
  while (common && !common.contains(b)) common = common.parentElement;
  const level = (el: Element) => {
    const path: Style[] = [];
    for (let e: Element | null = el; e && e !== common; e = e.parentElement)
      path.unshift(getComputedStyle(e));
    return levelOf(path);
  };
  const d = level(a) - level(b);
  return d > 0 || (d === 0 && !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING));
}

/** An element as the document has it: the web component it is in, if it is in one's shadow root. */
const outOf = (el: Element): Element => {
  const { host } = el.getRootNode() as Partial<ShadowRoot>;
  return host ? outOf(host) : el;
};

/** A lit element, for stackOf: which, how high, and what is higher or lower with it. */
export interface Standee {
  el: Element;
  z: number;
  on: Element | null;
}

/**
 * How much higher lit elements have to stand than they were given, so that each
 * is above those it is painted over (`pairs`: [over, under]). All that is on one
 * goes up with it, and may have to be passed by the next in turn: so round and
 * round, until nothing changes. (An order of painting has no circles.)
 */
export function stackOf(
  all: readonly Standee[],
  pairs: readonly (readonly [Standee, Standee])[],
): Map<Element, number> {
  const own = new Map<Element, number>();
  const byEl = new Map(all.map((e) => [e.el, e]));
  const raised = (e: Standee | undefined): number =>
    e ? (own.get(e.el) ?? 0) + (e.on ? raised(byEl.get(e.on)) : 0) : 0;
  // (What is on an element goes up with it: nothing would put that one over it.)
  const isOn = (e: Standee | undefined, on: Standee): boolean =>
    !!e && (e === on || (!!e.on && isOn(byEl.get(e.on), on)));
  const real = pairs.filter(([over, under]) => !isOn(under, over));
  for (let round = 0, again = true; again && round < 50; round++) {
    again = false;
    for (const [over, under] of real) {
      const short = under.z + raised(under) - over.z - raised(over);
      if (short < 0) continue;
      // As high, it is laid on the other (a row of faces, a fan of cards): a
      // little, as each goes on the one before. Given less, it is over it.
      own.set(over.el, (own.get(over.el) ?? 0) + short + (short > 0 ? OVER : LAID));
      again = true;
    }
  }
  return new Map(own.size ? all.map((e) => [e.el, raised(e)]) : []);
}

export interface Covers {
  /** How much higher a lit element stands than it was given: over what it is painted over. */
  stacked(el: Element): number;
  /** Looks again which there are, among and over these: after each scan. */
  update(all: readonly Standing[]): void;
  has(el: Element): boolean;
  /** An element of the page, as its style is now: one that is placed may cover something. */
  look(el: Element, style: CSSStyleDeclaration): void;
  /** Makes its slab one that only covers. */
  plain(slab: Slab): void;
  all(): HTMLElement[];
  destroy(): void;
}

/** A box on the screen, px. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What two boxes share (its sides cross where they share nothing). */
const both = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

/** What this needs of popups.ts. */
export interface Tools {
  /** The boxes to see in an element, the outermost of each. */
  boxesIn(el: Element): HTMLElement[];
  /** An element's height above the page. */
  zOf(el: Element): number;
  /** Whether popups.ts has marked it. */
  isOpened(el: Element): boolean;
  /** Whether `under` can come to be under a bar that stays in place, by the page's scrolling. */
  passes(bar: HTMLElement, r: Box, fixed: boolean, under: Standing, o: Box): boolean;
  reread(el: Element | null): void;
}

export function createCovers({ boxesIn, zOf, isOpened, passes, reread }: Tools): Covers {
  const covers = new Set<HTMLElement>();
  /** Those out of the flow, or placed in it. */
  const placed = new Set<Element>();

  let stack = new Map<Element, number>();

  const unmark = (el: HTMLElement) => {
    covers.delete(el);
    delete el.dataset.depth;
    delete el.dataset.penumbraCover;
  };
  // What is over what may change with the width of the window.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => reread(null), ms);
  };
  const onResize = () => later(100);
  /** When it may look again, for how many elements it last did. */
  let next = 0;
  let count = -1;
  addEventListener("resize", onResize, { passive: true });
  // One that comes to the front under the pointer (`z-index` in a `:hover`
  // rule): only the pointer tells of it. Asked only of those that overlap.
  let laid = new Set<Element>();
  let under: Element | null = null;
  const onPointer = (e: PointerEvent) => {
    const left = e.type === "pointerout";
    if (left && e.relatedTarget) return; // on to something else, which says so
    let el = left ? null : (e.target as Element | null);
    while (el && !laid.has(el)) el = el.parentElement;
    if (el === under) return;
    under = el;
    reread(null);
  };
  for (const type of ["pointerover", "pointerout"] as const)
    document.addEventListener(type, onPointer, { passive: true });

  /** How far a box reaches past another, px. */
  const past = (r: Box, o: Box) =>
    Math.max(o.left - r.left, o.top - r.top, r.right - o.right, r.bottom - o.bottom);

  return {
    look(el, { position }) {
      if (position !== "static") placed.add(el);
    },
    has: (el) => covers.has(el as HTMLElement),
    all: () => [...covers],
    stacked: (el) => stack.get(el) ?? 0,
    plain(slab) {
      slab.opacity = 0;
      slab.material = NOTHING;
    },
    update(all) {
      // Styles that change all the time, as in an animation, don't make it look
      // each time: at most a twentieth of the time goes into this.
      const start = performance.now();
      if (start < next && all.length === count) {
        later(next - start);
        return;
      }
      const canvas = document.querySelector<HTMLElement>("canvas[data-penumbra-overlay]");
      const on = placed.size > 0 && canvas?.style.zIndex === TOPMOST;
      stack = new Map();
      // Everything is asked once, and most is ruled out by where it is: a page
      // may have a badge on each of its hundreds of cards.
      const once = <T>(read: (el: Element) => T) => {
        const known = new Map<Element, T>();
        return (el: Element): T => {
          if (!known.has(el)) known.set(el, read(el));
          return known.get(el) as T;
        };
      };
      // (Copied: a DOMRect's sides are calls into the browser, and there are
      // hundreds of thousands of comparisons.)
      const rectOf = once((el): Box => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return { left, top, right, bottom };
      });
      /** Whether it stays in place while the page scrolls, and how. */
      const holds: (el: Element) => string = once((el) => {
        const { position } = getComputedStyle(el);
        if (position === "fixed" || position === "sticky") return position;
        return el.parentElement ? holds(el.parentElement) : "";
      });
      const lit = (canvas ? all : []).flatMap((e) =>
        covers.has(e.el) || isOpened(e.el)
          ? []
          : { e, o: rectOf(e.el), stays: e.fixed || e.sticky },
      );
      // The lit ones among themselves. (Bars are popups.ts's: they stand over all
      // that can pass.) From the top of the page down, so that each is compared
      // only with those that start before it ends.
      const shown = lit
        .filter(({ stays }) => !stays)
        .map(({ e, o }) => ({ e, o: e.clippers.map(rectOf).reduce(both, o) }))
        .filter(({ o }) => o.right > o.left && o.bottom > o.top)
        .sort((a, b) => a.o.top - b.o.top);
      const pairs: [Standing, Standing][] = [];
      shown.forEach(({ e, o }, i) => {
        for (let j = i + 1; j < shown.length; j++) {
          const { e: f, o: p } = shown[j] as (typeof shown)[0];
          if (p.top >= o.bottom - BESIDE) break;
          const { left, top, right, bottom } = both(o, p);
          if (right - left <= BESIDE || bottom - top <= BESIDE) continue;
          const same = e.el.getRootNode() === f.el.getRootNode();
          const [a, b] = same ? [e.el, f.el] : [outOf(e.el), outOf(f.el)];
          if (a.contains(b) || b.contains(a)) continue;
          pairs.push(paintsOver(a, b) ? [e, f] : [f, e]);
        }
      });
      laid = new Set(pairs.flatMap(([a, b]) => [a.el, b.el]));
      if (pairs.length) stack = stackOf(all, pairs);
      const heightOf = (e: Standing) => e.z + (stack.get(e.el) ?? 0);
      const wanted = new Map<Element, Box>();
      /** A part of one that is found already: its buttons. */
      const isPart = (box: Element, r: Box) => {
        for (let a = box.parentElement; a; a = a.parentElement) {
          const o = wanted.get(a);
          if (o && past(r, o) <= 1) return true;
        }
        return false;
      };
      /** Whether a box is a part of a lit element, and doesn't hang over its edge. */
      const inside = (box: Element, r: Box, el: Element, o: Box) => {
        const at = outOf(el);
        return (
          at !== box &&
          at.contains(box) &&
          (past(r, o) <= BESIDE || getComputedStyle(el).overflow !== "visible")
        );
      };
      for (const el of on && lit.length ? placed : []) {
        if (!el.isConnected) {
          placed.delete(el);
          continue;
        }
        if (isOpened(el)) continue;
        for (const box of boxesIn(el)) {
          if (wanted.has(box) || !box.checkVisibility(SEEN)) continue;
          const r = rectOf(box);
          if (isPart(box, r)) continue;
          // The cards it is a part of. It covers what is in them too, as a table's head does,
          // and nothing that is behind them. (A picture on a card was marked for being over
          // the next one: a plate of its own, that cut the light of a card that glows.)
          const cards = lit.filter(({ e, o }) => inside(box, r, e.el, o));
          const held = holds(box);
          let highest = Number.NEGATIVE_INFINITY;
          for (const { e: under, o: own, stays } of lit) {
            if (heightOf(under) <= highest) continue;
            const bar = held !== "" && !stays;
            // (In a list that scrolls by itself it may be anywhere in that.)
            const list = under.scrolls && under.clippers.find((c) => !c.contains(box));
            const o = list ? rectOf(list) : own;
            if (Math.min(r.right, o.right) - Math.max(r.left, o.left) <= BESIDE) continue;
            if (!bar && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) <= BESIDE) continue;
            const at = outOf(under.el);
            if (box.contains(at) || cards.some(({ e }) => !outOf(e.el).contains(at))) continue;
            // On a card, it is a part of that, unless it hangs over its edge.
            const covered = at.contains(box)
              ? past(r, o) > BESIDE && getComputedStyle(under.el).overflow === "visible"
              : (!bar || passes(box, r, held === "fixed", under, own)) && paintsOver(box, at);
            if (covered) highest = heightOf(under);
          }
          if (highest === Number.NEGATIVE_INFINITY) continue;
          wanted.set(box, r);
          covers.add(box);
          // (Before its height: `firstLight()` gives what has one a shadow.)
          box.dataset.penumbraCover = "";
          // (Heights add up: it may be on something that has one.)
          const below = box.parentElement ? zOf(box.parentElement) : 0;
          const depth = `${Math.max(Math.round(highest + OVER - below), 1)}`;
          if (box.dataset.depth !== depth) box.dataset.depth = depth;
        }
      }
      for (const el of [...covers]) if (!wanted.has(el)) unmark(el);
      count = all.length;
      next = performance.now() + 20 * (performance.now() - start);
    },
    destroy() {
      clearTimeout(timer);
      removeEventListener("resize", onResize);
      for (const type of ["pointerover", "pointerout"] as const)
        document.removeEventListener(type, onPointer);
      for (const el of [...covers]) unmark(el);
    },
  };
}
