// A night room in the colour of its lamps, without WebGPU: loaded (with css-covers.ts) with the first
// coloured light by night over a page that isn't dark.
//
// The plain night (nightLayer in css-renderer.ts) is a dark sheet with holes: it can
// say how much light there is, and not in which colour. Under a warm lamp a white page
// was grey, and with WebGPU it is golden. There the page is multiplied by the room's
// light, in each channel c
//
//   room = (1 − n) + n · (1 − (1 − f) · e^(−G·Σ Eᵢcᵢ)) = 1 − n(1 − f) · Π e^(−G·Eᵢcᵢ),
//
// n the night, f its floor, Eᵢ what a lamp gives there (nightRoom in night.wgsl). And
// 1 − room, a product, is what `screen` makes of layers:
//
//   screen(a, b) = 1 − (1 − a)(1 − b).
//
// So the room is a colour, 1 − n(1 − f), with one gradient for each lamp screened over
// it, of 1 − e^(−G·Eᵢcᵢ), and all of it is multiplied with the page: what the shader
// does, exactly. A dark page keeps the plain night: there the lamps' colour is light
// that is added, and two blended layers are more work than one.

import type { Gate } from "./css-pattern.ts";
import type { FixedFrame, PoolShape } from "./css-renderer.ts";
import type { Light } from "./light.ts";
import { parseColor } from "./material.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
interface Tools {
  /** NIGHT_GAIN and NIGHT_SKY of the shaders. */
  gain: number;
  sky: number;
  /** The page's colour, which the walls have too. */
  page: readonly number[];
  paintLayers(layers: readonly string[]): string;
  fixedPart(selector: string, frame: FixedFrame, declarations: string): string;
}

/** Of the light that a night leaves everywhere, how much has no colour (NIGHT_FLOOR in night.wgsl). */
const FLOOR = 0.03;
/** BOUNCE_LOW in night.wgsl. */
const LOW = 30;
/** BOUNCE_LIT and BOUNCE_SPREAD there. */
const LIT = 0.07;
const SPREAD = 2.5;
/**
 * How far from its pool, px, the walls' light is taken for all of the room: where it is
 * most of what there is. By a lamp that is far out. What ends (a cone) has only that right
 * beside it.
 */
const FROM = 520;
const BESIDE = 250;
/** WARM_FADE in shadows.wgsl: a warm lamp's light goes red as it gets less. */
const WARM = [1, 0.6, 0.25];

/** The eye by night (nightVision in night.wgsl): what is dark goes grey, and a little blue. */
const VISION = 0.45;
const BLUE = [0.87, 1, 1.33];
const LUMA = [0.2126, 0.7152, 0.0722];

const byte = (v: number) => Math.round(v * 2550) / 10;

/** Of three channels at once: a colour at an alpha, which screened comes to `light`. */
export function lightOf(light: readonly number[]): string {
  const most = Math.max(...light, 0);
  if (most < 0.0005) return "rgb(0 0 0 / 0)";
  return `rgb(${light.map((v) => byte(v / most)).join(" ")} / ${Math.round(most * 1000) / 1000})`;
}

