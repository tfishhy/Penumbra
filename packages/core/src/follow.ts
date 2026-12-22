// Lit elements that move or fade by themselves: a section that slides in as
// the page scrolls, a dialog that grows open, a card that floats. Their
// place and their opacity are read again at every frame while a CSS
// transition, a CSS animation or element.animate() runs on them, or on
// something they are in, and no longer. Loaded after the first frame.

/** Keyframe entries that change neither where an element is nor how much of it there is to see. */
const STILL =
  /^(offset|computedOffset|easing|composite|color|filter|backdropFilter|\w+Color|boxShadow|textShadow|fill|stroke|--.*)$/;
/** After a scroll, what comes into view may start an animation a moment later, ms. */
const AFTER_SCROLL = 120;
/** One that never ends is followed only this near the screen, px. */
const NEAR = 200;

export interface Follow {
  /** Before the page is read: marks what is moving to be read again. */
  step(): void;
  /** Whether anything is: then there has to be a next frame. */
  readonly moving: boolean;
  destroy(): void;
}

export function createFollow(
  root: Element,
  isLit: (el: Element) => boolean,
  reread: (el: Element) => void,
  onDirty: () => void,
): Follow {
  const following = new Map<Animation, Element>();
  const known = new WeakSet<Animation>(); // looked at: not for us, or followed
  // Something happened that may have started one.
  let due = true;
  const wake = () => {
    due = true;
    onDirty();
  };

  const targetOf = (a: Animation): Element | null => {
    const effect = a.effect as KeyframeEffect | null;
    const el = effect?.target ?? null;
    if (!el || effect?.pseudoElement || !(root.contains(el) || el.contains(root))) return null;
    const moves = effect
      ?.getKeyframes()
      .some((k) => Object.keys(k).some((name) => !STILL.test(name)));
    return moves && isLit(el) ? el : null;
  };
  const look = () => {
    due = false;
    for (const a of document.getAnimations()) {
      if (known.has(a) || a.playState !== "running") continue;
      known.add(a);
      const el = targetOf(a);
      if (el) following.set(a, el);
    }
  };
  const isNear = (el: Element) => {
    const r = el.getBoundingClientRect();
    return (
      r.bottom > -NEAR &&
      r.top < innerHeight + NEAR &&
      r.right > -NEAR &&
      r.left < innerWidth + NEAR
    );
  };

  let later: ReturnType<typeof setTimeout> | undefined;
  const onScroll = () => {
    clearTimeout(later);
    later = setTimeout(wake, AFTER_SCROLL);
  };
  const mutations = new MutationObserver(() => {
    due = true; // (dom-sync has asked for the frame)
  });
  mutations.observe(root, { subtree: true, childList: true, attributes: true });
  const capture = { capture: true, passive: true } as const;
  const starts = ["transitionrun", "animationstart"];
  for (const type of starts) document.addEventListener(type, wake, capture);
  document.addEventListener("scroll", onScroll, capture);

  let near = false;
  return {
    step() {
      if (due) look();
      near = false;
      for (const [a, el] of following) {
        const runs = a.playState === "running";
        const endless = a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY;
        if (runs && endless && !isNear(el)) continue;
        reread(el); // once more when it has ended: where it stays
        if (runs) near = true;
        else {
          following.delete(a);
          known.delete(a); // it may be played again
        }
      }
    },
    get moving() {
      return near;
    },
    destroy() {
      clearTimeout(later);
      mutations.disconnect();
      for (const type of starts) document.removeEventListener(type, wake, capture);
      document.removeEventListener("scroll", onScroll, capture);
    },
  };
}
