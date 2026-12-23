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

import type { Hues } from "./animate-light.ts";
import { inStyle } from "./material.ts";
import type { ElementStart } from "./start-up.ts";

/** A hover/press lift's state: the offset from its resting depth, eased toward target. */
export interface Lift {
  offset: number;
  target: number;
  /** Its data-depth when last asked: a new one is eased to (see rested). */
  rest?: number;
  /** How lit it is (data-light-hover), 0..1, eased the same way. */
  glow?: Lift;
  /** How its light comes on (data-light-start). */
  start?: ElementStart;
  /** Its light runs round it (data-light-chase): once in so many ms. */
  lap?: number;
  /** It goes through colours (data-light-colors). */
  hues?: Hues | null;
  /** On screen: only then does it run. */
  seen?: boolean;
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

/**
 * Its own depth has changed: a key that stays down, a tab that is chosen. The
 * scan has it at the new height at once, so it is given the old one back as an
 * offset, and goes to the new from there. Whether it did.
 */
export function rested(l: Lift, rest: number): boolean {
  const was = l.rest ?? rest;
  l.rest = rest;
  l.offset += was - rest;
  return was !== rest;
}

/** One step of the lift ease: exponential toward the target, snapping when close. */
export function stepLift(l: Lift, dt: number, instant: boolean): boolean {
  if (l.offset === l.target) return false;
  const next = instant ? l.target : l.target + (l.offset - l.target) * Math.exp(-dt / LIFT_TAU);
  l.offset = Math.abs(next - l.target) < 0.05 ? l.target : next;
  return true;
}

const depthNumber = (el: HTMLElement, name: "depth" | "depthHover" | "depthPress") => {
  const raw = el.dataset[name] ?? "";
  // (Its style is asked for only if the height is in it.)
  const v = Number.parseFloat(raw.includes("var(") ? inStyle(raw, getComputedStyle(el)) : raw);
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
  /** Where its light is on its way round it, 0..1; undefined: it doesn't run. */
  run(el: HTMLElement): number | undefined;
  /** The colours of its left and right edge now (data-light-colors); undefined: its own. */
  hues(el: HTMLElement): [Rgb, Rgb] | undefined;
  /** The colour of its light now: `rgb`, but for a bulb that is warming up. */
  color(el: HTMLElement, rgb: Rgb): Rgb;
  /** Advance every moving lift by one frame; whether any moved. `seen`: whether the lighting shows yet. */
  step(seen: boolean): boolean;
  /** Whether some lift is still easing. */
  readonly moving: boolean;
  destroy(): void;
}

/** A light that only runs is drawn at most this often, ms (see MOTION_MS in scene.ts). */
const RUN_MS = 30;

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
  // Lights that run round their element, or go through colours.
  let drawnAt = 0;
  const onScreen =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((all) => {
          for (const { target, isIntersecting } of all) {
            const l = lifts.get(target as HTMLElement);
            if (l) l.seen = isIntersecting;
          }
          if (runs()) wake();
        });
  const runs = () =>
    [...lifts.values()].some((l) => (l.lap || (l.hues && !reducedMotion())) && l.seen);
  // Colours are mixed by the code that does it for lights.
  let mixer: typeof import("./animate-light.ts") | undefined;
  let mixerLoading = false;
  const readLaps = () => {
    for (const [el, l] of lifts) {
      const was = !!(l.lap || l.hues);
      const raw = el.dataset.lightColors;
      if (!raw) delete l.hues;
      else if (mixer) {
        if (l.hues?.raw !== raw) {
          l.hues = mixer.huesOf(raw);
          wake();
        }
      } else if (!mixerLoading) {
        mixerLoading = true;
        import("./animate-light.ts").then(
          (m) => {
            mixer = m;
            readLaps();
          },
          (error: unknown) => console.warn("penumbra: live colours failed to load", error),
        );
      }
      const lap = reducedMotion() ? 0 : Math.max(Number(el.dataset.lightChase) || 0, 0) * 1000;
      l.lap = lap;
      const now = !!(lap || l.hues);
      if (now && !was) onScreen?.observe(el);
      if (!now && was) onScreen?.unobserve(el);
    }
  };
  const canHover = () => window.matchMedia?.("(hover: hover)").matches ?? true;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    let changed = false;
    let pressed = false;
    for (const [el, l] of lifts) {
      const rest = depthNumber(el, "depth") ?? 0;
      if (rested(l, rest)) changed = true;
      const target = liftTarget(
        rest,
        depthNumber(el, "depthHover"),
        depthNumber(el, "depthPress"),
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
          onScreen?.unobserve(el);
          lifts.delete(el);
        }
      for (const el of els) if (!lifts.has(el)) lifts.set(el, { offset: 0, target: 0 });
      readStarts();
      readLaps();
      update();
    },
    offset: (el) => lifts.get(el)?.offset ?? 0,
    glow(el) {
      const l = lifts.get(el);
      const { lightStart, lightSwitch } = el.dataset;
      if (lightSwitch === undefined) {
        // (Without a light of its own it has one only while hovered.)
        if (lightStart === undefined)
          return (el.dataset.light ?? el.dataset.backlight) === undefined
            ? (l?.glow?.offset ?? 0)
            : 1;
        if (reducedMotion()) return 1;
      }
      return l?.start?.level(lastStep) ?? 0;
    },
    run(el) {
      const lap = lifts.get(el)?.lap;
      return lap ? (lastStep / lap) % 1 : undefined;
    },
    hues(el) {
      const hues = lifts.get(el)?.hues;
      if (!hues) return;
      // (Held still, one that says its own colour has that.)
      if (!reducedMotion()) return mixer?.huesAt(hues, lastStep);
      return el.dataset.light || el.dataset.backlight ? undefined : mixer?.huesAt(hues, 0);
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
      // One that runs goes on, but alone it isn't drawn at every frame.
      if (runs()) {
        still = true;
        moved ||= now - drawnAt >= RUN_MS;
      }
      if (moved) drawnAt = now;
      moving = still;
      return moved;
    },
    get moving() {
      return moving;
    },
    destroy() {
      clearTimeout(recheck);
      for (const l of lifts.values()) l.start?.stop();
      onScreen?.disconnect();
      for (const type of EVENTS) document.removeEventListener(type, onEvent, { capture: true });
      lifts.clear();
    },
  };
}
