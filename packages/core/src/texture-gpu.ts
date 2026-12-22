// What a page's first surface with a grain (data-texture) loads: the shader
// for it, and how its name is packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";
import { textureCode } from "./texture-names.ts";

export { default } from "./shaders/texture.wgsl?raw";

/**
 * Adds each slab's texture to its packed data: over its height limits
 * (params.z), in steps of 2^20. Returns the code of the page's own (`floor`).
 */
export function pack(slabs: readonly Slab[], data: Float32Array, floor = ""): number {
  slabs.forEach(({ texture }, i) => {
    const o = i * SLAB_FLOATS + 6;
    if (texture) data[o] = (data[o] ?? 0) + 2 ** 20 * textureCode(texture);
  });
  return textureCode(floor);
}
