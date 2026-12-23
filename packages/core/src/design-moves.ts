/**
 * Moves: words for changing how a scene feels. "Make it pop" gives nobody
 * anything to do; "bolder" here is a stronger key light, a lower one and
 * less fill, always the same way. Each move takes scene options and returns
 * new ones, so moves chain, and each reports what it changed.
 *
 * The key light is the brightest light that isn't the sky; fill is the sky.
 * Contrast between the two is most of what "dramatic" and "calm" mean in
 * lighting, so most moves are a change to that ratio plus one to the
 * shadows' length or softness.
 */
import type { DesignOptions } from "./design-directions.ts";
import { type Light, type LightInput, resolveLight } from "./light.ts";
import { hexColor, parseColor } from "./material.ts";
import { PATTERN_SIZE, patternDistance } from "./pack-extras.ts";

export interface Move {
  id: string;
  /** What it is for, as someone would ask for it. */
  says: string;
  apply(options: DesignOptions): DesignOptions;
}

/** The strongest spotlight, beam or pattern that leaves dark text around it readable (4.5:1). */
export const SHADE_MAX = 0.6;
/** Does it shade the page where it doesn't fall, not only behind elements? */
export const shades = (l: Light) => l.type === "spot" || l.type === "beam" || !!l.pattern;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.floor(v * 1000) / 1000;

/** The options' lights, or the default rig they stand for, with every default filled in. */
const lightsOf = (o: DesignOptions): Light[] =>
  (o.lights ?? [{ type: "directional" }, { type: "ambient" }]).map((l) => resolveLight(l));

/** What a light gives the page: used to find the key. */
const weight = (l: Light) => (l.type === "ambient" ? -1 : l.strength * Math.max(l.intensity, 0.1));

/** The scene's key light: the strongest that isn't the sky. */
export function keyLight(lights: readonly Light[]): Light | null {
  const best = [...lights].sort((a, b) => weight(b) - weight(a))[0];
  return best && best.type !== "ambient" ? best : null;
}

/**
 * Change each light with `edit`, which returns the fields to change. The
 * result keeps the author's own light plus those fields, so it stays short.
 */
const edit = (
  o: DesignOptions,
  change: (l: Light) => Partial<Record<string, unknown>>,
): DesignOptions => {
  const given: readonly LightInput[] = o.lights ?? [{ type: "directional" }, { type: "ambient" }];
  const full = lightsOf(o);
  return {
    ...o,
    lights: given.map((l, i) => ({ ...l, ...change(full[i] as Light) }) as LightInput),
  };
};

