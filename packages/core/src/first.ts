/**
 * Shadows with the page's first paint. WebGPU draws a moment after the page
 * is there: its code has to arrive and its shaders to compile. Until then
 * this stylesheet, a few hundred bytes in the page's head, draws the sun's
 * and the sky's shadows as the browser's own `box-shadow`:
 *
 *   import { firstLight } from "penumbra-light/first";
 *   html = `<head><style>${firstLight({ theme: "auto" })}</style>…`;
 *
 * It is made where the HTML is (on the server, in a build, or once by hand
 * with `npx penumbra-light first`), from the options the scene gets.
 *
 * How it can be so small: such a shadow is in proportion to the height. A
 * card z px up drops it z · cot(elevation) away, and blurs it by z · softness.
 * So one rule serves every height, with the height from the markup:
 * `attr(data-depth type(<number>))`. Browsers without a typed `attr()` get
 * the usual heights from a list.
 *
 * The scene takes over by itself: in the frame that shows its own light in
 * full it puts `data-penumbra-lit` on <html>, and these rules stop applying.
 * Until that frame both are never seen together: `--penumbra-fade: 0` says
 * not to fade the lighting in, as the shadows would be there twice.
 *
 * Only the plain case: the shadows, and the glow of elements that are lights.
 * No lamps, no glass, nothing cut in. Those come with the scene.
 */
import { edgeLight } from "./css-renderer.ts";
import {
  type DirectionalLight,
  type Light,
  type LightInput,
  resolveLight,
  shadowStep,
  skyShadow,
  skyShift,
} from "./light.ts";
import { lightThrough, MATERIAL_NAMES, MATERIALS } from "./material.ts";
import { type PresetName, presetLights } from "./presets.ts";
import {
  CONTRAST_GAIN,
  PLAIN,
  THEME_LIFT,
  THEME_LIGHTS,
  THEME_SHADOW,
  type Theme,
  type ThemeOption,
} from "./theme.ts";

/** Those of the scene's options that say how its sun and sky are. */
export interface FirstLightOptions {
  /** As the scene's. "page" can't be known yet: give `dark`, or it is taken as "auto". Default "light". */
  theme?: ThemeOption;
  /**
   * For a page that switches its theme itself: what <html> matches when it is
   * dark, as ".dark" or "[data-theme=dark]". Used in place of the system's
   * setting when `theme` is "page" or "auto".
   */
  dark?: string;
  /**
   * For heights in the stylesheet (`penumbra-light/css`): a selector for the
   * elements that have a `--lit-depth`, as ".card, .button". CSS can't look for
   * a property, so they have to be named.
   */
  elements?: string;
  lights?: readonly LightInput[];
  preset?: PresetName;
  light?: Partial<Omit<DirectionalLight, "type">>;
  night?: number;
}

/** Heights for browsers whose `attr()` gives no numbers. */
const HEIGHTS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const Z = "--penumbra-z";
const GLOW = "--penumbra-glow-first";
const LIST = "--penumbra-list-first";

const round = (v: number, places = 2) => Number(v.toFixed(places));
/** 8-bit channels of a CSS hex colour. */
const channels = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(" ");

/** The shadows of an element at height `Z` under these lights, as a list. */
function layers(lights: readonly Light[], gain: number): string[] {
  const at = (perPx: number) => (round(perPx) ? `calc(var(${Z})*${round(perPx)}px)` : "0");
  return lights.flatMap((l) => {
    if (l.type !== "directional" && l.type !== "ambient") return [];
    const alpha = round(Math.min(l.strength * gain, 1));
    if (alpha <= 0) return [];
    const [x, y] = l.type === "directional" ? shadowStep(l) : [0, skyShift(l)];
    // A CSS blur is two sigmas.
    const blur = 2 * (l.type === "directional" ? l.softness : l.spread);
    const color = l.shadowColor ?? "#000000";
    const rgb = /^#[\da-f]{6}$/i.test(color)
      ? `rgb(${channels(color)}/${alpha})`
      : `color-mix(in srgb,${color} ${round(alpha * 100)}%,#0000)`;
    return `${at(x)} ${at(y)} ${at(blur)} ${rgb}`;
  });
}

/**
 * Sky lift: on a dark page what is higher is lighter (liftAt in shadows.wgsl:
 * 0.12 · (1 − e^(−z/16)) of white). An inset shadow with a spread larger than
 * any element is a coat over its background, under its text.
 */
function lift(lights: readonly Light[], theme: Theme): string[] {
  const sum = lights.reduce(
    (n, l) => n + (l.type === "ambient" ? (l.lift ?? THEME_LIFT[theme]) : 0),
    0,
  );
  const most = round(0.12 * Math.min(sum, 1));
  return most > 0
    ? [`inset 0 0 0 100vmax rgb(255 255 255/calc(${most} - ${most}*exp(var(${Z})/-16)))`]
    : [];
}

/**
 * The light an element throws on the page beside it, by day, in the colour its
 * markup names (`data-light="#7c5cff"`): a wide, even pool; for one with a
 * glare a bright rim in it; for a light from behind a closer halo. Fitted to
 * what the scene shows from 2 to 100 px off a card. In browsers without a typed
 * `attr()` it is transparent, and so it is for two colours, or the element's own.
 */
