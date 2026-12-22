// Stands in for matx.wgsl until a page uses an extended material: MATX is
// false, so these are never called.
fn throughGlow(c: vec3f, look: Look, m: Material, ldir: vec3f) -> vec3f {
  return vec3f(0.0);
}
fn filmTint(tint: vec3f, m: Material, ldir: vec3f) -> vec3f {
  return tint;
}
fn materialGlow(direct: vec3f, through: vec3f, look: Look, m: Material, sd: f32, steepness: f32) -> vec3f {
  return vec3f(0.0);
}
fn brushLines(p: vec2f, strength: f32) -> f32 {
  return 1.0;
}
