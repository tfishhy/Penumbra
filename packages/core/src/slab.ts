import { fitRadii } from "./corners.ts";
import {
  hasKnobs,
  MATERIAL_NAMES,
  MATERIALS,
  type MaterialKnobs,
  packMaterialSlot,
  shadowOpacity,
} from "./material.ts";

/**
 * A slab: a lit element, modelled as a rounded rectangle floating at height z.
 * Rectangles are in *document* coordinates (CSS px), so scrolling only changes
 * a uniform, never the scene data (PROJECT_BRIEF §4.1).
 */
export interface Slab {
  /** Left edge, document px. */
  x: number;
  /** Top edge, document px. */
  y: number;
  width: number;
  height: number;
  /** Corner radius, px. Clamped to half the shorter side (a pill). */
  radius: number;
  /** Absolute height above the page, px. */
  z: number;
  /**
   * It is cut into what it is on: how many px z, its floor, is below that
   * (data-depth below 0; well.wgsl).
   */
  sunk?: number;
  /**
   * The slab is `position: fixed` (or inside a fixed element): its x/y are
   * *viewport* coordinates and it doesn't move when the page scrolls.
   */
  fixed?: boolean;
  /**
   * It is in a box that clips, itself a slab and earlier in the list: the `nr`
   * of that. It is there, and casts its shadow, only where that box is, as CSS
   * would clip it. Default: in none.
   */
  within?: number | undefined;
  /**
   * All of it, if it is cut to the part that is seen: used once the shaders know
   * of boxes that clip. It has no edge where it is cut then, and casts the
   * shadow of all of it, in that box.
   */
  whole?: Pick<Slab, "x" | "y" | "width" | "height" | "radii">;
  /** For a box that clips: its number, 1 to 31, which no other near it should have. */
  nr?: number | undefined;
  /**
   * The most the overlay may lighten this slab's top (0..1, default 1: no
   * limit), so its own text stays readable (contrast.ts, roadmap 9.1). The
   * DOM sync sets it from the element's text and surface colours.
   */
  glowCap?: number;
  /** Index into the material table (see material.ts). Default 0, matte. */
  material?: number;
  /** The element's own colour, 0..1 RGB (tints metal highlights). Default white. */
  albedo?: readonly [number, number, number];
  /**
   * Rotation about the centre, radians, clockwise on screen (as CSS
   * `rotate()`). x, y, width and height are then the *unrotated* box, placed
   * so that its centre is the rotated element's centre. Default 0.
   */
  rotation?: number;
  /**
   * Turned in 3D (rotateX, rotateY): how far its top leans to the right and
   * down the screen, as sines, and for its own turn (not what it is on) the
   * perspective it is seen in, 1 / px (0: none). A fourth, 1, says that what
   * it is on leans as well; a fifth, for one that is seen from beside its
   * middle, how far its second side slants from square to the first (a
   * tangent). Default: level.
   */
  lean?: number[];
  /** Px of its edge that are round (data-bevel, bevel.wgsl). Default 0: the material's own. */
  bevel?: number;
  /** The grain of its surface (data-texture, texture-gpu.ts): "linen", "fine leather"… */
  texture?: string | undefined;
  /**
   * Per-corner radii, CSS order: top-left, top-right, bottom-right,
   * bottom-left. Overrides `radius` (which stays the fallback). Default:
   * `radius` at every corner.
   */
  radii?: readonly [number, number, number, number];
  /**
   * Alpha-shaped shadow: the slot of the slab's shape in the mask atlas
   * (mask.ts). The slab then casts the shadow of that shape and is not a
   * surface itself. Set by the DOM sync for `data-depth-shape="alpha"`.
   */
  mask?: number;
  /**
   * The element is a light (`data-light`): the colour it shines, 0..1 RGB.
   * It lights and shadows its neighbours from its own top (see
   * elementLight in element-light.ts).
   */
  light?: readonly [number, number, number];
  /** A second colour of its light, at its right edge (`light` is then its left's). */
  lightEnd?: readonly [number, number, number];
  /**
   * The element's light hides under it (`data-backlight`): it shines from
   * below its top, so the page around its edges glows and the element
   * itself is left unlit by it (see elementLight in element-light.ts).
   */
  lightBehind?: boolean;
  /** How much of the element there is to see, 0..1 (CSS `opacity`): its shadow fades with it. */
  opacity?: number;
  /** Its light runs round its outline (data-light-chase): where it is now, 0..1. */
  lightRun?: number;
  /** How much of its light it gives, 0..1 (default 1): data-light-hover fades it in. */
  lightAmount?: number;
  /**
   * An element light's glare and warmth (`data-glare`, `data-warmth`; see
   * LightBase). The glare alone, or with its halo's size and falloff.
   */
  lightGlare?: number | readonly number[];
  lightWarmth?: number;
  /**
   * Per-element material knobs (data-roughness, data-metalness,
   * data-transmission), overriding the material's own values.
   */
  knobs?: MaterialKnobs;
}

