/**
 * scene_options: compose createScene options for a mood, from the engine's
 * own tools rather than a preset. A mood is a few plain facts (the time of
 * day, indoors or out, a dark page, how glossy the surface is, where the
 * lamps are); each becomes one of the documented controls (docs/api.md):
 *
 * - the time → a sun from `sunAt(time)` (outdoors), or daylight through a
 *   window along the side the sun is on, an `edge` light in the sun's
 *   colour (indoors);
 * - how far the time is from daylight → `night`, and a sky (`ambient`)
 *   that fills the dark: cool outdoors, warm indoors (bounced lamplight);
 * - lamps → `point` lights, warm (`temperature` 2700 K, a household bulb)
 *   unless given, with `warmth` and `glare` once the room is dim;
 * - a dark page → `theme: "dark"`; gloss → `floor: { gloss }`.
 *
 * It returns the options and a note per choice, so an assistant can explain
 * them or change one. The result is typed against penumbra-light's own
 * SceneOptions and LightInput, so a wrong field is a compile error here.
 */
import type { LightInput, SceneOptions } from "penumbra-light";
import { MAX_LIGHTS } from "../../core/src/design-lint.ts";
// The time-of-day model itself, not a copy. Imported by path: the package's
// entry also pulls in the WGSL shaders, which Node can't load, and this
// module is plain TypeScript with only a type import.
import { SUNRISE, SUNSET, sunAt } from "../../core/src/time-of-day.ts";

export interface Lamp {
  /** Position in document CSS px. */
  x: number;
  y: number;
  /** Colour temperature, kelvin (1800 a candle, 2700 a bulb, 4000 a cool tube). Default 2700. */
  temperature?: number;
  /** Height above the page, px. Default 300 (a desk lamp; the engine's own default is 400). */
  height?: number;
}

export interface Mood {
  /** Hours since midnight, 0–24 (17.5 = 17:30). */
  time: number;
  setting: "indoor" | "outdoor";
  /** A dark page (dark theme). Default false. */
  dark?: boolean;
  /** How polished the page's surface is, 0–1 (a desk, a wet street). Default 0. */
  gloss?: number;
  lamps?: Lamp[];
}

/** The options this tool sets: a subset of SceneOptions that is plain JSON. */
export type ComposedOptions = Pick<SceneOptions, "theme" | "lights" | "night" | "floor">;

export interface Composed {
  options: ComposedOptions;
  notes: string[];
}

/** How dark it is outside, 0 (full day) to 1 (full night). */
export function darkness(time: number): number {
  // Full daylight from an hour after sunrise to an hour before sunset; it
  // falls to full dark 1.5 h past sunset (and rises the same way at dawn),
  // a twilight of 2.5 h around each end of the day.
  const day = { from: SUNRISE + 1, to: SUNSET - 1 };
  const t = ((time % 24) + 24) % 24;
  const away = t < day.from ? day.from - t : t > day.to ? t - day.to : 0;
  const x = Math.min(away / 2.5, 1);
  return x * x * (3 - 2 * x); // smoothstep: no kink at either end
}

/** Round to 2 decimals, so the JSON reads cleanly. */
const r2 = (n: number) => Math.round(n * 100) / 100;

/** How dark `night` goes at full dark: outdoors keeps some moon and sky; a room keeps less. */
const NIGHT_MAX = { outdoor: 0.85, indoor: 0.75 } as const;

