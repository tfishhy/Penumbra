// What follows the pointer: the cursor light, and follow-spots (a spotlight
// whose target is "cursor"). Loaded by the scene with the first of either.
import type { Light } from "./light.ts";

type Point = { x: number; y: number };

/** How long the cursor light takes to fade in or out (ms). */
const CURSOR_FADE_MS = 300;
const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;

export interface CursorHost {
  night(): number;
  /** Nothing may fade: reduced motion, or a renderer without a frame loop. */
  still(): boolean;
  /** The pointer moved, or came or went: send the lights again. */
  changed(): void;
}

export interface Cursor {
  /** Listen to the pointer; and to scrolling, for follow-spots. */
  track(pointer: boolean, spots: boolean): void;
  follow(at: { clientX: number; clientY: number }): void;
  /** Whether a fade or a glide is under way: then call `step` every frame. */
  readonly fading: boolean;
  step(now: number): void;
  /** End what is under way at once. */
  finish(): void;
  /** The pointer, viewport px, if it is over the page. */
  readonly pointer: Point | null;
  /** Where the cursor light is, viewport px: the pointer or its resting point. */
  at(): Point | null;
  /** Where follow-spots aim, document px. */
  aim(): Point | null;
  /** The lights, the cursor light as strong as it is now. */
  present(lights: Light[]): Light[];
}

export function createCursor({ night, still, changed }: CursorHost): Cursor {
  // The cursor light follows the pointer, in viewport px. Until the pointer
  // has moved over the page (or after it leaves), it is switched off.
  let pointer: Point | null = null;
  // Follow-spots aim at the pointer in document px, so they keep their aim
  // when the pointer leaves, and re-aim on scroll (the point under a still
  // pointer moves).
  let aim: Point | null = null;
  /** There are follow-spots. */
  let scrolling = false;
  // The cursor fades in when the pointer arrives and out when it leaves
  // (CURSOR_FADE_MS): by day it dims the page outside its pool (16.1-16.2),
  // and the whole page shouldn't jump each time the pointer crosses its
  // edge. `presence` scales the cursor's strength and intensity; after a
  // fade out the pointer is dropped and the cursor is off, as before.
  let presence = 0;
  let fade: { from: number; to: number; t0: number } | null = null;
  const fadeTo = (to: number) => {
    if (fade?.to === to || (!fade && presence === to)) return;
    if (still()) {
      presence = to;
      fade = null;
      if (to === 0) pointer = null;
      return;
    }
    fade = { from: presence, to, t0: performance.now() };
  };
  // At night a page lit only by the pointer would stay black until the
  // pointer arrives, and on a touch screen it never hovers. So until it
  // does, the cursor rests at the viewport's centre, as strong as the night
  // is dark (by day, nothing: 16.2's behaviour), and a follow-spot aims
  // there (roadmap 18.2).
  const resting = () => pointer === null && night() > 0;
  // The centre of what is on screen: the visual viewport, in the layout
  // viewport's px (where pointer events and lights live). On a phone page
  // wider than the screen, mobile browsers widen the layout viewport
  // (innerWidth 760 on a 390 px screen), so its centre is off screen
  // (roadmap 20.1); the visual viewport also follows a pinch-zoom.
  const restPoint = (): Point => {
    const v = window.visualViewport;
    return v
      ? { x: v.offsetLeft + v.width / 2, y: v.offsetTop + v.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const onPage = (p: Point) => ({ x: p.x + window.scrollX, y: p.y + window.scrollY });
  // (Only for follow-spots: asking where the page is scrolled to may lay it out.)
  const reAim = () => {
    if (pointer && scrolling) aim = onPage(pointer);
  };
  // The pointer (or a finger, below) is here: the cursor follows it.
  const follow = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    glide = null;
    pointer = { x, y };
    fadeTo(1);
    reAim();
    changed();
  };
  const onScroll = () => {
    reAim();
    changed();
  };
  // When the pointer leaves or a finger lifts: by day the cursor fades out
  // where it was; at night it glides back to the resting point over
  // CURSOR_FADE_MS, easing to the resting strength, so the light doesn't go
  // out under the finger and pop back on in the middle (roadmap 21.1). A
  // follow-spot keeps its aim either way.
  let glide: { from: Point; t0: number } | null = null;
  const lift = () => {
    if (pointer && night() > 0 && !still()) {
      glide = { from: pointer, t0: performance.now() };
      fadeTo(Math.min(night(), 1));
    } else fadeTo(0);
    changed();
  };
  const onPointerLeave = (e: PointerEvent) => {
    // A finger's pointer leaves on every lift, and the browser cancels it
    // when a drag becomes a scroll: touch events below follow the finger.
    if (e.pointerType !== "touch") lift();
  };
  // A finger: touch events keep coming while the page scrolls under it
  // (pointer events stop at the first pan), so the light stays under it.
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) follow(t);
    else lift();
  };
  // A pan or pinch moves what is on screen, and the resting cursor with it.
  const onViewport = () => {
    if (resting()) changed();
  };
  let tracking = false;
  const listen = (on: boolean, target: EventTarget | null, type: string, run: unknown) =>
    target?.[on ? "addEventListener" : "removeEventListener"](
      type,
      run as EventListener,
      {
        passive: true,
      } as AddEventListenerOptions,
    );

  return {
    track(on, spots) {
      if (on !== tracking) {
        tracking = on;
        listen(on, window, "pointermove", follow);
        listen(on, document.documentElement, "pointerleave", onPointerLeave);
        for (const t of TOUCH_EVENTS) listen(on, window, t, onTouch);
        for (const t of ["scroll", "resize"]) listen(on, window.visualViewport, t, onViewport);
      }
      if (spots !== scrolling) {
        scrolling = spots;
        listen(spots, window, "scroll", onScroll);
        reAim();
      }
    },
    follow,
    get fading() {
      return !!(fade || glide);
    },
    step(now) {
      if (fade) {
        const t = Math.min((now - fade.t0) / CURSOR_FADE_MS, 1);
        presence = fade.from + (fade.to - fade.from) * t * t * (3 - 2 * t);
        if (t >= 1) {
          if (fade.to === 0) pointer = null;
          fade = null;
        }
      }
      if (glide) {
        const t = Math.min((now - glide.t0) / CURSOR_FADE_MS, 1);
        const k = t * t * (3 - 2 * t);
        const to = restPoint();
        const { from } = glide;
        pointer = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
        // A follow-spot isn't re-aimed: it keeps its aim where the pointer
        // left, as an operator holds the spot where the performer exited
        // (roadmap 10.2). Only the cursor light goes back to rest.
        if (t >= 1) {
          glide = null;
          pointer = null; // resting from here, at the same point and strength
        }
      }
    },
    finish() {
      if (fade) presence = fade.to;
      if (glide || (fade && !presence)) pointer = null;
      fade = glide = null;
    },
    get pointer() {
      return pointer;
    },
    at: () => pointer ?? (resting() ? restPoint() : null),
    aim: () => aim ?? (resting() ? onPage(restPoint()) : null),
    present(lights) {
      const p = resting() ? Math.min(night(), 1) : presence;
      return p >= 1
        ? lights
        : lights.map((l) =>
            l.type === "cursor"
              ? { ...l, strength: l.strength * p, intensity: l.intensity * p }
              : l,
          );
    },
  };
}