/**
 * Whether a slab needs its frame in the shading loops (the FRAME override):
 * it is rotated, or its corners differ.
 */
export function needsFrame(s: Slab): boolean {
  if ((s.rotation ?? 0) !== 0 || s.mask !== undefined) return true;
  const r = s.radii;
  return r !== undefined && (r[0] !== r[1] || r[1] !== r[2] || r[2] !== r[3]);
}

/** Two radii (px) in one float: a + 4096·b in half-pixel steps (unpackRadii in common.wgsl). */
function packRadii(a: number, b: number): number {
  const q = (r: number) => Math.min(Math.max(Math.round(r * 2), 0), 4095);
  return q(a) + 4096 * q(b);
}

/**
 * Whether a slab is glass with a colour, which tints the light through it
 * (stained glass). The tint is the colour's hue: the colour divided by its
 * brightest channel (glassFilter() in common.wgsl), so grey is no tint.
 */
/**
 * Share of light a slab's shadow blocks: its material's, or its own
 * data-transmission (shadowOpacity). Glass and translucent materials let
 * `lightThrough` through. Emitters cast no shadow: their own light fills
 * the place it would fall. A partial shadow (70% filled was tried) still
 * read as a brown blob under a glowing orb on a light page (roadmap A3).
 * Opacity 0 also keeps them off the glass path in the shader.
 */
export function opacityOf(s: Slab): number {
  return shadowOpacity(
    MATERIALS[MATERIAL_NAMES[s.material ?? 0] ?? "matte"],
    s.knobs?.transmission,
  );
}

/** Whether a slab has per-element material knobs (the KNOBS feature). */
export function hasSlabKnobs(s: Slab): boolean {
  return hasKnobs(s.knobs);
}

export function isGlass(s: Slab): boolean {
  const opacity = opacityOf(s);
  return opacity < 1 && opacity > 0; // lets light through (emitters are 0)
}

export function isTintedGlass(s: Slab): boolean {
  const opacity = opacityOf(s);
  if (opacity >= 1 || opacity <= 0 || !s.albedo) return false; // opaque, or an emitter
  const [r, g, b] = s.albedo;
  const max = Math.max(r, g, b);
  // Below 0.9: a visible hue. Near-greys (#1d1d1f is 0.935) count as grey.
  return max > 0 && Math.min(r, g, b) / max < 0.9;
}

/** Floats per slab in the GPU storage buffer. Must match `struct SlabRecord` in common.wgsl. */
export const SLAB_FLOATS = 16;

/**
 * Pack slabs into the GPU layout. Per slab, four vec4f:
 *
 *   [0..3]   centre.x, centre.y, halfWidth, halfHeight
 *   [4..7]   radius, z, fixed + 2 × glow cap + 512 × the box it is in
 *            + 16384 × its own number (0 or 1, the cap in 1/255 steps, 0 to
 *            31 both; and, over 2^20, texture-gpu.ts; slabCenter and
 *            slabGlowCap in common.wgsl, isOutside in shadows.wgsl),
 *            opacity (or how deep it is cut in: well-gpu.ts)
 *   [8..11]  albedo r, g, b, material slot (table index + 16 × knobs;
 *            packMaterialSlot in material.ts); how it leans rides on the colour (pack in
 *            tilt-gpu.ts)
 *   [12..15] cos(rotation) + 4·(mask slot + 1), sin(rotation),
 *            radii TL+TR, radii BR+BL
 *
 * The mask slot rides on the cosine (|cos| ≤ 1, so 4·k is recoverable by
 * rounding; slabFrameAt in common.wgsl), 0 when there is no mask.
 *
 * The last vec4 (the "frame") is read by the shading loops only on pages
 * with a rotated slab or uneven corners (the FRAME override in
 * shadows.wgsl), so other pages pay for its 16 bytes of memory but not for
 * the reads. Each radius is clamped to a pill, like `radius`.
 *
 * The first two are the geometry the shadow loops read for every slab near
 * every pixel; the third is read only for the surface a pixel is on. So the
 * one material property shadows need, how much light the slab blocks
 * (opacity = 1 − transmission), is looked up here once instead of in those
 * loops. Centre + half-size is what the SDF maths wants, so it's converted
 * once on the CPU too.
 */
