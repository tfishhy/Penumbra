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

/** Two lights of one type, a share t of the way from a to b. */
function mixLight(a: Light, b: Light, t: number): Light {
  const out: Record<string, unknown> = { ...b };
  const from = a as unknown as Record<string, unknown>;
  for (const [k, y] of Object.entries(b)) {
    const x = from[k];
    if (typeof x === "number" && typeof y === "number") out[k] = x + (y - x) * t;
    else if (k === "color" || k === "shadowColor") out[k] = mixColor(x, y, t);
  }
  return out as unknown as Light;
}

/** A light dimmed to a share f: its shadow and its highlights. */
const dimmed = (l: Light, f: number): Light => ({
  ...l,
  strength: l.strength * f,
  intensity: l.intensity * f,
});

/**
 * The lights a share t of the way from `from` to `to`. Lights are paired
 * by position: a pair of one type moves (every number and colour in
 * between: a lamp slides, a sun turns, a colour shifts); otherwise the old
 * one fades out as the new one fades in.
 */
export function blendLights(from: readonly Light[], to: readonly Light[], t: number): Light[] {
  const out: Light[] = [];
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    const a = from[i];
    const b = to[i];
    if (a && b && a.type === b.type) out.push(mixLight(a, b, t));
    else {
      if (a) out.push(dimmed(a, 1 - t));
      if (b) out.push(dimmed(b, t));
    }
  }
  return out;
}
