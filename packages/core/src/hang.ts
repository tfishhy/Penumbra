// Lights that belong to elements: hung from one (`at`), or pointed at one
// (`target`). Loaded with the first such light. It turns them into plain
// lights with a place on the page, so neither renderer knows about it, and
// watches for whatever can move the elements.
import type { Light, Side } from "./light.ts";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Which way each edge's middle is from the element's, in half sizes. */
const EDGE: Record<Side, readonly [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
};

/**
 * `light` placed by the boxes of its elements (document px): `at` null for
 * an element that isn't on the page, undefined if it names none. A light
 * whose element is missing is out: it is kept in the list, so the others
 * stay paired when lights ease.
 */
export function placeLight(light: Light, at?: Box | null, target?: Box | null): Light {
  const { at: _, from, ...l } = light as Light & { at?: unknown; from?: Side };
  if (at === null || target === null) {
    const out = { ...l, strength: 0, intensity: 0, haze: 0, glare: 0 };
    return (target === null && "target" in out ? { ...out, target: undefined } : out) as Light;
  }
  if (at) {
    const [ex, ey] = from ? EDGE[from] : [0, 0];
    const x = at.x + (at.width * (1 + ex)) / 2;
    const y = at.y + (at.height * (1 + ey)) / 2;
    if (l.type === "tube")
      Object.assign(l, { x1: l.x1 + x, y1: l.y1 + y, x2: l.x2 + x, y2: l.y2 + y });
    else if ("x" in l) Object.assign(l, { x: l.x + x, y: l.y + y });
  }
  if (target && "x" in l) {
    const p = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    if (l.type === "spot") return { ...l, target: p };
    if (l.type === "beam") {
      const { target: _t, ...beam } = l;
      // CSS degrees: 0 is up, clockwise.
      return { ...beam, angle: (Math.atan2(p.x - l.x, l.y - p.y) * 180) / Math.PI };
    }
  }
  return l as Light;
}

type Ref = string | Element;
type Listener = [EventTarget, string, (e: Event) => void];
/** What the engine itself puts on a page. */
const OWN =
  "[data-penumbra-overlay-anchor], [data-penumbra-fixed], [data-penumbra-layers], [data-penumbra-layer], [data-penumbra-tint], [data-penumbra-fallback], [data-penumbra-night]";
/** Keyframe entries that move nothing. */
const STILL =
  /^(offset|computedOffset|easing|composite|opacity|color|filter|backdropFilter|\w+Color|boxShadow|textShadow|fill|stroke)$/;
const known = new WeakMap<Animation, boolean>();
const shifts = (a: Animation) => {
  let moves = known.get(a);
  if (moves === undefined) {
    const effect = a.effect as KeyframeEffect | null;
    moves = !!effect?.getKeyframes?.().some((k) => Object.keys(k).some((p) => !STILL.test(p)));
    known.set(a, moves);
  }
  return moves;
};
const refs = (l: Light) => {
  const { at, target } = l as { at?: Ref; target?: Ref | "cursor" | { x: number; y: number } };
  const named = typeof target === "string" ? target !== "cursor" : target instanceof Element;
  return { at, target: named ? (target as Ref) : undefined };
};

export interface Hangers {
  /** The lights, those that belong to elements placed where these are now. */
  place(lights: readonly Light[]): Light[];
  destroy(): void;
}

