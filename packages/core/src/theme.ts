/**
 * Themes and user preferences.
 *
 * A theme is the default *light rig*: the sun and sky a scene gets when the
 * app doesn't pass its own `lights`. Lights an app sets explicitly are left
 * alone by themes, but every light set is adapted to the reader's
 * accessibility preferences (adaptLights).
 *
 * Why dark pages need their own rig: shadows multiply the page's colour, and
 * a near-black page multiplied by anything stays near black. So on dark UIs
 * depth has to come from the lit side instead: brighter rims and sheen, with
 * wider, softer shadows that read as a gentle falloff rather than a hard
 * dark edge nobody can see.
 */

import {
  type AmbientLight,
  chaseOf,
  type DirectionalLight,
  followsCursor,
  isAnimated,
  type Light,
} from "./light.ts";

/** When a page is shown without lighting: on paper, and in the system's own colours. */
export const PLAIN = "print, (forced-colors: active)";

/** A resolved theme. */
export type Theme = "light" | "dark";
/**
 * "auto" follows the reader's `prefers-color-scheme`, "page" what the page
 * shows (dark if its background is, whatever switches it); both react to
 * changes.
 */
export type ThemeOption = Theme | "auto" | "page";

/** The default lights per theme, as overrides of DEFAULT_LIGHT and DEFAULT_AMBIENT_LIGHT. */
export const THEME_LIGHTS: Record<
  Theme,
  { sun: Partial<DirectionalLight>; sky: Partial<AmbientLight> }
> = {
  light: { sun: {}, sky: {} },
  dark: {
    sun: { softness: 0.9, strength: 0.5, intensity: 1.4 },
    sky: { spread: 1.4, strength: 0.35 },
  },
};

/**
 * Sky lift per theme, for ambient lights that don't set `lift` (the app's
 * own lights included: it depends on the page, not the rig). On a dark page
 * a shadow can darken the page by a few L* at most (#121218 is L* 5), so
 * height reads from raised surfaces being lighter instead.
 */
export const THEME_LIFT: Record<Theme, number> = { light: 0, dark: 1 };

/**
 * Shadow colour per theme, for lights that don't set `shadowColor`. Outdoors
 * a shadow isn't grey: it is lit by the sky instead of the sun, so it is
 * bluer than the sunlit ground. A faint navy keeps that on light pages
 * (blue darkens about 6% less than red at full strength). On dark pages
 * there's too little light for hue to show: black.
 */
export const THEME_SHADOW: Record<Theme, string> = { light: "#0a1226", dark: "#000000" };

/** The reader's preferences that change how a scene is lit. */
export interface Preferences {
  /** `prefers-color-scheme: dark` (used by theme "auto"). */
  dark: boolean;
  /** `prefers-contrast: more`: a calmer page, so every effect is toned down. */
  moreContrast: boolean;
  /** `prefers-reduced-motion: reduce`: no light follows the pointer. */
  reducedMotion: boolean;
}

/** How much `prefers-contrast: more` keeps of every shadow and highlight. */
export const CONTRAST_GAIN = 0.5;

/**
 * Adapt lights to the reader's preferences:
 *  - more contrast: shadows and highlights at CONTRAST_GAIN of their
 *    strength. Soft shadows and glints lower the contrast between text and
 *    its background, and add visual noise; readers who ask for more contrast
 *    get a quieter version (still there, so the layout reads the same);
 *  - reduced motion: cursor lights are switched off. A light that follows
 *    every pointer move animates the whole page; freezing it where it was
 *    would leave a stray lit spot, so it is dropped instead. A follow-spot
 *    stops following and points straight down from where it stands.
 */
export function adaptLights(
  lights: readonly Light[],
  prefs: Pick<Preferences, "moreContrast" | "reducedMotion">,
): Light[] {
  return lights
    .filter((l) => !(prefs.reducedMotion && l.type === "cursor"))
    .map((l) => {
      if (!(prefs.reducedMotion && followsCursor(l))) return l;
      const { target: _, ...still } = l;
      return still;
    })
    .map((l) =>
      prefs.reducedMotion && isAnimated(l)
        ? {
            ...l,
            flicker: 0,
            pulse: 0,
            ...(l.colors ? { colors: "" } : {}), // its own colour
            ...(chaseOf(l) > 0 ? { chase: 0 } : {}), // lit all along
            ...(l.pattern ? { pattern: { ...l.pattern, motion: 0 } } : {}),
            ...(l.dust ? { dustPhase: 0 } : {}), // the motes hang still
          }
        : l,
    )
    .map((l) =>
      prefs.moreContrast
        ? { ...l, strength: l.strength * CONTRAST_GAIN, intensity: l.intensity * CONTRAST_GAIN }
        : l,
    );
}

/** The theme a ThemeOption stands for, given the reader's preferences. */
export function resolveTheme(option: ThemeOption, prefs: Pick<Preferences, "dark">): Theme {
  return option === "auto" || option === "page" ? (prefs.dark ? "dark" : "light") : option;
}

const QUERIES = {
  dark: "(prefers-color-scheme: dark)",
  moreContrast: "(prefers-contrast: more)",
  reducedMotion: "(prefers-reduced-motion: reduce)",
} as const;

/**
 * Read the reader's preferences and call `onChange` whenever one changes
 * (an OS theme switch at sunset, say). Returns the current values and a stop
 * function. Without matchMedia (non-browser environments) all are false.
 */
export function watchPreferences(onChange: (prefs: Preferences) => void): {
  readonly current: Preferences;
  stop(): void;
} {
  const lists =
    typeof matchMedia === "function"
      ? (Object.entries(QUERIES).map(([key, query]) => [key, matchMedia(query)]) as [
          keyof Preferences,
          MediaQueryList,
        ][])
      : [];
  const read = (): Preferences => {
    const prefs: Preferences = { dark: false, moreContrast: false, reducedMotion: false };
    for (const [key, list] of lists) prefs[key] = list.matches;
    return prefs;
  };
  let current = read();
  const listener = () => {
    current = read();
    onChange(current);
  };
  for (const [, list] of lists) list.addEventListener("change", listener);
  return {
    get current() {
      return current;
    },
    stop() {
      for (const [, list] of lists) list.removeEventListener("change", listener);
    },
  };
}
