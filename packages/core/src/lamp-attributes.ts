// Elements that are lights, as dom-sync reads them (data-light,
// data-backlight, data-light-hover, data-glare, data-warmth). Loaded with a
// page's first one.
import type { Lifts } from "./lift.ts";
import { colorsIn, inStyle, parseColor } from "./material.ts";
import { createMediaWatcher, type Media } from "./media-light.ts";
import type { Slab } from "./slab.ts";

export { createMediaWatcher };

type Rgb = [number, number, number];

/** What an element says about its light. */
export interface Lamp {
  /** The colour it shines: its own value, else the element's albedo. */
  light: Rgb;
  /** A second colour, at its right edge. */
  end: Rgb | null;
  /** data-backlight: it hides under the element instead of over it. */
  behind: boolean;
  /** It changes by itself (lift.ts): data-light-hover, -start, -switch, -chase, -colors. */
  moves: boolean;
  /**
   * A <video>, <img> or <canvas> with a bare data-light: it shines in the
   * average colour of what it shows (media-light.ts), re-sampled while live.
   */
  media: Media | null;
  /** data-glare: strength, then the halo's size and falloff if given. */
  glare: number[];
  /** data-warmth, 0..1. */
  warmth: number;
}

/** A 0..1 attribute value ("" or missing: 0; "" alone means fully on). */
function unitOf(value: string | undefined): number {
  if (value === undefined) return 0;
  if (value.trim() === "") return 1;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0;
}

const isMedia = (el: Element): el is Media =>
  el instanceof HTMLVideoElement ||
  el instanceof HTMLImageElement ||
  el instanceof HTMLCanvasElement;

export function readLamp(el: HTMLElement, style: CSSStyleDeclaration, albedo: Rgb): Lamp {
  // data-backlight: a light hidden under the element (an underglow); it
  // shines its own value, else the element's colour. data-light wins.
  const { light, backlight, lightHover, lightStart, lightSwitch, lightChase, lightColors } =
    el.dataset;
  const behind = light === undefined && backlight !== undefined;
  const value = light ?? backlight ?? lightHover ?? "";
  const [first, second] = colorsIn(inStyle(value, style));
  const [glare, ...halo] = el.dataset.glare?.trim().split(/\s+/) ?? [];
  return {
    light: parseColor(first) ?? albedo,
    end: parseColor(second),
    behind,
    moves:
      (light === undefined && !behind) ||
      (lightStart ?? lightSwitch ?? lightChase ?? lightColors) !== undefined,
    // (Its own colour until the first sample.)
    media: !value && isMedia(el) ? el : null,
    glare: [unitOf(glare), ...halo.map(Number)],
    warmth: unitOf(el.dataset.warmth),
  };
}

/** Puts the light on the element's slab as it is now. */
export function lampOn(slab: Slab, lamp: Lamp, el: HTMLElement, lifts: Lifts | null): void {
  const lit = (lamp.moves ? (lifts?.glow(el) ?? 0) : 1) * (slab.opacity ?? 1);
  // (One that is to come on is there from the start, at nothing: what it
  // needs is compiled by then.)
  if (!(lit > 0 || el.dataset.lightStart !== undefined)) return;
  const now = (rgb: Rgb) => (lamp.moves && lifts?.color(el, rgb)) || rgb;
  // Live colours go from its left edge to its right. One that runs round it
  // has the first alone: its outline comes back to where it began.
  const run = lamp.moves ? lifts?.run(el) : undefined;
  const hues = lamp.moves ? lifts?.hues(el) : undefined;
  slab.light = now(hues?.[0] ?? lamp.light);
  const end = hues ? (run === undefined ? hues[1] : null) : lamp.end;
  if (end) slab.lightEnd = now(end);
  if (lit < 1) slab.lightAmount = lit;
  if (run !== undefined) slab.lightRun = run;
  if (lamp.behind) slab.lightBehind = true;
  if (lamp.glare[0]) slab.lightGlare = lamp.glare;
  if (lamp.warmth > 0) slab.lightWarmth = lamp.warmth;
}
