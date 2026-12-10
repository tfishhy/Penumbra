// Stands in for gobo.wgsl until a page uses a pattern: GOBO is false, so
// this is never called, but WGSL needs every called function defined.
fn goboAt(l: Light, index: u32, p: vec2f, z: f32, lp: vec2f) -> f32 {
  return 1.0;
}
