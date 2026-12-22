// What a page's first element that leans loads: the shader for it, and how
// its lean is packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";

export { default } from "./shaders/tilt.wgsl?raw";

/**
 * Adds how each slab leans to its packed data (packSlabs): over its colour,
 * in steps of 2 (leanOf in tilt.wgsl).
 */
export function packLean(slabs: readonly Slab[], data: Float32Array): void {
  slabs.forEach(({ lean }, i) => {
    if (!lean) return;
    const o = i * SLAB_FLOATS + 8;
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
