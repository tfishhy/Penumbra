import { chaseOf, hasDust, type Light } from "./light.ts";
import { parseColor } from "./material.ts";

// Light animation (flicker, pulse, moving patterns, drifting dust): loaded by
// the scene the first time a light is animated (roadmap 18.4), so pages
// whose lights hold still don't carry it.

const RAINBOW = "#ff4d5e, #ffa02e, #ffe14d, #3ddc84, #2fb8ff, #7a5cff, #ff4fd8";
/** A quicker round would flash, which can hurt people. */
const PERIOD_LEAST = 1;

type Triple = [number, number, number];
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB to OKLab, where halfway between two colours looks halfway. */
function toLab(rgb: readonly number[]): Triple {
  const [r = 0, g = 0, b = 0] = rgb.map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to sRGB, 0..1, cut to what a screen has. */
function fromLab([L, a, b]: Triple): Triple {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => encoded(Math.min(Math.max(v, 0), 1))) as Triple;
}

const hexOf = (rgb: Triple) =>
  `#${rgb.map((v) => `0${Math.round(255 * v).toString(16)}`.slice(-2)).join("")}`;

/** The colours of a light (Light.colors), read once. */
const read = new Map<string, Triple[]>();
function stopsOf(colors: string): Triple[] {
  let stops = read.get(colors);
  if (!stops) {
    // (Not at the commas inside of an rgb().)
    stops = (colors.trim() === "rainbow" ? RAINBOW : colors).split(/,(?![^(]*\))/).flatMap((c) => {
      const rgb = parseColor(c.trim());
      return rgb ? [toLab(rgb)] : [];
    });
    read.set(colors, stops);
  }
  return stops;
}

/** The colour `turn` rounds (0..1 is one) into `stops`, the last going over into the first. */
function colourAt(stops: readonly Triple[], turn: number): Triple {
  const at = (turn - Math.floor(turn)) * stops.length;
  const i = Math.floor(at) % stops.length;
  const [a, b] = [stops[i] as Triple, stops[(i + 1) % stops.length] as Triple];
  return fromLab(a.map((v, k) => v + ((b[k] as number) - v) * (at - Math.floor(at))) as Triple);
}

/** How far the far end of what has two is behind its near one, in rounds. */
const lag = (stops: readonly Triple[]) => Math.max(1 / stops.length, 0.3);

/** The colours of an element that is a light (data-light-colors), and how long a round takes. */
export interface Hues {
  raw: string;
  stops: readonly Triple[];
  /** In ms. */
  period: number;
}

/** "rainbow 8", "#ff4fd8, #2fb8ff": colours, then the seconds of a round. Null: none. */
export function huesOf(raw: string): Hues | null {
  const [, colors = "", seconds] = /^(.*?)(?:\s+(\d*\.?\d+)s?)?\s*$/s.exec(raw) ?? [];
  const stops = stopsOf(colors);
  return stops.length
    ? { raw, stops, period: Math.max(Number(seconds ?? 12), PERIOD_LEAST) * 1000 }
    : null;
}

/** Its left and its right edge's colour at `ms`. */
export const huesAt = ({ stops, period }: Hues, ms: number): [Triple, Triple] => [
  colourAt(stops, ms / period),
  colourAt(stops, ms / period - lag(stops)),
];

/**
 * A light going through its `colors`, as it is at `t` seconds. The far end of
 * a tube, a panel or a beam is behind its near one, by one colour of two or three and
 * three tenths of a longer round, so that the colours flow along it.
 */
function coloured(light: Light, t: number): Light {
  const stops = stopsOf(light.colors ?? "");
  if (!stops.length) return light;
  const turn = t / Math.max(light.colorsPeriod ?? 12, PERIOD_LEAST);
  const color = hexOf(colourAt(stops, turn));
  if (light.type !== "tube" && light.type !== "area" && light.type !== "beam")
    return { ...light, color };
  return { ...light, color, colorEnd: hexOf(colourAt(stops, turn - lag(stops))) };
}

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
  if (light.colors) light = coloured(light, t);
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
