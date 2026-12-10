import { type Light, shadowStep, skyShift } from "./light.ts";
import { lightThrough, MATERIAL_NAMES, MATERIALS, parseColor } from "./material.ts";
import type { Quality } from "./quality.ts";
import type { Renderer } from "./renderer.ts";
import type { BounceSettings } from "./shadow-pass.ts";

/**
 * The CSS fallback, for browsers without WebGPU: one generated stylesheet of
 * `box-shadow`s, and no JavaScript per frame.
 *
 * Why it can be faithful at all: the engine's shadow of a slab under a sun
 * is a Gaussian-blurred rounded rectangle, offset by the height gap ×
 * cot(elevation), darkening the page by `strength` where fully covered.
 * A CSS box-shadow is exactly that shape. With rgba(0, 0, 0, strength) it
 * darkens the same way. What CSS can't know is *what* the shadow falls on:
 * it always uses the gap to the element's lit parent (its own data-depth),
 * never the actual surface below. Lamps, cursor lights, highlights and
 * bounce light have no CSS equivalent; emissive elements get a coloured
 * glow shadow instead.
 *
 * Rules use `:where()` (zero specificity): a page's own `box-shadow` on an
 * element always wins over the fallback's.
 */

/** CSS blur radius for a Gaussian sigma (CSS defines blur as 2σ). */
const BLUR_PER_SIGMA = 2;
/** The glow's size around an emissive element, CSS px, at strength 1. */
const GLOW_PX = 28;

const round = (v: number) => Math.round(v * 10) / 10;
const NO_SHADOW = "0 0 #0000";

/**
 * The box-shadow list for an element `gap` px above its lit parent, made of
 * a material blocking `opacity` of the light: one shadow per directional or
 * ambient light. When nothing casts, a transparent shadow: unlike "none",
 * it is valid inside a list (the emissive rule appends its glow to it).
 */
export function cssShadow(gap: number, opacity: number, lights: readonly Light[]): string {
  if (!(gap > 0) || opacity <= 0) return NO_SHADOW;
  const layers: string[] = [];
  for (const l of lights) {
    if (l.type !== "directional" && l.type !== "ambient") continue; // no CSS equivalent
    const alpha = round(Math.min(l.strength * opacity, 1) * 100) / 100;
    if (alpha <= 0) continue;
    const [sx, sy] = l.type === "directional" ? shadowStep(l) : [0, skyShift(l)];
    const sigma = gap * (l.type === "directional" ? l.softness : l.spread);
    const blur = Math.max(sigma, 0.5) * BLUR_PER_SIGMA;
    // Over a white page, CSS's mix toward C equals the engine's multiply by C.
    const [r, g, b] = (parseColor(l.shadowColor) ?? [0, 0, 0]).map((c) => Math.round(c * 255));
    layers.push(
      `${round(sx * gap)}px ${round(sy * gap)}px ${round(blur)}px rgb(${r} ${g} ${b} / ${alpha})`,
    );
  }
  return layers.length ? layers.join(", ") : NO_SHADOW;
}

/** A depth value as written in the attribute, if it is a plain number. */
const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
const depthOf = (el: Element) => {
  const raw = (el.getAttribute("data-depth") ?? "").trim();
  return NUMBER.test(raw) ? raw : null;
};

/** Materials that let light through: their shadows need their own rules. */
const TRANSMISSIVE = MATERIAL_NAMES.filter((name) => lightThrough(MATERIALS[name]) > 0);

/**
 * The stylesheet for the depth/material pairs present on the page (depths
 * as plain-number strings, materials as written; others are ignored).
 * All rules have zero specificity, so order decides: plain depth rules
 * first, then the materials that override them.
 */
