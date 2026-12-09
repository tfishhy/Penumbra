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
}

/** Floats per slab in the GPU storage buffer. Must match `struct Slab` in shadows.wgsl. */
export const SLAB_FLOATS = 8;

/**
 * Pack slabs into the GPU layout. Per slab, two vec4f:
 *
 *   [0..3]  centre.x, centre.y, halfWidth, halfHeight
 *   [4..7]  radius, z, 0, 0   (padding: vec4 keeps 16-byte alignment)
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
    data[o + 6] = 0;
    data[o + 7] = 0;
  });
  return data;
}