/** `onMove` is called, at most once a frame, when an element has moved. */
export function createHangers(onMove: () => void): Hangers {
  // Where each element was when last measured, and whether it stays on
  // screen while the page scrolls (then a scroll moves it on the page).
  const boxes = new Map<Element, Box & { stuck: boolean }>();
  let wanted: Ref[] = [];
  let frame = 0;

  const find = (ref: Ref): Element | null => {
    if (typeof ref !== "string") return ref.isConnected ? ref : null;
    try {
      return document.querySelector(ref);
    } catch {
      return null; // not a selector
    }
  };
  const isStuck = (el: Element) => {
    for (let e: Element | null = el; e; e = e.parentElement)
      if (/fixed|sticky/.test(getComputedStyle(e).position)) return true;
    return false;
  };
  // Whether a CSS transition or animation is moving it: running on it or on
  // something it is in, and of more than its colours.
  const isMoving = (el: Element) => {
    for (let e: Element | null = el; e; e = e.parentElement)
      if (e.getAnimations().some((a) => a.playState === "running" && shifts(a))) return true;
    return false;
  };
  const measure = (el: Element, stuck: boolean) => {
    const r = el.getBoundingClientRect();
    const box = {
      x: r.left + window.scrollX,
      y: r.top + window.scrollY,
      width: r.width,
      height: r.height,
      stuck,
    };
    boxes.set(el, box);
    return box;
  };
  const boxOf = (ref: Ref | undefined) => {
    if (ref === undefined) return undefined;
    const el = find(ref);
    if (!el) return null;
    let box = boxes.get(el);
    if (!box) {
      box = measure(el, isStuck(el));
      resizes.observe(el);
    }
    // display: none has no box.
    return box.width || box.height ? box : null;
  };

  const check = () => {
    frame = 0;
    let moved = false;
    const now = new Set(wanted.map(find));
    for (const el of now) {
      const was = el && boxes.get(el);
      if (!el) continue;
      if (!was) {
        moved = true; // it has appeared
        continue;
      }
      const is = measure(el, was.stuck);
      if (is.x !== was.x || is.y !== was.y || is.width !== was.width || is.height !== was.height)
        moved = true;
    }
    for (const el of boxes.keys())
      if (!now.has(el)) {
        moved = true; // it has gone, or the selector finds another
        resizes.unobserve(el);
        boxes.delete(el);
      }
    if (moved) onMove();
    if ([...boxes.keys()].some(isMoving)) later();
  };
  const later = () => {
    frame ||= requestAnimationFrame(check);
  };

  // What can move an element: its size or the page's, a change of markup or
  // style anywhere before it, fonts and pictures arriving, scrolling (only
  // if it is stuck to the screen, or inside the box that scrolls), and CSS
  // transitions over it, which are followed frame by frame until they end.
  const resizes = new ResizeObserver(later);
  resizes.observe(document.documentElement);
  if (document.body) resizes.observe(document.body);
  const mutations = new MutationObserver((records) => {
    // Not the engine's own layers, which change as it draws.
    const outside = ({ target: t }: MutationRecord) =>
      !(t instanceof Element ? t : t.parentElement)?.closest(OWN);
    if (records.some(outside)) later();
  });
  mutations.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "style", "hidden", "id", "open"],
  });
  const near = (t: EventTarget | null) =>
    [...boxes.keys()].some((el) => t instanceof Element && t.contains(el));
  const events: Listener[] = [
    [window, "resize", later],
    [document, "load", later],
    [
      document,
      "scroll",
      (e) => {
        if (e.target === document ? [...boxes.values()].some((b) => b.stuck) : near(e.target))
          later();
      },
    ],
    ...["transitionrun", "animationstart"].map(
      (type): Listener => [document, type, (e) => near(e.target) && later()],
    ),
  ];
  for (const [target, type, run] of events)
    target.addEventListener(type, run, { capture: true, passive: true });
  void document.fonts?.ready.then(later);

  return {
    place(lights) {
      wanted = lights.flatMap((l) => Object.values(refs(l)).filter((r) => r !== undefined));
      return lights.map((l) => {
        const { at, target } = refs(l);
        return at === undefined && target === undefined
          ? l
          : placeLight(l, boxOf(at), boxOf(target));
      });
    },
    destroy() {
      cancelAnimationFrame(frame);
      resizes.disconnect();
      mutations.disconnect();
      for (const [target, type, run] of events)
        target.removeEventListener(type, run, { capture: true });
    },
  };
}
