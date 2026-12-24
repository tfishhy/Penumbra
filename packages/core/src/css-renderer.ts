import { createDocumentAnchor } from "./anchor.ts";
import type { EdgeGlow, Glowing } from "./css-near.ts";
import type { Shine } from "./css-texture.ts";
import { hasComponents } from "./has-components.ts";
import {
  type AreaLight,
  type BeamLight,
  type CursorLight,
  type DirectionalLight,
  type EdgeLight,
  endOf,
  falloff,
  type Light,
  type LightShape,
  type OverheadLight,
  type PointLight,
  type SpotLight,
  shadowStep,
  skyShift,
  spotReach,
  type TubeLight,
} from "./light.ts";
import { areaShape, areaSize, edgeBar, tubeShape } from "./long-lights.ts";
import {
  inStyle,
  lightThrough,
  MATERIAL_NAMES,
  MATERIALS,
  parseColor,
  parseUnit,
  rgbaOf,
  shadowOpacity,
} from "./material.ts";
import type { Quality } from "./quality.ts";
import type { FrameStats, Renderer } from "./renderer.ts";
import { insideOf, scaleOf } from "./scroll-box.ts";
import { lampPool, lightPoint, POOL_SHARE, pointShadow } from "./shadow.ts";
import type { BounceSettings } from "./shadow-pass.ts";
import { METAL_FACE } from "./texture-names.ts";
import { PLAIN } from "./theme.ts";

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
 * never the actual surface below. Highlights and bounce light have no CSS
 * equivalent; emissive elements get a coloured glow shadow instead.
 *
 * Lamps (point, spot, area, tube and cursor lights) cast a different shadow
 * on every element, so they can't be one rule per depth: while any is on,
 * each lit element gets its own `--penumbra-lamp` (see lampShadow), from
 * its box measured once per layout change, not per frame. Edge
 * and overhead bars are lamps too (roadmap 8.2): fixed to the viewport, so
 * their shadows are repainted as the page scrolls.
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
 * How bright the fallback's lit edge is at a light's full strength: the
 * inset white line along the side facing the light (roadmap 11.1), the
 * engine's rim light (the bevel facing the light catches it) as CSS can
 * draw it. Faint, so it reads as an edge, not a border.
 */
export const EDGE_LIGHT = 0.4;

/** How well its edge catches light, next to gloss: the material's, set by its rule. */
const RIM = `var(--penumbra-rim, ${round((10 * MATERIALS.matte.rim) / MATERIALS.gloss.rim) / 10})`;

/** LIFT_MAX and LIFT_HEIGHT in shadows.wgsl. */
const LIFT_MAX = 0.12;
const LIFT_HEIGHT = 16;

/**
 * The sky's lift: on a dark page a raised top is lighter than the page, as it
 * sees more of the sky, and that shows its height better than its shadow does
 * (liftAt in shadows.wgsl). White at that opacity over the element's own
 * background, under what is written on it, by an inset shadow that fills it:
 * the same as the shader's screen, c + a·(1 − c).
 */
export function skyLift(z: number, lights: readonly Light[], opacity = 1): string {
  const lift = lights.reduce((sum, l) => sum + (l.type === "ambient" ? (l.lift ?? 0) : 0), 0);
  const a = opacity * Math.min(lift, 1) * LIFT_MAX * (1 - Math.exp(-z / LIFT_HEIGHT));
  if (!(z > 0) || !(a >= 0.002)) return NO_SHADOW;
  return `inset 0 0 0 100vmax rgb(255 255 255 / ${Math.round(a * 1000) / 1000})`;
}

/** Glass's edge, bright all round whatever the light (`fresnel`; steepest at the outline). */
const fresnelEdge = ({ fresnel, bevel }: { fresnel: number; bevel: number }) =>
  fresnel >= 0.1 ? `inset 0 0 ${bevel}px 1px rgb(255 255 255 / ${fresnel})` : NO_SHADOW;

/** A colour as light: over its brightest channel, "r g b". White if it says none. */
const chromaOf = (color: string | undefined) => {
  const c = parseColor(color) ?? [1, 1, 1];
  const peak = Math.max(...c);
  return c.map((v) => Math.round((255 * v) / (peak || 1))).join(" ");
};

/**
 * An inset highlight on the edge of an element facing a light whose shadow
 * falls along (dx, dy): an inset shadow shows on the side opposite its
 * offset, so a 1 px offset along the shadow's direction lights the edge
 * toward the light. None when the shadow falls straight down (an overhead
 * light lights no edge more than another). In the light's `color`, as bright as
 * that goes, times `rim` (a CSS number) if there is one.
 */
export function edgeLight(
  dx: number,
  dy: number,
  strength: number,
  color?: string,
  rim = "",
): string | null {
  const len = Math.hypot(dx, dy);
  const alpha = round(Math.min(EDGE_LIGHT * strength, 1) * 100) / 100;
  if (len < 0.05 || alpha <= 0) return null;
  // A line of about a pixel: most of the engine's 1.5 px bevel is too steep to
  // face the light, or too flat to differ from the top.
  return `inset ${round((1.2 * dx) / len)}px ${round((1.2 * dy) / len)}px 1px rgb(${chromaOf(color)} / ${rim ? `calc(${alpha} * ${rim})` : alpha})`;
}

/**
 * A round edge (data-bevel; bevel.wgsl) `bevel` px wide, under a light whose
 * shadow falls along (dx, dy): light inside the edge that faces it, shade
 * inside the far one. Cut in (`side` −1), the other way round.
 */
export function roundEdge(
  bevel: number,
  dx: number,
  dy: number,
  strength: number,
  side = 1,
): string[] {
  const len = Math.hypot(dx, dy);
  if (!(bevel > 0) || len < 0.05 || strength <= 0) return [];
  const at = (k: number) =>
    `inset ${round((k * bevel * dx) / len)}px ${round((k * bevel * dy) / len)}px ${round(bevel * 0.8)}px`;
  const alpha = (k: number) => round(Math.min(k * strength, 1) * 100) / 100;
  return [
    `${at(0.4 * side)} rgb(255 255 255 / ${alpha(0.8)})`,
    `${at(-0.4 * side)} rgb(0 0 0 / ${alpha(0.6)})`,
  ];
}

/**
 * The box-shadow list for an element `gap` px above its lit parent, made of
 * a material blocking `opacity` of the light: one shadow per directional or
 * ambient light. When nothing casts, a transparent shadow: unlike "none",
 * it is valid inside a list (the emissive rule appends its glow to it).
 */
export function cssShadow(
  gap: number,
  opacity: number,
  lights: readonly Light[],
  tint: GlassTint | null = null,
  edges = true,
  bevel = 0,
): string {
  // Cut in (a depth below 0): what is lit in there is the shadow its opening
  // would cast on its floor (well.wgsl), and an inset shadow is all but that.
  const inset = gap < 0 ? "inset " : "";
  if (inset) {
    gap = -gap;
    opacity = 1;
    tint = null;
  }
  if (!(gap > 0) || opacity <= 0) return NO_SHADOW;
  const layers: string[] = [];
  // The key light (the strongest sun) lights the edge facing it.
  const key = lights
    .filter((l): l is DirectionalLight => l.type === "directional")
    .reduce<DirectionalLight | null>((a, l) => (!a || l.strength > a.strength ? l : a), null);
  const [ex, ey] = key ? shadowStep(key) : [0, 0];
  // (In a hole it is the far wall that faces the light.)
  const edge = key && edgeLight(inset ? -ex : ex, inset ? -ey : ey, key.strength, key.color, RIM);
  for (const l of lights) {
    if (l.type !== "directional" && l.type !== "ambient") continue; // no CSS equivalent
    const alpha = round(Math.min(l.strength * opacity, 1) * 100) / 100;
    if (alpha <= 0) continue;
    const [sx, sy] = l.type === "directional" ? shadowStep(l) : [0, skyShift(l)];
    const sigma = gap * (l.type === "directional" ? l.softness : l.spread);
    const blur = Math.max(sigma, 0.5) * BLUR_PER_SIGMA;
    // Over a white page, CSS's mix toward C equals the engine's multiply by
    // C; coloured glass mixes toward its own colour (GlassTint).
    layers.push(
      `${inset}${round(sx * gap)}px ${round(sy * gap)}px ${round(blur)}px rgb(${shadowRgb(l.shadowColor, tint)} / ${alpha})`,
    );
  }
  if (edges && edge && layers.length) layers.push(edge); // after the shadows
  if (key && layers.length) layers.push(...roundEdge(bevel, ex, ey, key.strength, inset ? -1 : 1));
  return layers.length ? layers.join(", ") : NO_SHADOW;
}

// How beams are drawn (beam-image.ts): loaded with the page's first one,
// and until then a beam isn't drawn.
let beams: typeof import("./beam-image.ts") | null = null;
export const loadBeams = async (): Promise<void> => {
  [beams] = await Promise.all([import("./beam-image.ts"), loadLong()]);
};
/** The shadows of what is long, or as wide as an element that glows. */
let long: typeof import("./stretched.ts") | null = null;
const loadLong = async () => {
  long = await import("./stretched.ts");
};

/** Colours that move by themselves (css-live.ts), loaded with the first light that has them. */
let live: typeof import("./css-live.ts") | undefined;
/** A light and the property its colour is in. */
type LiveLight = Light & { live?: import("./css-live.ts").Live };
const HAS_ENDS = /tube|area|beam/;
/** A light in its moving colour, `behind` of the way to its far end. */
const moving = (l: Light, behind: number): LiveLight => {
  const raw = `${l.colors} ${l.colorsPeriod ?? 12}`;
  const colour = live?.liveColour(raw, HAS_ENDS.test(l.type) ? behind : 0, true);
  return colour ? { ...l, live: colour } : l;
};

/**
 * A light of two colours in the one between them: here a light's colour is
 * worked out once, not for each pixel. Mixed as light (see ends.wgsl).
 */
const oneColor = (l: Light): Light => {
  // (Of colours that flow along it, the one in its middle.)
  if (l.colors && live) return moving(l, 0.5);
  const [a, b] = [parseColor(l.color), parseColor(endOf(l))];
  if (!a || !b) return l;
  const mean = a.map((v, i) => Math.round(255 * Math.sqrt((v * v + (b[i] ?? v) ** 2) / 2)));
  return { ...l, color: `rgb(${mean.join(" ")})` };
};

/** Lights the fallback draws per element: lamps at a point on the page. */
export type Lamp =
  | PointLight
  | SpotLight
  | AreaLight
  | TubeLight
  | BeamLight
  | CursorLight
  | OverheadLight
  | EdgeLight;
export const isLamp = (l: Light): l is Lamp =>
  l.type === "point" ||
  l.type === "spot" ||
  l.type === "area" ||
  l.type === "tube" ||
  (l.type === "beam" && !!beams) ||
  l.type === "cursor" ||
  l.type === "overhead" ||
  l.type === "edge";

/** The viewport: its scroll position and size, CSS px. */
export interface LampView {
  scrollX: number;
  scrollY: number;
  width: number;
  height: number;
  /**
   * How far the layer reaches past the viewport on each side (CSS px; 0 by
   * default): the bars' gradients start that far out (roadmap 25.1).
   */
  margin?: number;
  /** How far it is night, 0..1 (lampShadow). */
  night?: number;
  /** The elements that are lights: what else lights the room by night. */
  more?: readonly Light[] | undefined;
  /** Those that cast their shadows of the night in a layer of their own. */
  casts?: ((l: Light) => boolean) | undefined;
}

/**
 * The frame of a layer's fixed part (roadmap 26.1): the viewport itself, so
 * what is drawn in it doesn't change when the page scrolls.
 */
export interface FixedFrame {
  /** The viewport, at scroll 0, with the part's `margin` past its edges. */
  view: LampView;
  /** The pointer in the fixed part's px, null when there is none. */
  pointer: { x: number; y: number } | null;
}

/** Lights fixed to the viewport rather than placed on the page. */
const fixedToView = (l: Light) => l.type === "cursor" || l.type === "overhead" || l.type === "edge";

/**
 * The rule for a layer's fixed part: a child of the layer's element that
 * holds what follows the viewport (a cursor's or a bar's pool), while the
 * layer itself scrolls with the page. Its layer's mask applies to it too,
 * and a mask of a masked element multiplies: a pool of the page leaves
 * (1 − D) of a layer, one of the viewport (1 − F), and both together
 * (1 − D)·(1 − F), which is what one mask with the union of both pools
 * (source-over) leaves. So splitting the pools changes no pixel, and
 * neither part's rule changes on scroll.
 */
const fixedPart = (selector: string, frame: FixedFrame, declarations: string) =>
  `\n${selector} > div { position: fixed; inset: ${-(frame.view.margin ?? 0)}px;${declarations} }`;

/** Beams are pictures with a place and a size (beamImage), which only the shorthands take. */
const placed = (layers: readonly string[]) => layers.some((l) => l.startsWith("url("));
/** The declaration that paints these layers, the first on top. */
const paintLayers = (layers: readonly string[]) =>
  layers.length ? ` background${placed(layers) ? "" : "-image"}: ${layers.join(", ")};` : "";

/** A mask that cuts the union of `pools` out of the whole layer. */
const cutPools = (pools: readonly string[]) =>
  placed(pools)
    ? ` mask: linear-gradient(#000, #000) subtract, ${pools.map((p) => `${p} add`).join(", ")};`
    : pools.length
      ? ` mask-image: linear-gradient(#000, #000), ${pools.join(", ")}; mask-composite: subtract${", add".repeat(pools.length)};`
      : "";

/** An element's box to cut out of a layer: what glows isn't dimmed by it. */
const hole = (r: ViewRect) => {
  const { image, position, size } = maskRect(r);
  return `${image} ${position} / ${size} no-repeat`;
};

/** An element as the lamps see it: its box (document px) and heights. */
export interface LampBox {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  /** Its top's height above the page, and the height of what it rests on. */
  z: number;
  receiverZ: number;
  /** How much light its material blocks, 0..1. */
  opacity: number;
  /** Its corner radius in px (the top-left one), 0 or absent for square. */
  radius?: number;
  /** All four, if they aren't alike: from the top left, clockwise. */
  radii?: readonly number[] | undefined;
  /** Coloured glass: its shadow's tint (glassShade); `opacity` is then max(b). */
  tint?: GlassTint | null;
  /** Px of its edge that are round (data-bevel). */
  bevel?: number;
  /** How well its edge catches light (its material's `rim`); gloss's by default. */
  rim?: number;
  /** Turned about its middle, radians clockwise; its sizes are those before. */
  turn?: number;
  /** What the lists it is in show, document px: left, top, right, bottom. */
  clip?: readonly [number, number, number, number] | undefined;
}

/** An RGB triple, 0..1. */
type Rgb = readonly [number, number, number];

/**
 * How a coloured glass's shadow is drawn in CSS (stained glass, roadmap
 * 24.1). On the GPU, glass with transmission t and hue f (its colour divided
 * by its brightest channel, glassFilter() in common.wgsl) blocks
 * b = 1 − t·f of the light per channel, and the page under its shadow is
 * multiplied by 1 − s·b, where s is the shadow's coverage × the light's
 * strength. Red glass blocks little red and most green and blue: a red
 * shadow.
 *
 * A box-shadow can't multiply; it mixes the page P toward its colour C by
 * its alpha a: P·(1 − a) + C·a. Choosing a = s·max(b) and, per channel,
 * C = P·(1 − w) + S·w with w = b / max(b) (S the light's shadow colour,
 * black by default) gives P·(1 − s·b) + S·s·b, the GPU's multiply plus the
 * shadow colour where it blocks, for the page colour P. So `opacity` (the
 * stylesheet's share of the light blocked) becomes max(b), and `weight`
 * says how much of that each channel takes. Clear or grey glass: w = 1
 * everywhere, C = S, the plain shadow.
 */
export interface GlassTint {
  /** b / max(b) per channel. */
  weight: Rgb;
  /** The page colour the shadow falls on. */
  page: Rgb;
}

/**
 * A glass element's shadow share and tint: `opacity` is its material's
 * share of the light blocked (1 − transmission), `albedo` its colour, `page`
 * the page's. No tint for an opaque element, an emitter, or a colour with no
 * visible hue (min/max ≥ 0.9, as isTintedGlass in slab.ts).
 */
export function glassShade(
  opacity: number,
  albedo: Rgb | null,
  page: Rgb,
): { opacity: number; tint: GlassTint | null } {
  if (!albedo || opacity >= 1 || opacity <= 0) return { opacity, tint: null };
  const max = Math.max(...albedo);
  if (!(max > 0) || Math.min(...albedo) / max >= 0.9) return { opacity, tint: null };
  const t = 1 - opacity;
  const b = albedo.map((c) => 1 - t * (c / max)) as unknown as Rgb;
  const most = Math.max(...b);
  return { opacity: most, tint: { weight: b.map((v) => v / most) as unknown as Rgb, page } };
}

/** A shadow layer's colour as CSS "r g b": the light's shadow colour, tinted by glass. */
function shadowRgb(
  shadowColor: string | undefined,
  tint: GlassTint | null | undefined,
  night = 0,
): string {
  // (By night it is only the lack of a light, and has no colour: black.)
  const s = (parseColor(shadowColor) ?? [0, 0, 0]).map((v) => v * (1 - Math.min(night, 1)));
  const c = tint
    ? s.map((v, i) => {
        const w = tint.weight[i] ?? 1;
        return (tint.page[i] ?? 1) * (1 - w) + v * w;
      })
    : s;
  return c.map((v) => Math.round(v * 255)).join(" ");
}

/**
 * The box-shadow list one element casts under the lamps: the engine's
 * point-light shadow (pointShadow) turned into CSS. The shadow is the
 * element scaled by s about the lamp's footprint, so in CSS terms it moves
 * by the centre's shift and grows by a spread (the smaller of the two
 * sides' growth, since CSS spread is the same on all sides). Its darkness
 * fades with the lamp's falloff, and for a spotlight with its cone, both
 * taken at the element. `pointer` is the cursor in document px.
 * Overhead and edge bars run along a viewport edge (edgeBar), so they need
 * `view`: each element is lit from the bar's nearest point, as on the GPU.
 */
