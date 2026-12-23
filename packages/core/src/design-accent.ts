/**
 * A direction in a colour of one's own (a brand's, say). Only light that
 * someone chose the colour of takes it: a sign, a stage lamp's gel, a glow
 * behind the hero. A window stays daylight and a candle stays a flame; there
 * the colour is what the room's walls give back, a faint tint in the fill.
 */
import type { DesignOptions, Direction } from "./design-directions.ts";
import type { LightInput } from "./light.ts";
import { colorsIn, parseColor } from "./material.ts";

type Rgb = readonly [number, number, number];
const hex = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.round(Math.min(Math.max(v, 0), 1) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
/** Relative luminance (WCAG) of an sRGB colour. */
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const saturation = (c: Rgb) => 1 - Math.min(...c) / Math.max(...c, 1e-6);
/** `c` at full brightness, mixed a share t toward white. */
const toward = (c: Rgb, t: number) => {
  const peak = Math.max(...c);
  return c.map((v) => v / peak + (1 - v / peak) * t) as unknown as Rgb;
};

/**
 * `color` in the accent's hue, about as bright as it was: a deep blue is
 * mixed with white until it gives as much light as the orange it replaces (a
 * room lit blue instead of orange is no darker), a bright one is dimmed, and
 * neither is more saturated than `most`.
 */
export function inHue(color: string, accent: string, most = 1, brightest = 1): string {
  const from = parseColor(color) ?? [1, 1, 1];
  const to = parseColor(accent);
  // Grey, black and white have no hue to give.
  if (!to || saturation(to) < 0.08) return color;
  let t = saturation(to) > most ? 1 - most / saturation(to) : 0;
  // A gel takes some of a white lamp's light, and a painted wall gives back
  // less than a white one: a colour isn't asked to be as bright as white.
  const least = Math.min(luminance(from), 0.35);
  while (t < 1 && luminance(toward(to, t)) < least) t = Math.min(t + 0.01, 1);
  // Nor may it be brighter: amber or teal for a warm white would light the
  // surface under white text until the text could not be read.
  const out = toward(to, t);
  const over = luminance(out) / Math.min(luminance(from), brightest);
  return hex(over > 1 ? (out.map((v) => v / over ** (1 / 2.2)) as unknown as Rgb) : out);
}

/** A lamp's colour in the accent's hue: as saturated as it was, or as a gel at least. */
const chosenHue = (color: string, accent: string) =>
  inHue(color, accent, Math.max(saturation(parseColor(color) ?? [1, 1, 1]), GEL), 0.5);
const GEL = 0.55;

/** How saturated a wall's colour is allowed to make the fill. */
const WALLS = 0.22;

/** A composed direction with its chosen colours in the accent's hue. */
export function withAccent(
  direction: Direction,
  options: DesignOptions,
  accent: string,
): { direction: Direction; options: DesignOptions } {
  const chosen = direction.chosen ?? [];
  // A value of one colour or two; anything else stays as it is.
  const recolour = (value: string) => {
    const words = colorsIn(value);
    if (!direction.chosen || !words.length || !words.every((w) => parseColor(w))) return value;
    return [...new Set(words.map((w) => chosenHue(w, accent)))].join(" ");
  };
  const lights = options.lights?.map((l, i): LightInput => {
    if (chosen.includes(i)) {
      const color = chosenHue(l.color ?? "#ffffff", accent);
      // One that goes through colours goes from there to what it went to.
      const [, ...rest] = l.colors?.split(", ") ?? [];
      return { ...l, color, ...(rest.length && { colors: [color, ...rest].join(", ") }) };
    }
    // Next to a coloured lamp the fill stays what it is: the other colour.
    if (l.type !== "ambient" || direction.chosen) return l;
    return { ...l, color: inHue(l.color ?? "#ffffff", accent, WALLS) };
  });
  const elements = Object.fromEntries(
    Object.entries(direction.elements).map(([role, attributes]) => [
      role,
      Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, recolour(v)])),
    ]),
  );
  return {
    direction: { ...direction, elements },
    options: { ...options, ...(lights && { lights }) },
  };
}
