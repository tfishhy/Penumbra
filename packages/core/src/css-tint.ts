// The colour that lights lay over the page, without WebGPU, and by night on a dark page the
// light that they add. Loaded with css-covers.ts, with the first such light.

import type {
  FixedFrame,
  Half,
  INNER,
  LampView,
  LiveLight,
  PoolShape,
  ViewRect,
} from "./css-renderer.ts";
import type { Light } from "./light.ts";
import { parseColor } from "./material.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
type Tools = typeof INNER;

const round = (v: number) => Math.round(v * 10) / 10 + 0; // (never −0)
const a3 = (v: number) => Math.round(v * 1000) / 1000;

/** TINT_GAIN and TINT_MAX in shadows.wgsl. */
export const CSS_TINT_GAIN = 0.22;
export const CSS_TINT_MAX = 0.3;

/**
 * Coloured light without WebGPU (roadmap 20.2), the CSS twin of the
 * shader's hue veil: a warm lamp warms the page where its light lands. The
 * fallback can't multiply the page by a colour brighter than it in one
 * channel any more than the overlay can, so it is the same "over": a veil
 * in the light's chroma (its colour over its brightest channel) whose
 * opacity at a point is
 *   β = min(TINT_GAIN · intensity · E · saturation, TINT_MAX),
 * E the light's pool there (poolShapes), saturation = 1 − min/max of its
 * colour. White light tints nothing and adds no layer. One rule for a fixed
 * element (`[data-penumbra-tint]`, no pointer events, hidden from
 * assistive technology), each lamp a gradient in its own colour; several
 * lamps go over each other rather than summing their chromas as the GPU
 * does (red, green and blue overlapping come out a mix, not neutral). The
 * coloured lights' shadows are cut out of it (tintCuts), as on the GPU the
 * colour goes with the light. Night fades it out, as on the GPU, whose night
 * room carries the lamps' colour instead. A coloured sun (directional
 * light) tints the whole page evenly, E = 1 (roadmap 21.2).
 */
/**
 * The share of its veil each pool keeps for the others it is among. One lies
 * over the next, so four side by side covered the page four times, and what is
 * written there with it (labels at 2.5:1, where one light leaves them 3.8). The
 * GPU adds the light up first and gives the sum one limit. Here a pool counts
 * those near it, each by how far their reaches overlap: none that only touch,
 * all of one in the same place, and squared, as a pool is faint well before
 * its reach ends. A small one counts for as much of a large one as it covers of
 * it: a button that glows took half of the light of the lamp over the page. (The two halves of one tube are one light.)
 */
export function sharesOf(spreads: readonly PoolShape["spread"][]): number[] {
  return spreads.map(([x, y, r, of], i) => {
    let others = 0;
    spreads.forEach(([x2, y2, r2, of2], j) => {
      if (i !== j && r > 0 && r2 > 0 && !(of && of === of2))
        others +=
          Math.max(1 - Math.hypot(x2 - x, y2 - y) / (r + r2), 0) ** 2 * Math.min(r2 / r, 1) ** 2;
    });
    return 1 / (1 + others);
  });
}

/** What a tint layer hasn't: see its mask. */
export interface Holes {
  cuts: readonly ViewRect[];
  keeps: readonly ViewRect[];
  /** Shadows on what is kept. */
  inner?: readonly ViewRect[];
  /** What lies over all of them. */
  over?: readonly ViewRect[];
}

/** A colour ("r g b"), or one that moves, at an alpha of `a`. */
const shade = (rgb: string, a: number, moves: LiveLight["live"]) =>
  moves ? moves.shade(a) : `rgb(${rgb} / ${a3(a)})`;

