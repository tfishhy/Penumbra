// Lit elements that move or fade by themselves: a section that slides in as
// the page scrolls, a dialog that grows open, a card that floats. Their
// place and their opacity are read again at every frame while a CSS
// transition, a CSS animation or element.animate() runs on them, or on
// something they are in, and no longer. Loaded after the first frame.

import type { Components } from "./components.ts";
import { hasComponents } from "./has-components.ts";
import { createPopups, type Popups } from "./popups.ts";
import { createRings, type Ringed } from "./ring.ts";
import type { Slab } from "./slab.ts";

/** Keyframe entries that change neither where an element is nor how much of it there is to see. */
const STILL =
  /^(offset|computedOffset|easing|composite|color|filter|backdropFilter|\w+Color|boxShadow|textShadow|fill|stroke|--.*)$/;
const LIT = "[data-depth]";
/** After a scroll, what comes into view may start an animation a moment later, ms. */
const AFTER_SCROLL = 120;
/** The same after a change of the page's markup or styles. */
const AFTER_CHANGE = 30;
/** What a script may answer with an animation. */
const INPUTS = ["pointerover", "pointerout", "pointerdown", "pointerup", "click", "keydown"];
/** One that never ends is followed only this near the screen, px. */
const NEAR = 200;

export interface Follow {
  /** The code for the page's web components, if it has any by now. */
  readonly ready: Promise<void> | undefined;
  /** Before the page is read: marks what is moving to be read again. */
  step(): void;
  /**
   * Where an element is seen, viewport px, while a view transition shows a
   * picture of it on its way; undefined when it is where it is.
   */
  place(el: Element): DOMRect | undefined;
  /** Bars that stand higher than they were given, over what passes under them (popups.ts). */
  raise: Popups["raise"];
  raised: Popups["raised"];
  /**
   * The last of an element's slab: with its focus ring (ring.ts), if it is there
   * as a `whole`, or as one that only covers what is lit (covers.ts).
   */
  finish(slab: Slab, of: Ringed & { el: Element }, whole: boolean): void;
  /** What opened over the page outside of the root, lit like the rest (popups.ts). */
  outside(): HTMLElement[];
  /** Whether anything is: then there has to be a next frame. */
  readonly moving: boolean;
  destroy(): void;
}

