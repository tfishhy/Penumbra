// Stands in for mask.wgsl until a page has a shape: it casts nothing yet. It
// names the atlas, so that every pipeline's layout has its bindings.
fn maskCover(slot: i32, local: vec2f, half: vec2f, sigma: f32) -> f32 {
  return 0.0 * textureSampleLevel(maskAtlas, maskSampler, local, 0.0).a;
}
fn maskDistance(s: Slab, local: vec2f, sdCss: f32, pxPerCss: f32, deep: bool) -> f32 {
  return 1e5; // no surface yet either
}
