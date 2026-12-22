// What a page's first element cut into it loads (data-depth below 0): the
// shader for it, and how its depth is packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";

export { default } from "./shaders/well.wgsl?raw";

/**
 * Puts how deep each hole is, and how much of it there is to see, where a
 * slab has its opacity: a number below 0 (wellDepth in well.wgsl).
 */
export function pack(slabs: readonly Slab[], data: Float32Array): void {
  slabs.forEach(({ sunk, opacity = 1 }, i) => {
    if (sunk) data[i * SLAB_FLOATS + 7] = -Math.round(sunk * 64) - 0.98 * opacity;
  });
}