/** The light that no lamp's place decides: the sky's and a moon's, and what the lamps give the room. */
export function roomFloor(
  { gain, sky, page }: Pick<Tools, "gain" | "sky" | "page">,
  lights: readonly Light[],
  night: number,
): number[] {
  const fill = [0, 0, 0];
  const walls = [0, 0, 0];
  for (const l of lights) {
    const c = parseColor(l.color) ?? [1, 1, 1];
    const even = l.type === "ambient" ? l.strength * sky : l.type === "directional" && l.intensity;
    if (even === false) {
      // The lamps' light off the walls (litBounce there), as much as it is FROM px away:
      //   I · h² / (h² + LOW²) · LIT / (1 + FROM² / r²),
      // r what the pool is wide. What hangs low lights a small spot, which gives little.
      const h = "height" in l ? l.height : 0;
      const wide =
        l.type === "spot"
          ? h * Math.tan((Math.min(l.cone, 78) * Math.PI) / 180)
          : l.type === "beam" && l.radius > 0
            ? l.radius / 4
            : h;
      const near = 1 + ((l.type === "spot" ? BESIDE : FROM) / Math.max(SPREAD * wide, 1)) ** 2;
      const given = (LIT * l.intensity * h * h) / (h * h + LOW * LOW) / near;
      c.forEach((v, i) => {
        walls[i] = (walls[i] ?? 0) + v * given * (page[i] ?? 1);
      });
    } else
      c.forEach((v, i) => {
        fill[i] = (fill[i] ?? 0) + v * even;
      });
  }
  // (None of the walls by a moon alone.)
  const room = fill.map(
    (f, i) => 1 - night * (1 - FLOOR) * Math.exp(-gain * (f + (walls[i] ?? 0))),
  );
  // (Less where the sky or a moon fills it: a quarter of the day's light has its colour.)
  const seen = room.reduce((sum, v, i) => sum + v * (LUMA[i] ?? 0), 0);
  const t = Math.min(Math.max((seen - 0.05) / 0.2, 0), 1);
  const s = night * VISION * (1 - t * t * (3 - 2 * t));
  return room.map((v, i) => v * (1 - s) + seen * (BLUE[i] ?? 1) * s);
}

/** A light's pool, painted with what it gives the room (1 − e^(−G·Eᵢcᵢ)). */
const poolIn =
  (gain: number) =>
  ({
    make,
    color,
    intensity,
    warmth,
  }: Pick<PoolShape, "make" | "color" | "intensity" | "warmth">) =>
    make((e) =>
      lightOf(
        color.map((c, i) => {
          const warm = (WARM[i] ?? 1) ** (warmth * (1 - Math.min(e, 1)));
          return 1 - Math.exp(-gain * intensity * e * c * warm);
        }),
      ),
    );

/**
 * A light by itself, as a background: what of it is in the room.
 * `shape`: its pool; a moon has none, it is as bright everywhere.
 */
function gatedLight(gain: number, light: Light, shape: PoolShape | undefined): string {
  if (light.type === "ambient") return "none";
  const even = {
    make: (paint: (e: number) => string) => `linear-gradient(${paint(1)}, ${paint(1)})`,
    color: parseColor(light.color) ?? ([1, 1, 1] as const),
    intensity: light.intensity,
    warmth: 0,
  };
  const of = light.type === "directional" ? even : shape;
  return of ? poolIn(gain)(of) : "none";
}

/** The lights that come through a pattern, for css-pattern.ts. */
export function gateIn(
  tools: Tools,
  of: {
    night: HTMLElement;
    shapeOf(light: Light): PoolShape | undefined;
    /** What else is in the room. */
    rest: readonly Light[];
    n: number;
    /** How much of a light is added to the page. */
    adds: number;
    mask: Gate["mask"];
  },
): Gate {
  return {
    night: of.night,
    room: (l) => gatedLight(tools.gain, l, of.shapeOf(l)),
    added: (l) => (l.type === "directional" && l.sets ? 0 : of.adds),
    mask: of.mask,
    gain: tools.gain,
    floor: Math.max(...roomFloor(tools, of.rest, of.n)),
  };
}

/** The night's rule, as nightLayer's. */
export function roomLayer(
  tools: Tools,
  lights: readonly Light[],
  night: number,
  shapes: { page: readonly PoolShape[]; fixed: readonly PoolShape[] },
  frame: FixedFrame,
  /** The mask with what shines cut out. */
  mask: string,
): string {
  const n = Math.min(night, 1);
  const pools = (all: readonly PoolShape[]) => all.map(poolIn(tools.gain));
  const screened = " background-blend-mode: screen;";
  const fixed = pools(shapes.fixed);
  const base = roomFloor(tools, lights, n).map(byte).join(" ");
  return `:where(html)::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; mix-blend-mode: multiply;${tools.paintLayers(pools(shapes.page))} background-color: rgb(${base});${screened}${mask} }${
    fixed.length
      ? tools.fixedPart(
          '[data-penumbra-layer="night"]',
          frame,
          `${tools.paintLayers(fixed)}${screened} mix-blend-mode: screen;`,
        )
      : ""
  }`;
}
