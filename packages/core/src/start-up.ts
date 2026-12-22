// How a light comes on (`startUp`): loaded by the scene with the first light
// that has one. It dims and colours lights over their first second, then
// leaves them alone.
import { endOf, type Light, type TubeLight } from "./light.ts";
import { parseColor } from "./material.ts";
import { whenSeen } from "./seen.ts";
import { levelBy, onControls } from "./switch.ts";

export type StartUp = "fade" | "bulb" | "neon";

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * A neon sign's gas needs a few tries to stay lit: [ms, brightness], straight
 * lines between. Two strikes, then it holds, dim at first, since the gas
 * brightens as it warms. That makes two flashes in its first half second:
 * more than three in a second can cause seizures (WCAG 2.3.1), so no more
 * may be added.
 */
const NEON: readonly (readonly [number, number])[] = [
  [0, 0],
  [30, 0.6],
  [90, 0.5],
  [120, 0.04],
  [260, 0.04],
  [290, 0.85],
  [360, 0.7],
  [400, 0.12],
  [520, 0.12],
  [560, 0.7],
  [1000, 1],
];
/** How long each takes, ms. */
export const START_MS: Record<StartUp, number> = { fade: 800, bulb: 900, neon: 1000 };

/**
 * How bright a light is (0..1) `ms` after it was switched on.
 *
 * bulb: the filament heats toward its working temperature T as 1 − e^(−t/τ),
 * and what it gives off that can be seen goes up with about the third power
 * of that here (the eye's own curve taken off the T^7 or so it really is):
 * nothing for a moment, then quickly up, then slowly to full.
 */
export function startLevel(kind: StartUp, ms: number): number {
  if (ms <= 0) return 0;
  if (ms >= START_MS[kind]) return 1;
  if (kind === "fade") return smooth(ms / START_MS.fade);
  if (kind === "bulb") {
    const heat = (t: number) => (1 - Math.exp(-t / 170)) ** 3;
    return heat(ms) / heat(START_MS.bulb);
  }
  const i = NEON.findIndex(([t]) => t > ms);
  const [t0, k0] = NEON[i - 1] as readonly [number, number];
  const [t1, k1] = NEON[i] as readonly [number, number];
  return k0 + ((k1 - k0) * (ms - t0)) / (t1 - t0);
}

/** A filament that has only begun to glow. */
const EMBER = [1, 0.36, 0.08] as const;
/** What the haze keeps while the light is out: at 0 its shader would be swapped out and back. */
const HAZE_LEFT = 0.01;

/** `light` at a brightness of k: `startLevel`, for its start-up. */
export function startingLight(light: Light, k: number): Light {
  const out = { ...light, strength: light.strength * k, intensity: light.intensity * k };
  if (light.haze) out.haze = light.haze * Math.max(k, HAZE_LEFT);
  if (light.startUp === "bulb") {
    const warm = (color: string) => {
      const c = parseColor(color) ?? [1, 1, 1];
      return `rgb(${c.map((v, i) => Math.round(255 * (v + ((EMBER[i] ?? v) - v) * (1 - k)))).join(" ")})`;
    };
    out.color = warm(light.color);
    const end = endOf(light);
    if (end) (out as TubeLight).colorEnd = warm(end);
  }
  return out;
}

/** How much of its own brightness an element that is a light has while that is out. */
const FACE = 0.35;
/** The element's face over its light's start-up, as keyframes. */
const faceFrames = (kind: StartUp, dims: boolean): Keyframe[] =>
  Array.from({ length: 41 }, (_, i) => ({
    ...(dims && {
      filter: `brightness(${(FACE + (1 - FACE) * startLevel(kind, (i / 40) * START_MS[kind])).toFixed(3)})`,
    }),
    // The halo's, where CSS draws it (css-glow.ts).
    "--penumbra-lit": startLevel(kind, (i / 40) * START_MS[kind]),
  }));

/** The start-up of an element that is a light (data-light-start). */
export interface ElementStart {
  /** What it was made from; another value starts over. */
  readonly raw: string;
  /** Its light now, 0..1. */
  level(now: number): number;
  /** The light's colour at that level. */
  color(rgb: [number, number, number], k: number): [number, number, number];
  /** Begins, unless it has or still waits to be seen. */
  begin(now: number): void;
  /** Whether it is under way. */
  busy(now: number): boolean;
  stop(): void;
}

/**
 * `raw` is a start-up, a delay in ms and `view`, in any order: "neon 500
 * view". The element's own face follows, or a lit sign would hang there with
 * its light still out. That is an animation, which changes no attribute and
 * no layout. `onSeen` is called when it comes on screen. Without `dims` its
 * face is left to the stylesheet (a shape in the fallback, whose own filter
 * is its shadow and its halo).
 */
