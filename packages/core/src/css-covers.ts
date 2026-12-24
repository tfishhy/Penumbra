// What lies over lit elements and isn't lit itself, without WebGPU: a menu, a tag
// over a card's edge. A lamp's light is in layers over the whole page, cut out
// round what is lit, so the edges of those cut-outs showed on it. In its place the
// layers stay whole: it is lit as the page is. Loaded once a page has such layers.
//
// What stays while the page scrolls (fixed, sticky) can't have such a place: the
// layers scroll with the page and aren't painted anew. That is css-bars.ts. But for
// what covers the whole screen, as a dialog and its backdrop: the page stands still
// then, or is measured again at each step.
import { paintsOver } from "./covers.ts";
import { isSeen } from "./css-bars.ts";
import type { LampBox } from "./css-renderer.ts";
import { parseColor } from "./material.ts";

export { createCssBars } from "./css-bars.ts";
export {
  castersOf,
  createInnerPatches,
  filledIn,
  forgetStays,
  innerCuts,
  stays,
} from "./css-inner.ts";
export { holesIn, partsBy } from "./css-parts.ts";
export { gateIn, roomLayer } from "./css-room.ts";
export { tintLayer } from "./css-tint.ts";
export { tintCuts } from "./css-tint-cuts.ts";
export { createTopNight } from "./css-top.ts";

/** Elements looked at in all, and of those the ones that may lie over something. */
const MAX_KNOWN = 2000;
const MAX_PLACED = 60;
const MAX_BARS = 12;
/** How far a cut-out's edge may be from the element it is of (its shadow), px. */
const NEAR = 60;

interface Known {
  el: HTMLElement;
  box: LampBox | null;
}

export function createCssCovers(root: Element, engine: Element) {
  let placed: HTMLElement[] | null = null;
  /** What stays while the page scrolls, lit or not, and what holds it there. */
  let staying: { el: HTMLElement; holder: Element }[] = [];
  /** All that is fixed, and whether it covers the screen. */
  let holders = new Map<Element, boolean>();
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
  const coversScreen = (el: Element) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    return left < 2 && top < 2 && right > clientWidth - 2 && bottom > clientHeight - 2;
  };
  const find = () => {
    const found: HTMLElement[] = [];
    staying = [];
    holders = new Map();
    const held = new Map<Element, Element | null>();
    /** What holds it in place while the page scrolls: it, or what it is in (asked before it). */
    const holderOf = (el: Element, { position } = getComputedStyle(el)): Element | null => {
      const up = el.parentElement;
      const known = up && held.get(up);
      const holder = /fixed|sticky/.test(position)
        ? el
        : known === undefined && up
          ? holderOf(up)
          : (known ?? null);
      if (position === "fixed") holders.set(el, coversScreen(el));
      held.set(el, holder);
      return holder;
    };
    for (const el of [...root.querySelectorAll<HTMLElement>("*")].slice(0, MAX_KNOWN)) {
      const s = getComputedStyle(el);
      const holder = holderOf(el, s);
      const overlay = !!holder && holders.get(holder);
      const isLit = el.matches("[data-depth]");
      // (What is behind the page covers nothing.)
      if (holder === el && Number.parseInt(s.zIndex, 10) < 0) continue;
      const bar = holder && !overlay;
      if (!bar && (isLit || (!overlay && s.position !== "absolute"))) continue;
      if (engine.contains(el) || !parseColor(s.backgroundColor, 0.5)) continue;
      // (One in another is a part of it, but for a menu that hangs from a header.)
      const isPart = (f: Element) => f.contains(el) && /static|relative/.test(s.position);
      if (bar) {
        if (staying.length < MAX_PLACED && !staying.some((f) => isPart(f.el)))
          staying.push({ el, holder });
      } else if (found.length < MAX_PLACED && !found.some(isPart)) found.push(el);
    }
    return found;
  };
  /** As they are now: a dialog may have opened since. */
  const look = () => {
    if (placed) for (const [el, was] of holders) if (coversScreen(el) !== was) placed = null;
    placed ??= find();
    return placed;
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
    /** Those that stay, over something of `lit` that may scroll to under them. */
    bars(lit: readonly Known[]) {
      look();
      // (On something else that is lit there is a hole only for what glows.)
      const holes = lit.filter(
        ({ el, box }) =>
          box && (!box.receiverZ || el.matches("[data-material=emissive], [data-light]")),
      );
      const isBar = ({ el, holder }: (typeof staying)[0]) => {
        const { left, right } = el.getBoundingClientRect();
        const x = (left + right) / 2 + scrollX;
        return holes.some(
          ({ el: b, box }) =>
            right > left &&
            box &&
            Math.abs(x - box.cx) < (right - left) / 2 + box.halfW + NEAR &&
            // (What is held with it never comes under it, and a list's head is a part of that.)
            !holder.contains(b) &&
            !b.contains(holder) &&
            isOver(el, b),
        );
      };
      const found: HTMLElement[] = [];
      for (const s of staying) if (found.length < MAX_BARS && isBar(s)) found.push(s.el);
      return found;
    },
    /** Whether a dialog or the like is open: the page may scroll, and what is in there doesn't. */
    rides: (lit: readonly Known[]) =>
      [...holders].some(
        ([el, whole]) =>
          whole &&
          isSeen(el) &&
          (placed?.some((p) => el.contains(p)) || lit.some((e) => e.box && el.contains(e.el))),
      ),
    /** All that is painted over one element, and whether some of it stays with the screen. */
    over(el: HTMLElement) {
      const all = look().filter((f) => isOver(f, el));
      const bars = staying.filter((f) => !f.holder.contains(el) && isOver(f.el, el));
      return { all: [...all, ...bars.map((f) => f.el)].filter(isSeen), stays: bars.length > 0 };
    },
    /** Those over something of `lit`, as they are now, document px. */
    boxes(lit: readonly Known[]) {
      return look().flatMap((el) => {
        if (!isSeen(el)) return [];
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
