// Stands in for bevel.wgsl: a top leans the same all over (tilt.wgsl), or not.
fn leanAt(i: i32, p: vec2f) -> vec2f {
  return leanOf(i, p);
}
