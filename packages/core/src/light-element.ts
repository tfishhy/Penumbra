/**
 * <penumbra-light>: a light in the markup, hung from the element it is in.
 *
 *   <div class="lamp">
 *     <penumbra-light type="beam" from="bottom" spread="60"></penumbra-light>
 *   </div>
 *
 * Its attributes are the light's fields, with dashes (`glare-size`,
 * `shadow-color`); `pattern` takes the pattern's name. Without an `at` it
 * hangs from its parent; directly in the body or a <penumbra-scene>, `x` and
 * `y` are places on the page. It draws nothing and takes no space, and the
 * light goes when it does. Every scene whose root it is in has it, after the
 * scene's own lights. `off` puts it out, and `switch="#lamp"` leaves that to
 * a control of the page's: a checkbox, a button with `aria-pressed`, a
 * <details>; a range input dims it.
 *
 * It tells scenes with an event on the document, `penumbra-lights`; they ask
 * each element for its `light`. So neither knows the other's code.
 */
import { type Light, type LightInput, resolveLight } from "./light.ts";
import { inStyle } from "./material.ts";
import { levelBy, matching, onControls } from "./switch.ts";

/** `glareSize` as an attribute: `glare-size`. */
type Dashed<S extends string> = S extends `${infer First}${infer Rest}`
  ? `${First extends Lowercase<First> ? First : `-${Lowercase<First>}`}${Dashed<Rest>}`
  : S;
type FieldOf<L> = L extends unknown ? keyof L & string : never;
type ValueOf<L, K> = L extends unknown ? (K extends keyof L ? L[K] : never) : never;
/** What of a field an attribute can say: words as they are, numbers also as text. */
type Said<V> =
  | Extract<V, string>
  | (Extract<V, number> extends never ? never : number | `${number}`);

/**
 * The attributes of <penumbra-light>: the fields of every kind of light,
 * with dashes, each checked. For JSX and templates; penumbra-light/react and
 * /vue tell their frameworks.
 */
export type PenumbraLightAttributes = {
  [K in FieldOf<Light> as K extends "pattern" | "dustPhase" | "chasePhase" ? never : Dashed<K>]?:
    | Said<ValueOf<Light, K>>
    | undefined;
} & {
  /** Its pattern's name. */
  pattern?: "window" | "blinds" | "leaves" | "water" | undefined;
  /** The rest of its pattern's fields (LightPattern). */
  "pattern-outline"?: string | undefined;
  "pattern-open"?: number | `${number}` | undefined;
  "pattern-size"?: number | `${number}` | undefined;
  "pattern-distance"?: number | `${number}` | undefined;
  "pattern-angle"?: number | `${number}` | undefined;
  "pattern-motion"?: number | `${number}` | undefined;
  /** Out. (In JSX, `off={undefined}` for on.) */
  off?: true | "" | undefined;
  /** A selector for the control that switches or dims it, or several (`#on, #dimmer`). */
  switch?: string | undefined;
};

const NUMBER = /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/;
/** "520 330" or "520, 330". */
const POINT = /^\s*(-?[\d.]+)(?:\s*,\s*|\s+)(-?[\d.]+)\s*$/;
/** Lights with no place on the page: nothing to hang. */
const EVERYWHERE = /^(directional|ambient|cursor|overhead|edge)$/;

