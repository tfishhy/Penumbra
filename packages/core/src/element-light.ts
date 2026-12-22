// Elements that are lights (data-light, data-backlight): loaded by the shadow
// pass with a page's first one.
// (An element shines as a panel: packed with the lights that have a length.)
export { packLong } from "./long-lights.ts";

import { type AreaLight, DEFAULT_AREA_LIGHT, type Light } from "./light.ts";
import type { Slab } from "./slab.ts";

/**
 * An element that is a light (`data-light`, Slab.light): a panel of light
 * over its own box, at its own height. Each neighbour is lit from the
 * nearest point of the element, ELEMENT_LIGHT_LIFT above its top, so
 * neighbours as high as it (or up to the lift higher) cast shadows away from
 * it; the element itself is left out of its own light's shadows (see
 * packLights' `elements`). Its light reaches ELEMENT_LIGHT_REACH past its
 * size.
 */
export function elementLight(s: Slab): AreaLight {
  const [r, g, b] = s.light ?? [1, 1, 1];
  const amount = s.lightAmount ?? 1;
  const end = s.lightEnd;
  const hex = (v: number) =>
    Math.round(Math.min(Math.max(v, 0), 1) * 255)
      .toString(16)
      .padStart(2, "0");
  // A backlight hangs halfway under the element: the page around its edges
  // is lit from just inside them, at a grazing angle, and falls off within
  // its reach; its top faces away and gets none. Its panel is the element's
  // box shrunk by the corner radius, with the radius added to the reach:
  // distance to that inner box, less the radius, is distance to the
  // rounded outline, so a round element gets a round halo.
  // A shape (an icon, a badge cut out of a box) is taken for a rounded one: its
  // corners are mostly empty, and a halo round those was a square behind it.
  // One that shines from its top (a heart, a word) does so from around its
  // middle, or the line through it: from all of its box, the page round it was
  // lit in a rectangle at night.
  const half = Math.min(s.width, s.height) / 2;
  const corner = !s.lightBehind
    ? s.mask === undefined
      ? 0
      : Math.min(0.8 * half, SHAPE_INSET)
    : s.mask === undefined
      ? Math.min(Math.max(s.radius, 0), half)
      : 0.8 * half;
  return {
    ...DEFAULT_AREA_LIGHT,
    x: s.x + s.width / 2,
    y: s.y + s.height / 2,
    width: Math.max(s.width - 2 * corner, 1),
    depth: Math.max(s.height - 2 * corner, 1),
    angle: ((s.rotation ?? 0) * 180) / Math.PI,
    height: s.lightBehind ? Math.max(s.z * BACKLIGHT_HEIGHT, 1) : s.z + ELEMENT_LIGHT_LIFT,
    radius: s.lightBehind
      ? BACKLIGHT_REACH + (s.width + s.height) / 4 + corner
      : ELEMENT_LIGHT_REACH + s.width + s.height + corner,
    // The shadows it casts are as soft as all of it makes them.
    ...(corner > 0 && !s.lightBehind && { size: (s.width + s.height) / 4 }),
    strength: 0.5 * amount,
    // Hidden, a backlight shows only as its halo, so it is brighter.
    intensity: (s.lightBehind ? BACKLIGHT_INTENSITY : 1.2) * amount,
    color: `#${hex(r)}${hex(g)}${hex(b)}`,
    ...(end && { colorEnd: `#${end.map(hex).join("")}` }),
    ...glareOf(s.lightGlare),
    ...(s.lightWarmth ? { warmth: s.lightWarmth } : {}),
    // (A tube's fields, which its place in the record is shared with.)
    ...(s.lightRun !== undefined && { chase: 1, chasePhase: s.lightRun }),
  };
}

/** An element light's glare: its strength, or that with its halo's size and falloff. */
function glareOf(glare: Slab["lightGlare"]): Partial<AreaLight> {
  const [strength, size, falloff] = typeof glare === "object" ? glare : [glare];
  return {
    ...(strength && { glare: strength }),
    ...(size && { glareSize: size }),
    ...(falloff && { glareFalloff: falloff }),
  };
}

/** How far past its own size an element light reaches, CSS px. */
export const ELEMENT_LIGHT_REACH = 200;
/** A backlight's brightness (an element light's is 1.2). */
export const BACKLIGHT_INTENSITY = 2;
/** A backlight's height, as a share of its element's (data-backlight). */
export const BACKLIGHT_HEIGHT = 0.5;
/**
 * How far past its edge a backlight reaches, CSS px, plus a quarter of its
 * element's width + height: a halo hugging the edge (falloff is measured
 * from the light's nearest point, its edge), wider for larger elements.
 */
export const BACKLIGHT_REACH = 60;
/** How far above an element's top its light is, CSS px. */
export const ELEMENT_LIGHT_LIFT = 40;

/** How far inside a shape's box its light starts at most, CSS px. */
const SHAPE_INSET = 60;

export interface ElementLights {
  /** What they were made from: compared with the next slabs'. */
  key: string;
  lights: Light[];
  /** The slab each comes from, and whether it is fixed to the screen. */
  sources: Map<Light, { slab: number; fixed: boolean }>;
}

/** The lights that slabs are, or null if they are the ones of `before` still. */
export function elementLights(slabs: readonly Slab[], before: string): ElementLights | null {
  let key = "";
  slabs.forEach((s, i) => {
    if (s.light)
      key += `${i},${s.x},${s.y},${s.width},${s.height},${s.z},${s.rotation ?? 0},${s.fixed ?? false},${s.light},${s.lightEnd ?? 0},${s.lightBehind ? s.radius : ""} ${s.mask},${s.lightAmount ?? 1},${s.lightGlare ?? 0},${s.lightWarmth ?? 0},${s.lightRun ?? 0};`;
  });
  if (key === before) return null;
  const lights: Light[] = [];
  const sources: ElementLights["sources"] = new Map();
  slabs.forEach((s, i) => {
    if (!s.light) return;
    const light = elementLight(s);
    lights.push(light);
    sources.set(light, { slab: i, fixed: s.fixed ?? false });
  });
  return { key, lights, sources };
}
