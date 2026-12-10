// Stands in for grounded.wgsl until a page asks for grounded shadows:
// GROUNDED is false, so this is never called.
fn nearestLayer(s: Slab, l: Light, z: f32, lp: vec2f, p: vec2f) -> f32 {
  return 0.0;
}
