// Shadows of alpha shapes: appended once a page has one (common.wgsl explains
// the atlas).
// A shape takes 1, 2 or 4 cells side by side: `slot` is its first cell
// + 8·log2(cells) (maskCode in src/mask.ts).
fn maskCells(slot: i32) -> f32 {
  return f32(1 << u32(slot / 8));
}
// CSS px per texel of level 0, the coarser way, for a shape of half size
// `half`.
fn maskTexel(slot: i32, half: vec2f) -> f32 {
  return max(2.0 * half.x / maskCells(slot), 2.0 * half.y) / 128.0;
}

// How much of the shadow of mask `slot` covers `local` (relative to the
// shadow's centre, in the slab's frame), for a shadow of half size `half`.
fn maskCover(slot: i32, local: vec2f, half: vec2f, sigma: f32) -> f32 {
  let t = local / (2.0 * half); // the element's box spans −½ … ½
  if (any(abs(t) >= vec2f(1.0))) {
    return 0.0; // past the slot's padding
  }
  let cells = maskCells(slot);
  let first = slot % 8;
  let inSlot = (0.5 + 0.5 * t) * vec2f(cells, 1.0); // the box covers its middle half
  let uv = (vec2f(f32(first % 4), f32(first / 4)) + inSlot) * vec2f(0.25, 0.5);
  let lod = clamp(log2(max(2.0 * sigma / maskTexel(slot, half), 1.0)), 0.0, 6.0);
  return textureSampleLevel(maskAtlas, maskSampler, uv, lod).a;
}
