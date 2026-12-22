/**
 * A custom element: `import "penumbra-light/element"`, then
 *
 *   <penumbra-scene theme="dark" quality="medium" night="0.6" transition="800">
 *     <div data-depth="8" class="card">…</div>
 *   </penumbra-scene>
 *
 * For pages without a framework (or with one that isn't React): the element
 * is the scene. It owns one `createScene({ root: this })` while it is in
 * the document and destroys it when it leaves, so the `[data-depth]`
 * elements inside it are lit. Its attributes are the scene's options, and
 * changing one updates the live scene, the way prop changes reach
 * React's <DepthProvider>:
 *
 *   theme       "light" | "dark" | "auto" | "page"   → setTheme
 *   quality     "low" | "medium" | "high" | "auto"   → setQuality
 *   texture     "linen", "fine leather"…: the page's own grain
 *   night       0..1 (present but empty: 1)          → setNight (eased)
 *   time        "17:30", "now", or "7 20" (the day passes with the scroll)
 *                                                    → setTime
 *   night-switch  a selector: the page's switch for the room's light.
 *               On, it is day; off, `night` (default 1). A slider: between
 *   preset      a preset name (presets.ts)           → setPreset (eased)
 *   gloss       0..1, the page's gloss               → setFloor({ gloss })
 *   css         present: lit by the `--lit-` properties in the page's
 *               stylesheets too (css.ts, loaded then)
 *   transition  ms: ease `night`, `preset` and `lights` changes (default 0)
 *
 * and the `lights` property (an array; attributes only carry strings) is
 * `setLights`, eased over `transition` too. `.scene` is the live Scene (null
 * while disconnected), for everything else.
 *
 * It also defines <penumbra-light>, a light placed in the markup
 * (light-element.ts), which works with any scene.
 *
 * Registration: importing the module defines <penumbra-scene>, unless the
 * name is taken already (a second copy of the library on the page, or the
 * app defined it first): then the import does nothing and the first
 * definition stays. `define()` does the same thing explicitly and is safe
 * to call any number of times. One design, both spellings: the import is
 * what pages want (`<script type="module" src=…/element.js>` and done),
 * and `define()` gives bundled apps a call that a tree-shaker can't drop.
 * (package.json lists this file under "sideEffects" for the same reason.)
 *
 * The element itself takes no part in layout: it is `display: contents`,
 * so its children lay out as if it weren't there (brief: the engine never
 * affects layout). It is a separate entry: none of this is in the core
 * bundle.
 */
import type { CssLighting } from "./css.ts";
import type { LightInput } from "./light.ts";
import { PenumbraLightElement } from "./light-element.ts";
import { PRESET_NAMES, type PresetName } from "./presets.ts";
import type { Quality } from "./quality.ts";
import { createScene, type Scene, type SceneOptions } from "./scene.ts";
import { levelBy, onControls } from "./switch.ts";
import type { ThemeOption } from "./theme.ts";

/** The tag `define()` (and the import) registers. */
export const TAG = "penumbra-scene";

const THEMES: readonly string[] = ["light", "dark", "auto", "page"] satisfies ThemeOption[];
const QUALITIES: readonly string[] = ["low", "medium", "high", "auto"] satisfies Quality[];

const theme = (v: string | null) => (v !== null && THEMES.includes(v) ? (v as ThemeOption) : null);
const quality = (v: string | null) => (v !== null && QUALITIES.includes(v) ? (v as Quality) : null);
const preset = (v: string | null) =>
  v !== null && (PRESET_NAMES as readonly string[]).includes(v) ? (v as PresetName) : null;
/** A number attribute in 0..1; `empty` for a bare attribute (`<… night>`). */
const unit = (v: string | null, empty: number) => {
  const n = v === "" ? empty : Number(v ?? Number.NaN);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : null;
};

// Server rendering (and Node tests) evaluate this module without a DOM: a
// class can't extend an HTMLElement that doesn't exist, so extend a stand-in
// there. It is never instantiated: nothing is defined without customElements.
const Base: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;

export class PenumbraSceneElement extends Base {
  /** The attributes the browser reports changes of (attributeChangedCallback). */
  static readonly observedAttributes = [
    "theme",
    "quality",
    "night",
    "night-switch",
    "time",
    "preset",
    "gloss",
    "texture",
    "transition",
    "css",
  ];

  #scene: Scene | null = null;
  #lights: readonly LightInput[] | null = null;
  #unwire: (() => void) | null = null;

  #css: CssLighting | null = null;

  /** With `css`: the stylesheets' own say, for as long as this scene lives. */
  #styled() {
    this.#css?.destroy();
    this.#css = null;
    const scene = this.#scene;
    const wanted = () => this.getAttribute("css") !== null;
    if (!scene || !wanted()) return;
    import("./css.ts").then(
      (m) => {
        // (Gone, or another scene, or loaded twice meanwhile.)
        if (this.#scene === scene && wanted() && !this.#css) this.#css = m.lightFromCss(scene);
      },
      (error: unknown) => console.warn("penumbra: lighting from CSS failed to load", error),
    );
  }

  /** The live scene while connected, else null. */
  get scene(): Scene | null {
    return this.#scene;
  }

  /** The lights given to the `lights` property, or null (the theme's or preset's rig). */
  get lights(): readonly LightInput[] | null {
    return this.#lights;
  }

