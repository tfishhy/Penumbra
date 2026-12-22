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
//  - it appears after the scene does, or is at the end of <body> already;
//  - it is out of the flow (fixed or absolute) and over the rest (z-index,
//    or its place in the document);
//  - there is something lit for it to be over.

import { inStyle, parseColor } from "./material.ts";

const LIT = "[data-depth]";
/** Not ours to mark: the lighting itself, what asks to be left alone, what is above the lighting. */
const LEAVE =
  "canvas, svg, [data-unlit], [data-unlit] *, :modal, :modal *, :popover-open, :popover-open *";
/** The lowest it is, and how far it is above the highest it covers, px. */
const LOWEST = 14;
const ABOVE = 10;
/** Smaller than this it is an arrow, a dot or a ripple, px. */
const SMALL = [24, 16] as const;
/** The shadow of something this near can fall on it, px. */
const REACH = 24;
/** Elements looked at for each that is put in: a menu's box is near its top. */
const MAX_LOOKED = 80;
/** Changed elements looked at per frame. More is a page being built, not a menu. */
const MAX_CHANGED = 200;

export interface Popups {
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

  const isOut = (el: Element, s: CSSStyleDeclaration) =>
    (s.position === "fixed" || s.position === "absolute") &&
    (Number.parseInt(s.zIndex, 10) > 0 ||
      [...body.children].some((c) => late.has(c) && c.contains(el)));

  /** The boxes to see in an element, the outermost of each: a menu's panel, not its rows. */
  const boxesIn = (el: Element): HTMLElement[] => {
    const found: HTMLElement[] = [];
    let looked = 0;
    const look = (part: Element) => {
      if (!(part instanceof HTMLElement) || part.matches(LEAVE) || ++looked > MAX_LOOKED) return;
      if (part.matches(LIT)) return; // whoever made it knows
      const s = getComputedStyle(part);
      if (s.display === "none") return;
      const { width, height } = part.getBoundingClientRect();
      // As large as the screen and see-through: what dims the page behind.
      const whole = width >= innerWidth && height >= innerHeight;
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
    if (s.display === "none") return [];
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

  const zOf = (el: Element): number => {
    let z = 0;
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
        if (el.matches(LIT) || (attributeName === "style" && settled.has(el))) continue;
        if (!changed.has(el)) changed.set(el, false);
      }
      for (const node of addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (target === body) late.add(node);
        changed.set(node, true);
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
  // Open before the scene was there, as a dialog in the page's first render.
  let after = false;
  for (const child of body.children) {
    if (after) late.add(child);
    after ||= child.contains(root) || !!child.querySelector(LIT);
    changed.set(child, true);
  }

  return {
    step() {
      if (!changed.size) return;
      const now = [...changed].slice(0, MAX_CHANGED);
      changed.clear();
      for (const el of ours) if (!el.isConnected) ours.delete(el);
      const boxes = new Set(now.flatMap(([el, fresh]) => opened(el, fresh)));
      for (const box of boxes) {
        const height = heightFor(box);
        if (height === null) continue;
        // (Heights add up: it may be on something that has one.)
        box.dataset.depth = `${Math.round(height - (box.parentElement ? zOf(box.parentElement) : 0))}`;
        ours.add(box);
        reread(box);
      }
    },
    outside: () => [...ours].filter((el) => el.isConnected && !root.contains(el)),
    destroy() {
      observer.disconnect();
      for (const el of ours) delete el.dataset.depth;
    },
  };
}
