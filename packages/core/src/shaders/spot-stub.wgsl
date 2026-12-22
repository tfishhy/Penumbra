// Stands in for spot.wgsl: no light has a cone.
fn spotReach(l: Light, index: u32, p: vec2f, z: f32) -> f32 {
  return 1.0;
}
