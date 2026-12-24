// What the glowing elements of a page do to the ones beside them, without
// WebGPU: loaded by css-renderer.ts with the first that glows.
//
//  - An element that is a light (data-light) is one to its neighbours: they
//    cast a shadow away from it, and their near edge catches its colour. Both
//    are the lamps' own (lampShadow), from a panel as large as the element.
//  - An emissive one casts no shadows, but edges that face it catch its colour
//    (glowRim in rim.wgsl).
import type { LampBox, LampView, lampShadow, landing, ViewRect } from "./css-renderer.ts";
import { falloff, type Light } from "./light.ts";
import { type Material, parseColor } from "./material.ts";

/**
 * What this needs of the renderer. Handed over, not imported: a chunk that
 * imports the one that loads it has the bundler cut that in two, and the page
 * waits for one more request.
 */
export interface Tools {
  lampShadow: typeof lampShadow;
  landing: typeof landing;
}

/** An element that is a light: the light it is, and itself. */
export interface OwnLight {
  el: Element;
  light: Light;
}

/** An emissive element: its box (document px) and its colour, 0..1. */
export interface Glowing extends ViewRect {
  el: Element;
  color: readonly number[];
}

/** Lights that shade one element at most: each is up to six shadows. */
const LIGHTS = 3;
/** How bright an edge is right beside what glows, and px in which that falls to 1/e. */
const RIM = 0.9;
const RIM_FADE = 34;
/** Fainter than this, an edge isn't drawn. */
const FAINTEST = 0.04;

/** The way from the nearest point of a box to another box, px: 0 where they overlap. */
const gapTo = (box: LampBox, r: ViewRect): readonly [number, number] => {
  const gap = (c: number, half: number, lo: number, size: number) =>
    c - half > lo + size ? c - half - lo - size : c + half < lo ? c + half - lo : 0;
  return [gap(box.cx, box.halfW, r.x, r.w), gap(box.cy, box.halfH, r.y, r.h)];
};

/**
 * The edges of `box` lit by what glows beside it, as inset shadows. In
 * rim.wgsl an edge is as bright as the glow there times how much it faces it;
 * here one inset shadow lights the sides that face the nearest point of the
 * emitter, and its brightness falls off with the way there.
 */
export function glowEdges(
  box: LampBox,
  glowing: readonly Pick<Glowing, "x" | "y" | "w" | "h" | "color">[],
  strength: number,
): string[] {
  return glowing.flatMap((g) => {
    const [dx, dy] = gapTo(box, g);
    const d = Math.hypot(dx, dy);
    if (d < 1) return []; // on it, or under it
    const facing = Math.max(Math.abs(dx), Math.abs(dy)) / (Math.abs(dx) + Math.abs(dy));
    const a =
      Math.round(100 * Math.min(RIM * strength * Math.exp(-d / RIM_FADE) * facing, 1)) / 100;
    if (a < FAINTEST) return [];
    // One inset shadow lights both sides at a corner, where only the corner is
    // turned to the light.
    const px = (v: number) => `${Math.round((15 * v) / d) / 10}px`;
    const rgb = g.color.map((v) => Math.round(255 * v)).join(" ");
    return [`inset ${px(dx)} ${px(dy)} 3px rgb(${rgb} / ${a})`];
  });
}

/** What a light's own element, and what stands on it, are left out of. */
export const isIn = (el: Element, owner: Element) => owner.contains(el);

/** A material that glows along its edge, and its colour, 0..1. */
export interface EdgeGlow {
  of: Pick<Material, "edgeGlow" | "velvet">;
  color: readonly number[];
}

/**
 * The glow all along the edge of a sheet of acrylic, where the light that is
 * caught in it leaves, in its own hue; and of velvet, whose fibres are lit from
 * the side there, in its colour made paler (materialGlow in matx.wgsl). As
 * bright as the light that gets to it: Σ colour × intensity × reach. Null for
 * other materials.
 */