export function lampShadow(
  box: LampBox,
  lights: readonly Light[],
  pointer: readonly [number, number] | null,
  view: LampView | null = null,
): string {
  const cutIn = box.z < box.receiverZ;
  // A hole's opening, casting on its floor: the light in it (see cssShadow).
  if (cutIn) box = { ...box, z: box.receiverZ, receiverZ: box.z, opacity: 1, tint: null };
  if (!(box.z > box.receiverZ) || box.opacity <= 0) return NO_SHADOW;
  const layers: string[] = [];
  const edges: string[] = []; // lit edges, after the shadows
  const shows = (box.rim ?? MATERIALS.gloss.rim) / MATERIALS.gloss.rim;
  for (const l of lights) {
    if (!isLamp(l)) continue;
    const extended = stretchedLayers(l, box, view, (day) =>
      nightShadow(day, l, box, lights, pointer, view),
    );
    if (extended) {
      const rgb = shadowRgb(l.shadowColor, box.tint, view?.night);
      let mx = 0;
      let my = 0;
      for (const layer of extended.layers) {
        const a = round(layer.alpha * 100) / 100;
        mx += layer.dx / extended.layers.length;
        my += layer.dy / extended.layers.length;
        if (a <= 0 || cutIn) continue;
        layers.push(
          `${round(layer.dx)}px ${round(layer.dy)}px ${round(layer.sigma * BLUR_PER_SIGMA)}px ${round(layer.spread)}px rgb(${rgb} / ${a})`,
        );
      }
      // (A hole: one for them all. Each inset would darken what the others light.)
      const [first] = extended.layers;
      if (cutIn && first && extended.alpha >= 0.005)
        layers.push(
          `inset ${round(mx)}px ${round(my)}px ${round(first.sigma * BLUR_PER_SIGMA)}px ${round(-first.spread)}px rgb(${rgb} / ${round(Math.min(extended.alpha, 0.999) * 100) / 100})`,
        );
      const side = cutIn ? -1 : 1;
      const edge = edgeLight(side * mx, side * my, shows * l.strength * extended.reach, l.color);
      if (edge) edges.push(edge);
      edges.push(...roundEdge(box.bevel ?? 0, mx, my, l.strength * extended.reach, side));
      continue;
    }
    // Lamps, spots and the cursor: a point light.
    let at: readonly [number, number];
    if (l.type === "cursor") {
      if (!pointer) continue;
      at = pointer;
    } else if (l.type === "point" || l.type === "spot") at = [l.x, l.y];
    else if (beams && l.type === "beam") at = beams.beamPoint(l, box.cx, box.cy);
    else continue;
    const size = l.size;
    const cast = pointShadow(
      { lx: at[0], ly: at[1], height: l.height, size },
      { ...box, radius: 0 },
      box.z,
      box.receiverZ,
    );
    if (!cast) continue;
    // The light's reach where the shadow meets the element (on the GPU each
    // pixel darkens by the reach there, and the part of a shadow that shows
    // is the part touching its caster; its far end, for a high element
    // under a low bar, can lie past the light's reach).
    let reach =
      beams && l.type === "beam"
        ? beams.beamReach(l, box.cx, box.cy)
        : falloff(Math.hypot(box.cx - at[0], box.cy - at[1]), l.radius);
    if (l.type === "spot") reach *= spotReach(l, box.cx, box.cy, box.receiverZ);
    const alpha = a3(
      nightShadow(Math.min(l.strength * box.opacity * reach, 1), l, box, lights, pointer, view),
    );
    if (alpha <= 0) continue;
    const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
    const side = cutIn ? -1 : 1;
    const edge = edgeLight(
      side * (cast.cx - box.cx),
      side * (cast.cy - box.cy),
      shows * l.strength * reach,
      l.color,
    );
    if (edge) edges.push(edge);
    edges.push(
      ...roundEdge(box.bevel ?? 0, cast.cx - box.cx, cast.cy - box.cy, l.strength * reach, side),
    );
    layers.push(
      `${cutIn ? "inset " : ""}${round(cast.cx - box.cx)}px ${round(cast.cy - box.cy)}px ${round(cast.sigma * BLUR_PER_SIGMA)}px ${round(side * spread)}px rgb(${shadowRgb(l.shadowColor, box.tint, view?.night)} / ${alpha})`,
    );
  }
  layers.push(...edges);
  return layers.length ? layers.join(", ") : NO_SHADOW;
}

/**
 * How dark a lamp's shadow is by night, where by day it is `day` (0..1). At night
 * the lamps are what lights the room, so what one of them doesn't reach is as dark
 * as the room without it (nightShade in night.wgsl):
 *   1 − room(E − e) / room(E),   room(E) = floor + (1 − floor)(1 − e^(−2E)),
 * E all the light at the element, e this lamp's, and the floor what our night leaves.
 * Both where the shadow comes out from under it, at its edge away from the lamp: in
 * the middle of a wide card it is far brighter, and the shadow was nearly black.
 */
export function nightShadow(
  day: number,
  of: Light,
  box: LampBox,
  lights: readonly Light[],
  pointer: readonly [number, number] | null,
  view: LampView | null,
): number {
  const night = Math.min(view?.night ?? 0, 1);
  if (!(night > 0)) return day;
  if (view?.casts?.(of)) return day * (1 - night);
  let { cx, cy } = box;
  const foot = footOf(of, box, pointer, view);
  if (foot) {
    const [dx, dy] = [cx - foot.lx, cy - foot.ly];
    const out = Math.min(box.halfW / Math.abs(dx), box.halfH / Math.abs(dy));
    if (out < Infinity) [cx, cy] = [cx + out * dx, cy + out * dy];
  }
  let [all, own] = [0, 0];
  for (const l of [...lights, ...(view?.more ?? [])]) {
    let e = l.type === "ambient" ? l.strength * NIGHT_SKY : l.intensity;
    if (isLamp(l)) {
      e *= landing(l, cx, cy, pointer, view);
      // (Within its radius it falls off by the inverse square as well.)
      if (l.radius > 0 && l.type !== "beam")
        e *= landing(
          // (Not the cone of a spotlight twice.)
          l.type === "spot" ? ({ ...l, type: "point", radius: 0 } as Light) : { ...l, radius: 0 },
          cx,
          cy,
          pointer,
          view,
        );
    }
    all += e;
    if (l === of) own = e;
  }
  const room = (e: number) => 1 - CSS_NIGHT_DARK * Math.exp(-NIGHT_GAIN * e);
  const share = 1 - room(all - own) / room(all);
  return day * (1 - night) + share * box.opacity * night;
}

const LAYER = /(^|, )(inset )?(-?[\d.]+)px (-?[\d.]+)px( [\d.]+px)?( -?[\d.]+px)?/g;
/**
 * A list of shadows for an element turned by `angle` (radians, clockwise). The
 * browser turns an element's shadow with it, and light doesn't turn: each
 * offset is turned back.
 */
export function turnBack(list: string, angle: number): string {
  if (!angle) return list;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return list.replace(LAYER, (_, sep, inset = "", x, y, blur = "", spread = "") => {
    const [dx, dy] = [Number(x), Number(y)];
    return `${sep}${inset}${round(dx * c + dy * s)}px ${round(dy * c - dx * s)}px${blur}${spread}`;
  });
}

/** The shadows of a list as letters can cast them: no edges inside, and no spread. */
export function inkShadow(list: string): string {
  const layers = list
    .split(/, (?![^(]*\))/)
    .filter((l) => l !== NO_SHADOW && !l.startsWith("inset"))
    .map((l) => l.replace(LAYER, (_, sep, _in, x, y, blur = "") => `${sep}${x}px ${y}px${blur}`));
  return layers.join(", ") || NO_SHADOW;
}

/** How far a style turns its element, radians clockwise. */
export function turnOf(style: Pick<CSSStyleDeclaration, "transform" | "rotate">): number {
  const [, a, b] = /^matrix\(([^,]+), ([^,]+)/.exec(style.transform) ?? [];
  const [, deg = "0"] = /^(-?[\d.]+)deg$/.exec(style.rotate) ?? [];
  const turn = (a ? Math.atan2(Number(b), Number(a)) : 0) + (Number(deg) * Math.PI) / 180;
  return Math.abs(turn) < 0.002 ? 0 : turn;
}

/**
 * The shape of a light with extent, in document px less (ox, oy): undefined for
 * one without, null for a bar whose place isn't known (it needs `view`).
 */
function longShape(l: Light, view: LampView | null) {
  const at = (shape: LightShape, size: number, height: number, radius: number, ox = 0, oy = 0) => ({
    shape,
    size,
    height,
    radius,
    ox,
    oy,
  });
  if (l.type === "area") return at(areaShape(l), areaSize(l), l.height, l.radius);
  if (l.type === "tube") return at(tubeShape(l), l.size, l.height, l.radius);
  if (l.type !== "overhead" && l.type !== "edge") return undefined;
  const bar = view && edgeBar(l.type === "overhead" ? "top" : l.side, l.offset, view);
  if (!view || !bar) return null;
  const shape = { ...bar, halfWidth: 0 };
  return at(shape, l.size, l.height, l.radius, view.scrollX, view.scrollY);
}

/**
 * Where a lamp lights an element from, as a point light: itself, or the point of
 * a tube, a panel, a bar or a beam that is nearest to it. Document px.
 */
export function footOf(
  l: Light,
  { cx, cy }: LampBox,
  pointer: readonly [number, number] | null,
  view: LampView | null,
): { lx: number; ly: number; height: number; size: number } | null {
  const long = longShape(l, view);
  if (long === null || !isLamp(l)) return null;
  if (long) {
    const [x, y] = lightPoint(long.shape, [cx - long.ox, cy - long.oy]);
    return { lx: x + long.ox, ly: y + long.oy, height: long.height, size: long.size };
  }
  const at =
    l.type === "cursor"
      ? pointer
      : l.type === "beam"
        ? beams?.beamPoint(l, cx, cy)
        : "x" in l
          ? ([l.x, l.y] as const)
          : null;
  return at ? { lx: at[0], ly: at[1], height: l.height, size: l.size } : null;
}

/**
 * A light with extent's shadow layers for `lampShadow` (stretchedShadow),
 * with the light's reach at the element; null for lights without extent
 * (lamps, spots, the cursor), which keep the point model. Overhead and edge
 * bars sit in viewport px, so the element is taken there too (needs `view`).
 */
function stretchedLayers(
  l: Light,
  box: LampBox,
  view: LampView | null,
  /** How dark the whole shadow is where by day it is `alpha`. (Not each layer: they lie over each other.) */
  dark = (alpha: number) => alpha,
): { layers: import("./stretched.ts").ShadowLayer[]; reach: number; alpha: number } | null {
  const shaped = longShape(l, view);
  if (shaped === null || (shaped && !long)) return { layers: [], reach: 0, alpha: 0 };
  if (!shaped) return null;
  const { shape, size, height, ox, oy, radius } = shaped;
  const local = { cx: box.cx - ox, cy: box.cy - oy, halfW: box.halfW, halfH: box.halfH };
  const [qx, qy] = lightPoint(shape, [local.cx, local.cy]);
  const reach = falloff(Math.hypot(local.cx - qx, local.cy - qy), radius);
  const alpha = Math.min(dark(Math.min(l.strength * box.opacity * reach, 1)), 1);
  if (alpha <= 0) return { layers: [], reach, alpha };
  // Where the light's reach falls off along the shadow (25.3: "Clear" past
  // a tube's end), tiles at one darkness each would show as steps: the
  // overlapping layers, a blur apart, fade in small steps instead. Probed
  // a box length out along the element's offset from the light.
  let tile = true;
  if (radius > 0) {
    const d = Math.hypot(local.cx - qx, local.cy - qy) || 1;
    const out = 2 * Math.max(local.halfW, local.halfH);
    const fx = local.cx + ((local.cx - qx) / d) * out;
    const fy = local.cy + ((local.cy - qy) / d) * out;
    const [rx, ry] = lightPoint(shape, [fx, fy]);
    tile = falloff(Math.hypot(fx - rx, fy - ry), radius) > 0.5 * reach;
  }
  const layers = long?.stretchedShadow(
    shape,
    Math.max(height, 1),
    Math.max(size, 0),
    local,
    box.z,
    box.receiverZ,
    alpha,
    tile,
  );
  // On the GPU a shadow is weighted by the light's reach where it lands,
  // so a long shadow fades toward its far end as it leaves the light's
  // radius (roadmap 17.1: hidden until the pools dimmed the page around
  // it). Each layer takes the reach where it shows instead of the
  // element's: at the middle of its visible part, along its offset from
  // the element (the part under the element is never painted, 24.2). Its
  // darkness is then the GPU's there, about half a layer's change off at
  // its two ends.
  if (layers && radius > 0)
    for (const layer of layers) {
      const d = Math.hypot(layer.dx, layer.dy);
      const [ux, uy] = d > 0 ? [layer.dx / d, layer.dy / d] : [0, 0];
      const e = Math.abs(local.halfW * ux) + Math.abs(local.halfH * uy);
      const lo = Math.max(d - e - layer.spread, Math.min(e, d + e + layer.spread));
      const mid = (lo + d + e + layer.spread) / 2;
      const px = local.cx + ux * mid;
      const py = local.cy + uy * mid;
      const [qx2, qy2] = lightPoint(shape, [px, py]);
      const at = falloff(Math.hypot(px - qx2, py - qy2), radius);
      layer.alpha = Math.min(layer.alpha * (at / reach), 0.999);
    }
  return { layers: layers ?? [], reach, alpha };
}

/** A depth value as written in the attribute, if it is a plain number. */
const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
/**
 * What a page says of every `div` isn't meant for the layers. (First in the
 * document and stronger than that; their own rules come after it.)
 */
const LAYERS_BARE =
  "[data-penumbra-layers] :where(div) { all: initial; display: block; visibility: inherit; pointer-events: none }\n";

/** A height in the page's stylesheet: `var(--raise)`. */
const isToken = (depth: string | null) => !!depth?.includes("var(");
const depthOf = (el: Element) => {
  let raw = (el.getAttribute("data-depth") ?? "").trim();
  if (isToken(raw)) raw = inStyle(raw, getComputedStyle(el)).trim();
  return NUMBER.test(raw) ? raw : null;
};

/** A reflection's opacity at gloss 1, touching the surface (REFLECT_MAX in reflect.wgsl). */
const REFLECT_MAX = 0.45;
/** px of height at which a reflection is half as strong (REFLECT_FADE). */
const REFLECT_FADE = 64;
/** How far below, and how blurred, per px of height (REFLECT_DROP, REFLECT_BLUR). */
const REFLECT_DROP = 0.75;
const REFLECT_BLUR = 0.35;

/**
 * A glossy page without WebGPU (roadmap 14.3): an element's reflection as
 * one more box-shadow, in its own background colour, dropped 0.75 × its
 * height and blurred with it, as faint as on the GPU (gloss × 0.45 / (1 +
 * gap / 64)). A box-shadow is drawn only outside its box, so like the GPU's
 * reflection it shows below the element, not under it. Null for an element
 * with no background (nothing to reflect) or a flat one.
 */
export function cssReflection(gap: number, gloss: number, background: string): string | null {
  const c = rgbaOf(background);
  if (!c) return null;
  const [r, g, b] = c.map((v) => Math.round(v * 255));
  const a = (gloss * REFLECT_MAX * c[3]) / (1 + gap / REFLECT_FADE);
  if (!(gap > 0) || a < 0.005) return null;
  const blur = 2 * (1 + REFLECT_BLUR * gap);
  return `0 ${round(REFLECT_DROP * gap)}px ${round(blur)}px rgb(${r} ${g} ${b} / ${Math.round(a * 1000) / 1000})`;
}

/** An element that is a light, and its halo (css-glow.ts): over its shadow, which it outshines. */
const LIGHT = ":is([data-light], [data-backlight], [data-light-hover])";
const HALO = `var(--penumbra-light, ${NO_SHADOW}), `;

/** The darkest of a list of shadows (without spread) as a filter, for a shape. */
const dropShadow = (list: string) => {
  const alpha = (l: string) => Number(/([\d.]+)\)$/.exec(l)?.[1]) || 0;
  const most = list
    .split(/, (?![^(]*\))/)
    .reduce((a, b) => (alpha(b) > alpha(a) ? b : a), NO_SHADOW);
  return `drop-shadow(${most})`;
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
  glossy = false,
  shining = false,
  near = false,
): string {
  const list = [...pairs];
  // With lamps on, each element's own lamp shadow goes first in its list;
  // on a glossy page its reflection (cssReflection) goes over everything,
  // as on the GPU: a reflection isn't dimmed by the element's shadow.
  const lamp =
    (glossy ? `var(--penumbra-reflection, ${NO_SHADOW}), ` : "") +
    (near || lights.some(isLamp) ? `var(--penumbra-lamp, ${NO_SHADOW}), ` : "");
  // Last, so under the rest: what the element itself looks like.
  const edged = [...new Set(list.map(([, m]) => m))].filter(
    (m): m is (typeof MATERIAL_NAMES)[number] => Object.hasOwn(MATERIALS, m) && m !== "matte",
  );
  const face =
    (edged.some((m) => MATERIALS[m].fresnel >= 0.1) ? `, var(--penumbra-edge, ${NO_SHADOW})` : "") +
    (skyLift(100, lights) === NO_SHADOW ? "" : `, var(--penumbra-lift, ${NO_SHADOW})`);
  const rules = [
    // Not inherited: a lit element's shadow must not leak to its children.
    '@property --penumbra-shadow { syntax: "*"; inherits: false; }',
    '@property --penumbra-lamp { syntax: "*"; inherits: false; }',
    '@property --penumbra-ink { syntax: "*"; inherits: false; }',
    '@property --penumbra-rim { syntax: "*"; inherits: false; }',
    '@property --penumbra-edge { syntax: "*"; inherits: false; }',
    '@property --penumbra-lift { syntax: "*"; inherits: false; }',
    ...(glossy ? ['@property --penumbra-reflection { syntax: "*"; inherits: false; }'] : []),
    `:where([data-depth]) { box-shadow: ${lamp}var(--penumbra-shadow, ${NO_SHADOW})${face}; }`,
    ...(shining
      ? [
          '@property --penumbra-light { syntax: "*"; inherits: false; }',
          `:where([data-depth]${LIGHT}) { box-shadow: ${HALO}${lamp}var(--penumbra-shadow, ${NO_SHADOW}); }`,
        ]
      : []),
  ];
  const liftOf = (z: number, opacity = 1) => {
    const lift = skyLift(z, lights, opacity);
    return lift === NO_SHADOW ? "" : ` --penumbra-lift: ${lift};`;
  };
  const depths = new Set<string>();
  const special: [string, (typeof TRANSMISSIVE)[number]][] = [];
  for (const [depth, material] of list) {
    if (!NUMBER.test(depth)) continue;
    depths.add(depth);
    const t = TRANSMISSIVE.find((name) => name === material);
    if (t) special.push([depth, t]);
  }
  for (const depth of depths) {
    rules.push(
      `:where([data-depth="${depth}"]) { --penumbra-shadow: ${cssShadow(Number(depth), 1, lights)};${liftOf(Number(depth))} }`,
    );
  }
  for (const m of edged) {
    const of = MATERIALS[m];
    const edge = of.fresnel >= 0.1 ? ` --penumbra-edge: ${fresnelEdge(of)};` : "";
    rules.push(
      `:where([data-material="${m}"]) { --penumbra-rim: ${Math.round((100 * of.rim) / MATERIALS.gloss.rim) / 100};${edge} }`,
    );
  }
  // Letters that cast shadows (data-depth-shape="text", roadmap 12.3): the
  // GPU casts the glyphs; a box-shadow would cast the element's box (a grey
  // slab behind a heading). text-shadow casts the glyphs, with the same sun
  // and sky layers (they have no spread, so they are valid text-shadows);
  // the lit edge is an inset box-shadow and has no text equivalent.
  for (const depth of depths) {
    const shadow = cssShadow(Number(depth), 1, lights, null, false);
    const letters = `[data-depth="${depth}"][data-depth-shape="text"]`;
    rules.push(
      `:where(${letters}) { box-shadow: none; text-shadow: var(--penumbra-ink, ${shadow}); }`,
    );
    if (shining)
      rules.push(
        `:where(${letters}${LIGHT}) { text-shadow: ${HALO}var(--penumbra-ink, ${shadow}); }`,
      );
    // Icons and pictures by their shape, the same way: a box-shadow drew a
    // square behind them. Only the darkest of the list, the sun's: filters
    // chain, so a second would also be a shadow of the first.
    const shape = `[data-depth="${depth}"][data-depth-shape="alpha"]:is(img, svg)`;
    const drop = `var(--penumbra-ink, ${dropShadow(shadow)})`;
    rules.push(`:where(${shape}) { box-shadow: none; filter: ${drop}; }`);
    if (shining)
      rules.push(
        `:where(${shape}${LIGHT}) { filter: var(--penumbra-light, brightness(1)) ${drop}; }`,
      );
  }
  // Only its border (data-depth-shape="frame"): css-outline.ts draws that.
  rules.push(`:where([data-depth][data-depth-shape="frame"]:not(${LIGHT})) { box-shadow: none; }`);
  if (shining)
    rules.push(
      `:where([data-depth][data-depth-shape="frame"]${LIGHT}) { box-shadow: ${HALO}${NO_SHADOW}; }`,
    );
  for (const [depth, material] of special) {
    const opacity = 1 - lightThrough(MATERIALS[material]);
    rules.push(
      `:where([data-depth="${depth}"][data-material="${material}"]) { --penumbra-shadow: ${cssShadow(Number(depth), opacity, lights)};${liftOf(Number(depth), opacity)} }`,
    );
  }
  if (glow > 0 || special.some(([, m]) => m === "emissive")) {
    // Last, at the same (zero) specificity: emissive elements glow (their
    // colour is set per element) and cast nothing: their own light is where a
    // shadow would fall (shadowOpacity).
    const size = round(GLOW_PX * glow);
    const list =
      glow > 0
        ? // Close by, and faint and far, as bounce light spreads.
          `0 0 ${size}px ${round(size / 6)}px var(--penumbra-glow, transparent), 0 0 ${round(3.6 * size)}px ${round(1.8 * size)}px color-mix(in srgb, var(--penumbra-glow, transparent) ${round(40 * Math.min(glow, 1))}%, transparent)`
        : NO_SHADOW;
    rules.push(`:where([data-depth][data-material="emissive"]) { box-shadow: ${list}; }`);
    if (shining)
      rules.push(
        `:where([data-depth][data-material="emissive"]${LIGHT}) { box-shadow: ${HALO}${list}; }`,
      );
  }
  rules.push(
    `@media ${PLAIN} { :where([data-depth]) { box-shadow: none; text-shadow: none; filter: none; } }`,
  );
  return rules.join("\n");
}

