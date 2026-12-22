// Lit elements that move or fade by themselves: a section that slides in as
// the page scrolls, a dialog that grows open, a card that floats. Their
// place and their opacity are read again at every frame while a CSS
// transition, a CSS animation or element.animate() runs on them, or on
// something they are in, and no longer. Loaded after the first frame.

import type { Components } from "./components.ts";
import { hasComponents } from "./has-components.ts";

/** Keyframe entries that change neither where an element is nor how much of it there is to see. */
const STILL =
  /^(offset|computedOffset|easing|composite|color|filter|backdropFilter|\w+Color|boxShadow|textShadow|fill|stroke|--.*)$/;
/** After a scroll, what comes into view may start an animation a moment later, ms. */
const AFTER_SCROLL = 120;
/** The same after a change of the page's markup or styles. */
const AFTER_CHANGE = 30;
/** One that never ends is followed only this near the screen, px. */
const NEAR = 200;

export interface Follow {
  /** The code for the page's web components, if it has any by now. */
  readonly ready: Promise<void> | undefined;
  /** Before the page is read: marks what is moving to be read again. */
  step(): void;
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

  const targetOf = (a: Animation): Element | null => {
    const effect = a.effect as KeyframeEffect | null;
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
  const look = () => {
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
  watch(root);
  findComponents([root]);

  soon(0);
  let near = false;
  return {
    get ready() {
      return ready;
    },
    step() {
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
          known.delete(a); // it may be played again
        }
      }
      scrolled = false;
    },
    get moving() {
      return near;
    },
    destroy() {
      stopped = true;
      clearTimeout(timer);
      mutations.disconnect();
      ended.abort();
    },
  };
}
