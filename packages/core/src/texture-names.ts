/** The textures there are (data-texture), in the order of the shader's cases (texture.wgsl). */
export const TEXTURES = ["linen", "leather", "hammered", "ribbed", "plaster"] as const;
/** Not one of them: the face of a metal without any, for the CSS fallback (css-texture.ts). */
export const METAL_FACE = "metal";
const SIZES = ["", "fine", "coarse"];

/** 1 + kind + 5 × size for `leather`, `fine linen` or `plaster coarse`; 0 for what isn't one. */
export function textureCode(name: string): number {
  const words = name.trim().split(/\s+/);
  const kind = TEXTURES.findIndex((t) => words.includes(t));
  const size = SIZES.findIndex((s) => s && words.includes(s));
  return kind < 0 ? 0 : 1 + kind + 5 * Math.max(size, 0);
}