export function elementStart(
  el: HTMLElement | SVGElement,
  raw: string,
  onSeen: () => void,
  dims = true,
): ElementStart {
  const words = raw.trim().split(/\s+/);
  const kind = (["bulb", "neon"] as const).find((k) => words.includes(k)) ?? "fade";
  const delay = Math.max(Number(words.find((w) => /^\d+$/.test(w)) ?? 0), 0);
  let born: number | null = null;
  let finished = false;
  let seen = !words.includes("view");
  const unwatch = seen
    ? null
    : whenSeen(el, () => {
        seen = true;
        onSeen();
      });
  seen ||= !unwatch;
  const face = el.animate?.(faceFrames(kind, dims), {
    duration: START_MS[kind],
    delay,
    fill: "backwards",
  });
  face?.pause();
  const level = (now: number) => (born === null ? 0 : startLevel(kind, now - born - delay));
  return {
    raw,
    level,
    color: (rgb, k) =>
      kind === "bulb"
        ? (rgb.map((v, i) => v + ((EMBER[i] ?? v) - v) * (1 - k)) as typeof rgb)
        : rgb,
    begin(now) {
      if (born !== null || !seen) return;
      born = now;
      face?.play();
    },
    busy(now) {
      if (!seen || finished) return false;
      finished = level(now) >= 1; // once more: its last step is to be drawn
      return true;
    },
    stop() {
      unwatch?.();
      face?.cancel();
    },
  };
}

/** An element's light, on a switch (`by`), with a start-up (`raw`), or both. */
export const lightOf = (
  el: HTMLElement | SVGElement,
  by: string | undefined,
  raw: string | undefined,
  wake: () => void,
  dims = true,
): ElementStart =>
  by === undefined
    ? elementStart(el, raw ?? "", wake, dims)
    : switchedLight(el, by, raw, wake, dims);

/** How long a light without a start-up takes to its new level, ms. */
const SWITCH_MS = 120;

/**
 * An element that is a light, on a switch (data-light-switch). Its start-up
 * (`raw`, if it has one) plays each time it is switched on, and its face is
 * as lit as its light.
 */
function switchedLight(
  el: HTMLElement | SVGElement,
  by: string,
  raw: string | undefined,
  wake: () => void,
  dims: boolean,
): ElementStart {
  let from = 0;
  let to = 0;
  let turned = Number.NEGATIVE_INFINITY;
  let start: ElementStart | null = null;
  let face: Animation | undefined;
  const power = (now: number) =>
    from + (to - from) * Math.min(Math.max((now - turned) / SWITCH_MS, 0), 1);
  const look = (k: number) => ({
    ...(dims && { filter: `brightness(${FACE + (1 - FACE) * k})` }),
    "--penumbra-lit": k,
  });
  const set = (next: number, now: number, at: number) => {
    // A start-up brings it up from nothing by itself.
    const strikes = to === 0 && next > 0 && raw !== undefined;
    from = strikes ? next : at;
    to = next;
    turned = now;
    if (next === 0 || strikes) {
      start?.stop();
      start = null;
    }
    const was = face;
    face = el.animate?.([look(from), look(to)], { duration: SWITCH_MS, fill: "forwards" });
    was?.cancel();
    // Full on, the page's own look is back.
    if (next === 1) face?.finished.then((f) => f.cancel()).catch(() => {});
    if (strikes) start = elementStart(el, raw, wake, dims);
  };
  const first = levelBy(by, el);
  set(first, Number.NEGATIVE_INFINITY, first);
  const stop = onControls(() => {
    const next = levelBy(by, el);
    if (next === to) return;
    const now = performance.now();
    set(next, now, power(now));
    wake();
  });
  return {
    raw: `${raw} ${by}`,
    level: (now) => power(now) * (start?.level(now) ?? 1),
    color: (rgb, k) => start?.color(rgb, k) ?? rgb,
    begin: (now) => start?.begin(now),
    // (One frame past the end: its last step is to be drawn.)
    busy: (now) => now - turned < SWITCH_MS + 40 || (start?.busy(now) ?? false),
    stop() {
      stop();
      start?.stop();
      face?.cancel();
    },
  };
}

export interface StartUps {
  /** The lights as they are at `now` (ms); none starts before `from`. */
  at(lights: readonly Light[], now: number, from: number): Light[];
  /** Whether any was still coming on, the last time. */
  readonly busy: boolean;
}

/**
 * Follows which lights are on. A light comes on when it is new, was out, or
 * had no such start-up before: so sending the same lights again, moved, in
 * another colour or in another order, starts nothing over.
 */
export function createStartUps(): StartUps {
  let known: ({ kind: string; born: number } | null)[] = [];
  let busy = false;
  return {
    get busy() {
      return busy;
    },
    at(lights, now, from) {
      busy = false;
      const was = known;
      const kinds = lights.map((l) =>
        l.strength > 0 || l.intensity > 0 ? `${l.type} ${l.startUp}` : null,
      );
      // The one in its own place first, then one from any place left over.
      const own = kinds.map((kind, i) => (kind && was[i]?.kind === kind ? was[i] : undefined));
      const left = was.filter((k, i) => k && !own[i]);
      known = kinds.map((kind, i) => {
        if (!kind) return null;
        if (own[i]) return own[i];
        const at = left.findIndex((k) => k?.kind === kind);
        return left.splice(at, at < 0 ? 0 : 1)[0] ?? { kind, born: Math.max(now, from) };
      });
      return lights.map((l, i) => {
        const on = known[i];
        if (!l.startUp || !on) return l;
        const k = startLevel(l.startUp, now - on.born - (l.delay ?? 0));
        if (k >= 1) return l;
        busy = true;
        return startingLight(l, k);
      });
    },
  };
}
