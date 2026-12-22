// Stands in for tilt.wgsl: every top is level.
fn leanOf(i: i32, p: vec2f) -> vec2f {
  return vec2f(0.0);
}
fn leanPoint(i: u32, s: Slab, p: vec2f) -> vec2f {
  return p;
}
fn leanShadow(i: u32, s: Slab, l: Light, z: f32, lp: vec2f, p: vec2f, level: CastShadow) -> CastShadow {
  return level;
}
