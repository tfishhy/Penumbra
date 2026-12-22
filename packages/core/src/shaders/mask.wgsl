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

// The signed distance to an alpha-shaped slab's outline at `local`, where its
// box's is sdCss, for the test of which surface a pixel is on (receiverAt).
fn maskDistance(s: Slab, local: vec2f, sdCss: f32, pxPerCss: f32) -> f32 {
  // An alpha-shaped slab (an icon) is a surface only where its shape
  // is. Sharp mask texels (lod 0) blend over about one texel, so
  // (0.5 − alpha) × width is a signed distance good to a texel: enough
  // for coverage and the edge-aware composite. The width is at least
  // 2 device px so a fully covered texel reads as fully inside
  // (coverage = 0.5 − sd·pxPerCss reaches 1).
  // The mask's edge is softer than the element's own, so the blend band
  // is moved inward (by at most ½ device px, keeping the inside fully
  // covered): the page's shading, often a shadow, then reaches right up
  // to the icon's edge. Outward, the band would show the unshaded page
  // between the icon and its shadow: a light seam.
  let texelCss = maskTexel(s.mask, s.rect.zw);
  let width = max(texelCss, 2.0 / pxPerCss);
  let inward = min(0.35 * texelCss, 0.5 / pxPerCss);
  let shape = (0.5 - maskCover(s.mask, local, s.rect.zw, 0.0)) * width + inward;
  // Outside the element's box the shape is at least as far as the box.
  // The mask alone says half its width however far away it is, which
  // marked every texel of a bevelled card with an icon on it MIXED, and
  // edgeCells (bin.wgsl) counts on distances being real.
  return select(shape, max(shape, sdCss), sdCss > 0.0);
}
