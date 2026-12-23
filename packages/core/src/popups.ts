// What opens over the page without a height of its own: the menu, the list
// of a select, the date picker, the dialog or the toast of a component
// library (Material UI, Radix, Ant Design, Mantine...). Most are put at the
// end of <body>, where whoever writes the page never sees them, and the
// lighting is drawn over the whole page: the edges and shadows of the cards
// under a menu ran across it. Such an element is marked here as the page
// would, if it could: data-depth, higher than all it covers. Loaded with
// follow.ts, after the first frame.
//
// It has to look like something that opens, not like a part of the page:
//  - it appears after the scene does, or is at the end of <body> already and
//    says it is a dialog, a menu or a list;
//  - it is out of the flow (fixed or absolute) and over the rest (z-index,
//    or its place in the document);
//  - there is something lit for it to be over.

import { type Box, createCovers } from "./covers.ts";
import { inStyle, parseColor } from "./material.ts";
import type { Slab } from "./slab.ts";

const LIT = "[data-depth]";
/** Not ours to mark: the lighting itself, what asks to be left alone, what is above the lighting. */
const LEAVE =
  "canvas, svg, [data-unlit], [data-unlit] *, :modal, :modal *, :popover-open, :popover-open *";
/** What says of itself that it opens over the page. */
const OPENS = ":is([role$=dialog], [role=menu], [role=listbox], [aria-modal=true])";
/** The lowest it is, and how far it is above the highest it covers, px. */
const LOWEST = 14;
const ABOVE = 10;
/** Smaller than this it is an arrow, a dot or a ripple, px. */
const SMALL = [24, 16] as const;
/** The shadow of something this near can fall on it, px. */
const REACH = 24;
/** How far a bar that stays while the page scrolls is above what passes under it, px. */
const OVER = 3;
/** Elements looked at for each that is put in: a menu's box is near its top. */
const MAX_LOOKED = 80;
/** Elements of the page asked at the start whether they are over it. */
const MAX_KNOWN = 4000;
/** Changed elements looked at per frame. More is a page being built, not a menu. */
const MAX_CHANGED = 200;

/** What is needed of a lit element to find what passes under it (dom-sync.ts has the rest). */
export interface Standing {
  el: HTMLElement;
  on: HTMLElement | null;
  z: number;
  fixed: boolean;
  sticky: boolean;
  clippers: readonly Element[];
  /** Its outline may be one that CSS cuts. */
  odd: boolean;
  /** It is in a box that scrolls. */
  scrolls: boolean;
  /** Set by raise: a number for each that clips lit ones, and that of the one it is in (slab.ts). */
  nr?: number | undefined;
  within?: number | undefined;
}

export interface Popups {
  /**
   * After the page's lit elements were gone over, in its order: works out
   * which bars have to stand higher than they were given.
   */
  raise(all: readonly Standing[]): void;
  /** How much higher an element stands than it was given, px. */
  raised(el: Element): number;
  /** Whether this only covers what is lit (covers.ts); its slab is made so. */
  covers(slab: Slab, el: Element): boolean;
  /** Before the page is read: marks what has opened since. */
  step(): void;
  /** Those that are not in the scene's root. */
  outside(): HTMLElement[];
  destroy(): void;
}