/** Mix a colour toward another, 0..1. */
function mix(color: string, toward: string, t: number): string {
  const a = parseColor(color) ?? [1, 1, 1];
  const b = parseColor(toward) ?? [1, 1, 1];
  return `#${a
    .map((v, i) =>
      Math.round((v * (1 - t) + (b[i] ?? 1) * t) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** A colour with its hue turned by so many degrees, as light and as strong as it was (HSL). */
function turnHue(color: string, by: number): string {
  const c = parseColor(color) ?? [1, 1, 1];
  const [hi, lo] = [Math.max(...c), Math.min(...c)];
  const d = hi - lo;
  const [r, g, b] = c;
  const sixth = !d ? 0 : hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const h = sixth + by / 60;
  return hexColor([0, 4, 2].map((k) => lo + d * clamp(Math.abs(((h + k + 12) % 6) - 3) - 1, 0, 1)));
}

/** Shift a light's colour: by kelvin where it is given that way, else by mixing. */
const tint = (l: Light, kelvin: number, toward: string, amount: number) =>
  l.temperature !== undefined
    ? { temperature: Math.round(clamp(l.temperature * kelvin, 1500, 12000) / 50) * 50 }
    : { color: mix(l.color, toward, amount) };

/**
 * How blurred a light's pattern (window panes, blinds…) lands, as a share of
 * one of its cells; 0 without one. The pattern hangs `distance` px up and
 * blurs as any shadow from there does: by softness × distance under a sun,
 * by size × distance / (height − distance) under a lamp. Past a quarter of
 * a cell the shapes run together and nothing is left to recognise.
 */
export function patternBlur(l: Light): number {
  if (!l.pattern || l.type === "ambient") return 0;
  const distance = patternDistance(l);
  const cell = l.pattern.size ?? PATTERN_SIZE[l.pattern.shape];
  const sigma =
    l.type === "directional"
      ? l.softness * distance
      : (l.size * distance) / Math.max(l.height - distance, 1);
  return sigma / cell;
}
export const PATTERN_BLUR_MAX = 0.25;

/**
 * Scale a sun's softness or a lamp's size: both are how soft its shadows
 * are. A light with a pattern softens only as far as the pattern survives.
 */
const soften = (l: Light, k: number) => {
  if (l.type === "ambient") return {};
  const blur = patternBlur(l);
  const by = blur > 0 && k > 1 ? Math.max(Math.min(k, PATTERN_BLUR_MAX / blur), 1) : k;
  if (l.type === "directional") {
    const softness = l.softness * by;
    return { softness: blur > 0 ? r3(softness) : r2(clamp(softness, 0.08, 1.4)) };
  }
  return {
    ...(l.size > 0 && { size: Math.round(clamp(l.size * by, 6, 400)) }),
    // A beam's own edges are what shows of it.
    ...(l.type === "beam" && { feather: r2(clamp(l.feather * by, 0.05, 1)) }),
  };
};

/** Lengthen (k < 1) or shorten a light's shadows: a lower or higher source. */
const lower = (l: Light, k: number) =>
  l.type === "ambient"
    ? {}
    : l.type === "directional"
      ? { elevation: Math.round(clamp(l.elevation * k, 14, 80)) }
      : { height: Math.round(clamp(l.height * k, 110, 900)) };

/** The least fill that keeps muted text readable in a dark room (docs/api.md, night). */
export const NIGHT_FILL = 0.24;
const fill = (l: Light, k: number, night = 0) => ({
  strength: r2(clamp(l.strength * k, night >= 0.4 ? NIGHT_FILL : 0.12, 0.75)),
});

export const MOVES: readonly Move[] = [
  {
    id: "bolder",
    says: "Too safe: more contrast, longer shadows.",
    apply: (o) =>
      edit(o, (l) =>
        l.type === "ambient"
          ? fill(l, 0.7, o.night)
          : {
              strength: r2(
                clamp(
                  l.strength * 1.35,
                  0,
                  shades(l) && o.theme !== "dark" ? Math.max(SHADE_MAX, l.strength) : 0.85,
                ),
              ),
              intensity: r2(clamp(l.intensity * 1.2, 0, 2)),
              ...lower(l, 0.78),
            },
      ),
  },
  {
    id: "quieter",
    says: "Too much: less contrast, shorter shadows, the air cleared.",
    apply: (o) => ({
      ...edit(o, (l) =>
        l.type === "ambient"
          ? fill(l, 1.2, o.night)
          : {
              strength: r2(l.strength * 0.7),
              intensity: r2(l.intensity * 0.8),
              ...lower(l, 1.25),
              ...(l.colors ? { colorsPeriod: Math.round((l.colorsPeriod ?? 12) * 1.5) } : {}),
              ...(l.haze ? { haze: r2(l.haze * 0.5) } : {}),
              ...(l.glare ? { glare: r2(l.glare * 0.5) } : {}),
            },
      ),
      ...(o.night ? { night: r2(o.night * 0.7) } : {}),
    }),
  },
  {
    id: "warmer",
    says: "Cold or clinical: move the light toward lamplight.",
    apply: (o) => edit(o, (l) => tint(l, 0.8, l.type === "ambient" ? "#ffe6cc" : "#ffb266", 0.3)),
  },
  {
    id: "cooler",
    says: "Stuffy or yellow: move the light toward daylight.",
    apply: (o) => edit(o, (l) => tint(l, 1.3, l.type === "ambient" ? "#d6e6ff" : "#a9ccff", 0.3)),
  },
  {
    id: "softer",
    says: "Harsh: a bigger source, blurrier shadow edges.",
    apply: (o) => edit(o, (l) => soften(l, 1.6)),
  },
  {
    id: "crisper",
    says: "Mushy: a smaller source, defined shadow edges.",
    apply: (o) => edit(o, (l) => soften(l, 0.55)),
  },
  {
    id: "darker",
    says: "Bring the evening on: the room dims and the lights carry it.",
    apply: (o) => {
      const night = r2(clamp((o.night ?? 0) + 0.2, 0, 0.85));
      return { ...edit(o, (l) => (l.type === "ambient" ? fill(l, 1, night) : {})), night };
    },
  },
  {
    id: "brighter",
    says: "Gloomy: bring the room back up.",
    apply: (o) => ({
      ...edit(o, (l) => (l.type === "ambient" ? fill(l, 1.25, o.night) : {})),
      night: r2(Math.max((o.night ?? 0) - 0.25, 0)),
    }),
  },
  {
    id: "hazier",
    says: "Flat air: let the key light's beam show, with a little dust in it.",
    apply: (o) => {
      const key = keyLight(lightsOf(o));
      const at = key ? lightsOf(o).findIndex((l) => weight(l) === weight(key)) : -1;
      let i = -1;
      return edit(o, (l) => {
        i++;
        return i === at
          ? {
              haze: r2(clamp((l.haze ?? 0) + 0.25, 0, 0.8)),
              dust: r2(clamp((l.dust ?? 0) + 0.25, 0, 0.8)),
            }
          : {};
      });
    },
  },
  {
    id: "entrance",
    says: "It's just there: the lights come on one after another, the key light last.",
    apply: (o) => {
      const full = lightsOf(o);
      const key = keyLight(full);
      // The sky stays: the page is readable while it waits. One neon at most:
      // two would flash too often together.
      const order = full.filter((l) => l.type !== "ambient" && l !== key);
      let neon = false;
      let i = -1;
      return edit(o, () => {
        const l = full[++i] as Light;
        if (l.type === "ambient") return {};
        const strike = l.type === "tube" && !neon;
        neon ||= strike;
        const sun = l.type === "directional" || l.type === "edge" || l.type === "overhead";
        const delay = 300 * (l === key ? order.length : order.indexOf(l));
        return { startUp: strike ? "neon" : sun ? "fade" : "bulb", ...(delay && { delay }) };
      });
    },
  },
  {
    id: "alive",
    says: "It holds too still: one light goes slowly through the colours next to its own.",
    apply: (o) => {
      const full = lightsOf(o);
      if (full.some((l) => l.colors)) return o; // it is
      // The most colourful light that has a place, else the key.
      const colour = (l: Light) => {
        const c = parseColor(l.color) ?? [1, 1, 1];
        return Math.max(...c) - Math.min(...c);
      };
      const placed = full.filter((l) => "x" in l || l.type === "tube");
      const [chosen = keyLight(full)] = placed.sort(
        (a, b) => colour(b) - colour(a) || weight(b) - weight(a),
      );
      let i = -1;
      return edit(o, () => {
        const l = full[++i] as Light;
        if (l !== chosen) return {};
        // (A light by its temperature has that for a colour, resolved.)
        const [own, near, far] = [0, 45, -35].map((by) => turnHue(l.color, by));
        const white = colour(l) < 0.08;
        return {
          colors: white ? "#ffe2c0, #ffffff, #cfe0ff" : `${own}, ${near}, ${own}, ${far}`,
          colorsPeriod: 24,
          ...("x" in l && { drift: 24 }),
        };
      });
    },
  },
  {
    id: "distill",
    says: "Busy: keep the key light and the sky, drop everything else.",
    apply: (o) => {
      const full = lightsOf(o);
      const key = keyLight(full);
      const given = o.lights ?? [{ type: "directional" }, { type: "ambient" }];
      let sky = false;
      const kept = given.filter((_, i) => {
        const l = full[i] as Light;
        if (l.type !== "ambient") return key !== null && l === key;
        if (sky) return false;
        sky = true;
        return true;
      });
      return {
        ...o,
        lights: kept.map((l) => {
          const {
            dust: _d,
            haze: _h,
            glare: _g,
            pulse: _p,
            drift: _w,
            flicker: _f,
            startUp: _s,
            delay: _t,
            ...rest
          } = l;
          return rest as LightInput;
        }),
      };
    },
  },
];

export const MOVE_IDS: readonly string[] = MOVES.map((m) => m.id);

/** Apply moves in order. Throws on a name that isn't one, listing those that are. */
export function applyMoves(options: DesignOptions, moves: readonly string[]): DesignOptions {
  return moves.reduce((o, id) => {
    const move = MOVES.find((m) => m.id === id);
    if (!move) throw new Error(`No move "${id}". Moves: ${MOVE_IDS.join(", ")}.`);
    return move.apply(o);
  }, options);
}