export function packSlabs(
  slabs: readonly Slab[],
  out?: Float32Array<ArrayBuffer>,
): Float32Array<ArrayBuffer> {
  const data =
    out && out.length >= slabs.length * SLAB_FLOATS
      ? out
      : new Float32Array(slabs.length * SLAB_FLOATS);
  slabs.forEach((s, i) => {
    const o = i * SLAB_FLOATS;
    const hw = Math.max(s.width, 0) / 2;
    const hh = Math.max(s.height, 0) / 2;
    data[o + 0] = s.x + hw;
    data[o + 1] = s.y + hh;
    data[o + 2] = hw;
    data[o + 3] = hh;
    const [tl = 0, tr = 0, br = 0, bl = 0] = fitRadii(
      s.radii ?? [s.radius, s.radius, s.radius, s.radius],
      2 * hw,
      2 * hh,
    );
    data[o + 4] = tl;
    // A shape that was asked for is out of the way, far below the page, until
    // the shaders know shapes: slabFrameAt lifts it back up (4096 × 1 when its
    // code is 128 or more: SHAPE_ONLY in mask.ts).
    data[o + 5] = s.z - 4096 * ((s.mask as number) >> 7);
    // The shader adds `fixed × scroll` to the centre: fixed slabs follow
    // the viewport, the rest stay put in the document.
    // The glow cap rides on the fixed flag: fixed + 2 × (cap in 255ths),
    // exact in a float. The default, 255 (cap 1), is no limit.
    const cap = Math.round(Math.min(Math.max(s.glowCap ?? 1, 0), 1) * 255);
    // Over both, in steps of 512, the numbers of the boxes that clip.
    data[o + 6] = (s.fixed ? 1 : 0) + 2 * cap + 512 * ((s.within ?? 0) + 32 * (s.nr ?? 0));
    const material = s.material ?? 0;
    data[o + 7] = opacityOf(s) * (s.opacity ?? 1);
    const [r, g, b] = s.albedo ?? [1, 1, 1];
    data[o + 8] = r;
    data[o + 9] = g;
    data[o + 10] = b;
    data[o + 11] = packMaterialSlot(material, s.knobs);
    const angle = s.rotation ?? 0;
    data[o + 12] = Math.cos(angle) + 4 * ((s.mask ?? -1) + 1);
    data[o + 13] = Math.sin(angle);
    data[o + 14] = packRadii(tl, tr);
    data[o + 15] = packRadii(br, bl);
  });
  return data;
}

/**
 * The range of slab indices whose packed data differs between `prev` and
 * `next` (both laid out as packSlabs produces), as [start, end) in slabs, or
 * null if nothing changed. Slabs past the end of `prev` count as changed.
 *
 * One span rather than a list keeps uploads to a single writeBuffer. When
 * changes are scattered the span covers some unchanged slabs too; at 48
 * bytes per slab that's cheaper than many small writes.
 */
export function changedRange(
  prev: Float32Array,
  prevCount: number,
  next: Float32Array,
  nextCount: number,
): [number, number] | null {
  let start = -1;
  let end = -1;
  for (let i = 0; i < nextCount; i++) {
    let same = i < prevCount;
    for (let k = 0; same && k < SLAB_FLOATS; k++) {
      same = prev[i * SLAB_FLOATS + k] === next[i * SLAB_FLOATS + k];
    }
    if (!same) {
      if (start < 0) start = i;
      end = i + 1;
    }
  }
  return start < 0 ? null : [start, end];
}
