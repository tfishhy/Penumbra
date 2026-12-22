import { chaseOf, hasDust, type Light } from "./light.ts";

// Light animation (flicker, pulse, moving patterns, drifting dust): loaded by
// the scene the first time a light is animated (roadmap 18.4), so pages
// whose lights hold still don't carry it.

/**
 * A flickering or pulsing light as it is at `t` seconds: its strength and
 * intensity scaled by a brightness in [1 − amount, 1], and a flickering
 * lamp moved by up to FLICKER_JITTER px. The flicker is a sum of sines at
 * unrelated frequencies (1.7 to 13.1 Hz), so it never visibly repeats and
 * needs no random state: a candle's flame wavers in the air currents, the
 * slower swings largest. The pulse is a raised cosine, full brightness at
 * t = 0.
 */
export function animateLight(light: Light, t: number): Light {
  const flicker = Math.min(Math.max(light.flicker ?? 0, 0), 1);
  const pulse = Math.min(Math.max(light.pulse ?? 0, 0), 1);
  const motion = Math.min(Math.max(light.pattern?.motion ?? 0, 0), 1);
  if (motion > 0 && light.pattern) {
    // The pattern moves (leaves sway, water ripples) at its motion's pace.
    light = { ...light, pattern: { ...light.pattern, phase: t * motion } };
  }
  const chase = chaseOf(light);
  if (chase > 0 && light.type === "tube") light = { ...light, chasePhase: (t / chase) % 1 };
  if (hasDust(light) && light.dustPhase === undefined) {
    light = { ...light, dustPhase: t }; // the motes drift
  }
  if (flicker <= 0 && pulse <= 0) return light;
  // n in [0, 1]: 0 at full brightness, 1 at the deepest dip.
  const n =
    0.5 +
    (0.4 * Math.sin(t * 2 * Math.PI * 1.7) +
      0.3 * Math.sin(t * 2 * Math.PI * 4.3 + 1.3) +
      0.2 * Math.sin(t * 2 * Math.PI * 7.9 + 2.9) +
      0.1 * Math.sin(t * 2 * Math.PI * 13.1 + 0.7)) /
      2;
  const period = Math.max(light.pulsePeriod ?? 2, 0.05);
  const wave = (1 - Math.cos((t / period) * 2 * Math.PI)) / 2;
  const k = (1 - flicker * n) * (1 - pulse * wave);
  const out = { ...light, strength: light.strength * k, intensity: light.intensity * k };
  if (flicker > 0 && (out.type === "point" || out.type === "spot")) {
    // The flame sways: offset along two unrelated wobbles.
    out.x += FLICKER_JITTER * flicker * Math.sin(t * 2 * Math.PI * 2.3 + 0.4);
    out.y += FLICKER_JITTER * flicker * Math.sin(t * 2 * Math.PI * 3.1 + 2.2);
  }
  return out;
}

/** How far a fully flickering lamp trembles, CSS px. */
export const FLICKER_JITTER = 3;
