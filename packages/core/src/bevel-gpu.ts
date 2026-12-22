// What a page's first round edge (data-bevel) loads: the shader for it, and
// how its width is packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";

export { default } from "./shaders/bevel.wgsl?raw";

/**
 * Adds how wide each slab's round edge is to its packed data: 3 bits over the
 * first of its colours, 3 over the second, above how it leans (bevelOf in
 * bevel.wgsl).
 */
export function pack(slabs: readonly Slab[], data: Float32Array): void {
  slabs.forEach(({ bevel }, i) => {
    if (!bevel) return;
    const o = i * SLAB_FLOATS + 8;
    const b = Math.min(Math.max(Math.round(bevel), 1), 63);
    data[o] = (data[o] ?? 0) + 4096 * (b % 8);
    data[o + 1] = (data[o + 1] ?? 0) + 4096 * Math.floor(b / 8);
  });
}