/** The lamps' light added to a dark page by day (DAY_ADD in shadows.wgsl). */
export const CSS_DAY_ADD = 0.08;
/** How dark a night room gets without WebGPU, at night 1 with no fill. */
export const CSS_NIGHT_DARK = 0.88;
/** NIGHT_GAIN in shadows.wgsl, NIGHT_SKY and NIGHT_ADD in night.wgsl. */
const NIGHT_GAIN = 2;
const NIGHT_SKY = 1.2;
const NIGHT_ADD = 0.25;

/**
 * How much the night takes away where no lamp is, 0..1: the room is as bright as
 * the engine's (nightRoom in night.wgsl), and this is 1 − that.
 */
function darkOf(lights: readonly Light[], night: number): number {
  // What fills the room without a lamp (E in shadows.wgsl): the sky by its
  // strength, a moon by how bright it is.
  let fill = 0;
  for (const l of lights) {
    if (l.type === "ambient") fill += l.strength * NIGHT_SKY;
    else if (l.type === "directional") fill += l.intensity;
  }
  return round(night * CSS_NIGHT_DARK * Math.exp(-NIGHT_GAIN * fill) * 100) / 100;
}

/**
 * Night without WebGPU (roadmap 12.5): one rule for a fixed layer over the
 * page (`html::after`, no pointer events) in a deep blue-black (twice as bright,
 * it was a blue fog over a dark page, 9 11 19 where WebGPU leaves 5 5 5), as opaque as
 * the room is dark, with each lamp's pool cut out of it. The pools are
 * radial gradients in a mask: the full layer minus the union of the pools
 * (mask-composite: subtract over add). Sky (ambient) and moonlight
 * (directional) fill the room, so the layer is thinner where they are
 * strong, as on the GPU. Pools are those of the day (poolShapes), in the layer's
 * px (`view`); with `frame` those fixed to the screen go in the layer's fixed
 * part instead (fixedPart), so the rule holds while the page scrolls.
 * Empty when night is 0.
 */
export function nightLayer(
  lights: readonly Light[],
  night: number,
  view: LampView,
  pointer: { x: number; y: number } | null,
  frame?: FixedFrame,
  glowing: readonly ViewRect[] = [],
): string {
  if (!(night > 0)) return "";
  const n = Math.min(night, 1);
  const dark = darkOf(lights, n);
  // Each lamp takes it off again where its light lands, on the same curve.
  const cut = (shapes: readonly PoolShape[]) =>
    shapes.map((p) =>
      p.make((e) => `rgb(0 0 0 / ${a3(1 - Math.exp(-NIGHT_GAIN * p.intensity * e))})`),
    );
  const shapes = splitShapes(lights, view, pointer, frame, n);
  const pools = cut(shapes.page);
  const fixed = cut(shapes.fixed);
  const paint = ` background: rgb(3 4 8 / ${dark});`;
  const split = frame && fixed.length > 0;
  const rule = `:where(html)::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;${split ? "" : paint}${cutPools([...pools, ...glowing.map(hole)])} }`;
  return split
    ? rule + fixedPart('[data-penumbra-layer="night"]', frame, paint + cutPools(fixed))
    : rule;
}

/** A part of a light, `of` which it is one. */
type Half = Light & { of?: Light; gated?: boolean };
/** A tube that goes from one colour to another as two of one each; others as `oneColor`. */
const halvesOf = (l: Light): Light[] => {
  const end = l.colors && live ? l.color : endOf(l);
  if (l.type !== "tube" || !end) return [oneColor(l)];
  const [x, y] = [(l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2];
  const { colorEnd: _, ...one } = l;
  const halves: Half[] = [
    { ...one, x2: x, y2: y, of: l },
    { ...one, x1: x, y1: y, color: end, of: l },
  ];
  return l.colors && live ? halves.map((half, i) => moving(half, i ? 0.8 : 0.2)) : halves;
};
/** Lights that need beam-image.ts: their pools are pictures, or their shadows long. */
const DRAWN = /beam|spot|tube|area|overhead|edge/;
const hasGlare = (l: Light) =>
  l.type !== "ambient" && l.type !== "directional" && (l.glare ?? 0) > 0;
const hasHaze = (l: Light) => l.type !== "ambient" && (l.haze ?? 0) > 0 && l.intensity > 0;
const hasPattern = (l: Light) => l.type !== "ambient" && !!l.pattern;
/** Each stop's paint for a pool E there (an alpha in some colour). */
type Paint = (e: number) => string;
/** A positioned light's pool as CSS gradients (see poolShapes). */
export interface PoolShape {
  /** min(intensity, 1) */
  i: number;
  /** Its intensity, uncapped (the GPU's l.color.w). */
  intensity: number;
  /** Its colour, "r g b" in 0..255. */
  rgb: string;
  /** Its colour, 0..1. */
  color: readonly [number, number, number];
  /** How much redder it gets as it fades (`warmth`). */
  warmth: number;
  /** The gradient, each stop painted for its E. */
  make: (paint: Paint) => string;
  /** Its middle, in the layer's px, how far it reaches from there, and the light it is a part of. */
  spread: readonly [x: number, y: number, reach: number, of?: Light | undefined];
  /** Its colour, if that moves. */
  live?: LiveLight["live"];
  /** By night it comes through its pattern, elsewhere (css-pattern.ts). */
  gated?: boolean | undefined;
  /** How hazy the air is that it lights. */
  haze: number;
  /** The light, if it is a beam. */
  beam?: BeamLight;
  /** One that lights only so far to each side: what is beside it is in its shadow. */
  cut?: { light: BeamLight | SpotLight; make: PoolShape["make"] };
}
const a3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The pools of the positioned lights (lamps, spots, panels, tubes, the
 * cursor, overhead and edge bars) as CSS gradients in viewport px, E at
 * each stop being how much of the light lands there: its reach window if
 * it has a `radius`, else the inverse-square law of a point `height` px up
 * (lampPool). Shared by the day pool (poolLayer) and the coloured light
 * (tintLayer).
 */
function poolShapes(
  lights: readonly Light[],
  view: LampView,
  pointer: { x: number; y: number } | null,
  night = 0,
): PoolShape[] {
  const pools: PoolShape[] = [];
  // E at STOPS × the outer distance, written as alpha stops (× weight later).
  const STOPS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 1];
  // Stops in px, or with `total`, in % of it (an ellipse's stops are
  // measured along each axis in proportion).
  const profile =
    (l: Lamp, near: number, far: number, at: (d: number) => number, total = 0) =>
    (paint: Paint) =>
      STOPS.map((t) => {
        const d = t * far;
        const e = t === 1 ? 0 : Math.min(at(d), 1) * falloff(d, l.radius);
        const pos = total > 0 ? `${round(((near + d) / total) * 100)}%` : `${round(near + d)}px`;
        return `${paint(e)} ${pos}`;
      }).join(", ");
  // How far a pool reaches: its radius, or where the inverse-square law
  // has fallen to ~1 % (4 heights).
  const outer = (l: Lamp) => (l.radius > 0 ? l.radius : 4 * Math.max(l.height, 1));
  // At night a lamp falls off by that law within its reach as well (nightPool).
  const law = (l: Lamp) => (d: number) =>
    l.radius > 0 ? 1 - night * (1 - lampPool(d, l.height)) : lampPool(d, l.height);
  for (const l of lights) {
    if (!isLamp(l) || !(l.intensity > 0)) continue;
    const i = Math.min(l.intensity, 1);
    let make: (paint: Paint) => string;
    let cone: ((paint: Paint) => string) | undefined;
    // (Beams and bars at the edge: no middle, and near no other light.)
    let spread: PoolShape["spread"] = [0, 0, 0];
    if (l.type === "beam") {
      const draw = beams;
      if (!draw) continue;
      make = (paint) => draw.beamImage(l, l.x - view.scrollX, l.y - view.scrollY, paint);
    } else if (l.type === "point" || l.type === "cursor") {
      const p =
        l.type === "point"
          ? l
          : pointer && { x: pointer.x + view.scrollX, y: pointer.y + view.scrollY };
      if (!p) continue;
      const r = outer(l);
      spread = [p.x - view.scrollX, p.y - view.scrollY, r];
      const stops = profile(l, 0, r, law(l));
      const at = `${round(p.x - view.scrollX)}px ${round(p.y - view.scrollY)}px`;
      make = (paint) => `radial-gradient(circle ${round(r)}px at ${at}, ${stops(paint)})`;
    } else if (l.type === "spot") {
      const draw = beams;
      if (!draw) continue; // (loaded with the first spotlight: setLights)
      const at = [l.x - view.scrollX, l.y - view.scrollY] as const;
      // By day all of its reach is as bright, as for any lamp with a radius.
      make = (paint) => draw.spotImage(l, l.radius === 0 || night >= 0.5, ...at, paint);
      cone = (paint) => draw.spotImage(l, false, ...at, paint);
    } else if (l.type === "area" || l.type === "tube") {
      const shape = l.type === "area" ? areaShape(l) : tubeShape(l);
      const [ax, ay] = shape.along;
      const len = Math.hypot(ax, ay) || 1;
      // The shape's half extents on screen (its box, for a turned shape).
      const hx = Math.abs(ax) + (shape.halfWidth * Math.abs(ay)) / len;
      const hy = Math.abs(ay) + (shape.halfWidth * Math.abs(ax)) / len;
      const r = outer(l);
      // An ellipse r beyond the shape on both axes; the stops follow the
      // distance across its shorter axis (0 over the shape).
      const near = Math.min(hx, hy);
      spread = [shape.c[0] - view.scrollX, shape.c[1] - view.scrollY, near + r, (l as Half).of];
      const across = profile(l, near, r, law(l), near + r);
      const at = `${round(shape.c[0] - view.scrollX)}px ${round(shape.c[1] - view.scrollY)}px`;
      const size = `${round(hx + r)}px ${round(hy + r)}px`;
      const draw = beams;
      // (Its own shape is loaded: setLights. A colour that moves can't be in a picture.)
      make = (paint) =>
        draw && !(l as LiveLight).live
          ? draw.longImage(l, shape, (l as Half).of, night, view, paint)
          : `radial-gradient(${size} at ${at}, ${paint(1)} 0, ${across(paint)})`;
    } else {
      // Overhead (from the top) and edge bars (from their side), in viewport
      // px: E falls with the distance from the bar, offset px outside.
      const side = l.type === "overhead" ? "top" : l.side;
      const offset = Math.max(l.offset, 0);
      const r = outer(l);
      // The layer starts `margin` px outside the viewport's edge (25.1).
      const m = Math.max(view.margin ?? 0, 0);
      const stops = profile(l, m, r, (d) => law(l)(d + offset));
      const to = { top: "bottom", bottom: "top", left: "right", right: "left" }[side];
      make = (paint) => `linear-gradient(to ${to}, ${stops(paint)})`;
    }
    const [r, g, b] = parseColor(l.color) ?? [1, 1, 1];
    pools.push({
      i,
      intensity: l.intensity,
      rgb: `${round(r * 255)} ${round(g * 255)} ${round(b * 255)}`,
      color: [r, g, b],
      warmth: l.warmth ?? 0,
      make,
      spread,
      gated: (l as Half).gated,
      haze: l.haze ?? 0,
      ...((l as LiveLight).live && { live: (l as LiveLight).live }),
      ...(l.type === "beam" && { beam: l, cut: { light: l, make } }),
      ...(l.type === "spot" && cone && { cut: { light: l, make: cone } }),
    });
  }
  return pools;
}

/**
 * The pools drawn in the layer itself and those in its fixed part: with a
 * `frame`, the lights fixed to the viewport go in the fixed part.
 */
function splitShapes(
  lights: readonly Light[],
  view: LampView,
  pointer: { x: number; y: number } | null,
  frame: FixedFrame | undefined,
  night = 0,
): { page: PoolShape[]; fixed: PoolShape[] } {
  if (!frame) return { page: poolShapes(lights, view, pointer, night), fixed: [] };
  return {
    page: poolShapes(
      lights.filter((l) => !fixedToView(l)),
      view,
      null,
      night,
    ),
    fixed: poolShapes(lights.filter(fixedToView), frame.view, frame.pointer, night),
  };
}

/**
 * A lamp's pool by day without WebGPU (roadmap 17.1), the CSS twin of the
 * shader's `dim` (poolDim in shadow.ts): away from its positioned lights
 * the page misses their share of the light, so it is dimmed by
 *   POOL_SHARE · peak · (1 − Σ i·E / Σ i),   i = min(intensity, 1),
 * E each light's pool (poolShapes), peak the
 * brightest i. One fixed grey layer (`html::before`, no pointer events)
 * as opaque as POOL_SHARE · peak, masked by the full layer minus each
 * pool drawn at alpha (i / Σ i)·E: radial gradients for lamps, spots and
 * the cursor, ellipses for panels and tubes (the GPU's nearest-point
 * distance, measured across the shape), linear gradients for the overhead
 * and edge bars. Like the night layer, the pools' union is source-over,
 * not a sum, which only differs where pools overlap (there the page is lit
 * anyway). Shadows don't cut the pool here (the lamp's box-shadows
 * darken them already). Night blends it out, as on the GPU, where night's
 * own room takes over. Empty with no positioned light.
 */