  /**
   * Replace the lights (Scene.setLights, eased over `transition`). Kept
   * while disconnected and used when the scene is created. null clears the
   * stored list for the next connection; the live scene keeps what it shows
   * (it has no "back to the default rig" setter).
   */
  set lights(next: readonly LightInput[] | null) {
    this.#lights = next ?? null;
    if (this.#scene && next) this.#scene.setLights(next, this.#ease());
  }

  /** The `transition` attribute in ms (0 if absent or not a number). */
  #ease(): { duration: number } {
    const ms = Number(this.getAttribute("transition") ?? 0);
    return { duration: Number.isFinite(ms) && ms > 0 ? ms : 0 };
  }

  /** The page as a surface: this gloss, and the grain in `texture`. */
  #floor(gloss: number) {
    const texture = this.getAttribute("texture");
    return texture ? { gloss, texture } : { gloss };
  }

  /** `night` as it is now: less the light its switch lets in. Null: not given. */
  #night(): number | null {
    const by = this.getAttribute("night-switch");
    const night = unit(this.getAttribute("night"), 1);
    if (!by) return night;
    this.#unwire ??= onControls(() => {
      const now = this.#night();
      if (now !== null && now !== this.#shown) this.#scene?.setNight(now, this.#ease());
      this.#shown = now;
    });
    return (night ?? 1) * (1 - levelBy(by, this));
  }
  #shown: number | null = null;

  /** The scene's options from the attributes and `lights`, as of now. */
  #options(): SceneOptions {
    const options: SceneOptions = { root: this };
    const t = theme(this.getAttribute("theme"));
    if (t) options.theme = t;
    const q = quality(this.getAttribute("quality"));
    if (q) options.quality = q;
    const n = this.#night();
    this.#shown = n;
    if (n !== null) options.night = n;
    const time = this.getAttribute("time");
    if (time) options.time = time;
    const p = preset(this.getAttribute("preset"));
    if (p) options.preset = p;
    const g = unit(this.getAttribute("gloss"), 1);
    if (g !== null || this.getAttribute("texture")) options.floor = this.#floor(g ?? 0);
    if (this.#lights) options.lights = this.#lights;
    // fade-in="0" (or "false") shows the lighting at once; a number is the
    // fade's ms. Read when the scene starts (the fade only happens then).
    const f = this.getAttribute("fade-in");
    if (f !== null) {
      const ms = Number(f);
      options.fadeIn = f === "false" || !(ms > 0) ? false : ms;
    }
    return options;
  }

  connectedCallback(): void {
    // Set before the scene starts watching the subtree. Inline, so it holds
    // before any stylesheet loads; a page's own `display` rule loses to it
    // on purpose (a box here would move the lit content).
    this.style.display = "contents";
    // Moving the element (disconnect + connect) builds a fresh scene; the
    // first state is never eased, as with <DepthProvider>.
    this.#scene?.destroy();
    this.#scene = createScene(this.#options());
    this.#styled();
  }

  disconnectedCallback(): void {
    this.#scene?.destroy();
    this.#scene = null;
    this.#styled();
    this.#unwire?.();
    this.#unwire = null;
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    // Before connection (the parser sets attributes first) there is no
    // scene: #options() reads them when it is created.
    const scene = this.#scene;
    if (!scene || old === value) return;
    switch (name) {
      case "theme":
        // Removed: back to the default; an unknown value is ignored.
        if (value === null) scene.setTheme("light");
        else {
          const t = theme(value);
          if (t) scene.setTheme(t);
        }
        break;
      case "quality":
        if (value === null) scene.setQuality("auto");
        else {
          const q = quality(value);
          if (q) scene.setQuality(q);
        }
        break;
      case "night":
      case "night-switch": {
        // (A `night` that isn't a number changes nothing.)
        if (name === "night" && value !== null && unit(value, 1) === null) break;
        const n = this.#night() ?? 0;
        this.#shown = n;
        scene.setNight(n, this.#ease());
        break;
      }
      case "time":
        scene.setTime(value || null);
        break;
      case "preset": {
        // Removing it leaves the lights the preset gave (as setLights would).
        const p = preset(value);
        if (p) scene.setPreset(p, this.#ease());
        break;
      }
      case "gloss":
      case "texture": {
        const raw = this.getAttribute("gloss");
        const g = raw === null ? 0 : unit(raw, 1);
        if (g !== null) scene.setFloor(this.#floor(g));
        break;
      }
      case "css":
        this.#styled();
        break;
      // "transition" is read when a change arrives: changing it eases nothing.
    }
  }
}

/**
 * Register <penumbra-scene> (or another tag) unless that name is taken.
 * Returns the class the name ends up defined as, or undefined without
 * custom elements (server rendering). Safe to call repeatedly.
 */
export function define(tag: string = TAG): CustomElementConstructor | undefined {
  if (typeof customElements === "undefined") return undefined;
  const existing = customElements.get(tag);
  if (existing) return existing;
  // A constructor can be registered under one name only: other tags get
  // their own subclass.
  const element = tag === TAG ? PenumbraSceneElement : class extends PenumbraSceneElement {};
  customElements.define(tag, element);
  return element;
}

define();
if (typeof customElements !== "undefined" && !customElements.get("penumbra-light"))
  customElements.define("penumbra-light", PenumbraLightElement);

export type { PenumbraLightAttributes } from "./light-element.ts";
export { PenumbraLightElement };

declare global {
  interface HTMLElementTagNameMap {
    "penumbra-scene": PenumbraSceneElement;
  }
}
