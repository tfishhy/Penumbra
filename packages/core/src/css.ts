/**
 * Lighting said in the stylesheet: `import { lightFromCss } from
 * "penumbra-light/css"`, then
 *
 *   .card        { --lit-depth: 12; --lit-material: gloss }
 *   .card:hover  { --lit-depth: 20 }
 *   @media (prefers-color-scheme: dark) { :root { --lit-night: 0.8 } }
 *
 *   lightFromCss(createScene());
 *
 * The engine looks for `[data-depth]` and never for properties: to ask every
 * element of a page for its style would cost each page that uses none. So this
 * is a layer on top, loaded by whoever wants it. It reads the page's rules,
 * takes the selectors of those that set a `--lit-` property, and writes what
 * the browser makes of them on the elements they pick, as the `data-`
 * attributes the engine knows. The browser does all the cascading: the
 * selectors only say where to look, so they may pick too many, never too few.
 *
 * What an element has in its markup stays: an attribute wins over the
 * stylesheet, as `style` does.
 *
 * When it looks again: when elements or attributes change (around them), when
 * a stylesheet comes or goes, when the window is resized (media queries), when
 * the scheme changes, when a transition or an animation of a `--lit-` property
 * runs (each frame), and, if a rule has `:hover` or the like, with the pointer
 * and the focus. Otherwise nothing runs. Rules in a stylesheet from another
 * origin can't be read, nor are shadow roots looked into.
 */
import { PRESET_NAMES, type PresetName } from "./presets.ts";
import type { Scene } from "./scene.ts";
import type { ThemeOption } from "./theme.ts";

const PREFIX = "--lit-";

/** A property's name (after `--lit-`) and the attribute it is written as. */
export const PROPERTIES: Readonly<Record<string, string>> = {
  depth: "data-depth",
  hover: "data-depth-hover",
  press: "data-depth-press",
  shape: "data-depth-shape",
  text: "data-depth-text",
  material: "data-material",
  emission: "data-emission",
  roughness: "data-roughness",
  metalness: "data-metalness",
  transmission: "data-transmission",
  bevel: "data-bevel",
  texture: "data-texture",
  light: "data-light",
  "light-hover": "data-light-hover",
  "light-start": "data-light-start",
  "light-switch": "data-light-switch",
  "light-chase": "data-light-chase",
  backlight: "data-backlight",
  glare: "data-glare",
  warmth: "data-warmth",
};

/** What `:root` can say of the whole scene. (Its `texture` is the page's own.) */
const SCENE = ["night", "time", "preset", "theme", "gloss", "transition"];

/**
 * Numbers: registered as such, the browser works out `calc()` and can animate
 * them. A registered number has to have a value everywhere: this one, for "not
 * set".
 */
const NUMBERS = ["depth", "hover", "press", "bevel"];
const UNSET = -99999;

/** A property's computed value as an attribute's, or null for none. */
export function attributeOf(raw: string): string | null {
  const v = raw.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (!v || v === "none" || v === String(UNSET)) return null;
  // (`auto`: the bare attribute, as for a light in the element's own colour.)
  return v === "auto" ? "" : v;
}

const STATES = "hover|active|focus-visible|focus-within|focus|target|checked|open|popover-open";
const STATE = new RegExp(`:(?:${STATES})(?![\\w-])`);
/**
 * A selector without what comes and goes with the pointer: `.card:hover`
 * picks what `.card` does, so the element is known before it is hovered.
 */
export function atRest(selector: string): string {
  return (
    selector
      // (Not hovered: may be so.)
      .replace(new RegExp(`:not\\([^()]*:(?:${STATES})(?![\\w-])[^()]*\\)`, "g"), ":is(*)")
      .replace(new RegExp(STATE, "g"), ":is(*)")
  );
}

