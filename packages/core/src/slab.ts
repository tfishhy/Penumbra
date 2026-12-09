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
   * The slab is `position: fixed` (or inside a fixed element): its x/y are
   * *viewport* coordinates and it doesn't move when the page scrolls.
   */
  fixed?: boolean;
}

/** Floats per slab in the GPU storage buffer. Must match `struct Slab` in shadows.wgsl. */
export const SLAB_FLOATS = 8;

/**
 * Pack slabs into the GPU layout. Per slab, two vec4f:
 *
 *   [0..3]  centre.x, centre.y, halfWidth, halfHeight
 *   [4..7]  radius, z, fixed (0 or 1), 0   (last one: padding to 16 bytes)
 *
 * Centre + half-size is what the SDF maths wants, so it's converted once on
 * the CPU instead of in every pixel.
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
    data[o + 4] = Math.min(Math.max(s.radius, 0), hw, hh);
    data[o + 5] = s.z;
    // The shader adds `fixed × scroll` to the centre: fixed slabs follow
    // the viewport, the rest stay put in the document.
    data[o + 6] = s.fixed ? 1 : 0;
    data[o + 7] = 0;
  });
  return data;
}

/**
 * The range of slab indices whose packed data differs between `prev` and
 * `next` (both laid out as packSlabs produces), as [start, end) in slabs, or
 * null if nothing changed. Slabs past the end of `prev` count as changed.
 *
 * One span rather than a list keeps uploads to a single writeBuffer. When
 * changes are scattered the span covers some unchanged slabs too; at 32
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
