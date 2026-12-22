// What a page's first surface with a grain (data-texture) loads: the shader
// for it, and how its name is packed for that.
import { SLAB_FLOATS, type Slab } from "./slab.ts";

export { default } from "./shaders/texture.wgsl?raw";

/** In the order of the shader's cases. */
export const TEXTURES = ["linen", "leather", "hammered", "ribbed", "plaster"] as const;
const SIZES = ["", "fine", "coarse"];

/** 1 + kind + 5 × size for `leather`, `fine linen` or `plaster coarse`; 0 for what isn't one. */
export function textureCode(name: string): number {
  const words = name.trim().split(/\s+/);
  const kind = TEXTURES.findIndex((t) => words.includes(t));
  const size = SIZES.findIndex((s) => s && words.includes(s));
  return kind < 0 ? 0 : 1 + kind + 5 * Math.max(size, 0);
}

/** Adds each slab's texture to its packed data: over its height limits (params.z), in steps of 2^20. */
export function pack(slabs: readonly Slab[], data: Float32Array): void {
  slabs.forEach(({ texture }, i) => {
    const o = i * SLAB_FLOATS + 6;
    if (texture) data[o] = (data[o] ?? 0) + 2 ** 20 * textureCode(texture);
  });
}
