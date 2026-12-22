/**
 * Svelte bindings: `import { scene, depth } from "penumbra-light/svelte"`.
 *
 * Two Svelte actions (`use:scene`, `use:depth`). An action is only a
 * function `(node, parameter) => { update?, destroy? }` that Svelte calls
 * when the element mounts, when the parameter changes and when it unmounts,
 * so this file needs no Svelte compiler and imports nothing from svelte:
 * the library has no svelte dependency, and the same functions work on
 * plain DOM nodes (the dev page calls them by hand). Actions never run
 * during server rendering, so SvelteKit's SSR just renders the markup.
 *
 * As in the React bindings, the engine keeps itself in sync with the DOM:
 * `scene` owns one scene for the node's lifetime and forwards parameter
 * changes to it, and `depth` writes the data attributes the engine reads.
 */
import type { MaterialName } from "./material.ts";
import { createScene, type Scene, type SceneOptions } from "./scene.ts";

/**
 * What an action returns. The same shape as svelte's own `ActionReturn`,
 * declared here so the types need no svelte package; Svelte checks
 * `use:` directives structurally, so these actions type-check in .svelte
 * files as they are.
 */
export interface ActionReturn<P> {
  update?: (parameter: P) => void;
  destroy?: () => void;
}

// --- use:scene -------------------------------------------------------------

export interface SceneActionOptions extends Omit<SceneOptions, "root"> {
  /**
   * Ease changes to `lights` and `night` over this many milliseconds
   * (Scene.setLights / setNight with a duration) instead of switching at
   * once. Default 0. The state the scene is created with is never eased.
   * Reduced motion and the CSS fallback switch at once.
   */
  transition?: number;
  /**
   * Called with the scene once it is created (on mount), and with null when
   * it is destroyed (on unmount). The way to reach the Scene object from a
   * component: `onscene: (s) => (penumbra = s)`.
   */
  onscene?: (scene: Scene | null) => void;
}

/**
 * Lights the `[data-depth]` elements under the node while it is mounted:
 * `<main use:scene={{ theme: "auto", night }}>`. The node is the scene's
 * `root`. `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`,
 * `grounded` and `floor` follow parameter changes (compared by value, so an
 * inline array in the markup is fine); the other options are read once.
 */
export function scene(
  node: HTMLElement,
  options: SceneActionOptions = {},
): ActionReturn<SceneActionOptions> {
  const { transition: _t, onscene: _o, ...initial } = options;
  const s = createScene({ ...initial, root: node });
  let current = options;
  current.onscene?.(s);

  return {
    update(next = {}) {
      const prev = current;
      current = next;
      // Svelte calls update whenever the parameter is a new object, and an
      // inline `{{ … }}` is new on every change of anything it reads: send
      // only what changed, by value, so an unchanged light list costs no
      // redraw (and doesn't restart an easing in flight).
      const changed = <K extends keyof SceneActionOptions>(key: K) =>
        JSON.stringify(next[key] ?? null) !== JSON.stringify(prev[key] ?? null);
      // Every update comes after the state the scene was created with, so
      // a transition applies to each of them.
      const ease = { duration: next.transition ?? 0 };
      if (next.lights && changed("lights")) s.setLights(next.lights, ease);
      if (next.light && changed("light")) s.setLight(next.light);
      // A preset applies on change only (createScene had the first one).
      if (next.preset && changed("preset")) s.setPreset(next.preset);
      if (next.theme && changed("theme")) s.setTheme(next.theme);
      if (next.quality && changed("quality")) s.setQuality(next.quality);
      if (next.bounce !== undefined && changed("bounce")) s.setBounce(next.bounce);
      if (next.night !== undefined && changed("night")) s.setNight(next.night, ease);
      if (changed("time")) s.setTime(next.time ?? null);
      if (next.grounded !== undefined && changed("grounded")) s.setGrounded(next.grounded);
      if (next.floor !== undefined && changed("floor")) s.setFloor(next.floor);
    },
    destroy() {
      s.destroy();
      current.onscene?.(null);
    },
  };
}

