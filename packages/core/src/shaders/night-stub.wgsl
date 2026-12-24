// Stands in for night.wgsl until a page goes dark: every call is behind
// `u.night > 0`, so these never change a lit page.
fn litBounce(l: Light, index: u32, p: vec2f) {}
fn nightLight(l: Light, index: u32, p: vec2f, z: f32, lp: vec2f, reach: f32, thrown: f32, vc: vec3f) {}
fn nightShade(kDay: vec3f, rest: vec3f, dark: f32, index: i32, own: vec3f) -> NightShade {
  return NightShade(max(kDay * rest, vec3f(u.shadowFloor)), 1.0, vec3f(0.0));
}
