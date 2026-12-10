import type { DirectionalLight } from "./light.ts";

/**
 * The sun for a time of day: its direction, height, colour and shadow
 * strength, for `scene.setLight(sunAt("18:30"))` or a `lights` entry.
 *
 * A simple model of a day, not an astronomical one: the sun rises at 6:00
 * on the left of the screen, is highest (SUN_NOON_ELEVATION) at 12:00 at
 * the top, and sets at 18:00 on the right, so shadows sweep from pointing
 * right in the morning, through down at noon, to left in the evening. Its
 * colour follows its height, warm near the horizon and white high up: the
 * low sun's light crosses more air, which scatters the blue out of it.
 * Dawn is a little pinker than dusk, which is more orange. At night a
 * faint, cool moon stands in.
 *
 * `time`: hours since midnight (17.5 = 17:30), "HH:MM", or a Date (its
 * local time).
 */
export function sunAt(time: number | string | Date): Partial<DirectionalLight> {
  const hours = toHours(time);
  if (hours < SUNRISE || hours > SUNSET) {
    // Night: a moon high in the sky, cool and faint, with soft shadows.
    return {
      angle: 160,
      elevation: 50,
      color: "#a9bcff",
      strength: 0.18,
      intensity: 0.3,
      softness: 0.9,
    };
  }
  // 0 at sunrise, 1 at sunset.
  const t = (hours - SUNRISE) / (SUNSET - SUNRISE);
  const elevation = Math.max(SUN_NOON_ELEVATION * Math.sin(Math.PI * t), SUN_MIN_ELEVATION);
  const height = Math.sin((elevation * Math.PI) / 180); // 0 at the horizon, 1 overhead
  return {
    // Shadows fall right (90°) at sunrise, down (180°) at noon, left at sunset.
    angle: 180 + (t - 0.5) * 2 * SUN_SWEEP,
    elevation,
    color: sunColor(elevation, t < 0.5),
    // A high sun gives darker, crisper shadows; a low one longer, softer ones.
    strength: 0.25 + 0.2 * height,
    intensity: 0.5 + 0.4 * height,
    softness: 0.75 - 0.35 * height,
  };
}

/** Sunrise and sunset, hours. */
export const SUNRISE = 6;
export const SUNSET = 18;
/** The sun's height at noon, degrees. */
export const SUN_NOON_ELEVATION = 65;
/** Its lowest height while up, degrees (a 0° sun would cast endless shadows). */
export const SUN_MIN_ELEVATION = 6;
/** How far the shadows swing either side of straight down, degrees. */
export const SUN_SWEEP = 80;

/**
 * Sunlight colour for a sun `elevation` degrees up: deep orange at the
 * horizon, through gold, to near-white from about 35° and white overhead. Mixed in sRGB
 * between hand-picked stops (close to a 2000 K → 5500 K blackbody ramp).
 */
function sunColor(elevation: number, morning: boolean): string {
  const stops: [number, [number, number, number]][] = [
    [6, morning ? [255, 150, 110] : [255, 128, 60]],
    [15, morning ? [255, 196, 160] : [255, 176, 100]],
    [25, [255, 222, 180]],
    [35, [255, 244, 230]],
    [60, [255, 252, 248]],
    [90, [255, 255, 255]],
  ];
  let i = 0;
  while (i < stops.length - 2 && elevation > (stops[i + 1]?.[0] ?? 90)) i++;
  const [e0, c0] = stops[i] as [number, [number, number, number]];
  const [e1, c1] = stops[i + 1] as [number, [number, number, number]];
  const f = Math.min(Math.max((elevation - e0) / (e1 - e0), 0), 1);
  const hex = (k: number) =>
    Math.round((c0[k] ?? 0) + ((c1[k] ?? 0) - (c0[k] ?? 0)) * f)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}

function toHours(time: number | string | Date): number {
  if (time instanceof Date) return time.getHours() + time.getMinutes() / 60;
  if (typeof time === "string") {
    const [h = "0", m = "0"] = time.split(":");
    return (((Number(h) % 24) + 24) % 24) + Number(m) / 60;
  }
  return ((time % 24) + 24) % 24;
}
