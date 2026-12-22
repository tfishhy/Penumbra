// Stands in for glare.wgsl: GLARE is false until it loads.
fn glareAt(l: Light, index: u32, p: vec2f, lp: vec2f, top: i32) -> Glare {
  return Glare(vec3f(0.0), vec3f(0.0));
}
