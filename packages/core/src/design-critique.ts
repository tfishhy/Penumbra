/**
 * critiqueScene: read a scene's options and say what a lighting designer
 * would. It checks the choices, not the pixels: whether one light leads,
 * whether the shadows agree on where the light is, whether text survives
 * the dark, and whether effects are doing a job. Findings are ranked as in a
 * design review, P0 (people can't use it) to P3 (polish), each with the fix.
 */
import type { DesignOptions } from "./design-directions.ts";
import {
  keyLight,
  NIGHT_FILL,
  PATTERN_BLUR_MAX,
  patternBlur,
  SHADE_MAX,
  shades,
} from "./design-moves.ts";
import { chaseOf, type Light, resolveLight } from "./light.ts";
import { parseColor } from "./material.ts";

/** A round of live colours quicker than this, s, is a disco. */
export const LIVE_LEAST = 4;

export interface SceneFinding {
  rule: string;
  priority: 0 | 1 | 2 | 3;
  message: string;
  fix: string;
}

/** Hue in degrees and saturation 0..1 of a CSS colour. */
export function hueOf(color: string): { hue: number; saturation: number } {
  const [r, g, b] = parseColor(color) ?? [1, 1, 1];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0 || max === 0) return { hue: 0, saturation: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (h * 60 + 360) % 360, saturation: d / max };
}

const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** The types of light there are, and what else they get called. */
const TYPES = "directional ambient point cursor spot beam tube area overhead edge".split(" ");
const CALLED: Record<string, string> = {
  sun: "directional",
  moon: "directional",
  sky: "ambient",
  hemisphere: "ambient",
  lamp: "point",
  spotlight: "spot",
  bar: "tube",
  neon: "tube",
  panel: "area",
  softbox: "area",
};

/** What can't be read as a scene: with nothing said, it looked as if all was well. */
function unreadable(options: DesignOptions): SceneFinding[] {
  const wrong = (message: string, fix: string): SceneFinding => ({
    rule: "not-a-scene",
    priority: 0,
    message,
    fix,
  });
  if (Array.isArray(options))
    return [wrong("A list isn't a scene's options.", "Put it in them: { lights: [ … ] }.")];
  const { light } = options as { light?: unknown };
  const out: SceneFinding[] = [];
  // (`light` is an option of its own: the sun's fields, without a type.)
  if (Array.isArray(light) || (light && typeof light === "object" && "type" in light))
    out.push(
      wrong("`light` only changes the theme's sun.", "Lights go in a list: { lights: [ … ] }."),
    );
  if (options.lights !== undefined && !Array.isArray(options.lights))
    return [...out, wrong("`lights` isn't a list.", "{ lights: [ … ] }, for one light as well.")];
  for (const { type = "directional" } of options.lights ?? [])
    if (!TYPES.includes(type))
      out.push(
        wrong(
          `There is no light of type ${JSON.stringify(type)}.`,
          CALLED[type] ? `Write type: "${CALLED[type]}".` : `One of ${TYPES.join(", ")}.`,
        ),
      );
  return out;
}