export function poolLayer(
  lights: readonly Light[],
  night: number,
  view: LampView,
  pointer: { x: number; y: number } | null,
  dark = 0,
  holes: readonly ViewRect[] = [],
  frame?: FixedFrame,
  glowing: readonly ViewRect[] = [],
  /** What lies over those holes: they don't show in there. */
  over: readonly ViewRect[] = [],
): string {
  const scale = 1 - Math.min(Math.max(night, 0), 1);
  if (!(scale > 0)) return "";
  const { page, fixed } = splitShapes(lights, view, pointer, frame);
  const pools = [...page, ...fixed];
  if (!pools.length) return "";
  const child = '[data-penumbra-layer="pool"]';
  if (dark > 0) {
    // A dark page (roadmap 19.1): the GPU adds the lamps' light to the page
    // where it lands, DAY_ADD × (1 − e^(−2·i·E)) in their colour (the grey
    // dim would show nothing there). Screened over the page, with the
    // raised elements' boxes (`holes`, viewport px) cut out of it, as the
    // GPU adds none over their tops (their labels keep their contrast).
    const k = CSS_DAY_ADD * scale * Math.min(dark, 1);
    const images = (shapes: readonly PoolShape[]) =>
      paintLayers(
        shapes.map((p) => p.make((e) => `rgb(${p.rgb} / ${a3(k * (1 - Math.exp(-2 * p.i * e)))})`)),
      );
    // Each hole is the element's own rounded box (maskRect), so no square
    // notch of unlit page shows outside a rounded card's corners (23.1).
    const mask = holes.length
      ? maskLayers([...over.map(maskRect), FULL_MASK, ...holes.map(maskRect)], over.length)
      : "";
    return `:where(html)::before { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; mix-blend-mode: screen;${images(page)}${mask} }${frame && fixed.length ? fixedPart(child, frame, images(fixed)) : ""}`;
  }
  let sum = 0;
  let peak = 0;
  for (const p of pools) {
    sum += p.i;
    peak = Math.max(peak, p.i);
  }
  // The page beside a beam or a spotlight is in its shadow, as on the GPU: its share of the
  // direct lights' weights (see combineShadows in shadow.ts).
  const weight = (l: Light) =>
    l.type === "ambient" ? 0 : 1 / (1 - Math.min(Math.max(l.strength, 0), 0.95)) - 1;
  const all = 1 + lights.reduce((s, l) => s + weight(l), 0);
  const shade = (p: PoolShape) => (p.cut ? weight(p.cut.light) / all : 0);
  const shared = POOL_SHARE * peak;
  const most = shared + pools.reduce((s, p) => s + shade(p), 0);
  const dim = a3(most * scale);
  if (!(dim > 0)) return "";
  const cut = (shapes: readonly PoolShape[], bright: readonly ViewRect[] = []) =>
    cutPools([
      ...bright.map(hole),
      // (A spotlight takes two pictures: its light grows faint with the way,
      // its shade doesn't. A beam's do so alike.)
      ...shapes.flatMap((p) => {
        const part = ((p.i / sum) * shared) / most;
        const beside = shade(p) / most;
        if (p.beam) return [p.make((e) => `rgb(0 0 0 / ${a3((part + beside) * e)})`)];
        return [
          ...(beside > 0 && p.cut ? [p.cut.make((e) => `rgb(0 0 0 / ${a3(beside * e)})`)] : []),
          p.make((e) => `rgb(0 0 0 / ${a3((part * e) / (1 - beside))})`),
        ];
      }),
    ]);
  // In the colour of the beam's shadow, or grey.
  const paint = ` background: rgb(${shadowRgb(pools.find((p) => p.cut)?.cut?.light.shadowColor, null)} / ${dim});`;
  const split = frame && fixed.length > 0;
  const rule = `:where(html)::before { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;${split ? "" : paint}${cut(page, glowing)} }`;
  return split ? rule + fixedPart(child, frame, paint + cut(fixed)) : rule;
}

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
 * A rectangle in viewport px, its edges softened by a Gaussian of σ `blur`,
 * its corners rounded by `radius` px.
 */
export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  blur?: number;
  radius?: number;
  /** Each corner by itself, if they aren't alike: from the top left, clockwise. */
  radii?: readonly number[] | undefined;
  /** How much of it counts, 0..1 (all by default). */
  share?: number;
  /** Turned about its middle, radians clockwise. */
  turn?: number;
  /** Only what is in here of it: a list cuts it. */
  clip?: Window4 | undefined;
  /** Without this, px from its corner: a shadow without what casts it. */
  less?: { x: number; y: number; w: number; h: number; radius: number; blur: number };
}

/** Left, top, right and bottom. */
export type Window4 = readonly [number, number, number, number];

interface MaskLayer {
  image: string;
  position: string;
  size: string;
}

/** A mask layer covering the whole element. */
const FULL_MASK: MaskLayer = {
  image: "linear-gradient(#000, #000)",
  position: "0 0",
  size: "100% 100%",
};

/**
 * The mask declarations for a list of layers, top to bottom. mask-composite
 * works from the bottom up, each layer onto the result below it: the layer
 * at an index of `subtract` is what is left of it by those below, every other one adds.
 */
function maskLayers(layers: readonly MaskLayer[], ...subtract: number[]): string {
  const list = (k: keyof MaskLayer) => layers.map((l) => l[k]).join(", ");
  const ops = layers.map((_, i) => (subtract.includes(i) ? "subtract" : "add")).join(", ");
  return ` mask-image: ${list("image")}; mask-position: ${list("position")}; mask-size: ${list("size")}; mask-repeat: no-repeat; mask-composite: ${ops};`;
}

/**
 * A mask from lists of rectangles, the first on top, each taken away from the
 * next or added to it in turn: A over (all but B), over (all but C)…
 */
function maskInTurn(first: readonly MaskLayer[], ...rest: (readonly ViewRect[])[]): string {
  const layers = [...first];
  const full: number[] = [];
  for (const rects of rest) {
    full.push(layers.length);
    layers.push(FULL_MASK, ...rects.map(maskRect));
  }
  return maskLayers(layers, ...full);
}

/** The outline of a box, each corner with a radius of its own (made smaller alike if they don't fit). */
export function boxPath(b: import("./css-bars.ts").Bar): string {
  const at = (i: number) => b.radii[i] ?? 0;
  const across = Math.max(at(0) + at(1), at(2) + at(3)) / (b.w || 1);
  const down = Math.max(at(0) + at(3), at(1) + at(2)) / (b.h || 1);
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((i) =>
    round(at(i) / Math.max(across, down, 1)),
  ) as unknown as Window4;
  const arc = (r: number, x: number, y: number) => (r ? `a${r} ${r} 0 0 1 ${x} ${y}` : "");
  const [w, h] = [round(b.w), round(b.h)];
  return `M${round(b.x + tl)} ${round(b.y)}h${round(w - tl - tr)}${arc(tr, tr, tr)}v${round(h - tr - br)}${arc(br, -br, br)}h${round(bl + br - w)}${arc(bl, -bl, -bl)}v${round(tl + bl - h)}${arc(tl, tl, -tl)}z`;
}
/** An element's corners, px, from the top left, clockwise. (corners.ts is in the other renderer's code.) */
const cornersIn = (s: CSSStyleDeclaration, w: number, h: number): number[] =>
  [
    s.borderTopLeftRadius,
    s.borderTopRightRadius,
    s.borderBottomRightRadius,
    s.borderBottomLeftRadius,
  ].map((css) => {
    const v = Number.parseFloat(css) || 0;
    return css.split(" ")[0]?.endsWith("%") ? (v / 100) * Math.min(w, h) : v;
  });

/**
 * A mask layer for one rectangle: a hard square one is a solid gradient
 * sized and placed on it; otherwise an SVG image of the rectangle, its
 * corners rounded (`rect rx`, the element's own border radius, roadmap
 * 23.1), through a Gaussian blur when soft (feGaussianBlur, σ = blur), with
 * 3σ of room on every side for the fade, placed so the rectangle lands
 * where it belongs.
 */
function maskRect(r: ViewRect): MaskLayer {
  // What a list shows of a w × h picture at (x, y): where it goes, and which part of it.
  const seen = (x: number, y: number, w: number, h: number) => {
    const [l, t, right, bottom] = r.clip ?? [x, y, x + w, y + h];
    const [x0, y0] = [Math.max(x, l), Math.max(y, t)];
    const [w0, h0] = [
      Math.max(Math.min(x + w, right) - x0, 0),
      Math.max(Math.min(y + h, bottom) - y0, 0),
    ];
    return {
      place: { position: `${round(x0)}px ${round(y0)}px`, size: `${round(w0)}px ${round(h0)}px` },
      svg:
        `width='${round(w0)}' height='${round(h0)}'` +
        (w0 < w || h0 < h
          ? ` viewBox='${round(x0 - x)} ${round(y0 - y)} ${round(w0)} ${round(h0)}'`
          : ""),
    };
  };
  const b = round(r.blur ?? 0);
  const rx = round(Math.min(Math.max(r.radius ?? 0, 0), r.w / 2, r.h / 2));
  if (!(b > 0) && !(rx > 0) && !r.turn && !r.radii && !r.less) {
    return {
      image: r.share ? `linear-gradient(rgb(0 0 0 / ${r.share}) 0 0)` : "linear-gradient(#000 0 0)",
      ...seen(r.x, r.y, r.w, r.h).place,
    };
  }
  // (Turned, it is drawn in the middle of the upright box around it.)
  const [c, t] = [Math.abs(Math.cos(r.turn ?? 0)), Math.abs(Math.sin(r.turn ?? 0))];
  const [boxW, boxH] = r.turn ? [r.w * c + r.h * t, r.w * t + r.h * c] : [r.w, r.h];
  const padX = 3 * b + (boxW - r.w) / 2;
  const padY = 3 * b + (boxH - r.h) / 2;
  const w = round(r.w + 2 * padX);
  const h = round(r.h + 2 * padY);
  const turned = r.turn
    ? ` transform='rotate(${round((r.turn * 180) / Math.PI)} ${round(w / 2)} ${round(h / 2)})'`
    : "";
  const filter =
    b > 0
      ? `<filter id='b' x='-1' y='-1' width='3' height='3'><feGaussianBlur stdDeviation='${b}'/></filter>`
      : "";
  const shape = r.radii
    ? `<path d='${boxPath({ x: padX, y: padY, w: r.w, h: r.h, radii: r.radii })}'`
    : `<rect x='${round(padX)}' y='${round(padY)}' width='${round(r.w)}' height='${round(r.h)}'${rx > 0 ? ` rx='${rx}'` : ""}`;
  const part = seen(r.x - padX, r.y - padY, w, h);
  const { less } = r;
  if (less) {
    const soft = (of: number, id: string) =>
      of > 0
        ? `<filter id='${id}' x='-1' y='-1' width='3' height='3'><feGaussianBlur stdDeviation='${round(of)}'/></filter>`
        : "";
    const box = (x: number, y: number, q: typeof less) =>
      `<rect x='${round(x)}' y='${round(y)}' width='${round(q.w)}' height='${round(q.h)}' rx='${round(Math.max(Math.min(q.radius, q.w / 2, q.h / 2), 0))}'`;
    const own = box(padX, padY, { ...less, w: r.w, h: r.h, radius: rx });
    const out = box(padX + less.x, padY + less.y, less);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' ${part.svg}>${soft(b, "b")}${soft(less.blur, "c")}<mask id='m' maskUnits='userSpaceOnUse' x='0' y='0' width='${w}' height='${h}'><rect width='${w}' height='${h}' fill='white'/>${out}${less.blur > 0 ? " filter='url(%23c)'" : ""}/></mask><g mask='url(%23m)'${r.share ? ` opacity='${r.share}'` : ""}>${own}${b > 0 ? " filter='url(%23b)'" : ""}/></g></svg>`;
    return { image: `url("data:image/svg+xml,${svg}")`, ...part.place };
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' ${part.svg}>${filter}${shape}${r.share ? ` opacity='${r.share}'` : ""}${turned}${b > 0 ? " filter='url(%23b)'" : ""}/></svg>`;
  return {
    image: `url("data:image/svg+xml,${svg}")`,
    ...part.place,
  };
}

/** What a layer lacks: `cuts` without `keeps`, and `inner`, all of it without `over`. */
const maskOf = (
  cuts: readonly ViewRect[],
  keeps: readonly ViewRect[] = [],
  inner: readonly ViewRect[] = [],
  over: readonly ViewRect[] = [],
) => maskInTurn([], over, inner, keeps, cuts);

/**
 * A computed border radius ("18px", "50%", or "18px 10px" for an ellipse)
 * as one radius in px for a w × h box: the first value, a percentage of the
 * smaller side, at most half of it.
 */
export function cornerRadius(value: string, w: number, h: number): number {
  const first = value.trim().split(/\s+/)[0] ?? "";
  const n = Number.parseFloat(first);
  if (!(n > 0)) return 0;
  const px = first.endsWith("%") ? (n / 100) * Math.min(w, h) : n;
  return Math.min(px, w / 2, h / 2);
}

/**
 * How strongly each of the coloured `lights` tints the point (x, y) (document
 * px), as tintLayer draws it: its intensity × its pool there × its saturation.
 */
function tintsAt(
  lights: readonly Light[],
  x: number,
  y: number,
  pointer: readonly [number, number] | null,
  view: LampView,
  adds: boolean,
): number[] {
  return lights.map((l) => {
    if (!(adds || tints(l))) return 0;
    const c = parseColor(l.color) ?? [1, 1, 1];
    const full = l.intensity * (adds ? 1 : 1 - Math.min(...c) / Math.max(...c, 1e-4));
    return full * landing(l, x, y, pointer, view);
  });
}

/** How much of a light gets to the point (x, y) of the page, 0..1 (its pool). */
export function landing(
  l: Light,
  x: number,
  y: number,
  pointer: readonly [number, number] | null,
  view: LampView | null,
): number {
  if (l.type === "directional") return 1;
  if (!isLamp(l)) return 0;
  if (beams && l.type === "beam") return beams.beamReach(l, x, y);
  const long = longShape(l, view);
  if (long === null) return 0;
  let d: number;
  if (long) {
    const at = [x - long.ox, y - long.oy] as const;
    const [qx, qy] = lightPoint(long.shape, at);
    d = Math.hypot(at[0] - qx, at[1] - qy);
  } else {
    const at = l.type === "cursor" ? pointer : "x" in l ? ([l.x, l.y] as const) : null;
    if (!at) return 0;
    d = Math.hypot(x - at[0], y - at[1]);
  }
  const reach = l.radius > 0 ? falloff(d, l.radius) : lampPool(d, l.height);
  return l.type === "spot" ? reach * spotReach(l, x, y, 0) : reach;
}

/** A shadow lighter than this keeps the tint (cutting it would show a step). */
const TINT_CUT_ALPHA = 0.2;
/** At most this many cut-outs: each is a mask layer, redrawn on every scroll. */
const TINT_CUTS_MAX = 48;

/** Whether a light's colour tints the page (its saturation is above 1 %). */
export function tints(l: Light): boolean {
  if (!(l.intensity > 0)) return false;
  if (l.colors) return true;
  const [r, g, b] = parseColor(l.color) ?? [1, 1, 1];
  const peak = Math.max(r, g, b);
  return peak > 0 && 1 - Math.min(r, g, b) / peak > 0.01;
}

/**
 * Where the tint veil must leave the page neutral (roadmap 22.2, 23.2): the
 * shadows that coloured lights cast. On the GPU the hue veil goes with the
 * light, so where an element blocks a warm lamp its shadow is the page's
 * own colour darkened, not warmed. The fallback's veil is one element over
 * the page, so it cuts holes in its mask instead:
 *  - `cuts`: each raised element's shadow box under each coloured light,
 *    with its blur and rounded corners, where that shadow is at least
 *    TINT_CUT_ALPHA dark. The box is the one its box-shadow draws:
 *      point, spot, cursor (lampShadow): the cast's centre, the caster
 *        grown by the spread;
 *      tube, panel, bar (stretchedShadow): the union of its translated
 *        layers, each grown by the spread;
 *      a sun (cssShadow): the caster moved by shadowStep × its height.
 *  - `keeps`: the casting elements' own boxes, added back, since a shadow's
 *    box lies partly under its caster, whose face the light lights (and
 *    tints).
 * Approximate: a cut removes every light's tint there rather than only the
 * blocked light's, and a stretched shadow's box is its bounding box (a
 * tube's diagonal shadow cuts a little more than it covers). Only elements
 * resting on the page: a nested element's shadow lies on its parent's kept
 * face. `pointer` is the cursor in document px; boxes are in document px;
 * those of an element that is a light leave out what `skip` says;
 * the result is in px from `origin` (document px), the viewport's corner by
 * default, or the layer's.
 */
/** A box's `clip`, in px from `origin`. */
const clipIn = ({ clip }: LampBox, { x, y }: { x: number; y: number }): Window4 | undefined =>
  clip && [clip[0] - x, clip[1] - y, clip[2] - x, clip[3] - y];

export function tintCuts(
  boxes: readonly LampBox[],
  lights: readonly Light[],
  pointer: readonly [number, number] | null,
  view: LampView,
  origin: { x: number; y: number } = { x: view.scrollX, y: view.scrollY },
  skip?: (l: Light, box: LampBox) => boolean,
  /** By night on a dark page a light is added there, white or not: its shadows too. */
  adds = false,
): { cuts: ViewRect[]; keeps: ViewRect[] } {
  const cuts: ViewRect[] = [];
  const keeps = new Set<LampBox>();
  // A cut: the caster's box moved by (dx, dy), `wider` and `taller` in all,
  // and grown by `spread` on every side (CSS grows the corners with it),
  // softened by σ.
  const cut = (
    of: number,
    box: LampBox,
    dx: number,
    dy: number,
    spread: number,
    sigma: number,
    wider = 0,
    taller = 0,
  ) => {
    // What the others light there keeps its colour: only this one's share of
    // it is gone. (Taken where the shadow shows, past the edge of its box.)
    const at = Math.hypot(dx, dy) || 1;
    const all = tintsAt(
      lights,
      box.cx + dx + (dx / at) * 0.5 * box.halfW,
      box.cy + dy + (dy / at) * 0.5 * box.halfH,
      pointer,
      view,
      adds,
    );
    const sum = all.reduce((a, b) => a + b, 0);
    const share = sum > 0 ? Math.min((all[of] ?? 0) / sum, 1) : 1;
    if (share < 0.05) return;
    const hw = box.halfW + wider / 2 + spread;
    const hh = box.halfH + taller / 2 + spread;
    cuts.push({
      x: box.cx + dx - hw - origin.x,
      y: box.cy + dy - hh - origin.y,
      w: 2 * hw,
      h: 2 * hh,
      blur: sigma,
      radius: (box.radius ?? 0) + spread,
      ...(box.radii && { radii: box.radii.map((r) => (r ? r + spread : 0)) }),
      ...(share < 0.95 && { share: a3(share) }),
      clip: clipIn(box, origin),
      ...(box.turn && { turn: box.turn }),
    });
    keeps.add(box);
  };
  for (const [n, l] of lights.entries()) {
    if (!(adds || tints(l))) continue;
    const at =
      l.type === "cursor"
        ? pointer
        : l.type === "point" || l.type === "spot" || l.type === "beam"
          ? ([l.x, l.y] as const)
          : null;
    if (l.type === "cursor" && !at) continue;
    for (const box of boxes) {
      if (cuts.length >= TINT_CUTS_MAX) break;
      if (box.receiverZ !== 0 || !(box.z > 0) || box.opacity <= 0) continue;
      if (skip?.(l, box)) continue;
      if (l.type === "directional") {
        // The sun's shadow (cssShadow): the box offset by shadowStep × z,
        // blur radius 2σ with σ = z × softness (at least 0.5 px).
        if (l.strength * box.opacity < TINT_CUT_ALPHA) continue;
        const [sx, sy] = shadowStep(l);
        cut(n, box, sx * box.z, sy * box.z, 0, Math.max(box.z * l.softness, 0.5));
        continue;
      }
      const extended = stretchedLayers(l, box, view);
      if (extended) {
        // A long light's shadow: the bounding box of its layers, each the
        // caster translated by (dx, dy) and grown by the same spread.
        const { layers, reach } = extended;
        const first = layers[0];
        if (!first || l.strength * box.opacity * reach < TINT_CUT_ALPHA) continue;
        let [x0, x1, y0, y1] = [first.dx, first.dx, first.dy, first.dy];
        for (const layer of layers) {
          x0 = Math.min(x0, layer.dx);
          x1 = Math.max(x1, layer.dx);
          y0 = Math.min(y0, layer.dy);
          y1 = Math.max(y1, layer.dy);
        }
        // The union: centred on the layers' middle, wider by their spacing.
        cut(n, box, (x0 + x1) / 2, (y0 + y1) / 2, first.spread, first.sigma, x1 - x0, y1 - y0);
        continue;
      }
      if (
        !at ||
        (l.type !== "point" && l.type !== "spot" && l.type !== "beam" && l.type !== "cursor")
      )
        continue;
      const [lx, ly] = beams && l.type === "beam" ? beams.beamPoint(l, box.cx, box.cy) : at;
      const cast = pointShadow(
        { lx, ly, height: l.height, size: l.size },
        { ...box, radius: 0 },
        box.z,
        0,
      );
      if (!cast) continue;
      // The shadow's darkness as lampShadow gives it.
      let reach =
        beams && l.type === "beam"
          ? beams.beamReach(l, box.cx, box.cy)
          : falloff(Math.hypot(box.cx - at[0], box.cy - at[1]), l.radius);
      if (l.type === "spot") reach *= spotReach(l, box.cx, box.cy, 0);
      if (l.strength * box.opacity * reach < TINT_CUT_ALPHA) continue;
      // The box-shadow's own box: the caster grown by its spread (the
      // smaller side's growth, so it can be narrower than the cast on one
      // axis), softened as the shadow is: a CSS blur radius B is a Gaussian
      // of σ = B / 2, so the cut fades out with the shadow's own σ.
      const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
      cut(n, box, cast.cx - box.cx, cast.cy - box.cy, spread, (cast.sigma * BLUR_PER_SIGMA) / 2);
    }
  }
  return {
    cuts,
    keeps: [...keeps].map((b) => ({
      x: b.cx - b.halfW - origin.x,
      y: b.cy - b.halfH - origin.y,
      w: 2 * b.halfW,
      h: 2 * b.halfH,
      radius: b.radius ?? 0,
      radii: b.radii,
      ...(b.turn && { turn: b.turn }),
      clip: clipIn(b, origin),
    })),
  };
}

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
interface Holes {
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
  lights: readonly Light[],
  night: number,
  view: LampView,
  pointer: { x: number; y: number } | null,
  holes: Holes = { cuts: [], keeps: [] },
  frame?: FixedFrame,
  dark = 0,
  /** The night has the lamps' colour in it (css-room.ts). */
  room = false,
): string {
  const n = Math.min(Math.max(night, 0), 1);
  const darkness = darkOf(lights, n);
  const veils = (shapes: readonly PoolShape[]) => {
    const out: string[] = [];
    // At night a lamp's light is added to a dark page, white or not. The GPU
    // adds it to the page as the night leaves it, b · room + light. Here the
    // night's layer lies over this one and dims it as well, by `kept` where the
    // light is r: so it is that much brighter.
    const added = NIGHT_ADD * n * Math.min(dark, 1);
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
          const r = 1 - Math.exp(-NIGHT_GAIN * p.intensity * e);
          const lit = p.gated ? 0 : (added * r) / kept(r);
          return shade(chroma, share * Math.min(k * e + lit, CSS_TINT_MAX), p.live);
        }),
      );
    }
    return out;
  };
  const shapes = splitShapes(lights, view, pointer, frame, n);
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
        : a3(NIGHT_ADD * n * Math.min(dark, 1) * (1 - Math.exp(-NIGHT_GAIN * l.intensity)));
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
    ? maskInTurn(over.map(maskRect), inner, keeps, cuts)
    : cuts.length
      ? maskInTurn([...over, ...keeps].map(maskRect), cuts)
      : "";
  return `[data-penumbra-tint] { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;${paintLayers(images)}${mask} }${frame && fixed.length ? fixedPart("[data-penumbra-tint]", frame, paintLayers(fixed)) : ""}`;
}

