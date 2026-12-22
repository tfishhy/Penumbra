// Stands in for night.wgsl until a page goes dark: every call is behind
// `u.night > 0`, so these never change a lit page.
fn nightPool(l: Light, p: vec2f, z: f32, lp: vec2f) -> f32 {
  return 0.0;
}
fn litBounce(l: Light, index: u32, p: vec2f) -> vec3f {
  return vec3f(0.0);
}
fn nightShade(lamps: vec3f, fill: vec3f, kDay: vec3f, rest: vec3f, dark: f32) -> NightShade {
  return NightShade(max(kDay * rest, vec3f(u.shadowFloor)), 1.0, vec3f(0.0));
}
