// Stands in for mask.wgsl until a page has a shape: it casts nothing yet. It
// names the atlas, so that every pipeline's layout has its bindings.
fn maskTexel(slot: i32, half: vec2f) -> f32 {
  return 1.0;
}
fn maskCover(slot: i32, local: vec2f, half: vec2f, sigma: f32) -> f32 {
  return 0.0 * textureSampleLevel(maskAtlas, maskSampler, local, 0.0).a;
}
