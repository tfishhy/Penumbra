// What lies over lit elements and isn't lit itself, without WebGPU: a menu, a tag
// over a card's edge. A lamp's light is in layers over the whole page, cut out
// round what is lit, so the edges of those cut-outs showed on it. In its place the
// layers stay whole: it is lit as the page is. Loaded once a page has such layers.
//
// Not what stays while the page scrolls (fixed, sticky): the layers scroll with the
// page and aren't painted anew, so a place kept for a header would be off at once.
import { paintsOver } from "./covers.ts";
import type { LampBox } from "./css-renderer.ts";
import { parseColor } from "./material.ts";

/** Elements looked at in all, and of those the ones that may lie over something. */
const MAX_KNOWN = 2000;
const MAX_PLACED = 60;
/** How far a cut-out's edge may be from the element it is of (its shadow), px. */
const NEAR = 60;

interface Known {
  el: HTMLElement;
  box: LampBox | null;
}

export function createCssCovers(root: Element, engine: Element) {
  let placed: HTMLElement[] | null = null;
  // Whether one is painted over another: asked once, until the page changes.
  let over = new Map<Element, Map<Element, boolean>>();
  const isOver = (a: HTMLElement, b: HTMLElement) => {
    const known = over.get(a) ?? new Map<Element, boolean>();
    over.set(a, known);
    let is = known.get(b);
    if (is === undefined) {
      is = b.contains(a) || (!a.contains(b) && paintsOver(a, b));
      known.set(b, is);
    }
    return is;
  };
  const find = () => {
    const found: HTMLElement[] = [];
    for (const el of [...root.querySelectorAll<HTMLElement>("*")].slice(0, MAX_KNOWN)) {
      if (found.length >= MAX_PLACED) break;
      const s = getComputedStyle(el);
      if (s.position !== "absolute" || el.closest("[data-depth]") === el) continue;
      if (engine.contains(el) || !parseColor(s.backgroundColor, 0.5)) continue;
      // (One in another is a part of it. In what stays with the screen, so does it.)
      if (found.some((f) => f.contains(el))) continue;
      let a: Element | null = el.parentElement;
      while (a && !/fixed|sticky/.test(getComputedStyle(a).position)) a = a.parentElement;
      if (!a) found.push(el);
    }
    return found;
  };
  return {
    /** The page has changed: they are looked for again, and what is over what. */
    forget() {
      placed = null;
      over = new Map();
    },
    /** A class may have put another in front. */
    restack() {
      over = new Map();
    },
    /** Those over something of `lit`, as they are now, document px. */
    boxes(lit: readonly Known[]) {
      placed ??= find();
      return placed.flatMap((el) => {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
        const r = el.getBoundingClientRect();
        const [x, y] = [r.left + scrollX, r.top + scrollY];
        const under = lit.some(
          ({ el: b, box }) =>
            box &&
            Math.abs(x + r.width / 2 - box.cx) < r.width / 2 + box.halfW + NEAR &&
            Math.abs(y + r.height / 2 - box.cy) < r.height / 2 + box.halfH + NEAR &&
            isOver(el, b),
        );
        const radius = getComputedStyle(el).borderTopLeftRadius;
        return under ? [{ x, y, w: r.width, h: r.height, radius }] : [];
      });
    },
  };
}