export function createPopups(
  root: Element,
  reread: (el: Element | null) => void,
  onDirty: () => void,
): Popups {
  const { body } = document;
  /** What we marked. */
  const ours = new Set<HTMLElement>();
  /** What was put in or restyled, and whether it is new. */
  const changed = new Map<Element, boolean>();
  /** Whose style attribute has been answered for: many are written every frame. */
  const settled = new WeakSet<Element>();
  /** The children <body> has after the page's own: over that by their place. */
  const late = new WeakSet<Element>();

  /** What was over the page when the scene started. */
  const standing = new WeakSet<Element>();
  /** What was put in, or has another class: it may cover something now, or no more. */
  const restyled = new Set<Element>();
  const isPlaced = (s: CSSStyleDeclaration) => s.position === "fixed" || s.position === "absolute";
  const isShown = (el: Element) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  const isOut = (el: Element, s: CSSStyleDeclaration) =>
    isPlaced(s) &&
    (Number.parseInt(s.zIndex, 10) > 0 ||
      [...body.children].some((c) => late.has(c) && c.contains(el)));

  /** The boxes to see in an element, the outermost of each: a menu's panel, not its rows. */
  const boxesIn = (el: Element): HTMLElement[] => {
    const found: HTMLElement[] = [];
    let looked = 0;
    const look = (part: Element) => {
      if (!(part instanceof HTMLElement) || part.matches(LEAVE) || ++looked > MAX_LOOKED) return;
      if (part.matches(LIT) && !covers.has(part)) return; // whoever made it knows
      const s = getComputedStyle(part);
      if (s.display === "none") return;
      const { width, height } = part.getBoundingClientRect();
      // As large as the screen and see-through or empty: what dims the page
      // behind. (Bootstrap's is black, and made see-through by its opacity.)
      const whole = width >= innerWidth && height >= innerHeight;
      if (whole && !part.firstElementChild) return;
      const face = parseColor(s.backgroundColor, whole ? 0.95 : 0.49);
      const drawn =
        face ||
        (!whole && (s.backgroundImage !== "none" || (s.backdropFilter || "none") !== "none"));
      if (!drawn) for (const child of part.children) look(child);
      else if (width >= SMALL[0] && height >= SMALL[1]) found.push(part);
    };
    look(el);
    return found;
  };

  /** Whether an element has a face of its own to be seen. */
  const hasFace = (s: CSSStyleDeclaration) =>
    s.backgroundImage !== "none" || !!parseColor(s.backgroundColor, 0.49);

  /** What has opened with this element: it, what it was put into, or something in it. */
  const opened = (el: Element, fresh: boolean): HTMLElement[] => {
    if (!el.isConnected || !body.contains(el) || el.contains(root) || el.matches(LEAVE)) return [];
    const s = getComputedStyle(el);
    // (Or it is there and can't be seen yet: a class will show it. One that is
    // fading in is open.)
    if (s.display === "none" || !(fresh || isShown(el) || el.getAnimations().length)) return [];
    settled.add(el);
    if (isOut(el, s)) return boxesIn(el);
    if (!fresh) return [];
    // A toast put into the list of them, which is what is over the page.
    for (let a = el.parentElement; a && a !== body && !a.contains(root); a = a.parentElement) {
      if (a.matches(LIT)) break;
      const over = getComputedStyle(a);
      if (hasFace(over)) break;
      // (With other lit things in it, it is a part of the page.)
      if ([...a.querySelectorAll<HTMLElement>(LIT)].some((e) => !ours.has(e) && !el.contains(e)))
        break;
      if (isOut(a, over)) return boxesIn(el);
    }
    return within(el);
  };

  /** What is over the page in the empty wrappers of a portal: nothing in them is in the flow. */
  const within = (el: Element): HTMLElement[] =>
    el instanceof HTMLElement && el.offsetHeight === 0
      ? [...el.children].flatMap((child) => {
          if (child.matches(LEAVE)) return [];
          const s = getComputedStyle(child);
          if (s.display === "none") return [];
          return isOut(child, s) ? boxesIn(child) : within(child);
        })
      : [];

  /** Bars, and what is on them (raise). */
  let higher = new Map<Element, number>();
  const zOf = (el: Element): number => {
    let z = higher.get(el.closest(LIT) ?? el) ?? 0;
    for (let a: Element | null = el.closest(LIT); a; a = a.parentElement?.closest(LIT) ?? null)
      z +=
        Number.parseFloat(inStyle((a as HTMLElement).dataset.depth ?? "", getComputedStyle(a))) ||
        0;
    return z;
  };

  /** Its height above the page: over all that is lit under it. Null with nothing there. */
  const heightFor = (box: HTMLElement): number | null => {
    const r = box.getBoundingClientRect();
    let highest: number | null = null;
    for (const lit of document.querySelectorAll(LIT)) {
      if (box.contains(lit) || lit.contains(box)) continue;
      const o = lit.getBoundingClientRect();
      if (
        o.width > 0 &&
        o.left < r.right + REACH &&
        o.right > r.left - REACH &&
        o.top < r.bottom + REACH &&
        o.bottom > r.top - REACH
      )
        highest = Math.max(highest ?? 0, zOf(lit));
    }
    // A fixed one meets the rest of the page when that scrolls.
    if (highest === null && !isFixed(box)) return null;
    return Math.max(LOWEST, (highest ?? 0) + ABOVE);
  };
  const isFixed = (el: Element) => {
    for (let a: Element | null = el; a && a !== body; a = a.parentElement)
      if (getComputedStyle(a).position === "fixed") return true;
    return false;
  };

  const observer = new MutationObserver((records) => {
    let outside = false;
    for (const { type, target, addedNodes, removedNodes, attributeName } of records) {
      if (type === "attributes") {
        const el = target as Element;
        const theirs = el.matches(LIT) && !ours.has(el as HTMLElement);
        if (attributeName !== "style") restyled.add(el);
        if (theirs || standing.has(el) || (attributeName === "style" && settled.has(el))) continue;
        if (!changed.has(el)) changed.set(el, false);
      }
      for (const node of addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (target === body) late.add(node);
        changed.set(node, true);
        restyled.add(node);
      }
      outside ||= !root.contains(target);
      for (const node of removedNodes)
        if (outside && [...ours].some((el) => node.contains(el))) reread(null);
    }
    // (In the root, the page is about to be read again anyway.)
    if (outside && changed.size) onDirty();
  });
  observer.observe(body, {
    subtree: true,
    childList: true,
    attributeFilter: ["class", "style", "hidden", "open"],
  });
  // Those that are over the page and have no height.
  const covers = createCovers({
    boxesIn,
    zOf,
    isOpened: (el) => ours.has(el as HTMLElement),
    passes(bar, r, fixed, under, o) {
      const holder = holderOf(bar, fixed ? "fixed" : "sticky");
      return !!holder && meets(holder, r, fixed, under, o);
    },
    reread,
  });
  // Open before the scene was there, as a dialog in the page's first render: it
  // has to say so, as a panel at the end of the page may be a part of it.
  let after = false;
  for (const child of body.children) {
    if (after && (child.matches(OPENS) || child.querySelector(OPENS))) {
      late.add(child);
      changed.set(child, true);
    }
    after ||= child.contains(root) || !!child.querySelector(LIT);
  }
  // What is over the page from the start is a part of it, as a header that was
  // left unlit: a class it gets later doesn't open it.
  for (const el of [...body.querySelectorAll("*")].slice(0, MAX_KNOWN)) {
    const s = getComputedStyle(el);
    covers.look(el, s);
    if (!late.has(el) && isPlaced(s) && isShown(el)) standing.add(el);
  }

  /** What holds an element in place while the page scrolls: it, or something it is in. */
  const holderOf = (el: Element, position: string) => {
    let a: Element | null = el;
    while (a && getComputedStyle(a).position !== position) a = a.parentElement;
    return a;
  };

  // A header is painted over the cards that scroll under it, whatever its
  // height: at 7, over a card at 8 with a button at 12, their edges and
  // shadows ran across it. It stands over the highest that can pass there,
  // and does so all the time: its shadow doesn't jump as they come and go.
  const cutsWhatIsIn = (el: Element) => {
    const { clipPath, maskImage } = getComputedStyle(el);
    return `${clipPath}${maskImage}` !== "nonenone";
  };
  const raise = (all: readonly Standing[]) => {
    covers.update(all);
    lift(all);
    // What a lit box clips is there, and has its shadow, in that box only, as in
    // CSS. (One that isn't clipped by what it is on is in what that is in.)
    const byEl = new Map(all.map((e) => [e.el, e]));
    for (const e of all) e.nr = undefined;
    let count = 0;
    for (const e of all) {
      const on = e.on && byEl.get(e.on);
      if (on && (e.clippers.some((c) => on.el.contains(c)) || (on.odd && cutsWhatIsIn(on.el))))
        e.within = on.nr ??= (count++ % 31) + 1;
      else e.within = e.fixed ? undefined : on?.within; // (what stays with the screen leaves it)
    }
  };
  /** Whether a lit element at `o` can come under a bar at `r` that stays with `holder`. */
  const meets = (holder: Element, r: Box, fixed: boolean, under: Standing, o: Box) => {
    // Never side by side with it, or in it, or what it is in.
    if (o.right <= r.left || o.left >= r.right || o.left === o.right) return false;
    if (holder.contains(under.el) || under.el.contains(holder)) return false;
    // (A sticky one stays in what it is in, and meets nothing else.)
    // Of a table's head that is the table, not its row; and `contents` is no box.
    let around = holder.parentElement;
    while (around && !fixed && /^table-|^contents/.test(getComputedStyle(around).display))
      around = around.parentElement;
    if (!fixed) return !!around?.contains(under.el);
    // Never under it, however far the page is scrolled: it ends before
    // that, or starts below. (In a box that scrolls it may be anywhere.)
    const { scrollHeight, clientHeight } = document.documentElement;
    const furthest = scrollHeight - clientHeight; // that the page scrolls
    return under.scrolls || (o.bottom + scrollY > r.top && o.top + scrollY - furthest < r.bottom);
  };
  const lift = (all: readonly Standing[]) => {
    higher = new Map(
      all.flatMap((e) => (covers.stacked(e.el) ? [[e.el, covers.stacked(e.el)]] : [])),
    );
    if (!all.some((e) => e.fixed || e.sticky)) return;
    const zNow = (e: Standing) => e.z + covers.stacked(e.el);
    // The highest first: the search ends at the first that passes under it.
    const tallest = [...all].sort((a, b) => zNow(b) - zNow(a));
    const rects = new Map(all.map((e) => [e.el, e.el.getBoundingClientRect()]));
    for (const e of all) {
      const already = e.on && higher.get(e.on);
      if (already) higher.set(e.el, already);
      if (already || !(e.fixed || e.sticky) || ours.has(e.el)) continue;
      const holder = holderOf(e.el, e.fixed ? "fixed" : "sticky");
      const r = rects.get(e.el);
      if (!holder || !r) continue;
      const level = Number.parseInt(getComputedStyle(holder).zIndex, 10) || 0;
      for (const under of tallest) {
        const o = rects.get(under.el);
        if (zNow(under) + OVER <= e.z) break;
        if (under.fixed || under.sticky || !o) continue;
        if (!meets(holder, r, e.fixed, under, o)) continue;
        if (ours.has(under.el) || covers.has(under.el) || isAbove(under.el, level)) continue;
        higher.set(e.el, zNow(under) + OVER - e.z);
        break;
      }
    }
  };
  /** A menu of the page's own, over the bar it opened from. */
  const isAbove = (el: Element, level: number) => {
    const s = getComputedStyle(el);
    return s.position === "absolute" && Number.parseInt(s.zIndex, 10) >= Math.max(level, 1);
  };
  // (The page was gone over before this code was here.)
  reread(null);

  return {
    raise,
    raised: (el) => higher.get(el) ?? 0,
    covers(slab, el) {
      if (!covers.has(el)) return false;
      covers.plain(slab);
      return true;
    },
    step() {
      let left = MAX_KNOWN;
      let again = false;
      for (const top of restyled)
        for (const el of [top, ...top.querySelectorAll("*")]) {
          if (!left--) break;
          const s = getComputedStyle(el);
          covers.look(el, s);
          again ||= s.position !== "static";
        }
      restyled.clear();
      if (again) reread(null);
      if (!changed.size) return;
      const now = [...changed].slice(0, MAX_CHANGED);
      changed.clear();
      // (Taken out, it is as it was: some put the same one back later.)
      for (const el of ours)
        if (!el.isConnected) {
          ours.delete(el);
          delete el.dataset.depth;
        }
      const boxes = new Set(now.flatMap(([el, fresh]) => opened(el, fresh)));
      // One of ours shown again may be over something else by now.
      for (const el of ours)
        if (now.some(([outer]) => outer.contains(el)) && isShown(el)) boxes.add(el);
      for (const box of boxes) {
        const height = heightFor(box);
        if (height === null) continue;
        // (Heights add up: it may be on something that has one.)
        const depth = `${Math.round(height - (box.parentElement ? zOf(box.parentElement) : 0))}`;
        if (box.dataset.depth === depth) continue;
        box.dataset.depth = depth;
        ours.add(box);
        reread(box);
      }
    },
    outside: () => [...ours, ...covers.all()].filter((el) => el.isConnected && !root.contains(el)),
    destroy() {
      observer.disconnect();
      covers.destroy();
      for (const el of ours) delete el.dataset.depth;
    },
  };
}