/**
 * How far the layers' fixed parts (fixedPart) reach past the viewport on
 * every side, CSS px: room for a phone's toolbar sliding away, which grows
 * the visible page before the browser reports a new viewport.
 */
export const LAYER_MARGIN = 48;
/**
 * How far the layers reach past the viewport on every side, CSS px
 * (roadmap 25.1, 26.1): they stay put while the page scrolls inside them,
 * and move (and repaint) once the viewport comes LAYER_SLACK from their
 * edge, every ~LAYER_REACH px of scrolling.
 */
export const LAYER_REACH = 320;
export const LAYER_SLACK = 48;

/**
 * A layer's rule (nightLayer, poolLayer, tintLayer: a fixed layer over the
 * viewport) for the anchored element that shows it: the night and pool
 * layers' elements instead of html's pseudo-elements, and `place` (its
 * box in the document) instead of `position: fixed; inset: 0`.
 */
export function anchorRule(rule: string, place: string, zIndex?: number): string {
  const out = rule
    .replace(":where(html)::after", '[data-penumbra-layer="night"]')
    .replace(":where(html)::before", '[data-penumbra-layer="pool"]')
    .replace("position: fixed; inset: 0;", place);
  // A lower stacking level (SceneOptions.zIndex): night on top as ever,
  // the pool and tint layers just under it.
  if (zIndex === undefined) return out;
  const z = Math.round(zIndex);
  return out
    .replace("z-index: 2147483647", `z-index: ${z}`)
    .replace("z-index: 2147483646", `z-index: ${z - 1}`);
}

export interface CssRendererOptions {
  root: Element;
  quality: Quality;
  /** The layers' stacking level (SceneOptions.zIndex); default above everything. */
  zIndex?: number;
}

/** Further than this from what its list shows, an element's shadow isn't in there, px. */
const FAR = 100;
/** What an animation has to change for its element to move. */
const MOVERS = ["transform", "translate", "rotate", "scale", "offsetDistance"].concat(
  "left",
  "top",
  "right",
  "bottom",
  "inset",
);
/** What of an element moves those after it, as it changes. */
const LAYS_OUT = /height|width|margin|padding|grid|gap|flex/i;
/** The rest between two looks at one, as often as long as a look takes. */
const ENDLESS_REST = 12;
/** What tells of an element that is on its way. */
const MOVES = ["transitionrun", "animationstart", "transitionend", "animationend"].concat(
  "transitioncancel",
  "animationcancel",
);

/** What a script may answer with an animation. */
const INPUTS = ["pointerover", "pointerout", "pointerdown", "pointerup", "click", "keydown"].concat(
  "toggle",
);
const INPUT = { passive: true, capture: true };

/** Says that a part didn't load, and what the page goes without. */
const failed = (what: string) => (error: unknown) => console.warn(`penumbra: ${what}`, error);

/** For beam-image.ts. */
const SHADE = { poolShapes, cutPools };
/** For css-near.ts. */
const TOOLS = { lampShadow, landing };
/** For css-room.ts. */
const ROOM = { gain: NIGHT_GAIN, sky: NIGHT_SKY, dark: CSS_NIGHT_DARK, paintLayers, fixedPart };
/** For css-inner.ts. */
const INNER = {
  landing,
  footOf,
  nightShadow,
  isLamp,
  boxPath,
  sigmas: BLUR_PER_SIGMA,
  most: TINT_CUTS_MAX,
};

/** Elements that are lights. */
const LAMPS = "[data-light], [data-backlight], [data-light-hover]";
/** What of the page decides how it is lit. */
/** An element the page says has no shadow (findBare in createCssRenderer). */
const BARE = "data-penumbra-flat";

/**
 * The rules, for elements marked BARE too. In a layer an `!important` rule
 * goes over the page's own; it draws the list the element's own rule would,
 * which each rule keeps in a property for it. Not on what the keyboard is
 * on: its ring is often a box-shadow.
 */
export function overNone(rules: string): string {
  return `${rules.replace(/box-shadow: (?!none)([^;}]+);/g, "$& --penumbra-list: $1;")}
:where([${BARE}]:not(:focus-visible)) { box-shadow: var(--penumbra-list) !important; }
@media ${PLAIN} { :where([${BARE}]) { box-shadow: none !important; } }`;
}

const WATCHED: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: [
    "data-depth",
    "data-depth-shape",
    "data-material",
    "data-bevel",
    "data-texture",
    "data-emission",
    "data-transmission",
    "data-light",
    "data-backlight",
    "data-light-hover",
  ],
};