// --- use:depth -------------------------------------------------------------

export interface DepthActionOptions {
  /** Height in CSS px above the nearest lit ancestor (data-depth). */
  z: number;
  /** Surface material (data-material). Default "matte". */
  material?: MaterialName;
  /** Glow colour for material "emissive" (data-emission). */
  emission?: string;
  /** Re-read every frame: set while a CSS animation moves it (data-depth-animated). */
  animated?: boolean;
  /** The depth it rises to while hovered or keyboard-focused (data-depth-hover). */
  hover?: number;
  /** The depth it sinks to while pressed (data-depth-press). */
  press?: number;
  /** Cast the shadow of its letters ("text") or its image's alpha ("alpha") (data-depth-shape). */
  shape?: "text" | "alpha";
  /** A real light: true for its own colour, or a colour (data-light). */
  light?: boolean | string;
  /** A light hidden under it: true for its own colour, or a colour (data-backlight). */
  backlight?: boolean | string;
  /** Px of its edge that are round (data-bevel). */
  bevel?: number;
  /** The grain of its surface: "linen", "leather", "hammered", "ribbed" or "plaster", with "fine" or "coarse" (data-texture). */
  texture?: string;
  /** Its corners lift off what it lies on: how many px, and which, all by default ("12", "16 bottom right") (data-curl). */
  curl?: number | string;
  /** How many px they are up while it is hovered or focused (data-curl-hover). */
  curlHover?: number;
  /** It shines only while hovered, focused or pressed: true for its own colour, or a colour (data-light-hover). */
  lightHover?: boolean | string;
  /** How its light comes on: "fade", "bulb" or "neon", with a delay in ms and `view` to wait until it is on screen (data-light-start). */
  lightStart?: string;
  /** A selector for the control on the page that switches or dims it (data-light-switch). */
  lightSwitch?: string;
  /** Its light runs round it, once in so many seconds (data-light-chase). */
  lightChase?: number;
  /** Embossed text: true, or "engraved" (data-depth-text). */
  text?: boolean | "engraved";
}

/** Each option and the attribute it writes. */
const ATTRIBUTES: Record<keyof DepthActionOptions, string> = {
  z: "data-depth",
  material: "data-material",
  emission: "data-emission",
  animated: "data-depth-animated",
  hover: "data-depth-hover",
  press: "data-depth-press",
  bevel: "data-bevel",
  texture: "data-texture",
  curl: "data-curl",
  curlHover: "data-curl-hover",
  shape: "data-depth-shape",
  light: "data-light",
  backlight: "data-backlight",
  lightHover: "data-light-hover",
  lightStart: "data-light-start",
  lightSwitch: "data-light-switch",
  lightChase: "data-light-chase",
  text: "data-depth-text",
};

/**
 * Makes the node a lit element: `<div use:depth={{ z: 8, material: "gloss" }}>`,
 * or just `use:depth={8}`. Sets the engine's data attributes, updates them
 * when the parameter changes (an option that goes away removes its
 * attribute) and removes them all on destroy. `true` writes a bare
 * attribute (`data-light`); `false` and `undefined` write none.
 */
export function depth(
  node: HTMLElement,
  options: number | DepthActionOptions,
): ActionReturn<number | DepthActionOptions> {
  const apply = (next: number | DepthActionOptions) => {
    const o: Partial<DepthActionOptions> = typeof next === "number" ? { z: next } : next;
    for (const [key, name] of Object.entries(ATTRIBUTES)) {
      const v = o[key as keyof DepthActionOptions];
      const value = v === undefined || v === false ? null : v === true ? "" : String(v);
      // Write only on change: every write is a mutation the engine's
      // observer sees (and some of them trigger a rescan).
      if (value === null) {
        if (node.hasAttribute(name)) node.removeAttribute(name);
      } else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    }
  };
  apply(options);
  return {
    update: apply,
    destroy() {
      for (const name of Object.values(ATTRIBUTES)) node.removeAttribute(name);
    },
  };
}