export function critiqueScene(options: DesignOptions): SceneFinding[] {
  const out = unreadable(options);
  if (out.length || !options.lights) return out; // (none: the theme's own rig)
  const lights: Light[] = options.lights.map((l) => resolveLight(l));
  const night = options.night ?? 0;
  const key = keyLight(lights);
  const directed = lights.filter((l) => l.type !== "ambient");
  const fill = lights.reduce((sum, l) => sum + (l.type === "ambient" ? l.strength : 0), 0);

  if (night >= 0.5 && fill < 0.2)
    out.push({
      rule: "unreadable-dark",
      priority: 0,
      message: `Night ${night} with a sky of ${fill}: text away from the lights can't be read.`,
      fix: `Give the ambient light a strength of ${NIGHT_FILL} to 0.3.`,
    });
  // Where a spotlight, a beam or the gaps of a pattern don't let light through, the
  // page is shaded by the light's strength. Dark words on white keep a contrast of
  // 4.9:1 at 0.6 and 3.6:1 at 0.7 (at 0.9, 1.5:1).
  const [shade] = lights
    .filter((l) => shades(l) && l.strength > SHADE_MAX)
    .sort((a, b) => b.strength - a.strength);
  if (shade && options.theme !== "dark" && night < 0.5) {
    const what =
      shade.type === "spot"
        ? "spotlight"
        : shade.type === "beam"
          ? "beam"
          : "light through a pattern";
    // (With "page" the page's own background decides, and that isn't known here.)
    const either = options.theme === "page";
    out.push({
      rule: "unreadable-outside",
      priority: either ? 2 : 0,
      message: `A ${what} of strength ${shade.strength}${either ? ": if the page is light, or can be switched to it," : " on a light page:"} dark text where it doesn't fall can't be read.`,
      fix: either
        ? `If it is always dark, say theme: "dark"; else give it a strength of ${SHADE_MAX} or less.`
        : `Give it a strength of ${SHADE_MAX} or less, or make the page dark, with light text.`,
    });
  }
  if (lights.length > 8)
    out.push({
      rule: "too-many-lights",
      priority: 0,
      message: `${lights.length} lights; only the first 8 shine.`,
      fix: "Keep the lights that have a source on the page.",
    });

  const suns = directed.filter((l) => l.type === "directional" && l.strength >= 0.2);
  for (const [i, a] of suns.entries())
    for (const b of suns.slice(i + 1))
      if (a.type === "directional" && b.type === "directional" && turn(a.angle, b.angle) > 40)
        out.push({
          rule: "two-suns",
          priority: 1,
          message: `Two strong suns ${Math.round(turn(a.angle, b.angle))}° apart: every element casts two shadows and none says where the light is.`,
          fix: "Keep one, and drop the other to a fill of 0.15 or less, or use the ambient light.",
        });
  if (!key && night < 0.3 && lights.length > 0 && fill < 0.5)
    out.push({
      rule: "no-key",
      priority: 2,
      message:
        "Only a faint sky: nothing casts a shadow with a direction, so heights read as blur.",
      fix: "Add one key light, or raise the sky past 0.6 for a deliberate overcast look.",
    });
  if (key && directed.length >= 3) {
    const rivals = directed.filter((l) => l !== key && l.strength >= key.strength * 0.8);
    // A row of matching lights (a gallery's track, three pendants) is one idea.
    const row = directed.every((l) => l.type === key.type && l.color === key.color);
    if (rivals.length >= 2 && !row)
      out.push({
        rule: "no-leader",
        priority: 2,
        message: `${rivals.length + 1} lights of about the same strength: they cancel each other's shadows and the page goes flat.`,
        fix: "Pick the one on the hero as the key and halve the others, or apply the distill move.",
      });
  }

  const hues = directed
    .map((l) => hueOf(l.color))
    .filter((c) => c.saturation > 0.5)
    .map((c) => c.hue);
  const near = (hue: number, at: number, by: number) => turn(hue, at) <= by;
  const cyan = (h: number) => near(h, 186, 22);
  const violet = (h: number) => near(h, 265, 25);
  if (
    hues.some(cyan) &&
    (hues.some((h) => near(h, 312, 26)) ||
      // (Violet only in a pair of lights: the northern lights go through all between.)
      (directed.length === 2 && hues.some(violet)))
  )
    out.push({
      rule: "neon-cliche",
      priority: 3,
      message: "Magenta or violet against cyan: the first thing anyone reaches for on a dark page.",
      fix: "Take one light's colour from the brand and leave the other near white.",
    });
  else if (hues.length > 0 && hues.every((h) => near(h, 268, 24)))
    out.push({
      rule: "purple-glow",
      priority: 3,
      message: "Violet light on its own is the default look of generated pages.",
      fix: "Choose a colour with a source: lamplight, a brand colour, the sky at that hour.",
    });

  for (const l of directed)
    if (patternBlur(l) > PATTERN_BLUR_MAX)
      out.push({
        rule: "lost-pattern",
        priority: 2,
        message: `The ${l.pattern?.shape ?? "outline"} pattern blurs by ${Math.round(patternBlur(l) * 100)}% of its own cells: it lands as a stain, not a ${l.pattern?.shape ?? "shape"}.`,
        fix:
          l.type === "directional"
            ? "Give the sun a softness of 0.01 to 0.03, or hang the pattern closer (distance)."
            : "Use a smaller lamp (size), or hang the pattern closer (distance).",
      });

  if (options.floor?.texture) {
    // The relief is lit by how a slope leans to a light: along it, or not at all.
    const low = directed.some((l) => l.type !== "directional" || l.elevation <= 60);
    if (!low)
      out.push({
        rule: "flat-texture",
        priority: 2,
        message: `Nothing lights the ${options.floor.texture} from the side, so its grain can't be seen.`,
        fix: "Add a sun at 30° to 45°, or a lamp beside what matters.",
      });
  }

  const atmosphere = lights.filter((l) => (l.haze ?? 0) > 0);
  if (atmosphere.length && options.theme === "light" && night < 0.3)
    out.push({
      rule: "haze-in-daylight",
      priority: 2,
      message: "Haze on a light page has nothing dark to show against; it only greys the page.",
      fix: "Drop the haze, or make it evening (night 0.5) on a dark theme.",
    });
  const moving = lights.filter(
    (l) =>
      (l.flicker ?? 0) > 0 ||
      (l.pulse ?? 0) > 0 ||
      chaseOf(l) > 0 ||
      (l.pattern?.motion ?? 0) > 0 ||
      (l.dust ?? 0) > 0,
  );
  // Lights that go through colours, or drift, in one time are one live gradient.
  const live = lights.filter((l) => (l.colors || l.drift) && !moving.includes(l));
  const tempos = new Set(live.map((l) => (l.colors ? (l.colorsPeriod ?? 12) : 0)));
  const movers = moving.length + tempos.size;
  if (movers > 1)
    out.push({
      rule: "restless",
      priority: 2,
      message: `${movers} lights move on their own: the eye has nowhere to rest and the page never goes idle.`,
      fix: "Let one light move and hold the rest still.",
    });
  const quick = lights.find((l) => l.colors && (l.colorsPeriod ?? 12) < LIVE_LEAST);
  if (quick)
    out.push({
      rule: "disco",
      priority: 1,
      message: `A light goes through its colours in ${quick.colorsPeriod} s: the page changes colour under the words while they are read.`,
      fix: "Give it a colorsPeriod of 10 or more; 20 to 30 behind text.",
    });
  if (lights.some((l) => (l.flicker ?? 0) > 0.6))
    out.push({
      rule: "strobe",
      priority: 1,
      message: "A flicker above 0.6 reads as a fault, and strong flashing can hurt people.",
      fix: "A candle is 0.2 to 0.3.",
    });
  // Each strikes twice in its first half second (NEON in start-up.ts).
  const strikes = lights.flatMap((l) => (l.startUp === "neon" ? [l.delay ?? 0] : []));
  strikes.sort((a, b) => a - b);
  if (strikes.some((t, i) => i > 0 && t - (strikes[i - 1] ?? 0) < 1000))
    out.push({
      rule: "strobe",
      priority: 1,
      message:
        "Neon lights striking within a second of each other: together more than three flashes a second, which can hurt people.",
      fix: "Put their delays a second or more apart, or let only one be neon.",
    });
  return out.sort((a, b) => a.priority - b.priority);
}