/** A list of selectors as its parts: not cut at the commas in brackets. */
export function partsOf(list: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const c of list) {
    depth += "([".includes(c) ? 1 : ")]".includes(c) ? -1 : 0;
    if (c === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((s) => s.trim());
}

/** What the page's rules say about the lighting: where to look, and for what. */
interface Found {
  /** Every element that may have a `--lit-` property. */
  selector: string;
  /** Those for which that may change with the pointer or the focus; "" if none. */
  states: string;
  /**
   * The same, less those that change with their own state (`.card:hover`): with
   * that of another element (`.list:hover .card`), so any of them may.
   */
  far: string;
  /** Whether a change beside an element may be one to it (`.on + .card`). */
  around: boolean;
  /** The properties in use. */
  names: string[];
}

/** The part of the CSS object model that is read (nothing else, for the tests). */
interface Rule {
  selectorText?: string;
  style?: { cssText: string };
  cssRules?: ArrayLike<Rule>;
  styleSheet?: { cssRules: ArrayLike<Rule> } | null;
}

/** Collects the selectors of all rules with a `--lit-` property. */
export function findRules(sheets: Iterable<{ cssRules: ArrayLike<Rule> }>): Found {
  const all = new Set<string>(['[style*="--lit-"]']);
  const states = new Set<string>();
  const far = new Set<string>();
  const names = new Set<string>();
  const walk = (rules: ArrayLike<Rule>, within: string) => {
    for (const rule of Array.from(rules)) {
      // A nested rule's `&` is its parent; without one it is inside of it.
      const own = rule.selectorText;
      const selector =
        own === undefined || !within
          ? (own ?? within)
          : own.includes("&")
            ? own.replaceAll("&", `:is(${within})`)
            : `:is(${within}) ${own}`;
      const css = rule.style?.cssText ?? "";
      if (selector && css.includes(PREFIX)) {
        for (const [, name = ""] of css.matchAll(/--lit-([\w-]+)\s*:/g)) names.add(name);
        for (const part of partsOf(selector)) {
          const rest = atRest(part);
          all.add(rest);
          if (rest === part) continue;
          states.add(rest);
          // Whose state it is: the element's own, if no other comes after.
          if (/[\s>+~]/.test(part.slice(part.search(STATE)))) far.add(rest);
        }
      }
      if (rule.cssRules?.length) walk(rule.cssRules, selector);
      if (rule.styleSheet) open(rule.styleSheet, within);
    }
  };
  const open = (sheet: { cssRules: ArrayLike<Rule> }, within: string) => {
    try {
      walk(sheet.cssRules, within);
    } catch {
      // From another origin: it can't be read.
    }
  };
  for (const sheet of sheets) open(sheet, "");
  const selector = [...all].join();
  return {
    selector,
    states: [...states].join(),
    far: [...far].join(),
    around: /[+~]|:has\(|:(?:nth|first|last|only)-/.test(selector),
    names: [...names],
  };
}

export interface CssLighting {
  /** Look at the whole page again, for what nothing tells of (a far-off `:has()`). */
  refresh(): void;
  /** Stop, and take back the attributes written. */
  destroy(): void;
}

/** "600ms", "0.6s" or a bare number of ms. */
const msOf = (raw: string) => {
  const n = Number.parseFloat(raw) || 0;
  return /\ds$/.test(raw) && !raw.endsWith("ms") ? n * 1000 : n;
};

/**
 * Light the page by the `--lit-` properties in its stylesheets, now and as
 * they change. With a scene, `:root` may set the scene's own: `--lit-night`,
 * `--lit-time`, `--lit-preset`, `--lit-theme`, `--lit-gloss`, `--lit-texture`,
 * eased over `--lit-transition`.
 */
export function lightFromCss(scene?: Scene | null): CssLighting {
  const nothing = { refresh() {}, destroy() {} };
  if (typeof document === "undefined") return nothing;
  const top = document.documentElement;

  for (const name of [...Object.keys(PROPERTIES), ...SCENE]) {
    const number = NUMBERS.includes(name);
    try {
      // Not inherited: a card's height is not that of all that is in it.
      CSS.registerProperty({
        name: PREFIX + name,
        inherits: false,
        syntax: number ? "<number> | <length>" : "*",
        ...(number && { initialValue: String(UNSET) }),
      });
    } catch {
      // Registered already, by an earlier call.
    }
  }

  let found = findRules([]);
  let size = -1;
  /** How many rules there are: more of them were inserted, or a sheet was. */
  const sheets = () => [...document.styleSheets, ...document.adoptedStyleSheets];
  const count = () => {
    let n = 0;
    for (const sheet of sheets()) {
      n += 1e6;
      try {
        n += sheet.cssRules.length;
      } catch {}
    }
    return n;
  };

  // What was written, by element; anything else on it is the page's own.
  const written = new Map<Element, Map<string, string>>();
  const put = (el: Element, attribute: string, value: string | null) => {
    let mine = written.get(el);
    const was = mine?.get(attribute);
    // (Changed by the page since, or there before: it is the page's.)
    if ((el.getAttribute(attribute) ?? undefined) !== was) {
      mine?.delete(attribute);
      return;
    }
    if (value === (was ?? null)) return;
    if (value === null) {
      el.removeAttribute(attribute);
      mine?.delete(attribute);
      return;
    }
    if (!mine) {
      mine = new Map();
      written.set(el, mine);
    }
    mine.set(attribute, value);
    el.setAttribute(attribute, value);
  };

  const light = (el: Element) => {
    if (el === top) return;
    const style = getComputedStyle(el);
    const has = new Map<string, string | null>();
    for (const name of found.names)
      if (PROPERTIES[name]) has.set(name, attributeOf(style.getPropertyValue(PREFIX + name)));
    // A height that changes with `:hover` is gone to as one of the engine's
    // own (data-depth-hover) is, not jumped to: said to be the same hovered, it
    // is one of those that ease. Unless the page has a transition for it.
    if (
      has.get("depth") &&
      !has.get("hover") &&
      found.states &&
      el.matches(`:is(${found.states})`) &&
      !style.transitionProperty.includes(PREFIX)
    )
      has.set("hover", has.get("depth") ?? null);
    for (const [name, value] of has) put(el, PROPERTIES[name] as string, value);
    if (written.get(el)?.size === 0) written.delete(el);
  };

  // The scene's own, on :root. Told only of what has changed.
  let said: Record<string, string | null> = {};
  const lightScene = () => {
    if (!scene) return;
    const style = getComputedStyle(top);
    const now: typeof said = {};
    for (const name of [...SCENE, "texture"])
      now[name] = attributeOf(style.getPropertyValue(PREFIX + name));
    const first = Object.keys(said).length === 0;
    const changed = (name: string) => (now[name] ?? null) !== (said[name] ?? null);
    const ease = { duration: first ? 0 : msOf(now.transition ?? "") };
    const { theme, preset, time } = now;
    if (changed("theme") && theme && /^(light|dark|auto|page)$/.test(theme))
      scene.setTheme(theme as ThemeOption);
    if (changed("preset") && preset && (PRESET_NAMES as readonly string[]).includes(preset))
      scene.setPreset(preset as PresetName, ease);
    if (changed("time")) scene.setTime(time || null);
    if (changed("night")) scene.setNight(Number(now.night ?? 0) || 0, ease);
    if (changed("gloss") || changed("texture"))
      scene.setFloor({
        gloss: Number(now.gloss ?? 0) || 0,
        ...(now.texture && { texture: now.texture }),
      });
    said = now;
  };

  // --- When to look, and where ----------------------------------------------

  /** Where something changed since the last look; the document for everywhere. */
  const places = new Set<ParentNode>();
  /** Elements to look at in every frame: a `--lit-` property of theirs moves. */
  const moving = new Set<Element>();
  /** What the pointer and the focus went to and left. */
  const touched = new Set<Element>();
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(look);
  };
  const lookIn = (place: ParentNode | null) => {
    places.add(place?.isConnected ? place : document);
    schedule();
  };
  const everywhere = () => lookIn(document);

  const look = () => {
    frame = 0;
    const n = count();
    if (n !== size) {
      size = n;
      found = findRules(sheets() as unknown as Iterable<{ cssRules: ArrayLike<Rule> }>);
      places.add(document);
    }
    const els = new Set<Element>(moving);
    const all = places.has(document);
    for (const place of all ? [document] : places) {
      if (place instanceof Element && place.matches(found.selector)) els.add(place);
      for (const el of place.querySelectorAll(found.selector)) els.add(el);
    }
    // Those that had something, and may have it no more.
    if (places.size)
      for (const el of written.keys()) {
        if (!el.isConnected) written.delete(el);
        else if (all || [...places].some((p) => p.contains(el))) els.add(el);
      }
    if (touched.size && found.far)
      for (const el of document.querySelectorAll(found.far)) els.add(el);
    // (All that a hovered element is in is hovered.)
    for (const el of touched)
      for (let a: Element | null = el; a; a = a.parentElement)
        if (a.matches(found.states)) els.add(a);
    if (all || places.has(top)) lightScene();
    places.clear();
    touched.clear();
    for (const el of els) light(el);
    changes.takeRecords(); // (these were its own)
    if (moving.size) schedule();
  };

  const changes = new MutationObserver((records) => {
    for (const r of records) {
      const el = r.target as Element;
      if (r.type === "characterData") {
        // The text of a <style>: the same number of rules, maybe, and others.
        if (el.parentNode instanceof HTMLStyleElement) {
          size = -1;
          everywhere();
        }
      } else if (el.closest?.("head") || el instanceof HTMLStyleElement) {
        size = -1;
        everywhere();
      } else if (r.type === "attributes") {
        // An inline style matters if it has a property a rule may use. (One
        // that moves an element, at every frame, has none.)
        const inline = r.attributeName === "style";
        const css = inline ? `${r.oldValue}${el.getAttribute("style")}` : "";
        if (inline && !css.includes("--")) continue;
        // (The engine and its fallback write some of their own.)
        if (inline && !css.includes(PREFIX) && css.includes("--penumbra")) continue;
        if (r.attributeName?.startsWith("data-penumbra")) continue;
        lookIn(found.around ? el.parentElement : el);
      } else {
        const nodes = [...r.addedNodes, ...r.removedNodes];
        if (
          nodes.some(
            (n) => n instanceof Element && !("penumbraOverlay" in (n as HTMLElement).dataset),
          )
        )
          lookIn(el);
      }
    }
  });
  changes.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeOldValue: true,
  });

  const stop = new AbortController();
  const on = (target: EventTarget, types: string, then: (e: Event) => void) => {
    for (const type of types.split(" "))
      target.addEventListener(type, then, { capture: true, passive: true, signal: stop.signal });
  };
  on(window, "resize hashchange", everywhere);
  on(window.matchMedia("(prefers-color-scheme: dark)"), "change", everywhere);
  // (A stylesheet that has loaded has its rules only then.)
  on(document, "load", (e) => {
    if (e.target instanceof HTMLLinkElement) {
      size = -1;
      everywhere();
    }
  });
  on(
    document,
    "pointerover pointerout pointerdown pointerup pointercancel focusin focusout change toggle",
    (e) => {
      if (!found.states) return;
      const { target, relatedTarget } = e as PointerEvent;
      for (const el of [target, relatedTarget]) if (el instanceof Element) touched.add(el);
      schedule();
    },
  );
  // A transition of a --lit- property, or keyframes with one.
  const moves = (e: Event) => {
    const el = e.target;
    if (!(el instanceof Element)) return;
    const ours =
      e.type === "transitionrun"
        ? (e as TransitionEvent).propertyName.startsWith(PREFIX)
        : el
            .getAnimations()
            .some((a) =>
              (a.effect as KeyframeEffect | null)
                ?.getKeyframes()
                .some((k) => Object.keys(k).some((name) => name.startsWith(PREFIX))),
            );
    if (!ours) return;
    moving.add(el);
    schedule();
  };
  on(document, "transitionrun animationstart", moves);
  on(document, "transitionend transitioncancel animationend animationcancel", (e) => {
    const el = e.target as Element;
    if (!moving.has(el)) return;
    // (Another of its properties may still be on its way.)
    const still = el.getAnimations().some((a) => {
      const { transitionProperty } = a as CSSTransition;
      return a.playState === "running" && (transitionProperty ?? PREFIX).startsWith(PREFIX);
    });
    if (still) return;
    moving.delete(el);
    lookIn(el);
  });

  // At once: a page is lit from its first frame.
  places.add(document);
  look();

  return {
    refresh() {
      size = -1;
      everywhere();
    },
    destroy() {
      stop.abort();
      changes.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      for (const [el, mine] of written)
        for (const [attribute, value] of mine)
          if (el.getAttribute(attribute) === value) el.removeAttribute(attribute);
      written.clear();
    },
  };
}
