// Stands in for ends.wgsl: a light is the same all along.
fn lightAt(i: u32, p: vec2f) -> Light {
  return lights[i];
}
