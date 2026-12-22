/**
 * Hover and press (data-depth-hover, data-depth-press): a lifted element
 * rises (or sinks) to another depth while hovered (or keyboard-focused) and
 * pressed. Loaded on first use by dom-sync, when a scan first finds a lifted
 * element (roadmap 20.4): pages without one load none of this and listen to
 * no pointer or focus events.
 *
 * The browser already knows those states (:hover, :focus-visible, :active,
 * touch included), so pointer and focus events only ask it again, for the
 * few lifted elements. The offset eases toward its target in read(), one
 * step per frame, and the renderer keeps drawing while one moves. Under
 * reduced motion it jumps.
 */

import type { ElementStart } from "./start-up.ts";

/** A hover/press lift's state: the offset from its resting depth, eased toward target. */
export interface Lift {
  offset: number;
  target: number;
  /** How lit it is (data-light-hover), 0..1, eased the same way. */
  glow?: Lift;
  /** How its light comes on (data-light-start). */
  start?: ElementStart;
}

type Rgb = [number, number, number];

/** Time constant of the hover/press ease, ms: 95% there after ~180 ms. */
export const LIFT_TAU = 60;

/** An element's lift target for its state: press, else hover or keyboard focus, else rest. */
export function liftTarget(
  rest: number,
  hover: number | undefined,
  press: number | undefined,
  state: { hovered: boolean; pressed: boolean },
): number {
  if (state.pressed && press !== undefined) return press - rest;
  if (state.hovered && hover !== undefined) return hover - rest;
  return 0;
}

/** One step of the lift ease: exponential toward the target, snapping when close. */
export function stepLift(l: Lift, dt: number, instant: boolean): boolean {
  if (l.offset === l.target) return false;
  const next = instant ? l.target : l.target + (l.offset - l.target) * Math.exp(-dt / LIFT_TAU);
  l.offset = Math.abs(next - l.target) < 0.05 ? l.target : next;
  return true;
}

const depthNumber = (raw: string | undefined) => {
  const v = Number.parseFloat(raw ?? "");
  return Number.isFinite(v) ? v : undefined;
};

const ON = ":hover, :focus-visible, :active";
const ON_TOUCH = ":focus-visible, :active";

const EVENTS = [
  "pointerover",
  "pointerout",
  "pointerdown",
  "pointerup",
  "pointercancel",
  "focusin",
  "focusout",
];

export interface Lifts {
  /** Track exactly these elements (state kept for those already tracked). */
  set(els: Set<HTMLElement>): void;
  /** An element's current offset from its resting depth. */
  offset(el: HTMLElement): number;
  /** How much of its light an element with data-light-hover or -start gives now, 0..1. */
  glow(el: HTMLElement): number;
  /** The colour of its light now: `rgb`, but for a bulb that is warming up. */
  color(el: HTMLElement, rgb: Rgb): Rgb;
  /** Advance every moving lift by one frame; whether any moved. `seen`: whether the lighting shows yet. */
  step(seen: boolean): boolean;
  /** Whether some lift is still easing. */
  readonly moving: boolean;
  destroy(): void;
}

/** The lifts of one scene; `onDirty` asks for a frame when one starts moving. */
export function createLifts(onDirty: () => void): Lifts {
  const lifts = new Map<HTMLElement, Lift>();
  let moving = false;
  let lastStep = 0;
  const reducedMotion = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  // How lights come on (start-up.ts), loaded with the first element that says.
  let starter: typeof import("./start-up.ts") | undefined;
  let starterLoading = false;
  const wake = () => {
    if (moving) return;
    moving = true;
    lastStep = performance.now();
    onDirty();
  };
  const readStarts = () => {
    for (const [el, l] of lifts) {
      const { lightStart, lightSwitch } = el.dataset;
      const start = reducedMotion() ? undefined : lightStart;
      const raw = lightSwitch === undefined ? start : `${start} ${lightSwitch}`;
      if (l.start?.raw === raw) continue;
      l.start?.stop();
      delete l.start;
      if (raw === undefined) continue;
      if (starter) {
        l.start = starter.lightOf(el, lightSwitch, start, wake);
        wake();
      } else if (!starterLoading) {
        starterLoading = true;
        import("./start-up.ts").then(
          (m) => {
            starter = m;
            readStarts();
          },
          (error: unknown) => console.warn("penumbra: start-ups failed to load", error),
        );
      }
    }
  };
  const canHover = () => window.matchMedia?.("(hover: hover)").matches ?? true;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    let changed = false;
    let pressed = false;
    for (const [el, l] of lifts) {
      const target = liftTarget(
        depthNumber(el.dataset.depth) ?? 0,
        depthNumber(el.dataset.depthHover),
        depthNumber(el.dataset.depthPress),
        { hovered: el.matches(":hover, :focus-visible"), pressed: el.matches(":active") },
      );
      pressed ||= el.matches(":active");
      if (target !== l.target) {
        l.target = target;
        changed = true;
      }
      // Its light: also while pressed. A tap leaves :hover behind on a touch
      // screen, which would leave the light on, so there only :active counts.
      const lit = el.dataset.lightHover === undefined ? 0 : +el.matches(canHover() ? ON : ON_TOUCH);
      l.glow ??= { offset: 0, target: 0 };
      if (lit !== l.glow.target) {
        l.glow.target = lit;
        changed = true;
      }
    }
    // After a tap the browser presses the element for a moment (with the
    // click it makes up) and sends no event when that ends: ask again.
    clearTimeout(recheck);
    if (pressed) recheck = setTimeout(update, 80);
    if (changed) wake();
  };
  const onEvent = () => {
    if (lifts.size > 0) update();
  };
  for (const type of EVENTS)
    document.addEventListener(type, onEvent, { capture: true, passive: true });
  return {
    set(els) {
      for (const [el, l] of lifts)
        if (!els.has(el)) {
          l.start?.stop();
          lifts.delete(el);
        }
      for (const el of els) if (!lifts.has(el)) lifts.set(el, { offset: 0, target: 0 });
      readStarts();
      update();
    },
    offset: (el) => lifts.get(el)?.offset ?? 0,
    glow(el) {
      const l = lifts.get(el);
      const { lightStart, lightSwitch } = el.dataset;
      if (lightSwitch === undefined) {
        if (lightStart === undefined) return l?.glow?.offset ?? 0;
        if (reducedMotion()) return 1;
      }
      return l?.start?.level(lastStep) ?? 0;
    },
    color(el, rgb) {
      const start = lifts.get(el)?.start;
      return start ? start.color(rgb, start.level(lastStep)) : rgb;
    },
    step(seen) {
      if (!moving) return false;
      const now = performance.now();
      const dt = Math.min(now - lastStep, 100);
      lastStep = now;
      const instant = reducedMotion();
      let moved = false;
      let still = false;
      for (const l of lifts.values()) {
        if (stepLift(l, dt, instant)) moved = true;
        if (l.glow && stepLift(l.glow, dt, instant)) moved = true;
        if (l.start?.busy(now)) {
          if (seen) l.start.begin(now);
          still = moved = true;
        }
        if (l.offset !== l.target || (l.glow && l.glow.offset !== l.glow.target)) still = true;
      }
      moving = still;
      return moved;
    },
    get moving() {
      return moving;
    },
    destroy() {
      clearTimeout(recheck);
      for (const l of lifts.values()) l.start?.stop();
      for (const type of EVENTS) document.removeEventListener(type, onEvent, { capture: true });
      lifts.clear();
    },
  };
}