/** The light that attributes describe; `parent` is what it hangs from unless they say. */
export function lightFrom(
  attributes: Iterable<{ name: string; value: string }>,
  parent: Element | null,
): LightInput | null {
  const light: Record<string, unknown> = {};
  const pattern: Record<string, unknown> = {};
  for (const { name, value } of attributes) {
    if (name === "off") return null;
    if (/^(id|class|style|slot|hidden|switch|data-.*|aria-.*|on.*)$/.test(name)) continue;
    const field = name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    const said = NUMBER.test(value) ? Number(value) : value;
    const [, part] = /^pattern(.*)$/.exec(field) ?? [];
    // pattern="blinds", and pattern-size and the rest of its fields.
    if (part !== undefined)
      pattern[part.toLowerCase() || "shape"] = part === "Outline" ? value : said;
    else light[field] = said;
  }
  if (pattern.shape || pattern.outline) light.pattern = pattern;
  // A spotlight's target may be a place on the page: "520 330".
  const [, x, y] = POINT.exec(String(light.target)) ?? [];
  if (x) light.target = { x: Number(x), y: Number(y) };
  light.type ??= "point";
  if (parent && light.at === undefined && !EVERYWHERE.test(String(light.type)))
    if (!/^(BODY|PENUMBRA-SCENE)$/.test(parent.tagName)) light.at = parent;
  return light as LightInput;
}

let told = false;
/** Tells the scenes, once for all the changes of one task. */
const tell = () => {
  if (told) return;
  told = true;
  queueMicrotask(() => {
    told = false;
    document.dispatchEvent(new Event("penumbra-lights"));
  });
};

/** `light` turned down to `k`: all it gives, on the page and in the air. */
export function dimmed(light: LightInput, k: number): LightInput {
  if (k >= 1) return light;
  const full = resolveLight(light);
  const out: Record<string, unknown> = { ...light };
  for (const field of ["strength", "intensity", "haze", "glare"] as const) {
    const v = (full as Partial<Record<typeof field, number>>)[field];
    if (v) out[field] = v * k;
  }
  return out as LightInput;
}

/** A colour of the page's: it changes with the page's theme. */
const OWN_COLOUR = /var\(--|currentcolor/i;
let themes: MutationObserver | null = null;
/** Reads the lights again when a class or an attribute of the page's changes. */
const watchTheme = () => {
  if (themes) return;
  // (Not for inline styles: the engine writes some there itself.)
  themes = new MutationObserver((all) => {
    if (all.some((r) => r.attributeName !== "style")) tell();
  });
  for (const el of [document.documentElement, document.body])
    themes.observe(el, { attributes: true });
};

const Base: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;

/** Those on the page now, for the scene: it may be in another bundle. */
const placed = () => {
  const page = globalThis as { penumbraLights?: Set<PenumbraLightElement> };
  page.penumbraLights ??= new Set();
  return page.penumbraLights;
};

export class PenumbraLightElement extends Base {
  #watch: MutationObserver | null = null;

  /** The light it is, or null while it is `off`. */
  get light(): LightInput | null {
    let attributes = [...this.attributes] as { name: string; value: string }[];
    if (attributes.some((a) => OWN_COLOUR.test(a.value))) {
      const style = getComputedStyle(this);
      attributes = attributes.map(({ name, value }) => ({ name, value: inStyle(value, style) }));
      watchTheme();
    }
    const home = this.getRootNode();
    const inner = home instanceof ShadowRoot ? home : null; // in a component
    const light = lightFrom(attributes, this.parentElement ?? inner?.host ?? null);
    // A selector there finds what is in there with it, or else on the page.
    if (light && inner)
      for (const field of ["at", "target"] as const) {
        const by = (light as Record<string, unknown>)[field];
        const el = typeof by === "string" && by !== "cursor" && matching(by, this)[0];
        if (el) (light as Record<string, unknown>)[field] = el;
      }
    const by = this.getAttribute("switch");
    if (!light || !by) return light;
    onControls(tell);
    const level = levelBy(by, this);
    return level > 0 ? dimmed(light, level) : null;
  }

  connectedCallback(): void {
    placed().add(this);
    this.style.display = "none";
    // Any attribute may be a field, also ones added to lights later.
    this.#watch = new MutationObserver(tell);
    this.#watch.observe(this, { attributes: true });
    tell();
  }

  disconnectedCallback(): void {
    placed().delete(this);
    this.#watch?.disconnect();
    tell();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "penumbra-light": PenumbraLightElement;
  }
}