const glow = (size: string, share: number) =>
  `0 0 ${size} color-mix(in srgb,var(${GLOW}) ${share}%,#0000)`;
const POOL = glow("280px 130px", 23);
const RIM = `${glow("16px 3px", 60)},${glow("60px 20px", 24)}`;
const BEHIND = glow("110px 62px", 37);

/** The lights the scene will have under `theme`, as far as they matter here. */
function rig(options: FirstLightOptions, theme: Theme): Light[] {
  const { sun, sky } = THEME_LIGHTS[theme];
  const own =
    options.lights ??
    (options.preset && presetLights(options.preset, { width: 1280, height: 800 }).lights);
  let lights: Light[];
  if (own) lights = own.map(resolveLight);
  else {
    // (The default sun goes down as the night comes: see scene.ts.)
    const up = 1 - Math.min(Math.max(options.night ?? 0, 0), 1);
    const day = resolveLight({ ...sun, ...options.light, type: "directional" });
    lights = [
      { ...day, strength: day.strength * up, intensity: day.intensity * up },
      resolveLight({ ...sky, type: "ambient" }),
    ];
  }
  const shade = skyShadow(lights) ?? THEME_SHADOW[theme];
  return lights.map((l) => ({ ...l, shadowColor: l.shadowColor ?? shade }));
}

/** The stylesheet, to put in the page's head. The options are the scene's. */
export function firstLight(options: FirstLightOptions = {}): string {
  // What isn't lit by then, doesn't cast (an emitter), or casts otherwise
  // (cut in, glass, its own shape), or only covers what is lit (covers.ts).
  const through = MATERIAL_NAMES.filter(
    (name) => name === "emissive" || lightThrough(MATERIALS[name]) > 0,
  ).map((name) => `[data-material="${name}"]`);
  const off = [
    '[data-depth^="-"]',
    '[data-depth="0"]',
    "[data-depth-shape]",
    "[data-penumbra-cover]",
    ...through,
  ];
  const lit = options.elements ? `:is([data-depth],${options.elements})` : "[data-depth]";
  // No specificity: a `box-shadow` of the page's own wins, as it does over
  // the fallback's.
  const waiting = ":root:not([data-penumbra-lit])";
  const boxesOf = (page: string, which = "") => `:where(${page} ${lit}${which}:not(${off.join()}))`;
  const lettersOf = (page: string) => `:where(${page} [data-depth-shape="text"])`;
  const none = (page = waiting) =>
    `${boxesOf(page)}{${LIST}:0 0 #0000}${lettersOf(page)}{text-shadow:none}`;

  const rules = (theme: Theme, gain = 1, page = waiting) => {
    const lights = rig(options, theme);
    const list = layers(lights, gain);
    if (!list.length) return none(page);
    const sun = lights
      .filter((l) => l.type === "directional")
      .sort((a, b) => b.strength - a.strength)[0];
    const edge = sun && edgeLight(...shadowStep(sun), sun.strength * gain);
    return `${boxesOf(page)}{${LIST}:${[...list, ...(edge ? [edge] : []), ...lift(lights, theme)].join()}}${lettersOf(page)}{text-shadow:${list.join()}}`;
  };
  const preset =
    options.preset && !options.lights
      ? presetLights(options.preset, { width: 1280, height: 800 }).theme
      : undefined;
  const theme = options.theme ?? preset ?? "light";
  const themed = (gain?: number) => {
    if (theme === "light" || theme === "dark") return rules(theme, gain);
    // (The later rule wins: neither has any specificity.)
    const dark = options.dark
      ? rules("dark", gain, `:root:is(${options.dark}):not([data-penumbra-lit])`)
      : `@media (prefers-color-scheme:dark){${rules("dark", gain)}}`;
    return rules("light", gain) + dark;
  };
  return [
    ":root{--penumbra-fade:0}",
    `@property ${Z}{syntax:"<number>";inherits:false;initial-value:0}`,
    `:where([data-depth]){${Z}:attr(data-depth type(<number>),0)}`,
    `@supports not (width:attr(x type(<number>))){${HEIGHTS.map((z) => `:where([data-depth="${z}"]){${Z}:${z}}`).join("")}}`,
    // (What is cut in has none here. An attribute wins over the stylesheet, as
    // it does in the scene.)
    ...(options.elements
      ? [`:where(${options.elements}):where(:not([data-depth])){${Z}:max(0,var(--lit-depth,0))}`]
      : []),
    `${boxesOf(waiting)}{box-shadow:var(${LIST})}`,
    themed(),
    // Those that are lights: their glow over their shadow. (Not those that come
    // on later, or by a switch.)
    ...(
      [
        ["[data-light]", "light", POOL],
        ["[data-light][data-glare]", "light", `${RIM},${POOL}`],
        ["[data-backlight]", "backlight", BEHIND],
      ] as const
    ).map(
      ([which, name, list]) =>
        `${boxesOf(waiting, `${which}:not([data-light-start],[data-light-switch])`)}{${GLOW}:attr(data-${name} type(<color>),transparent);box-shadow:${list},var(${LIST})}`,
    ),
    `@media (prefers-contrast:more){${themed(CONTRAST_GAIN)}}`,
    `@media ${PLAIN}{${boxesOf(waiting)}{box-shadow:none}${lettersOf(waiting)}{text-shadow:none}}`,
  ].join("\n");
}
