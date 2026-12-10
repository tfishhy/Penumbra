// Stands in for bloom.wgsl until a page needs bloom: BLOOM is false, so
// this is never called.
fn bloomAt(p: vec2f, l: Light, li: u32, lp: vec2f) -> f32 {
  return 0.0;
}