export function createFollow(
  root: Element,
  isLit: (el: Element) => boolean,
  reread: (el: Element | null) => void,
  onDirty: () => void,
  onRoot: (root: ShadowRoot) => void,
  onComponents: (found: Components) => void,
): Follow {
  // Web components have pages of their own inside (components.ts): what
  // runs there is in none of the document's lists.
  let parts: Components | undefined;
  let ready: Promise<void> | undefined;
  const roots = new Set<DocumentOrShadowRoot>([document]);
  const findComponents = (among: Iterable<Node>) => {
    if (ready || ![...among].some(hasComponents)) return;
    ready = import("./components.ts").then((m) => {
      if (stopped) return;
      parts = m.createComponents(
        root,
        (inner) => {
          roots.add(inner);
          watch(inner);
          onRoot(inner);
        },
        reread,
      );
      onComponents(parts);
    });
  };
  const following = new Map<Animation, Element>();
  const known = new WeakSet<Animation>(); // looked at: not for us, or followed

  // A view transition that takes an element from one place to another
  // (view-transition-name) shows a picture of it on the way, above the page,
  // where the element itself is at its end already. What is lit in there,
  // or around it, by the name.
  const pictures = new Map<Element, string>();
  const named = (name: string) => {
    const asked = new Set<Element>();
    for (const lit of parts?.find(LIT) ?? root.querySelectorAll(LIT))
      for (let a: Element | null = lit; a && !asked.has(a); a = a.parentElement) {
        asked.add(a);
        if (getComputedStyle(a).viewTransitionName === name) return a;
      }
    return null;
  };

  const targetOf = (a: Animation): Element | null => {
    const effect = a.effect as KeyframeEffect | null;
    const [, picture] = effect?.pseudoElement?.match(/^::view-transition-group\((.+)\)$/) ?? [];
    if (picture && picture !== "root") {
      const el = named(picture);
      if (el) pictures.set(el, picture);
      return el;
    }
    const el = effect?.target ?? null;
    if (
      !el ||
      effect?.pseudoElement ||
      !(parts?.within(root, el) || root.contains(el) || el.contains(root))
    )
      return null;
    // (The page's own colour decides how dark a page the light falls on.)
    const isPage = el === document.body || el === document.documentElement;
    const counts = (name: string) => !STILL.test(name) || (isPage && name === "backgroundColor");
    const moves = effect?.getKeyframes().some((k) => Object.keys(k).some(counts));
    return moves && isLit(el) ? el : null;
  };
  // An attribute that isn't watched for the lighting, or a sibling's state, can hide
  // an element at once, with no transition whose end would say so (a page under
  // reduced motion has none): it kept its shadow and its glow.
  const seen = new WeakMap<Element, boolean>();
  const lookForHidden = () => {
    for (const lit of parts?.find(LIT) ?? root.querySelectorAll(LIT)) {
      const is = lit.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      if ((seen.get(lit) ?? is) !== is) reread(lit);
      seen.set(lit, is);
    }
  };
  const look = () => {
    lookForHidden();
    let found = false;
    for (const a of [...roots].flatMap((r) => r.getAnimations())) {
      if (known.has(a) || a.playState !== "running") continue;
      known.add(a);
      const el = targetOf(a);
      if (el) {
        following.set(a, el);
        found = true;
      }
    }
    if (found) onDirty();
  };
  // After something that may have started one. Asking for the page's
  // animations brings its styles up to date first: within a frame, before
  // the page's own work was done, that was 1.7 ms of a page of 500 elements
  // whose text changed. Just after one there is nothing left to do.
  let waiting = false;
  const soon = (ms: number) => {
    if (waiting) return;
    waiting = true;
    timer = setTimeout(
      () =>
        requestAnimationFrame(() => {
          timer = setTimeout(() => {
            waiting = false;
            if (!stopped) look();
          });
        }),
      ms,
    );
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const isNear = (el: Element) => {
    const r = el.getBoundingClientRect();
    return (
      r.bottom > -NEAR &&
      r.top < innerHeight + NEAR &&
      r.right > -NEAR &&
      r.left < innerWidth + NEAR
    );
  };

  let scrolled = false;
  const onScroll = () => {
    scrolled = true;
    soon(AFTER_SCROLL);
  };
  const mutations = new MutationObserver((records) => {
    soon(AFTER_CHANGE);
    for (const r of records) findComponents(r.addedNodes);
  });
  // What answers to a hand may be `element.animate()`: of that there is no event.
  const onInput = () => soon(AFTER_CHANGE);
  const ended = new AbortController();
  const capture = { capture: true, passive: true, signal: ended.signal };
  const starts = ["transitionrun", "animationstart"];
  // (The browser says so once a frame's styles are done.)
  const watch = (page: Node) => {
    mutations.observe(page, { subtree: true, childList: true, attributes: true });
    for (const type of starts)
      (page === root ? document : page).addEventListener(type, look, capture);
    (page === root ? document : page).addEventListener("scroll", onScroll, capture);
  };
  for (const type of INPUTS) document.addEventListener(type, onInput, capture);
  // A popover that opens changes nothing on the page: it had no box, and has one.
  const onToggle = ({ target }: Event) => {
    if (target instanceof Element && isLit(target)) reread(target);
  };
  document.addEventListener("toggle", onToggle, capture);
  watch(root);
  findComponents([root]);

  const rings = createRings(LIT, onDirty, ended.signal);
  const popups = createPopups(root, reread, onDirty);

  soon(0);
  let near = false;
  return {
    get ready() {
      return ready;
    },
    outside: popups.outside,
    raise: popups.raise,
    raised: popups.raised,
    finish(slab, of, whole) {
      if (!popups.covers(slab, of.el) && whole) rings.ring(slab, of);
    },
    step() {
      popups.step();
      // (Whatever this frame is for, as a refresh() after a timer started one.)
      if (!near) soon(AFTER_CHANGE);
      near = false;
      for (const [a, el] of following) {
        const runs = a.playState === "running";
        // Tied to the scroll (animation-timeline): it runs all the time, and
        // moves only with that.
        if (runs && !(a.timeline instanceof DocumentTimeline)) {
          if (scrolled) reread(el);
          continue;
        }
        const endless = a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY;
        if (runs && endless && !isNear(el)) continue;
        reread(el); // once more when it has ended: where it stays
        if (runs) near = true;
        else {
          following.delete(a);
          pictures.delete(el);
          known.delete(a); // it may be played again
        }
      }
      scrolled = false;
    },
    place(el) {
      for (const [whole, name] of pictures) {
        if (!whole.contains(el)) continue;
        const group = getComputedStyle(
          document.documentElement,
          `::view-transition-group(${name})`,
        );
        const width = Number.parseFloat(group.width);
        const height = Number.parseFloat(group.height);
        if (!width || !height) return;
        const { m41, m42 } = new DOMMatrix(group.transform);
        const from = whole.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        // The picture is as wide as the group, with its own proportions.
        const k = width / from.width;
        return new DOMRect(
          m41 + (r.left - from.left) * k,
          m42 + (r.top - from.top) * k,
          r.width * k,
          el === whole ? Math.max(height, r.height * k) : r.height * k,
        );
      }
    },
    get moving() {
      return near;
    },
    destroy() {
      stopped = true;
      clearTimeout(timer);
      mutations.disconnect();
      popups.destroy();
      ended.abort();
    },
  };
}