export function tintLayer(
  tools: Tools,
  lights: readonly Light[],
  night: number,
  view: LampView,
  pointer: { x: number; y: number } | null,
  holes: Holes = { cuts: [], keeps: [] },
  frame?: FixedFrame,
  dark = 0,
  /** The night has the lamps' colour in it (css-room.ts). */
  room = false,
  /** Those there are besides. */
  all: readonly Light[] = [],
): string {
  const n = Math.min(Math.max(night, 0), 1);
  const darkness = tools.darkOf(lights, n);
  // On a dark page a night adds 1 − e^(−G·ΣE) of the light, and layers add up in full. So
  // lamps and what goes with the screen (a bar), a layer each, give what is left on average
  // beside the other: half of 1 + e^(−G·E), E some 0.2 of a bar by a lamp and 0.35 the other way.
  const others = all.filter(
    (l) => l.type !== "ambient" && l.type !== "directional" && !lights.includes(l),
  );
  const near = lights.some((l) => /overhead|edge/.test(l.type)) ? 0.35 : 0.2;
  const sum = others.reduce((sum, l) => sum + ("intensity" in l ? l.intensity : 0), 0);
  const left = (1 + Math.exp(-tools.gain * near * sum)) / 2;
  const veils = (shapes: readonly PoolShape[]) => {
    const out: string[] = [];
    // At night a lamp's light is added to a dark page, white or not. The GPU
    // adds it to the page as the night leaves it, b · room + light. Here the
    // night's layer lies over this one and dims it as well, by `kept` where the
    // light is r: so it is that much brighter.
    const added = tools.adds * n * Math.min(dark, 1);
    const kept = (r: number) => 1 - darkness * (1 - r);
    const saturationOf = ({ live: own, color }: PoolShape) =>
      own?.saturation ?? 1 - Math.min(...color) / Math.max(...color);
    const drawn = shapes.filter(
      (p) => Math.max(...p.color) > 0 && (saturationOf(p) > 0.01 || added > 0),
    );
    const shares = sharesOf(drawn.map((p) => p.spread));
    for (const [i, p] of drawn.entries()) {
      const [r, g, b] = p.color;
      const peak = Math.max(r, g, b);
      const share = shares[i] ?? 1;
      const saturation = saturationOf(p);
      const chroma = [r, g, b].map((c) => round((c / peak) * 255)).join(" ");
      // (On a dark page what the night adds is in the light's colour already, and
      // the day's veil goes, as in hue.wgsl. A light one has its colour from here.)
      const k = CSS_TINT_GAIN * p.intensity * saturation * (1 - n * (room ? 1 : Math.min(dark, 1)));
      out.unshift(
        p.make((e) => {
          const r = 1 - Math.exp(-tools.gain * p.intensity * e);
          const lit = p.gated ? 0 : (left * added * r) / kept(r);
          return shade(chroma, share * Math.min(k * e + lit, CSS_TINT_MAX), p.live);
        }),
      );
    }
    return out;
  };
  // By day a light with a reach is as bright all over it, by night it falls off within it.
  // One gradient has both its veils: it goes by the one there is more of.
  const [byNight, byDay] = [tools.adds * n * dark, CSS_TINT_GAIN * (1 - n * dark)];
  const falls = room ? n : byNight / Math.max(byNight + byDay, 1e-3);
  const shapes = tools.splitShapes(lights, view, pointer, frame, dark > 0 ? falls : n);
  const images = veils(shapes.page);
  const fixed = veils(shapes.fixed);
  // A coloured sun lights the whole page, so its veil is flat: the same β
  // with E = 1 (the GPU's pool for a directional light, roadmap 21.2). Over
  // the lamps' gradients (each lamp is painted over it, as it is nearer).
  for (const l of lights) {
    if (l.type !== "directional" || !(l.intensity > 0)) continue;
    const [r, g, b] = parseColor(l.color) ?? [1, 1, 1];
    const peak = Math.max(r, g, b);
    // A moon's light is added to a dark page as a lamp's is, but not that of
    // the theme's own sun, which sets.
    const moon =
      l.sets || (l as Half).gated
        ? 0
        : a3(tools.adds * n * Math.min(dark, 1) * (1 - Math.exp(-tools.gain * l.intensity)));
    if (moon > 0 && peak > 0) {
      const light = shade(
        [r, g, b].map((c) => round((c / peak) * 255)).join(" "),
        moon,
        (l as LiveLight).live,
      );
      images.push(`linear-gradient(${light}, ${light})`);
    }
    const own = (l as LiveLight).live;
    const saturation = own?.saturation ?? (peak > 0 ? 1 - Math.min(r, g, b) / peak : 0);
    if (saturation <= 0.01) continue;
    const chroma = [r, g, b].map((c) => round((c / peak) * 255)).join(" ");
    const a = a3(Math.min(CSS_TINT_GAIN * l.intensity * saturation * (1 - n), CSS_TINT_MAX));
    const veil = shade(chroma, a, own);
    if (a > 0) images.push(`linear-gradient(${veil}, ${veil})`);
  }
  if (!images.length && !fixed.length) return "";
  // The mask (tintCuts): layers listed top to bottom are the kept boxes, the
  // full layer, then the cuts. mask-composite works from the bottom up, each
  // layer onto the result below it: the cuts add into their union, the full
  // layer subtracts it (full minus the shadows), and each kept box adds back
  // its caster's face. Out of those faces the shadows on them are taken, and over
  // it all is what lies over them.
  const { cuts, keeps, inner = [], over = [] } = holes;
  const mask = inner.length
    ? tools.maskInTurn(over.map(tools.maskRect), inner, keeps, cuts)
    : cuts.length
      ? tools.maskInTurn([...over, ...keeps].map(tools.maskRect), cuts)
      : "";
  return `[data-penumbra-tint] { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;${tools.paintLayers(images)}${mask} }${frame && fixed.length ? tools.fixedPart("[data-penumbra-tint]", frame, tools.paintLayers(fixed)) : ""}`;
}