export function composeScene(mood: Mood): Composed {
  const notes: string[] = [];
  const time = Math.min(Math.max(mood.time, 0), 24);
  const dark = darkness(time);
  const night = r2(NIGHT_MAX[mood.setting] * dark);
  const lights: LightInput[] = [];
  const sun = sunAt(time);
  const hh = `${Math.floor(time) % 24}:${String(Math.round((time % 1) * 60) % 60).padStart(2, "0")}`;

  if (mood.setting === "outdoor") {
    lights.push({ type: "directional", ...roundFields(sun) });
    notes.push(
      time < SUNRISE || time > SUNSET
        ? `sunAt(${time}): at ${hh} the sun is down, so a faint cool moon stands in for it.`
        : `sunAt(${time}): the sun at ${hh}, shadows toward ${Math.round(sun.angle ?? 0)}° (${time < 12 ? "morning: to the right" : time > 12 ? "afternoon: to the left" : "noon: straight down"}).`,
    );
    if (dark > 0) {
      // A coloured sky also colours the shade (docs/api.md): blue evening
      // light in the shadows of a warm low sun.
      lights.push({ type: "ambient", color: "#9db4ff", strength: 0.3 });
      notes.push(
        "A cool sky (ambient #9db4ff, strength 0.3): shade lit by the evening sky, and 0.3 keeps muted text at 3:1 in the dark.",
      );
    } else {
      lights.push({ type: "ambient" });
      notes.push("A plain sky (ambient) for contact shadows under every element.");
    }
  } else {
    // Indoors: daylight comes in through a window on the sun's side.
    if (dark < 1) {
      const side = time < 12 ? "left" : "right";
      const pane: LightInput = {
        type: "edge",
        side,
        strength: r2(0.5 * (1 - dark)),
        intensity: r2(0.9 * (1 - dark)),
      };
      if (sun.color) pane.color = sun.color;
      lights.push(pane);
      notes.push(
        `Daylight through a window on the ${side} (an edge light in sunAt(${time})'s colour${dark > 0 ? ", dimmed by the dusk" : ""}): long grazing shadows across the page.`,
      );
    }
    const sky: LightInput = { type: "ambient", gradient: 0.3 };
    if (dark > 0) {
      sky.color = "#ffd9b0";
      sky.strength = 0.3;
    }
    lights.push(sky);
    notes.push(
      dark > 0
        ? "A warm room fill (ambient #ffd9b0, strength 0.3, gradient 0.3): lamplight bounced off the walls, brighter toward the ceiling."
        : "A room's sky (ambient, gradient 0.3): brighter toward the ceiling, so shadows slide a little down.",
    );
  }

  // Lamps, as many as fit in the 8 lights.
  const lamps = mood.lamps ?? [];
  const room = MAX_LIGHTS - lights.length;
  for (const lamp of lamps.slice(0, room)) {
    const light: LightInput = {
      type: "point",
      x: lamp.x,
      y: lamp.y,
      height: lamp.height ?? 300,
      temperature: lamp.temperature ?? 2700,
    };
    if (night >= 0.3) light.warmth = 0.4; // deepens toward amber at its pool's edge
    if (night >= 0.5) light.glare = 0.25; // a soft halo where it hangs, as in a photo
    lights.push(light);
  }
  if (lamps.length > 0) {
    notes.push(
      `${Math.min(lamps.length, room)} lamp(s) as point lights at ${lamps[0]?.temperature ?? 2700} K` +
        (night >= 0.3 ? ", with warmth (amber at the edge of each pool)" : "") +
        (night >= 0.5 ? " and glare (a halo at each lamp)" : "") +
        ".",
    );
  }
  if (lamps.length > room) {
    notes.push(
      `${lamps.length - room} lamp(s) left out: a scene has at most ${MAX_LIGHTS} lights (element lights count toward them too).`,
    );
  }
  if (mood.setting === "indoor" && dark >= 0.5 && lamps.length === 0) {
    // A room at night with no lamps would be black: a ceiling light.
    lights.push({ type: "overhead", temperature: 3000 });
    notes.push(
      "No lamps given for a room at night, so a ceiling light (overhead, 3000 K) keeps it lit; pass lamps to place the light.",
    );
  }

  const options: ComposedOptions = { theme: mood.dark ? "dark" : "light", lights };
  notes.unshift(
    mood.dark
      ? `theme "dark": raised surfaces lift (lighter with height), since a shadow barely darkens a near-black page${lights.some((l) => l.type === "point" || l.type === "overhead" || l.type === "edge") && night < 1 ? "; by day the lamps also add their light to the page where it lands (docs/dark-themes.md)" : ""}.`
      : 'theme "light".',
  );
  if (night > 0) {
    options.night = night;
    notes.push(
      `night ${night}: ${hh} is ${dark >= 1 ? "full dark" : "twilight"}; the page falls dark away from the lights${lights.some((l) => l.type === "point" || l.type === "overhead") ? ", pools of light around the lamps" : ""}.`,
    );
  }
  const gloss = Math.min(Math.max(mood.gloss ?? 0, 0), 1);
  if (gloss > 0) {
    options.floor = { gloss: r2(gloss) };
    notes.push(
      `floor gloss ${r2(gloss)}: raised elements faintly mirrored on the page below them${mood.setting === "outdoor" && night > 0 ? " (a wet street)" : " (a polished desk)"}.`,
    );
  }
  return { options, notes };
}

/** sunAt's numbers, rounded to 2 decimals for readable JSON (strings kept). */
function roundFields<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? r2(v) : v]),
  ) as T;
}