export function fallbackStylesheet(
  pairs: Iterable<readonly [depth: string, material: string]>,
  lights: readonly Light[],
  glow: number,
): string {
  const rules = [
    // Not inherited: a lit element's shadow must not leak to its children.
    '@property --penumbra-shadow { syntax: "*"; inherits: false; }',
    `:where([data-depth]) { box-shadow: var(--penumbra-shadow, ${NO_SHADOW}); }`,
  ];
  const depths = new Set<string>();
  const special: [string, (typeof TRANSMISSIVE)[number]][] = [];
  for (const [depth, material] of pairs) {
    if (!NUMBER.test(depth)) continue;
    depths.add(depth);
    const t = TRANSMISSIVE.find((name) => name === material);
    if (t) special.push([depth, t]);
  }
  for (const depth of depths) {
    rules.push(
      `:where([data-depth="${depth}"]) { --penumbra-shadow: ${cssShadow(Number(depth), 1, lights)}; }`,
    );
  }
  for (const [depth, material] of special) {
    const opacity = 1 - lightThrough(MATERIALS[material]);
    rules.push(
      `:where([data-depth="${depth}"][data-material="${material}"]) { --penumbra-shadow: ${cssShadow(Number(depth), opacity, lights)}; }`,
    );
  }
  if (glow > 0) {
    // Last, at the same (zero) specificity: emissive elements keep their
    // shadow and add the glow (its colour is set per element).
    const size = round(GLOW_PX * glow);
    rules.push(
      `:where([data-depth][data-material="emissive"]) { box-shadow: var(--penumbra-shadow, ${NO_SHADOW}), 0 0 ${size}px ${round(size / 6)}px var(--penumbra-glow, transparent); }`,
    );
  }
  return rules.join("\n");
}

export interface CssRendererOptions {
  root: Element;
  quality: Quality;
}

/** The CSS fallback renderer (see the top of this file). */
export function createCssRenderer(options: CssRendererOptions): Renderer {
  const { root } = options;
  let quality = options.quality;
  let lights: readonly Light[] = [];
  let glow = 1;
  let count = 0;
  let pairs = new Map<string, readonly [string, string]>();
  const glowing = new Set<HTMLElement>();

  const style = document.createElement("style");
  style.dataset.penumbraFallback = "";
  document.head.append(style);

  const write = () => {
    style.textContent = fallbackStylesheet(pairs.values(), lights, glow);
  };

  // Which depth/material pairs exist, and the glow colour of each emissive
  // element (its data-emission, or else its background colour: a style
  // read, not a layout read). Runs on DOM changes only.
  const scan = () => {
    const elements = [
      ...(root.matches("[data-depth]") ? [root] : []),
      ...root.querySelectorAll("[data-depth]"),
    ];
    count = elements.length;
    const next = new Map<string, readonly [string, string]>();
    const nowGlowing = new Set<HTMLElement>();
    for (const el of elements) {
      const depth = depthOf(el);
      if (depth === null) continue;
      const material = el.getAttribute("data-material") ?? "";
      next.set(`${depth}|${material}`, [depth, material]);
      if (material === "emissive" && el instanceof HTMLElement) {
        nowGlowing.add(el);
        const color = el.dataset.emission || getComputedStyle(el).backgroundColor;
        if (el.style.getPropertyValue("--penumbra-glow") !== color)
          el.style.setProperty("--penumbra-glow", color);
      }
    }
    for (const el of glowing) if (!nowGlowing.has(el)) el.style.removeProperty("--penumbra-glow");
    glowing.clear();
    for (const el of nowGlowing) glowing.add(el);
    const changed = next.size !== pairs.size || [...next.keys()].some((key) => !pairs.has(key));
    pairs = next;
    if (changed) write();
  };

  const observer = new MutationObserver(scan);
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-depth", "data-material", "data-emission"],
  });
  scan();
  write();

  return {
    setLights(next) {
      lights = next;
      write();
    },
    setQuality(next) {
      quality = next; // nothing to scale: the browser draws the shadows
    },
    setBounce(bounce: BounceSettings | null) {
      glow = bounce ? bounce.strength : 0;
      write();
    },
    setSlabs() {
      // Manual mode needs WebGPU: CSS can only light elements.
    },
    stats() {
      return {
        frames: 0,
        skippedFrames: 0,
        slabs: count,
        quality,
        level: quality === "auto" ? "medium" : quality,
        lightingSize: [0, 0] as const,
        effectsOff: [],
        drawInterval: 1,
        lastFrame: null,
        gpu: null,
      };
    },
    refresh: scan,
    destroy() {
      observer.disconnect();
      style.remove();
      for (const el of glowing) el.style.removeProperty("--penumbra-glow");
      glowing.clear();
    },
  };
}