/** The CSS fallback renderer (see the top of this file). */
export function createCssRenderer(options: CssRendererOptions): Renderer {
  const { root } = options;
  let quality = options.quality;
  let lights: readonly Light[] = [];
  /** The same as they came, those of two colours with both. */
  let given: readonly Light[] = [];
  let pointer: { x: number; y: number } | null = null;
  let glow = 1;
  let gloss = 0;
  const reflecting = new Set<HTMLElement>();
  let count = 0;
  let pairs = new Map<string, readonly [string, string]>();
  const glowing = new Set<HTMLElement>();

  const style = document.createElement("style");
  style.dataset.penumbraFallback = "";
  // First in the document, and all in a layer (write): so that is the lowest,
  // and whatever the page says wins, from a layer of its own too (Tailwind's
  // utilities are in one, which any rule outside of all layers beats).
  document.head.prepend(style);
  // Night (nightLayer) and the lamps' pools by day (poolLayer): a sheet of
  // their own, rewritten as the page scrolls.
  let night = 0;
  const nightStyle = document.createElement("style");
  nightStyle.dataset.penumbraNight = "";
  /** The boxes of what glows, document px: read again when the layout changes, not on a scroll. */
  let brightAt: Glowing[] | null = null;
  // The layers (roadmap 25.1): elements in a document-sized box (anchor.ts)
  // rather than fixed layers. Their pools and cut-outs are drawn for
  // document positions; a fixed layer stayed put while the browser scrolled
  // the page on its own thread, so they slid off their elements until the
  // next repaint and snapped back (iPhone Safari above all). In the
  // document they scroll with the page. The pools of lights fixed to the
  // viewport are the opposite case, so each layer has a fixed part for them
  // (fixedPart, roadmap 26.1).
  const anchor = createDocumentAnchor();
  anchor.box.dataset.penumbraLayers = "";
  const layerEl = (name: string) => {
    const el = document.createElement("div");
    el.dataset.penumbraLayer = name;
    el.append(document.createElement("div")); // its fixed part (fixedPart)
    anchor.box.append(el);
    return el;
  };
  layerEl("shade");
  const poolLayerEl = layerEl("pool");
  const tintLayerEl = layerEl("tint");
  tintLayerEl.dataset.penumbraTint = "";
  const barLayerEl = layerEl("bar");
  const nightLayerEl = layerEl("night");
  let anchored = false;
  let poolsLoading = false;
  let layerAt: { x: number; y: number; w: number; h: number } | null = null;
  // The viewport, read before any write: reading layout after the layers'
  // stylesheet changed would force the browser to recompute style and
  // layout there and then, and again at the frame (24.3: half of each
  // scroll repaint's time).
  const viewNow = (): LampView => ({
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  });
  // Light through something (css-pattern.ts), loaded with the first of it.
  let patterns: ReturnType<typeof import("./css-pattern.ts").createCssPatterns> | null = null;
  let patternsLoading = false;
  const loadPatterns = () => {
    if (patternsLoading) return;
    patternsLoading = true;
    import("./css-pattern.ts").then((m) => {
      if (!alive) return;
      patterns = m.createCssPatterns(anchor.box);
      loadCovers();
      relayout();
      writeNight();
    }, failed("patterns failed to load"));
  };
  // Colours that move (css-live.ts), the same.
  let liveLoading = false;
  const loadLive = () => {
    if (liveLoading) return;
    liveLoading = true;
    import("./css-live.ts").then((m) => {
      live = m;
      if (!alive) return;
      lights = given.map(oneColor);
      moved = true; // what shines on the elements, too
      schedule();
    }, failed("live colours failed to load"));
  };
  // Lights that glow where they hang (css-glare.ts), the same.
  let glares: ReturnType<typeof import("./css-glare.ts").createCssGlare> | null = null;
  let glaresLoading = false;
  const loadGlares = () => {
    if (glaresLoading) return;
    glaresLoading = true;
    import("./css-glare.ts").then((m) => {
      if (!alive) return;
      glares = m.createCssGlare(anchor.box, () => anchor.left);
      writeNight();
    }, failed("the lights' glare failed to load"));
  };
  // What lies over lit elements (css-covers.ts), loaded with the first cut-out.
  let covers: ReturnType<typeof import("./css-covers.ts").createCssCovers> | null = null;
  let coversLoading = false;
  let coversTimer: ReturnType<typeof setTimeout> | undefined;
  let lyingOver: ViewRect[] = []; // document px
  // What stays while the page scrolls, over them (css-bars.ts).
  let bars: readonly HTMLElement[] = [];
  let patches: ReturnType<typeof import("./css-bars.ts").createCssBars> | null = null;
  /** Something lit is in a dialog: when the page scrolls under it, it is elsewhere on it. */
  let riding = false;
  let inner: typeof import("./css-covers.ts") | null = null;
  let innerPatches: ReturnType<typeof import("./css-inner.ts").createInnerPatches> | null = null;
  /** Whether a layer's holes can be its box: it isn't cut to another outline, nor stays. */
  const isBox = (e: Lit) =>
    e.box && !e.el.dataset.depthShape && !cutOut.includes(e) && !inBar(e.el);
  /** Whether its shadow can be in the night's layer: that has boxes, and no dialog. */
  const standsIn = (e: Lit) => isBox(e) && !e.el.closest("dialog[open], [popover]");
  const inBar = (el: Element) => bars.some((bar) => bar.contains(el));
  const loadCovers = () => {
    if (coversLoading) return;
    coversLoading = true;
    import("./css-covers.ts").then((m) => {
      if (!alive) return;
      covers = m.createCssCovers(root, anchor.box);
      inner = m;
      const corners = (el: Element, w: number, h: number) => cornersIn(getComputedStyle(el), w, h);
      topNight = m.createTopNight(anchor.box, boxPath, corners, anchorRule);
      innerPatches = m.createInnerPatches(INNER, nightLayerEl, () => ({ lit, bars, lyingOver }));
      patches = m.createCssBars(boxPath, corners);
      relayout(); // (what it draws is new, though nothing has moved)
      lookAgain();
    }, failed("what covers lit elements is lit too"));
  };
  /** The night on what is in the browser's top layer (css-top.ts). */
  let topNight: ReturnType<typeof import("./css-top.ts").createTopNight> | null = null;
  /** Where what covers lit elements is, by now. */
  const lookAgain = () => {
    shifted();
    if (cutOut.length) paintOutlines();
  };
  const readBright = () => {
    brightAt ??= [...glowing].slice(0, 24).flatMap((el) => {
      const r = el.getBoundingClientRect();
      const { borderTopLeftRadius } = getComputedStyle(el);
      const radius = cornerRadius(borderTopLeftRadius, r.width, r.height);
      const color = parseColor(el.style.getPropertyValue("--penumbra-glow")) ?? [1, 1, 1];
      const [x, y] = [r.left + window.scrollX, r.top + window.scrollY];
      return r.width && r.height ? [{ el, color, x, y, w: r.width, h: r.height, radius }] : [];
    });
    return brightAt;
  };
  /** The elements that are lights, as they are now: read again when something moved. */
  let shining: ReturnType<import("./css-glow.ts").CssGlow["lamps"]> | null = null;
  const readShining = () => {
    if (!shining || shining.changing) shining = halos?.lamps() ?? null;
    return shining;
  };
  /**
   * The lights that cast their shadows in a layer of their own by night: what shines
   * only so far to each side. (Not under a header that stays: there are no levels then.)
   */
  const casting = () => {
    // (Colours that move are in the layers of all lights.)
    const on =
      night > 0 &&
      !!patterns &&
      !!inner &&
      ![...given, ...(readShining()?.lights ?? [])].some((l) => l.colors) &&
      !bars.length;
    return (l: Light) =>
      on && isLamp(l) && (/spot|beam/.test(l.type) || (l.type === "point" && hasPattern(l)));
  };
  const writeNight = (page: LampView = viewNow(), scrolled = false) => {
    // The layers' own frame (document px): where they are. They stay put
    // while the viewport is inside them (LAYER_REACH past it on every side)
    // and what follows the viewport is in their fixed parts, so their rules
    // don't change: no style, layout or mask repaint while the page scrolls
    // (25.1 measured 15–57 ms of main thread per scroll frame before). Only
    // a coloured cursor or bar still moves something: its shadows, and so
    // the tint's cut-outs.
    const m = LAYER_REACH;
    const slack = LAYER_SLACK;
    const w = page.width + 2 * m;
    const h = page.height + 2 * m;
    const inside =
      layerAt &&
      layerAt.w === w &&
      layerAt.h === h &&
      page.scrollX - slack >= layerAt.x &&
      page.scrollY - slack >= layerAt.y &&
      page.scrollX + page.width + slack <= layerAt.x + w &&
      page.scrollY + page.height + slack <= layerAt.y + h;
    if (!inside) layerAt = { x: page.scrollX - m, y: page.scrollY - m, w, h };
    // Scrolled inside of them, with nothing that follows the screen: all of it
    // is where it was.
    if (scrolled && inside && !lights.some((l) => hasPattern(l) && fixedToView(l))) {
      anchor.fit(page.scrollX, page.scrollX + page.width, page.scrollY + page.height);
      return;
    }
    const area = layerAt ?? { x: page.scrollX - m, y: page.scrollY - m, w, h };
    const view: LampView = { ...page, scrollX: area.x, scrollY: area.y, margin: m };
    // The layers' fixed parts: the viewport, LAYER_MARGIN px larger.
    const frame: FixedFrame = {
      view: { ...page, scrollX: 0, scrollY: 0, margin: LAYER_MARGIN },
      pointer: pointer && { x: pointer.x + LAYER_MARGIN, y: pointer.y + LAYER_MARGIN },
    };
    // The viewport, not the layers: they reach past the page's end, clipped,
    // and re-measuring for them would lay the page out every frame.
    anchor.fit(page.scrollX, page.scrollX + page.width, page.scrollY + page.height);
    // On a dark page the pool layer adds the lamps' light instead, around
    // the raised elements on the page (their boxes, in viewport px).
    const holes = pageDark
      ? lit
          // (Not letters and icons: around those it was dark in a rectangle.)
          // (Nor what stays with the screen: it leaves its hole behind.)
          .filter((e) => e.receiverZ === 0 && isBox(e))
          .map(({ box }) => ({
            x: (box?.cx ?? 0) - (box?.halfW ?? 0) - view.scrollX,
            y: (box?.cy ?? 0) - (box?.halfH ?? 0) - view.scrollY,
            w: 2 * (box?.halfW ?? 0),
            h: 2 * (box?.halfH ?? 0),
            radius: box?.radius ?? 0,
            radii: box?.radii,
            ...(box?.turn && { turn: box.turn }),
            clip: box ? clipIn(box, { x: view.scrollX, y: view.scrollY }) : undefined,
          }))
      : [];
    // The elements that are lights: at night they light the room, by day the
    // page in their colour.
    const lamps = readShining();
    if (lamps?.changing) schedule();
    // (Their pools are those of panels.)
    if (lamps?.lights.length && !beams && !poolsLoading) {
      poolsLoading = true;
      loadBeams().then(() => alive && writeNight(), failed("beams failed to load"));
    }
    const all = lamps?.lights.length ? [...lights, ...lamps.lights.map(oneColor)] : lights;
    // (A tube of two colours tints each half of its way in its own.)
    const screen = {
      left: page.scrollX,
      top: page.scrollY,
      width: page.width,
      height: page.height,
    };
    // By night a light with a pattern has a layer to itself.
    const cones = casting();
    const gates = (l: Light) =>
      cones(l) ||
      (night > 0 &&
        hasPattern(l) &&
        // (On a dark page what it adds would have its holes on a header that stays.)
        !(bars.length && pageDark > 0) &&
        !all.some((o) => o.colors) &&
        !!patterns?.throws(l, screen));
    const gated = lights.some(gates);
    const tinted = [...given, ...(lamps?.lights ?? [])]
      .flatMap(halvesOf)
      .map((l): Half => (gates(l) ? { ...l, gated: true } : l));
    const owners = new Map(lamps?.own.map((o) => [o.light, o.el]));
    const standing = new Map(owners.size ? lit.flatMap((e) => (e.box ? [[e.box, e.el]] : [])) : []);
    const cutsOf = (ls: readonly Light[]) =>
      tracking && ls.length
        ? tintCuts(
            // (Not letters, icons and frames: their shadow is none of a box, and
            // the light was gone from a rectangle behind a word.)
            lit.flatMap((e) => (e.box && isBox(e) ? [e.box] : [])),
            ls,
            pointer ? [pointer.x + page.scrollX, pointer.y + page.scrollY] : null,
            page,
            area,
            (l, box) => !!owners.get(l)?.contains(standing.get(box) ?? null),
            night * pageDark > 0.2,
          )
        : { cuts: [], keeps: [] };
    // What goes with the screen has a layer to itself, with its own shadows cut out of
    // it: in one with the lamps', a lamp's shadow took the light of a bar as well.
    const cuts = cutsOf([
      ...lights.filter((l) => !cones(l) && !fixedToView(l)),
      ...(lamps?.own ?? []).map((o) => o.light),
    ]);
    const barCuts = cutsOf(lights.filter(fixedToView));
    // What lies over them without being lit is lit as the page is.
    // What glows stays bright (with WebGPU neither the night nor the shade
    // dims it).
    // So does what shines in its own colour: it is lit by nothing else as far as one sees.
    // (A veil on its face paled its label, 3.0:1, and 3.7 with WebGPU.)
    const bright = [...readBright(), ...(lamps?.faces ?? [])].map((r) => ({
      ...r,
      x: r.x - view.scrollX,
      y: r.y - view.scrollY,
    }));
    // (Nor has it the veil of another's light: orange by a blue lamp was pale.)
    cuts.cuts.push(...bright);
    barCuts.cuts.push(...bright);
    if (cuts.cuts.length || holes.length) loadCovers();
    const lying = lyingOver.map((r) => ({ ...r, x: r.x - area.x, y: r.y - area.y }));
    // The shadows on a card, and the walls of a field: the light that night adds lies over them.
    const deep = night * pageDark > 0.2 && lampsOn;
    if (deep) loadCovers();
    const casters = (deep && inner?.castersOf(lit.filter((e) => !inBar(e.el)))) || [];
    const still = lights.filter((l) => !fixedToView(l) && !cones(l));
    const deeper = inner?.innerCuts(INNER, casters, still, page, area) ?? { cuts: [], faces: [] };
    innerPatches?.paint(
      casters,
      lights,
      fixedToView,
      pointer && [pointer.x + page.scrollX, pointer.y + page.scrollY],
      { ...page, night: Math.min(night, 1) * pageDark },
      { left: anchor.left, z: Math.round(options.zIndex ?? 2147483647) - 1 },
    );
    const walls = deeper.cuts;
    const over = [...lying, ...deeper.faces];
    // In parts, where a list that scrolls has the most of them. (Not with a light
    // that goes with the screen: its fixed part has the mask of the whole layer.
    // Nor pictures of beams, or colours that move, which are the layer's.)
    const parts = tinted.some((l) => fixedToView(l) || l.colors || DRAWN.test(l.type))
      ? []
      : (inner?.partsBy([...holes, ...cuts.cuts, ...walls], w, h, devicePixelRatio) ?? []);
    /** A layer's rule, or one for its element and one for each part. */
    const inParts = (
      el: HTMLElement,
      some: boolean,
      rule: (of: (rects: readonly ViewRect[]) => ViewRect[], view: LampView) => string,
    ): string => {
      const all = some && parts.length ? parts : [[0, 0, w, h] as const];
      const rules = all.map((part) =>
        rule((rects) => inner?.holesIn(rects, part) ?? [...rects], {
          ...view,
          scrollX: view.scrollX + part[0],
          scrollY: view.scrollY + part[1],
        }),
      );
      const [first = ""] = rules;
      const count = first && all.length > 1 ? all.length : 0;
      while (el.children.length > 1 + count) el.lastChild?.remove();
      while (el.children.length < 1 + count) el.append(document.createElement("div"));
      if (!count) return first;
      // What is painted comes last in a rule: that goes to the parts.
      const paintOf = (text: string) => text.slice(text.indexOf(" background"));
      return [
        `${first.slice(0, first.indexOf(" background"))} }`,
        ...all.map(
          ([l, t, r, b], i) =>
            `[data-penumbra-layer="${el.dataset.penumbraLayer}"] > :nth-child(${i + 2}) { position: absolute; left: ${l}px; top: ${t}px; width: ${a3(r - l)}px; height: ${a3(b - t)}px;${paintOf(rules[i] ?? "")}`,
        ),
      ].join("\n");
    };
    // On a page that isn't dark, coloured lamps by night.
    const coloured =
      gated ||
      (night > 0 && pageDark < 0.5 && all.some(tints) && !all.some((l) => (l as LiveLight).live));
    const behind = night > 0 ? (lamps?.behind ?? []) : [];
    const emits = night > 0 && glow > 0 ? readBright() : [];
    innerPatches?.halos(behind, emits, glow, night, Math.min(pageDark, 1), {
      left: anchor.left,
      z: Math.round(options.zIndex ?? 2147483647),
    });
    if (coloured || behind.length || emits.length) loadCovers();
    const inRoom = coloured && !!inner;
    const nightRule = (cuts: readonly ViewRect[], through = gated) =>
      inRoom && inner
        ? inner.roomLayer(
            ROOM,
            through ? all.filter((l) => l.type !== "directional" || !gates(l)) : all,
            night,
            splitShapes(through ? tinted.filter((l) => !l.gated) : tinted, view, null, frame, 1),
            frame,
            cutPools(cuts.map(hole)),
          )
        : nightLayer(all, night, view, null, frame, cuts);
    const [follow, stay] = [tinted.filter(fixedToView), tinted.filter((l) => !fixedToView(l))];
    const veil = (ls: readonly Light[], view: LampView, holes?: Holes) =>
      tintLayer(ls, night, view, null, holes, frame, pageDark, inRoom);
    const tint = inParts(tintLayerEl, cuts.cuts.length + walls.length > 0, (of, view) =>
      veil(stay, view, {
        cuts: of(cuts.cuts),
        keeps: of(cuts.keeps),
        inner: of(walls),
        over: of(over),
      }),
    );
    const asBar = (rule: string) =>
      rule.replaceAll("[data-penumbra-tint]", '[data-penumbra-layer="bar"]');
    const barTint = asBar(veil(follow, view, { ...barCuts, over }));
    const place = `position: absolute; left: ${round(area.x - anchor.left)}px; top: ${round(area.y)}px; width: ${round(w)}px; height: ${round(h)}px;`;
    /** For what stays over the cut-outs: each layer that has some, whole. */
    const patchRules = () => {
      const cut: import("./css-bars.ts").Cut[] = [];
      const add = (
        name: string,
        rule: string,
        adds: boolean,
        cuts: readonly ViewRect[],
        ...rest: (readonly ViewRect[])[]
      ) => {
        const of = anchor.box.querySelector<HTMLElement>(`[data-penumbra-layer="${name}"]`);
        if (of && rule && cuts.length + (rest[1]?.length ?? 0))
          cut.push({
            of,
            whole: anchorRule(rule, "position: absolute; inset: 0;"),
            mask: maskOf(cuts, ...rest),
            adds,
          });
      };
      // (What glows on a bar itself stays bright.)
      const others = bright.filter((r) => !inBar(r.el));
      const adds = pageDark > 0;
      add(
        "pool",
        poolLayer(lights, night, view, null, pageDark, [], frame),
        adds,
        adds ? holes : others,
        adds ? over : [],
      );
      add("tint", veil(stay, view), pageDark > 0.5, cuts.cuts, cuts.keeps, walls, over);
      add("bar", asBar(veil(follow, view)), pageDark > 0.5, barCuts.cuts, barCuts.keeps, [], over);
      add("night", nightRule([], false), false, others);
      return patches?.rules(cut, place, Math.round(options.zIndex ?? 2147483647), area) ?? "";
    };
    // A dialog that is open, and what in it shines by itself.
    const top =
      night > 0 &&
      topNight?.rules(
        bright,
        // (The light that is added, and the night on it.)
        (own) => [
          pageDark > 0
            ? tintLayer(
                tinted.map((l) => ({ ...l, gated: false })),
                night,
                view,
                null,
                undefined,
                frame,
                pageDark,
              )
            : "",
          nightRule(own, false),
        ],
        inRoom,
        area,
      );
    const text = [
      nightRule(bright),
      inParts(poolLayerEl, holes.length > 0, (of, view) =>
        poolLayer(lights, night, view, null, pageDark, of(holes), frame, of(bright), of(over)),
      ),
      beams?.shadeLayer(SHADE, lights, night, view, pageDark) ?? "",
      tint,
      barTint,
    ]
      .filter(Boolean)
      .map((rule) => anchorRule(rule, place, options.zIndex))
      .concat(patches && bars.length ? patchRules() : [])
      .concat(top || [])
      .join("\n");
    if (!bars.length) patches?.rules([], "", 0);
    if (nightStyle.textContent !== text) nightStyle.textContent = text;
    if (live) {
      for (const [el, rule] of [
        [tintLayerEl, tint],
        [barLayerEl, barTint],
      ] as const) {
        live.playLive(el, rule);
        for (const patch of patches?.over(el) ?? []) live.playLive(patch, rule);
      }
    } else if (tinted.some((l) => l.colors)) loadLive();
    if (text && !nightStyle.isConnected) document.head.append(nightStyle);
    if (top && !anchored) {
      anchor.mount();
      anchored = true;
    }
    topNight?.show(!!top);
    if (live && topNight?.added) live.playLive(topNight.added, tint);
    const patterned = lights.some((l) => hasPattern(l) || (night > 0 && /spot|beam/.test(l.type)));
    const gateOf = (of: NonNullable<typeof inner>) =>
      of.gateIn(ROOM, {
        night: nightLayerEl,
        shapeOf: (l) => poolShapes([l], view, null, 1)[0],
        rest: all.filter((l) => l.type !== "directional" || !gates(l)),
        n: Math.min(night, 1),
        adds: NIGHT_ADD * Math.min(night, 1) * Math.min(pageDark, 1),
        // (One that casts its own shadows has them already.)
        mask: (l) =>
          cones(l)
            ? maskInTurn(over.map(maskRect), bright)
            : maskInTurn(over.map(maskRect), walls, cuts.keeps, cuts.cuts),
        casts: cones,
        footOf: (l, box) => footOf(l, box, null, view),
      });
    if (patterns)
      patterns.paint(
        lights,
        area,
        place.replaceAll("; ", ";"),
        screen,
        Math.min(night, 1),
        Math.round(options.zIndex ?? 2147483647) - 1,
        (light) =>
          poolShapes([light], view, null, Math.min(night, 1))[0]?.make(
            (e) => `rgb(0 0 0 / ${a3(e)})`,
          ),
        Math.min(pageDark, 1),
        gated && inner ? gateOf(inner) : undefined,
        // (What stays while the page scrolls would have the heights of what goes under it.)
        bars.length
          ? undefined
          : patterns.levelsOf(
              lit.flatMap((e) => (e.box && standsIn(e) ? [e.box] : [])),
              lying,
              area,
              boxPath,
            ),
      );
    else if (patterned) loadPatterns();
    const glows = lights.some((l) => hasGlare(l) || hasHaze(l));
    if (glares) {
      const hazy = lights.filter(hasHaze);
      const air = splitShapes(hazy, view, null, frame, 1);
      glares.air(
        air.page,
        air.fixed,
        hazy.filter((l) => l.type === "directional"),
        place.replaceAll("; ", ";"),
        frame,
        Math.round(options.zIndex ?? 2147483647),
      );
      glares.paint(
        given,
        pointer && { x: pointer.x + page.scrollX, y: pointer.y + page.scrollY },
        Math.round(options.zIndex ?? 2147483647),
        live,
      );
    } else if (glows) loadGlares();
    if ((text || patterned || glows) && !anchored) {
      anchor.mount();
      anchored = true;
    }
  };

  // How dark the page is, 0..1, from its background colour (the GPU's
  // NIGHT_DARK fade on the page colour's luminance). A style read: on
  // scans and light changes only.
  let pageDark = 0;
  let pageRgb: Rgb = [1, 1, 1];
  const readPage = () => {
    const css = (el: Element | null) => el && parseColor(getComputedStyle(el).backgroundColor);
    const [r, g, b] = css(document.body) ?? css(document.documentElement) ?? [1, 1, 1];
    pageRgb = [r, g, b];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const t = Math.min(Math.max((y - 0.15) / 0.35, 0), 1);
    pageDark = 1 - t * t * (3 - 2 * t);
  };

  // Only a changed stylesheet is written (a cursor move re-sends equal lights).
  // Coloured glass casts a shadow of its own colour (glassShade, roadmap
  // 24.1), so it can't share its depth's rule: each gets its own
  // --penumbra-shadow, which beats the zero-specificity rule.
  const stained = new Set<HTMLElement>();
  /** The sun's shadow of an element that can't share its depth's rule, if it is one. */
  const writeOwn = (e: Lit): boolean => {
    // Its own transmission (25.2) can't share its depth's rule either.
    const shade = e.albedo ? shadeOf(e) : null;
    if (e.el.dataset.depthShape || (!shade?.tint && !e.own && !e.turn)) return false;
    const straight = shade?.tint
      ? cssShadow(e.z - e.receiverZ, shade.opacity, lights, shade.tint, true, e.bevel)
      : cssShadow(e.z - e.receiverZ, e.opacity, lights, null, true, e.bevel);
    const shadow = turnBack(straight, e.turn);
    if (e.el.style.getPropertyValue("--penumbra-shadow") !== shadow)
      e.el.style.setProperty("--penumbra-shadow", shadow);
    return true;
  };
  const write = (): void => {
    const rules = fallbackStylesheet(pairs.values(), lights, glow, gloss > 0, !!halos, !!nears);
    const text = `@layer penumbra {\n${bare.size ? overNone(rules) : rules}\n}`;
    const wrote = LAYERS_BARE + (componentStyles?.write(text) ?? text);
    if (style.textContent !== wrote) style.textContent = wrote;
    if (findBare()) {
      write();
      return;
    }
    const now = new Set<HTMLElement>();
    for (const e of lit) {
      // Higher than its own depth says: it stands on another.
      const lift = e.receiverZ ? skyLift(e.z, lights, e.opacity) : NO_SHADOW;
      if (lift !== NO_SHADOW || e.lifted) {
        if (lift === NO_SHADOW) e.el.style.removeProperty("--penumbra-lift");
        else if (e.el.style.getPropertyValue("--penumbra-lift") !== lift)
          e.el.style.setProperty("--penumbra-lift", lift);
        e.lifted = lift !== NO_SHADOW;
      }
      if (writeOwn(e)) now.add(e.el);
    }
    for (const el of stained) if (!now.has(el)) el.style.removeProperty("--penumbra-shadow");
    stained.clear();
    for (const el of now) stained.add(el);
    paintTextures();
  };

  // `box-shadow: none` is not a shadow of the page's own to be left alone: a
  // library writes it on the cards and buttons it is asked to draw flat
  // (elevation={0}), as the docs ask for, and with WebGPU they have the
  // engine's. Such an element is told to draw its rule's list all the same.
  // Asked once of each, when the rules are there.
  const asked = new WeakSet<HTMLElement>();
  const bare = new Set<HTMLElement>();
  const findBare = () => {
    const found = lit.filter(({ el }) => {
      // (Letters and icons have none: their shadow has their own shape.)
      if (asked.has(el)) return false;
      asked.add(el);
      if (el.dataset.depthShape) return false;
      return getComputedStyle(el).boxShadow === "none";
    });
    for (const { el, shown } of found) {
      if (shown !== el) continue; // a component's box: components.ts
      bare.add(el);
      el.setAttribute(BARE, "");
    }
    return found.some(({ el }) => bare.has(el));
  };

  // Lamps. Each lit element's heights and material (from the scan), its box
  // (measured on scans and layout changes, only while a lamp is on) and the
  // shadow last written for it. Painting reads no layout, so following the
  // cursor costs one string per element per frame.
  interface Lit {
    el: HTMLElement;
    /** The box it is drawn as: itself, or one inside it (a web component's). */
    shown: HTMLElement;
    z: number;
    receiverZ: number;
    opacity: number;
    /** What cuts it (an `overflow`), nearest first. */
    clippers: readonly Element[];
    /** Its opacity is its own (data-transmission), not its depth rule's. */
    own: boolean;
    /** Px of its edge that are round (data-bevel). */
    bevel: number;
    /** How well its edge catches light. */
    rim: number;
    /** How far it is turned on the page, radians clockwise. */
    turn: number;
    /** Its grain (data-texture). */
    texture: string;
    /** Its gloss, if lamps show in it (roadmap 94.1). */
    shine: Shine | null;
    /** Glass's colour (for its tinted shadow), else null. */
    albedo: Rgb | null;
    box: LampBox | null;
    shadow: string;
    /** The part of it that is of what glows beside it (css-near.ts). */
    near: string;
    /** Its colour, if it glows along its edge (acrylic, velvet). */
    edge: EdgeGlow | null;
    /** Whether it has a sky lift of its own. */
    lifted: boolean;
  }
  let lit: Lit[] = [];
  /** How far each of them, and what they are in, was turned by itself when `lit` was read. */
  const turnedAt = new WeakMap<Element, number>();
  const shadeOf = (e: Lit) => glassShade(e.opacity, e.albedo, pageRgb);
  let lampsOn = false;
  // Surfaces with a grain (css-texture.ts), loaded with the page's first.
  let textures: ReturnType<typeof import("./css-texture.ts").createCssTextures> | null = null;
  let texturesLoading = false;
  let floorTexture: string | undefined;
  // Letters and icons cut in (css-cut.ts), the same.
  let cuts: ReturnType<typeof import("./css-cut.ts").createCssCut> | null = null;
  let cutsLoading = false;
  const paintCuts = () => {
    if (cuts) cuts.paint(lights);
    else if (
      !cutsLoading &&
      root.querySelector("[data-depth-shape]:is([data-depth^='-'], [data-bevel])")
    ) {
      cutsLoading = true;
      import("./css-cut.ts").then((m) => {
        if (!alive) return;
        cuts = m.createCssCut(root);
        paintCuts();
      }, failed("cut letters failed to load"));
    }
  };
  // Elements CSS cuts, their own shadow too (css-outline.ts), the same.
  let outlines: ReturnType<typeof import("./css-outline.ts").createCssOutlines> | null = null;
  let outlinesLoading = false;
  let cutOut: Lit[] = [];
  const paintOutlines = () => {
    if (cutOut.length) loadCovers();
    if (outlines) outlines.paint(cutOut, lights, covers?.over);
    else if (!outlinesLoading && cutOut.length) {
      outlinesLoading = true;
      import("./css-outline.ts").then((m) => {
        if (!alive) return;
        outlines = m.createCssOutlines(options.zIndex);
        paintOutlines();
      }, failed("cut-out shadows failed to load"));
    }
  };
  const paintTextures = () => {
    paintCuts();
    paintOutlines();
    if (textures) textures.paint(lit, lights, floorTexture, live);
    else if (
      !texturesLoading &&
      (floorTexture || lit.some((e) => e.texture || (e.shine && lampsOn)))
    ) {
      texturesLoading = true;
      import("./css-texture.ts").then((m) => {
        if (!alive) return;
        textures = m.createCssTextures();
        paintTextures();
      }, failed("textures failed to load"));
    }
  };
  // Lamps or a coloured sun: the elements' boxes are measured and the
  // layers repainted on scroll (the sun's shadow cut-outs, roadmap 23.2,
  // sit in viewport px under a fixed tint layer).
  let tracking = false;
  const track = () => {
    const was = tracking;
    tracking =
      lampsOn ||
      !!halos ||
      lights.some((l) => hasPattern(l) || (l.type === "directional" && tints(l)));
    if (tracking && !was) {
      measure();
      findMoving();
    }
    return was;
  };
  // What glows lights its neighbours (css-near.ts), loaded with the first.
  let nears: typeof import("./css-near.ts") | null = null;
  let nearsLoading = false;
  const findNear = () => {
    if (nearsLoading || !(halos || (glowing.size && glow > 0) || lit.some((e) => e.edge))) return;
    nearsLoading = true;
    // (What is as wide as an element has the shadows of a panel.)
    Promise.all([import("./css-near.ts"), loadLong()]).then(([m]) => {
      if (!alive) return;
      nears = m;
      write();
      relayout();
    }, failed("what glows lights no neighbours"));
  };
  let frame = 0;
  let moved = true; // an element or a lamp, since the last paint
  let nearMoved = true; // the same, but for the pointer: what glows and its neighbours
  let sent = ""; // the lights, as they were sent last
  /** Where each element was when it was painted last, and what lay over them. */
  const painted = new WeakMap<Element, LampBox | null>();
  let paintedOver = "[]";
  let paintedBars: readonly HTMLElement[] = [];
  const measure = () => {
    moved = nearMoved = true;
    const x = window.scrollX;
    const y = window.scrollY;
    const rects = lit.map((e) => e.shown.getBoundingClientRect()); // reads, then no writes
    const shows = new Map<Element, readonly number[]>();
    const windowOf = (c: Element) => {
      let w = shows.get(c);
      if (!w) {
        const inside = insideOf(c, c.getBoundingClientRect());
        w = inside
          ? inside.map((v, side) => v + (side % 2 ? y : x))
          : [-Infinity, -Infinity, Infinity, Infinity];
        shows.set(c, w);
      }
      return w;
    };
    lit.forEach((e, i) => {
      const r = rects[i];
      const k = (r && !e.turn && scaleOf(e.shown, r)[0]) || 1;
      // (A style read: the cut-outs follow rounded corners.)
      const radii = r
        ? cornersIn(getComputedStyle(e.shown), r.width / k, r.height / k).map((v) => v * k)
        : [];
      const all = e.clippers.map(windowOf);
      const side = (k: number, most: "max" | "min") =>
        Math[most](...all.map((w) => w[k] as number));
      // (Scrolled out of its list, it lights nothing and nothing lights it.)
      const out = all.some(
        ([left = 0, top = 0, right = 0, bottom = 0]) =>
          !r ||
          r.right + x < left - FAR ||
          r.left + x > right + FAR ||
          r.bottom + y < top - FAR ||
          r.top + y > bottom + FAR,
      );
      e.box =
        r && !out
          ? {
              radius: Math.min(radii[0] ?? 0, r.width / 2, r.height / 2),
              ...(new Set(radii).size > 1 && { radii }),
              cx: r.left + r.width / 2 + x,
              cy: r.top + r.height / 2 + y,
              // (What is measured of a turned one is the upright box around it.)
              halfW: ((e.turn && e.shown.offsetWidth) || r.width) / 2,
              halfH: ((e.turn && e.shown.offsetHeight) || r.height) / 2,
              ...(e.turn && { turn: e.turn }),
              ...(all.length && {
                clip: [side(0, "max"), side(1, "max"), side(2, "min"), side(3, "min")] as const,
              }),
              z: e.z,
              receiverZ: e.receiverZ,
              opacity: e.opacity,
              bevel: e.bevel,
              rim: e.rim,
            }
          : null;
    });
    bars = covers?.bars(lit) ?? [];
    patches?.set(bars);
    riding = !!covers?.rides(lit);
    lyingOver = (covers?.boxes(lit) ?? []).map((r) => ({
      ...r,
      radius: cornerRadius(r.radius, r.w, r.h),
    }));
  };
  // Its own timing (stats().lastFrame, roadmap 24.3): the main-thread ms of
  // the last repaint (the layers' stylesheet and each element's lamp
  // shadow), so a page can check the fallback stays in budget on scroll.
  let paints = 0;
  let lastPaint: FrameStats | null = null;
  const paint = () => {
    frame = 0;
    if (!alive) return;
    const t0 = performance.now();
    const view: LampView = { ...viewNow(), night };
    patches?.place();
    // Not for a scroll alone, unless a light goes with the screen.
    const again = moved || !!shining?.changing || lights.some(fixedToView);
    if (nearMoved) shining = null;
    const nearer = nearMoved || !!shining?.changing;
    nearMoved = false;
    // By where each element is from the lamp: not again for a scroll, which
    // moves both. (First, as it may ask for styles: after the layers' are written
    // the browser would work out all of them there and then.)
    if (lampsOn && moved) {
      readShining();
      readBright();
      paintTextures();
    }
    view.more = shining?.lights;
    const casts = casting();
    if (night > 0 || tracking || patterns || nightStyle.textContent) writeNight(view, !again);
    moved = false;
    if (again) {
      for (const e of lit) painted.set(e.el, e.box);
      paintedOver = JSON.stringify(lyingOver);
      paintedBars = bars;
    }
    const at = pointer ? ([pointer.x + view.scrollX, pointer.y + view.scrollY] as const) : null;
    // (What glows is on the page as its neighbours are: not again for a scroll.)
    const own = nears && nearer ? (readShining()?.own ?? []) : [];
    const faces = nears && nearer && glow > 0 ? readBright() : [];
    for (const e of again ? lit : []) {
      const box = e.box && e.albedo ? { ...e.box, ...shadeOf(e) } : e.box;
      if (nears && nearer && box) {
        const edge = e.edge && nears.materialEdge(TOOLS, e.edge, box, lights, at, view);
        const near = nears.nearShadow(TOOLS, e.el, box, own, faces, glow, lights, at, view);
        e.near = edge && near ? `${near}, ${edge}` : near || edge || "";
      }
      view.casts = standsIn(e) ? casts : undefined;
      const lamp = lampsOn && box ? lampShadow(box, lights, at, view) : "";
      const all = lamp && e.near ? `${lamp}, ${e.near}` : lamp || e.near;
      const shape = e.el.dataset.depthShape;
      const inked = shape === "text" || shape === "alpha";
      // (Cut in, css-cut.ts draws them.)
      const shadow =
        inked && e.z > e.receiverZ && (all || e.turn)
          ? inkOf(e, all, shape === "alpha")
          : inked
            ? ""
            : turnBack(all, e.turn);
      if (shadow === e.shadow) continue;
      e.shadow = shadow;
      if (inked) {
        if (shadow) e.el.style.setProperty("--penumbra-ink", shadow);
        else e.el.style.removeProperty("--penumbra-ink");
        continue;
      }
      if (shadow) e.el.style.setProperty("--penumbra-lamp", shadow);
      else e.el.style.removeProperty("--penumbra-lamp");
    }
    restyled.takeRecords(); // (what was written here moves nothing)
    paints++;
    lastPaint = {
      frame: paints,
      cpuMs: performance.now() - t0,
      readMs: 0,
      uploaded: 0,
      drawn: true,
    };
  };
  /**
   * Letters and icons: the shadows of the lamps, then the sun's, as a
   * text-shadow or as filters. Those chain, so a second is a shadow of the
   * first one's shadow too: only the strongest lamp's then.
   */
  const inkOf = (e: Lit, lamps: string, filters: boolean) => {
    const sun = cssShadow(e.z - e.receiverZ, e.opacity, lights, null, false);
    const list = (raw: string) => turnBack(inkShadow(raw), e.turn);
    const [first, second] = [list(lamps), list(sun)];
    if (!filters) return first === NO_SHADOW ? second : `${first}, ${second}`;
    return [first, second].map(dropShadow).join(" ");
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  // Heights in the stylesheet change with a class, a theme or a media query.
  let tokens: MutationObserver | null = null;
  const watchTokens = () => {
    if (tokens) return;
    tokens = new MutationObserver(() => scan());
    tokens.observe(document.documentElement, { subtree: true, attributeFilter: ["class"] });
  };
  const onResize = () => {
    if (tokens) scan();
    relayout();
  };
  const relayout = () => {
    brightAt = null;
    const placed =
      tracking || lit.some((e) => e.turn || (nears && e.edge)) || (nears && glowing.size);
    if (!placed) {
      if (night > 0 && glowing.size) {
        moved = true;
        schedule();
      }
      return;
    }
    measure();
    schedule();
  };
  // What moves an element and is no change of what is lit: a style or a class
  // of anything it is in, a list that scrolls, a transition. By a lamp its
  // shadow and its place in the layers go with it. (What is measured, and at
  // most once a frame.)
  let shifting = 0;
  /** Whether where things are matters to the layers: by a lamp, and to a night with something that glows. */
  const follows = () => tracking || (night > 0 && glowing.size > 0);
  /** Those with another style or class, which may be turned by it. */
  const restyledNow = new Set<Element>();
  const shifted = (turned = false) => {
    if (!(follows() || turned) || shifting) return;
    shifting = requestAnimationFrame(() => {
      shifting = 0;
      const start = performance.now();
      // Turned by a script, under a sun as well: the shadow is turned back by as much.
      let some = false;
      for (const el of restyledNow)
        if (!turning.has(el)) some = turnTo(el, turnedAt.get(el) ?? 0) || some;
      restyledNow.clear();
      if (!follows()) {
        if (some) relayout();
        return;
      }
      const before = [moved, nearMoved] as const;
      measure();
      // (Against what was painted, not what was measured last: slow steps add up.)
      const same = (a: LampBox | null | undefined, b: LampBox | null) =>
        a === b ||
        (!!a &&
          !!b &&
          [a.cx - b.cx, a.cy - b.cy, a.halfW - b.halfW, a.halfH - b.halfH].every(
            (d) => Math.abs(d) < 0.3,
          ) &&
          Math.abs((a.turn ?? 0) - (b.turn ?? 0)) < 0.01 &&
          `${a.clip}` === `${b.clip}`);
      if (
        lit.some((e) => !same(painted.get(e.el), e.box)) ||
        paintedOver !== JSON.stringify(lyingOver) ||
        paintedBars.length !== bars.length ||
        paintedBars.some((el, i) => el !== bars[i])
      ) {
        brightAt = null;
        cancelAnimationFrame(frame); // (the one that was asked for: this is it)
        paint();
      } else {
        [moved, nearMoved] = before;
        patches?.place(); // (a header that slides away moves nothing lit)
      }
      for (const el of moving)
        if (!el.isConnected || !el.getAnimations().some(isPassing)) moving.delete(el);
      for (const el of endless)
        if (!el.isConnected || !el.getAnimations().some(isEndless)) endless.delete(el);
      if (moving.size) shifted();
      // (Not while all are paused, as under the pointer: looked at again then.)
      else if ([...endless].some((el) => el.getAnimations().some(isRunning)))
        endlessTimer ??= setTimeout(
          () => {
            endlessTimer = undefined;
            shifted();
          },
          ENDLESS_REST * (performance.now() - start),
        );
    });
  };
  // One without an end, as a card that floats: each time after a rest that is so
  // many times as long as that took. A few cards are followed at each frame, and
  // a page full of them more seldom.
  const endless = new Set<Element>();
  /** By the clock: what goes with a scroll is still while the page is. */
  const isRunning = (a: Animation) => a.playState === "running" && a.timeline === document.timeline;
  /** One that ends some time. */
  const isPassing = (a: Animation) => {
    const end = a.effect?.getComputedTiming().endTime;
    return isRunning(a) && typeof end === "number" && end < Number.POSITIVE_INFINITY;
  };
  let endlessTimer: ReturnType<typeof setTimeout> | undefined;
  const isEndless = (a: Animation) =>
    a.effect?.getComputedTiming().endTime === Number.POSITIVE_INFINITY &&
    !!(a.effect as KeyframeEffect).getKeyframes?.().some((k) => MOVERS.some((p) => p in k));
  const changes = (a: Animation, test: (property: string) => boolean) =>
    !!(a.effect as Partial<KeyframeEffect> | null)
      ?.getKeyframes?.()
      .some((k) => Object.keys(k).some(test));
  /** Looked at, and nothing to us: what they run on holds nothing lit, or stays where it is. */
  let idle = new WeakSet<Animation>();
  // What runs by now, said or not: of `element.animate()` there is no event.
  const findMoving = () => {
    if (!lit.length) return;
    let some = false;
    for (const a of document.getAnimations()) {
      const el = (a.effect as KeyframeEffect | null)?.target;
      if (
        !el ||
        idle.has(a) ||
        (a.effect as KeyframeEffect).pseudoElement ||
        moving.has(el) ||
        endless.has(el) ||
        !isRunning(a)
      )
        continue;
      const lays = changes(a, (p) => LAYS_OUT.test(p));
      // (A bar that loads for ever, by its width, moves nothing.)
      const ours = holdsLit(el) || bars.some((bar) => el.contains(bar));
      if (isEndless(a) ? !ours : !(lays || (ours && changes(a, (p) => MOVERS.includes(p))))) {
        idle.add(a);
        continue;
      }
      startTurning(el);
      if (!follows()) continue;
      if (isEndless(a)) endless.add(el);
      else if (isPassing(a)) moving.add(el);
      else continue;
      some = true;
    }
    if (some) shifted();
  };
  // Asked for a moment after what may have started one: by then the frame's own
  // work is done, and the answer costs no styles of its own (as in follow.ts).
  let lookTimer: ReturnType<typeof setTimeout> | undefined;
  const lookSoon = () => {
    lookTimer ??= setTimeout(() => {
      requestAnimationFrame(() => {
        lookTimer = setTimeout(() => {
          lookTimer = undefined;
          if (alive) findMoving();
        });
      });
    }, 30);
  };
  /** Through the shadow roots of web components too. */
  const holds = (outer: Node, el: Element) =>
    parts ? parts.within(outer, el) : outer.contains(el);
  const holdsLit = (el: Node) => lit.some((e) => holds(el, e.el));
  /** By night a dialog that opens or closes has its night, whatever the lights are. */
  const opens = () => {
    if (!(night > 0)) return;
    loadCovers();
    moved = true;
    schedule();
  };
  const restyled = new MutationObserver((records) => {
    const at = [...new Set(records.map((r) => r.target as Element))].filter(
      (el) => !anchor.box.contains(el),
    );
    if (!at.length) return;
    for (const el of at) if (holdsLit(el)) restyledNow.add(el);
    if (records.some((r) => r.attributeName === "open")) opens();
    if (records.some((r) => r.attributeName !== "style")) {
      covers?.restack();
      if (cutOut.length) paintOutlines(); // (under a menu that has opened)
    }
    lookSoon();
    shifted(restyledNow.size > 0);
  });
  restyled.observe(document.documentElement, {
    subtree: true,
    attributeFilter: ["style", "class", "hidden", "open"],
  });
  const onInnerScroll = ({ target }: Event) => {
    lookSoon(); // (what comes into view may slide in)
    if (follows() && target !== document && holdsLit(target as Node)) shifted();
  };
  // A transition or an animation that ends some time: at each frame of it.
  const moving = new Set<Element>();
  const onMove = ({ type, target }: Event) => {
    if (!(target instanceof Element)) return;
    // (What is after something that opens is pushed along: a transition of its height.)
    if (
      follows() &&
      !/end|cancel/.test(type) &&
      target
        .getAnimations()
        .some(
          (a) =>
            isPassing(a) &&
            (LAYS_OUT.test((a as CSSTransition).transitionProperty ?? "") ||
              holdsLit(target) ||
              bars.some((bar) => target.contains(bar))),
        )
    )
      moving.add(target);
    if (type === "animationstart") findMoving();
    shifted();
  };
  for (const type of MOVES) document.addEventListener(type, onMove, { passive: true });
  document.addEventListener("scroll", onInnerScroll, { passive: true, capture: true });
  // One that is paused under the pointer goes on without a word of it, and what
  // answers to a hand is often moved by `element.animate()`.
  const onInput = (e: Event) => {
    // (Not for what this puts over a dialog itself.)
    if (anchor.box.contains(e.target as Node | null)) return;
    if (e.type === "toggle") opens();
    if (endless.size || e.type === "toggle") shifted(); // (a popover has opened)
    lookSoon();
  };
  for (const type of INPUTS) document.addEventListener(type, onInput, INPUT);
  // A cursor or a bar is fixed to the viewport: it lands elsewhere on the
  // page when it scrolls.
  const onScroll = () => {
    if (riding) shifted();
    if (tracking || night > 0 || patterns) schedule();
  };
  const resizes = new ResizeObserver(relayout);
  resizes.observe(root);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });

  let alive = true;
  // Web components (components.ts), loaded with the page's first.
  let parts: import("./components.ts").Components | undefined;
  let componentStyles: ReturnType<typeof import("./components.ts").createComponentStyles> | null =
    null;
  let partsLoading = false;
  const findComponents = () => {
    if (partsLoading || !hasComponents(root)) return;
    partsLoading = true;
    import("./components.ts").then((m) => {
      if (!alive) return;
      const styles = m.createComponentStyles();
      componentStyles = styles;
      parts = m.createComponents(
        root,
        (inner) => {
          observer.observe(inner, WATCHED);
          styles.adopt(inner);
        },
        scan,
      );
      scan();
      write();
    }, failed("web components are not lit"));
  };

  // Which depth/material pairs exist, and the glow colour of each emissive
  // element (its data-emission, or else its background colour: a style
  // read, not a layout read). Runs on DOM changes only.
  const scan = () => {
    if (!parts) findComponents();
    const elements = parts?.find("[data-depth]") ?? [
      ...(root.matches("[data-depth]") ? [root] : []),
      ...root.querySelectorAll("[data-depth]"),
    ];
    const boxes = new Map<HTMLElement, HTMLElement>();
    idle = new WeakSet();
    count = elements.length;
    const next = new Map<string, readonly [string, string]>();
    const nowGlowing = new Set<HTMLElement>();
    const nowReflecting = new Set<HTMLElement>();
    const heights = new Map<Element, number>();
    const before = new Map(lit.map((e) => [e.el, e]));
    // By itself and by all that it is in; each asked once.
    const turns = new Map<Element, number>();
    for (const [el] of turning) turning.set(el, turnOf(getComputedStyle(el)));
    const turned = (el: Element | null | undefined): number => {
      if (!el) return 0;
      let turn = turns.get(el);
      if (turn === undefined) {
        const own = turnOf(getComputedStyle(el));
        turnedAt.set(el, own);
        turn = own + turned(parts ? parts.up(el) : el.parentElement);
        turns.set(el, turn);
      }
      return turn;
    };
    // And what cuts it: each it is in with an `overflow`.
    const cutBy = new Map<Element, readonly Element[]>();
    const clippersOf = (el: Element): readonly Element[] => {
      let all = cutBy.get(el);
      if (!all) {
        const above = (a: Element) => (parts ? parts.up(a) : a.parentElement);
        const { position } = getComputedStyle(el);
        let up = above(el);
        // (Placed by one further out, it isn't cut by those between.)
        while (position === "absolute" && up && up !== document.body) {
          const s = getComputedStyle(up);
          if (s.position !== "static" || s.transform !== "none") break;
          up = above(up);
        }
        all =
          !up || up === document.body || position === "fixed"
            ? []
            : getComputedStyle(up).overflow === "visible"
              ? clippersOf(up)
              : [up, ...clippersOf(up)];
        cutBy.set(el, all);
      }
      return all;
    };
    lit = [];
    for (const found of elements) {
      const depth = depthOf(found);
      if (depth === null) continue;
      const material = found.getAttribute("data-material") ?? "";
      // One from the stylesheet is no use as a selector: it has a rule of its own.
      const token = isToken(found.getAttribute("data-depth"));
      if (token) watchTokens();
      else next.set(`${depth}|${material}`, [depth, material]);
      // (An SVG icon has all that is asked of one here but a layout size.)
      const icon =
        found instanceof SVGElement && found.getAttribute("data-depth-shape") === "alpha";
      if (!(found instanceof HTMLElement || icon)) continue;
      const el = found as HTMLElement;
      // Document order: a lit ancestor's height is known before its children's.
      const parent = parts
        ? parts.above(el, "[data-depth]")
        : el.parentElement?.closest("[data-depth]");
      const shown = parts?.boxOf(el) ?? el;
      if (shown !== el) boxes.set(el, shown);
      const receiverZ = (parent && heights.get(parent)) || 0;
      const z = receiverZ + Number(depth);
      heights.set(el, z);
      const known = Object.hasOwn(MATERIALS, material)
        ? MATERIALS[material as keyof typeof MATERIALS]
        : null;
      // How much of the light its shadow blocks, as the engine's slabs
      // (shadowOpacity): the material's, or its own data-transmission
      // (roadmap 25.2), and none for an emitter, a light source itself.
      // An unknown material is matte, as on the GPU.
      const transmission = parseUnit(el.dataset.transmission);
      const opacity = shadowOpacity(known ?? MATERIALS.matte, transmission);
      // Glass's colour tints the light through it (a style read).
      const albedo =
        opacity > 0 && opacity < 1 ? parseColor(getComputedStyle(shown).backgroundColor) : null;
      const style = (raw = "") => {
        if (!isToken(raw)) return raw;
        watchTokens();
        return inStyle(raw, getComputedStyle(el)).trim();
      };
      const bevel = el.dataset.depthShape ? 0 : Number(style(el.dataset.bevel)) || 0;
      const old = before.get(el);
      before.delete(el);
      lit.push({
        el,
        shown,
        z,
        receiverZ,
        opacity,
        own: token || transmission !== undefined || bevel > 0,
        bevel,
        rim: (known ?? MATERIALS.matte).rim,
        turn: turned(el),
        clippers: clippersOf(el),
        // (A metal without one bows a little, and is drawn with them.)
        texture: style(el.dataset.texture) || ((known?.metal ?? 0) > 0.5 ? METAL_FACE : ""),
        shine: known?.sheen
          ? {
              of: known,
              // (A style read, as for glass.)
              ...(known.metal > 0.5 && { colour: getComputedStyle(shown).backgroundColor }),
            }
          : null,
        albedo,
        box: null,
        shadow: old?.shadow ?? "",
        near: old?.near ?? "",
        lifted: old?.lifted ?? false,
        edge:
          known && ((known.edgeGlow ?? 0) > 0 || (known.velvet ?? 0) > 0)
            ? {
                of: known,
                color: parseColor(getComputedStyle(shown).backgroundColor) ?? [1, 1, 1],
              }
            : null,
      });
      if (gloss > 0) {
        // A style read, not a layout read, as for the glow colour below.
        const reflection = cssReflection(
          Number(depth),
          gloss,
          getComputedStyle(shown).backgroundColor,
        );
        if (reflection) {
          nowReflecting.add(el);
          if (el.style.getPropertyValue("--penumbra-reflection") !== reflection)
            el.style.setProperty("--penumbra-reflection", reflection);
        }
      }
      if (material === "emissive") {
        nowGlowing.add(el);
        const color = el.dataset.emission || getComputedStyle(shown).backgroundColor;
        if (el.style.getPropertyValue("--penumbra-glow") !== color)
          el.style.setProperty("--penumbra-glow", color);
      }
    }
    cutOut = lit.filter(({ shown, el, z, receiverZ, opacity }) => {
      const shape = el.dataset.depthShape;
      if (z <= receiverZ || !opacity || (shape && shape !== "frame")) return false;
      if (shape) return true;
      const { clipPath, maskImage } = getComputedStyle(shown);
      return `${clipPath}${maskImage}` !== "nonenone";
    });
    for (const old of before.values()) {
      old.el.style.removeProperty("--penumbra-lamp");
      old.el.style.removeProperty("--penumbra-lift");
      old.el.style.removeProperty("--penumbra-ink");
    }
    for (const el of glowing) if (!nowGlowing.has(el)) el.style.removeProperty("--penumbra-glow");
    glowing.clear();
    for (const el of nowGlowing) glowing.add(el);
    for (const el of reflecting)
      if (!nowReflecting.has(el)) el.style.removeProperty("--penumbra-reflection");
    reflecting.clear();
    for (const el of nowReflecting) reflecting.add(el);
    componentStyles?.mark(boxes);
    if (parts) halos?.look(parts);
    findNear();
    const changed = next.size !== pairs.size || [...next.keys()].some((key) => !pairs.has(key));
    pairs = next;
    // Always: a glass element's colour, or an element's own transmission,
    // may have changed (its own shadow).
    if (
      changed ||
      stained.size ||
      lit.some((e) => e.albedo || e.own || e.turn || e.receiverZ || !asked.has(e.el))
    )
      write();
    else paintTextures();
    relayout();
    // (Not at each change of a page that keeps changing: it goes over all of it.)
    clearTimeout(coversTimer);
    if (covers)
      coversTimer = setTimeout(() => {
        covers?.forget();
        lookAgain();
      }, 200);
  };

  // Elements that are lights glow (css-glow.ts), loaded with the first.
  let halos: import("./css-glow.ts").CssGlow | null = null;
  let halosLoading = false;
  const findLights = () => {
    if (
      halosLoading ||
      !(
        document.querySelector(LAMPS) ||
        [...(parts?.roots ?? [])].some((inner) => inner.querySelector(LAMPS))
      )
    )
      return;
    halosLoading = true;
    import("./css-glow.ts").then((m) => {
      if (!alive) return;
      halos = m.createCssGlow(root, () => {
        moved = nearMoved = true;
        schedule();
      });
      if (parts) halos.look(parts);
      findNear();
      track();
      write();
      schedule();
    }, failed("the lights' glow failed to load"));
  };
  const observer = new MutationObserver(() => {
    scan();
    lookSoon();
    findLights();
  });
  observer.observe(root, WATCHED);
  // A theme switched by a class or an attribute of the page's (its colour may
  // take a transition to get there).
  const onTheme = (e?: unknown) => {
    const { target, propertyName = "color" } = (e ?? {}) as Partial<TransitionEvent>;
    if (target && target !== document.body && target !== document.documentElement) return;
    const was = `${pageRgb}`;
    if (/color$/.test(propertyName)) readPage();
    if (`${pageRgb}` === was) return;
    write();
    writeNight();
  };
  // What a transition or an animation turns: its shadow falls another way as it
  // goes. Asked at each frame while there is one, and only of what turns; the
  // rest of what is lit is left alone.
  const turning = new Map<Element, number>();
  let turnFrame = 0;
  const TURNS = /^(transform|rotate)$/;
  const isTurning = (el: Element) =>
    el.getAnimations().some((a) => {
      if (!isRunning(a)) return false;
      const property = (a as Partial<CSSTransition>).transitionProperty;
      if (property) return TURNS.test(property);
      const keys = (a.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
      return keys.some((key) => "transform" in key || "rotate" in key);
    });
  /** Whether an element is turned by now, from `was`: what is lit in it goes with it. */
  const turnTo = (el: Element, was: number) => {
    const now = turnOf(getComputedStyle(el));
    if (Math.abs(now - was) < 0.02) return false; // about a degree
    turnedAt.set(el, now);
    for (const e of lit) {
      if (!holds(el, e.el)) continue;
      e.turn += now - was;
      if (writeOwn(e)) stained.add(e.el);
      else if (stained.delete(e.el)) e.el.style.removeProperty("--penumbra-shadow");
    }
    return true;
  };
  const turn = () => {
    turnFrame = 0;
    if (!alive) return;
    let some = false;
    for (const [el, was] of turning) {
      if (!el.isConnected || !isTurning(el)) {
        turning.delete(el);
        continue;
      }
      if (!turnTo(el, was)) continue;
      turning.set(el, turnedAt.get(el) ?? 0);
      some = true;
    }
    if (some) relayout();
    if (turning.size) turnFrame = requestAnimationFrame(turn);
    else scan(); // where it has come to, exactly
  };
  const startTurning = (target: EventTarget | null) => {
    if (!(target instanceof Element) || turning.has(target)) return;
    if (!holdsLit(target) || !isTurning(target)) return;
    // (Its angle as it was when `lit` was read: before it began.)
    turning.set(target, turnedAt.get(target) ?? 0);
    turnFrame ||= requestAnimationFrame(turn);
  };
  const onTurn = ({ target }: Event) => startTurning(target);
  for (const type of ["transitionrun", "animationstart"])
    document.addEventListener(type, onTurn, { passive: true });
  const themes = new MutationObserver(() => onTheme());
  for (const el of [document.documentElement, document.body])
    if (el) themes.observe(el, { attributes: true });
  document.addEventListener("transitionend", onTheme, { passive: true });
  scan();
  findLights();
  write();

  return {
    setLights(next, nextPointer) {
      if (!beams && next.some((l) => DRAWN.test(l.type))) {
        void loadBeams().then(
          // Drawn as the lights are by then, if the scene is still there.
          () => alive && this.setLights(given, pointer),
          failed("beams failed to load"),
        );
      }
      if (next.some((l) => l.type === "spot")) beams?.whenStill(() => alive && schedule());
      const hadLamps = lampsOn;
      given = next;
      const now = JSON.stringify(next);
      if (now !== sent) nearMoved = true;
      sent = now;
      lights = next.map(oneColor);
      moved = true;
      pointer = nextPointer;
      lampsOn = lights.some(isLamp);
      readPage();
      write();
      const wasTracking = track();
      if (tracking || hadLamps || wasTracking || night > 0) schedule();
      else {
        // Otherwise nothing moves on scroll: written now.
        writeNight();
        if (nears || lit.some((e) => e.turn)) schedule();
      }
    },
    setQuality(next) {
      quality = next; // nothing to scale: the browser draws the shadows
    },
    setBounce(bounce: BounceSettings | null) {
      glow = bounce ? bounce.strength : 0;
      findNear();
      write();
      relayout();
    },
    setGrounded() {
      // CSS box-shadows stay plates.
    },
    setFloor(next) {
      const was = gloss;
      gloss = Math.min(Math.max(next.gloss ?? 0, 0), 1) || 0;
      floorTexture = next.texture;
      paintTextures();
      if (gloss === was) return;
      scan(); // sets or clears each element's reflection
      write();
    },
    setNight(next) {
      const same = night === next || !lampsOn;
      night = next;
      if (same) return writeNight();
      moved = true; // the lamps' shadows too, as dark as the room is by then
      schedule();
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
        lastFrame: lastPaint,
        gpu: null,
      };
    },
    refresh() {
      parts?.forget();
      scan();
      findMoving();
    },
    destroy() {
      alive = false;
      halos?.destroy();
      textures?.destroy();
      topNight?.clear();
      patterns?.destroy();
      glares?.destroy();
      cuts?.destroy();
      outlines?.destroy();
      observer.disconnect();
      parts?.destroy();
      componentStyles?.destroy();
      themes.disconnect();
      document.removeEventListener("transitionend", onTheme);
      for (const type of ["transitionrun", "animationstart"])
        document.removeEventListener(type, onTurn);
      cancelAnimationFrame(turnFrame);
      resizes.disconnect();
      tokens?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      for (const type of MOVES) document.removeEventListener(type, onMove);
      for (const type of INPUTS) document.removeEventListener(type, onInput, INPUT);
      clearTimeout(lookTimer);
      document.removeEventListener("scroll", onInnerScroll, { capture: true });
      cancelAnimationFrame(shifting);
      clearTimeout(coversTimer);
      clearTimeout(endlessTimer);
      restyled.disconnect();
      if (frame) cancelAnimationFrame(frame);
      style.remove();
      nightStyle.remove();
      anchor.destroy();
      for (const el of glowing) el.style.removeProperty("--penumbra-glow");
      glowing.clear();
      for (const el of bare) el.removeAttribute(BARE);
      for (const el of reflecting) el.style.removeProperty("--penumbra-reflection");
      reflecting.clear();
      for (const e of lit) {
        e.el.style.removeProperty("--penumbra-lamp");
        e.el.style.removeProperty("--penumbra-lift");
        e.el.style.removeProperty("--penumbra-ink");
      }
      for (const el of stained) el.style.removeProperty("--penumbra-shadow");
      stained.clear();
      lit = [];
    },
  };
}
