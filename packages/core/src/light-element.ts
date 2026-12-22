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
  /** Out. (In JSX, `off={undefined}` for on.) */
  off?: true | "" | undefined;
  /** A selector for the control that switches or dims it, or several (`#on, #dimmer`). */
  switch?: string | undefined;
};

const NUMBER = /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/;
/** Lights with no place on the page: nothing to hang. */
const EVERYWHERE = /^(directional|ambient|cursor|overhead|edge)$/;

/** The light that attributes describe; `parent` is what it hangs from unless they say. */
export function lightFrom(
  attributes: Iterable<{ name: string; value: string }>,
  parent: Element | null,
): LightInput | null {
  const light: Record<string, unknown> = {};
  for (const { name, value } of attributes) {
    if (name === "off") return null;
    if (/^(id|class|style|slot|hidden|switch|data-.*|aria-.*|on.*)$/.test(name)) continue;
    const field = name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    light[field] =
      field === "pattern" ? { shape: value } : NUMBER.test(value) ? Number(value) : value;
  }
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

/** How far a control is turned up, 0..1; 1 for an element that has no state. */
export function levelOf(control: Element): number {
  const { type, checked, open, value, min, max } = control as HTMLInputElement & {
    open?: boolean;
  };
  if (/^(checkbox|radio)$/.test(type)) return +checked;
  if (type === "range" || type === "number") {
    // (Without min and max: 0 to 100, as the browser takes them.)
    const [from, to] = [Number(min || 0), Number(max || 100)];
    return Math.min(Math.max((Number(value) - from) / (to - from || 1), 0), 1);
  }
  for (const state of ["aria-pressed", "aria-checked", "aria-expanded"]) {
    const is = control.getAttribute(state);
    if (is !== null) return +(is === "true");
  }
  return typeof open === "boolean" ? +open : 1;
}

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

let controls: MutationObserver | null = null;
/** What each selector found: a control may come, or go, after its light. */
const wired = new Map<string, readonly Element[]>();
const find = (by: string): Element[] => {
  try {
    return [...document.querySelectorAll(by)];
  } catch {
    return []; // not a selector: the light is on
  }
};
/** The controls a light names; it is read again when one changes. */
function controlsOf(by: string): readonly Element[] {
  if (!controls) {
    controls = new MutationObserver(tell);
    for (const type of ["input", "change", "toggle"]) document.addEventListener(type, tell, true);
    // A form's reset changes its controls after the event.
    document.addEventListener("reset", () => setTimeout(tell), true);
    new MutationObserver(() => {
      for (const [by, was] of wired) {
        const is = find(by);
        if (is.length !== was.length || is.some((el, i) => el !== was[i])) return tell();
      }
    }).observe(document, { childList: true, subtree: true });
  }
  const found = find(by);
  wired.set(by, found);
  for (const control of found)
    controls.observe(control, {
      attributeFilter: ["aria-pressed", "aria-checked", "aria-expanded", "open", "value"],
    });
  return found;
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
    const light = lightFrom(attributes, this.parentElement);
    const by = this.getAttribute("switch");
    if (!light || !by) return light;
    // Several (`#on, #dimmer`) are wired in a row.
    const level = controlsOf(by).reduce((k, control) => k * levelOf(control), 1);
    return level > 0 ? dimmed(light, level) : null;
  }

  connectedCallback(): void {
    this.style.display = "none";
    // Any attribute may be a field, also ones added to lights later.
    this.#watch = new MutationObserver(tell);
    this.#watch.observe(this, { attributes: true });
    tell();
  }

  disconnectedCallback(): void {
    this.#watch?.disconnect();
    tell();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "penumbra-light": PenumbraLightElement;
  }
}
