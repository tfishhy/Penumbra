// Lights that belong to elements: hung from one (`at`), or pointed at one
// (`target`). Loaded with the first such light. It turns them into plain
// lights with a place on the page, so neither renderer knows about it, and
// watches for whatever can move the elements.
import type { Light, Side } from "./light.ts";
import { whenSeen } from "./seen.ts";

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
  const {
    at: _,
    from,
    follow: _f,
    when: _w,
    along: _a,
    ...l
  } = light as Light & {
    at?: unknown;
    from?: Side;
    follow?: number;
    when?: string;
    along?: string;
  };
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

/**
 * Where on `box` the page is being read: its part at the middle of the
 * screen, or its end nearest to there. A line as wide as the box.
 */
export function readingLine(box: Box, scrollY: number, screen: number): Box {
  const y = Math.min(Math.max(scrollY + screen / 2, box.y), box.y + box.height);
  return { x: box.x, y, width: box.width, height: 0 };
}
const reads = (l: Light) => (l as { along?: string }).along === "scroll";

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

/** Selectors whose match changes though the markup doesn't. */
const LIVE = /:(focus|hover|active|checked|target|invalid|valid|placeholder-shown)/;

/**
 * `onMove` is called, at most once a frame, when an element has moved; with
 * how long to take, ms, if a light goes to another element (its `follow`).
 */
export function createHangers(onMove: (ms: number) => void): Hangers {
  // Where each element was when last measured, and whether it stays on
  // screen while the page scrolls (then a scroll moves it on the page).
  const boxes = new Map<Element, Box & { stuck: boolean }>();
  let wanted: Ref[] = [];
  // For each: the element it matched last, and how long to take to another.
  let matched = new Map<Ref, { el: Element | null; follow: number }>();
  // Where each light was last placed, for one that fades out there.
  const last: [at: Box | undefined, target: Box | undefined][] = [];
  let frame = 0;
  // The elements a light is read along (`along: "scroll"`), and where on
  // each it was last put.
  const read = new Map<Element, number>();
  const line = (box: Box) => readingLine(box, window.scrollY, window.innerHeight);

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

  // Whether something may have moved on the page since the last check; if
  // not, it was only scrolled, which measures nothing.
  let stale = false;
  const check = () => {
    frame = 0;
    let moved = false;
    let ms = 0;
    for (const [el, y] of read) {
      const box = boxes.get(el);
      if (box && line(box).y !== y) moved = true;
    }
    if (!stale) {
      if (moved) onMove(0);
      return;
    }
    stale = false;
    for (const [ref, was] of matched) {
      const el = find(ref);
      if (el === was.el) continue;
      was.el = el;
      moved = true;
      ms = Math.max(ms, was.follow);
    }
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
    if (moved) onMove(ms);
    if ([...boxes.keys()].some(isMoving)) later();
  };
  const soon = () => {
    frame ||= requestAnimationFrame(check);
  };
  const later = () => {
    stale = true;
    soon();
  };

  // Lights that wait to be seen (`when: "view"`). Once seen for good: a lamp
  // that went out behind you would only come on again and again.
  const seen = new WeakSet<Element>();
  const waiting = new Map<Element, (() => void) | null>();
  const waits = (light: Light, ref: Ref | undefined) => {
    if ((light as { when?: string }).when !== "view" || ref === undefined) return false;
    const el = find(ref);
    if (!el || seen.has(el)) return false;
    if (!waiting.has(el))
      waiting.set(
        el,
        whenSeen(el, () => {
          seen.add(el);
          waiting.delete(el);
          onMove(0);
        }),
      );
    return !!waiting.get(el);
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
        else if (read.size) soon();
      },
    ],
    ...["transitionrun", "animationstart"].map(
      (type): Listener => [document, type, (e) => near(e.target) && later()],
    ),
  ];
  for (const [target, type, run] of events)
    target.addEventListener(type, run, { capture: true, passive: true });
  void document.fonts?.ready.then(later);
  // What is focused, hovered or checked: only while a selector asks.
  const LIVE_EVENTS = [
    "focusin",
    "focusout",
    "pointerover",
    "pointerdown",
    "pointerup",
    "change",
    "input",
    "hashchange",
  ];
  let live = false;
  const watchLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    for (const type of LIVE_EVENTS)
      window[on ? "addEventListener" : "removeEventListener"](type, later, {
        capture: true,
        passive: true,
      } as AddEventListenerOptions);
  };

  return {
    place(lights) {
      const now: typeof matched = new Map();
      for (const l of lights)
        for (const ref of Object.values(refs(l))) {
          if (ref === undefined) continue;
          const follow = Math.max(
            (l as { follow?: number }).follow ?? 0,
            now.get(ref)?.follow ?? 0,
          );
          now.set(ref, { el: matched.get(ref)?.el ?? find(ref), follow });
        }
      matched = now;
      wanted = [...now.keys()];
      watchLive(wanted.some((r) => typeof r === "string" && LIVE.test(r)));
      read.clear();
      return lights.map((l, i) => {
        const { at, target } = refs(l);
        if (at === undefined && target === undefined) return l;
        let a: Box | null | undefined = boxOf(at);
        const on = a && at !== undefined && reads(l) && find(at);
        if (a && on) {
          a = line(a);
          read.set(on, a.y);
        }
        const t = boxOf(target);
        // Out, but with a trace of its glow and haze: their shaders, and all
        // else it needs, are there by the time it comes on.
        if (waits(l, at ?? target)) {
          const { glare = 0, haze = 0 } = l;
          return { ...placeLight(l, null), glare, haze: haze * 0.01 } as Light;
        }
        const placed = placeLight(l, a, t);
        if (a !== null && t !== null) last[i] = [a, t];
        else if ((l as { follow?: number }).follow && last[i]) {
          // Fading out: where it was, not back to the page's corner.
          const [x, y] = last[i] as (typeof last)[number];
          return { ...placeLight(l, x, y), strength: 0, intensity: 0, haze: 0, glare: 0 };
        }
        return placed;
      });
    },
    destroy() {
      cancelAnimationFrame(frame);
      watchLive(false);
      resizes.disconnect();
      for (const stop of waiting.values()) stop?.();
      mutations.disconnect();
      for (const [target, type, run] of events)
        target.removeEventListener(type, run, { capture: true });
    },
  };
}