export function materialEdge(
  { landing }: Pick<Tools, "landing">,
  { of, color }: EdgeGlow,
  box: LampBox,
  lights: readonly Light[],
  pointer: readonly [number, number] | null,
  view: LampView | null,
): string | null {
  const sheet = of.edgeGlow ?? 0;
  const cloth = of.velvet ?? 0;
  if (!(sheet > 0 || cloth > 0)) return null;
  const peak = Math.max(...color, 1e-3);
  const own = color.map((v) => (sheet > 0 ? v / peak : v + 0.35 * (1 - v)));
  const lit = [0, 0, 0];
  for (const l of lights) {
    const e = l.intensity * landing(l, box.cx, box.cy, pointer, view);
    const c = parseColor(l.color) ?? [1, 1, 1];
    for (let i = 0; i < 3; i++) lit[i] = (lit[i] ?? 0) + (c[i] ?? 1) * e * (own[i] ?? 1);
  }
  const most = Math.max(...lit);
  // (Cloth: 0.74 of its light 1 px in, 0.39 at 3 and 0.04 at 6 under a lamp of 1.2, as
  // the shader's steepness² over its bevel: an edge of σ = 2.2 px that lies 2.4 px in.)
  const a = Math.round(100 * (1 - Math.exp(-(sheet > 0 ? 2.2 * sheet : 12 * cloth) * most))) / 100;
  if (a < FAINTEST) return null;
  // (As bright as that the weaker channels come up: rollOff there.)
  const pale = sheet > 0 ? 1 : 0.65;
  const rgb = lit.map((v) => Math.round(255 * (v / most) ** pale)).join(" ");
  return `inset 0 0 ${sheet > 0 ? "6px 2px" : "4.4px 2.4px"} rgb(${rgb} / ${a})`;
}

/** The shadows and lit edges that what glows gives the element `el`, or "". */
export function nearShadow(
  { lampShadow, landing }: Tools,
  el: Element,
  box: LampBox,
  own: readonly OwnLight[],
  glowing: readonly Glowing[],
  strength: number,
  lights: readonly Light[] = [],
  pointer: readonly [number, number] | null = null,
  view: LampView | null = null,
): string {
  const reach = ({ light }: OwnLight) => {
    if (light.type !== "area") return 0;
    const half = [light.width / 2, light.depth / 2] as const;
    const [dx, dy] = gapTo(box, {
      x: light.x - half[0],
      y: light.y - half[1],
      w: light.width,
      h: light.depth,
    });
    return falloff(Math.hypot(dx, dy), light.radius);
  };
  const near = own
    .filter((o) => !isIn(el, o.el))
    .map((o) => [reach(o), o.light] as const)
    .filter(([e]) => e > 0.02)
    .sort((a, b) => b[0] - a[0])
    .slice(0, LIGHTS);
  // The more light there is, the less is missing where one is blocked: each
  // light's share, w = s / (1 − s), over that of all (combineShadows in
  // shadow.ts). `lights` are the scene's own.
  const weight = (l: Light, e: number) => {
    const s = Math.min(l.strength * e, 0.95);
    return l.type === "ambient" ? 0 : s / (1 - s);
  };
  const all =
    1 +
    lights.reduce((sum, l) => sum + weight(l, landing(l, box.cx, box.cy, pointer, view)), 0) +
    near.reduce((sum, [e, l]) => sum + weight(l, e), 0);
  // (Of its shadow, that is: an edge is as bright as the light on it.)
  const shadows = near
    .map(([e, l]) => {
      const share = weight(l, e) / all / (l.strength * e || 1);
      return lampShadow({ ...box, opacity: box.opacity * share }, [l], null);
    })
    .filter((list) => list !== "0 0 #0000");
  // (What glows itself isn't lit by others.)
  const beside = box.rim === 0 ? [] : glowing.filter((g) => !isIn(el, g.el));
  const edges = glowEdges(box, beside, strength);
  return [...edges, ...shadows].join(", ");
}
