// Stands in for well.wgsl: nothing is cut into the page.
fn isWell(s: Slab, topZ: f32) -> bool {
  return false;
}
fn rimAt(p: vec2f, tile: u32, z: f32, index: i32) -> f32 {
  return z;
}
fn wellLight(p: vec2f, z: f32, i: u32, s: Slab, l: Light, lp: vec2f) -> f32 {
  return -1.0;
}
