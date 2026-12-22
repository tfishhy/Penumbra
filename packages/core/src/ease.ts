// Easing between lights (roadmap 12.4): `setLights(lights, { duration })`
// and `setNight(n, { duration })` go from what is shown to the new setting
// over `duration` ms instead of cutting. Loaded the first time an app asks
// for one; the scene's frame loop calls blendLights each frame.
import type { Light } from "./light.ts";
import { parseColor } from "./material.ts";

/** Ease in and out (smoothstep): no jolt at either end. */
export const smooth = (t: number): number => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

const hex = (c: readonly number[]) =>
  `#${c
    .map((v) =>
      Math.round(Math.min(Math.max(v, 0), 1) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** Mix two CSS colours as light (0..1 RGB, linear in the stored values). */
function mixColor(a: unknown, b: unknown, t: number): unknown {
  if (a === b) return b;
  const ca = parseColor(typeof a === "string" ? a : "#ffffff");
  const cb = parseColor(typeof b === "string" ? b : "#ffffff");
  if (!ca || !cb) return t < 0.5 ? a : b;
  return hex(ca.map((v, i) => v + ((cb[i] ?? v) - v) * t));
}

/**
 * Every number and colour in `b`, a share t of the way from its value in
 * `a`; also inside a target, a pattern or an outline's points. Angles go
 * the short way round (350° to 10° is 20°, not 340°).
 */
function mix(a: unknown, b: unknown, t: number, key = ""): unknown {
  if (typeof a === "number" && typeof b === "number") {
    const by = key === "angle" ? ((((b - a + 180) % 360) + 360) % 360) - 180 : b - a;
    return t < 1 ? a + by * t : b;
  }
  if (key === "color" || key === "shadowColor" || (key === "colorEnd" && a))
    return mixColor(a, b, t);
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return b;
  // Lists of points turn into each other only with as many points.
  if (Array.isArray(b))
    return Array.isArray(a) && a.length === b.length ? b.map((v, i) => mix(a[i], v, t)) : b;
  const from = a as Record<string, unknown>;
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, mix(from[k], v, t, k)]));
}

/**
 * What a light must share with another to turn into it: its type, and a
 * beam's shape (the cone, straight, fan and ray are one shape).
 */
const kind = (l: Light): string => {
  if (l.type !== "beam") return l.type;
  if (l.outline) return typeof l.outline === "string" ? l.outline : `outline ${l.outline.length}`;
  return /half|ring|rect/.exec(l.shape ?? "")?.[0] ?? "beam";
};

/** A light dimmed to a share f: its shadow, its highlights and its haze. */
const dimmed = (l: Light, f: number): Light => ({
  ...l,
  strength: l.strength * f,
  intensity: l.intensity * f,
  ...(l.haze && { haze: l.haze * f }),
});

/**
 * The lights a share t of the way from `from` to `to`. Lights are paired
 * by position: a pair of one kind moves (every number and colour in
 * between: a lamp slides, a sun turns, a colour shifts); otherwise the old
 * one fades out as the new one fades in.
 */
export function blendLights(from: readonly Light[], to: readonly Light[], t: number): Light[] {
  const out: Light[] = [];
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    const a = from[i];
    const b = to[i];
    if (a && b && kind(a) === kind(b)) out.push(mix(a, b, t) as Light);
    else {
      if (a) out.push(dimmed(a, 1 - t));
      if (b) out.push(dimmed(b, t));
    }
  }
  return out;
}
