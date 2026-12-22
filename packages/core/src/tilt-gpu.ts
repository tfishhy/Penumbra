// What a page's first element that leans, or has a round edge, loads: the
// shader for it, and how both are packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";

export { default } from "./shaders/tilt.wgsl?raw";

/**
 * Adds how each slab leans to its packed data (packSlabs): over its colour,
 * in steps of 2 (leanOf in tilt.wgsl).
 */
export function pack(slabs: readonly Slab[], data: Float32Array): void {
  slabs.forEach(({ lean, bevel }, i) => {
    const o = i * SLAB_FLOATS + 8;
    if (bevel) {
      // 3 bits over the first colour, 3 over the second (bevelOf).
      const b = Math.min(Math.max(Math.round(bevel), 1), 63);
      data[o] = (data[o] ?? 0) + 4096 * (b % 8);
      data[o + 1] = (data[o + 1] ?? 0) + 4096 * Math.floor(b / 8);
    }
    if (!lean) return;
    const [x = 0, y = 0, bend = 0, along = 0, slant] = lean;
    const seen =
      slant === undefined
        ? Math.min(2e5 * bend, 1000)
        : 1524 + 500 * Math.min(Math.max(slant, -1), 1);
    const steps = [1024 + 1000 * x, 1024 + 1000 * y, 1 + Math.round(seen + 2048 * along)];
    steps.forEach((k, c) => {
      data[o + c] = (data[o + c] ?? 0) + 2 * Math.round(k);
    });
  });
}
