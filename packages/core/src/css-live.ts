/**
 * Live colours without WebGPU (a light's `colors`, `data-light-colors`):
 * loaded by the CSS fallback with the first light that has them.
 *
 * Each colour is in a registered custom property, and what is drawn in it has
 * an animation of that. Left to run, the browser would work out the page's
 * styles at every frame for a colour that hardly changes (0.9 ms each, with
 * six lights); so they stand still, and one timer moves all of them on
 * together, STEPS times a second. They count from the page's own time, as the
 * WebGPU renderer does: what is in one colour stays in one colour, whenever it
 * was drawn. An animation and not an inline style, which others would see
 * change.
 */
import { type Hues, hueShown, huesOf, lagOf, saidIn } from "./animate-light.ts";

export { saidIn };

/** How often a colour changes, a second: slow light needs no more, and each change repaints. */
const STEPS = 12;
/** Frames between two colours: straight lines between those pass for the way through OKLab. */
const BETWEEN = 4;

interface Moving {
  frames: Keyframe[];
  timing: KeyframeAnimationOptions;
}
const known = new Map<string, Moving>();
const names = new Map<string, string>();

/** A light's colour that moves: the property it is in, and how colourful it is on average, 0..1. */
export interface Live {
  name: string;
  saturation: number;
  /** The colour at an alpha of `a`. */
  shade(a: number): string;
}

const css = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`;

/**
 * The property that holds a light's colour. `behind`: how much of the way
 * to the light's far end (0 its near one, 1 its far one). `full`: over its
 * brightest channel, for what says in its alpha how bright it is.
 */
export function liveColour(raw: string, behind = 0, full = false): Live | null {
  const hues = huesOf(raw);
  if (!hues || typeof CSS === "undefined" || !("registerProperty" in CSS)) return null;
  const key = `${raw}|${behind}|${full}`;
  let name = names.get(key);
  if (!name) {
    name = `--penumbra-live-${names.size}`;
    names.set(key, name);
    const register = { name, syntax: "<color>", inherits: true, initialValue: "transparent" };
    // (Another copy of the engine on the page may have it already.)
    try {
      CSS.registerProperty(register);
    } catch {}
    known.set(name, movingOf(hues, name, behind, full));
  }
  let saturation = 0;
  const n = hues.stops.length;
  for (let i = 0; i < n; i++) {
    const c = hueShown(hues, i / n);
    saturation += (1 - Math.min(...c) / Math.max(...c, 1e-3)) / n;
  }
  return { name, saturation, shade: (a) => liveShade(name as string, a) };
}

/** That colour at an alpha of `a`. */
const liveShade = (name: string, a: number): string =>
  `color-mix(in srgb, var(${name}) ${Math.round(a * 1000) / 10}%, transparent)`;

/** The animation of one round. */
export function movingOf(hues: Hues, name: string, behind: number, full: boolean): Moving {
  const n = hues.stops.length * BETWEEN;
  const frames = Array.from({ length: n + 1 }, (_, i): Keyframe => {
    const c = hueShown(hues, i / n - behind * lagOf(hues));
    const peak = full ? Math.max(...c, 1e-3) : 1;
    return { [name]: css(c.map((v) => v / peak)) };
  });
  return { frames, timing: { duration: hues.period, iterations: Number.POSITIVE_INFINITY } };
}

const playing = new WeakMap<Element, Map<string, Animation>>();

/** What moves, and whether it is on screen. */
const moved = new Map<Element, boolean>();
let timer: ReturnType<typeof setInterval> | undefined;
const move = () => {
  if (document.hidden) return;
  const now = performance.now();
  for (const [el, seen] of moved) {
    if (!el.isConnected) stop(el);
    else if (seen) for (const a of playing.get(el)?.values() ?? []) a.currentTime = now;
  }
};
let screen: IntersectionObserver | undefined;
const start = (el: Element) => {
  moved.set(el, true);
  screen ??= new IntersectionObserver((all) => {
    for (const { target, isIntersecting } of all)
      if (moved.has(target)) moved.set(target, isIntersecting);
  });
  screen.observe(el);
  timer ??= setInterval(move, 1000 / STEPS);
};
const stop = (el: Element) => {
  screen?.unobserve(el);
  moved.delete(el);
  if (moved.size) return;
  clearInterval(timer);
  timer = undefined;
};

/**
 * Has exactly the colours that `text` (its styles) uses on `el`, moving or
 * not. `use`: whose styles those are, if an element has them from two sides
 * (its halo, and a lamp's shine on it).
 */
export function playLive(el: HTMLElement | SVGElement, text: string, moves = true, use = ""): void {
  let on = playing.get(el);
  const wanted = new Set((text.match(/--penumbra-live-\d+/g) ?? []).map((name) => use + name));
  if (!on) {
    if (!wanted.size) return;
    on = new Map();
    playing.set(el, on);
  }
  for (const [key, animation] of on)
    if (!wanted.has(key) && key.slice(0, key.indexOf("--")) === use) {
      animation.cancel();
      on.delete(key);
    }
  for (const key of wanted) {
    const moving = known.get(key.slice(use.length));
    if (on.has(key) || !moving) continue;
    const animation = el.animate(moving.frames, moving.timing);
    animation.pause(); // at its first colour
    if (moves) animation.currentTime = performance.now();
    on.set(key, animation);
  }
  if (moves && on.size) start(el);
  else if (!on.size) stop(el);
}
