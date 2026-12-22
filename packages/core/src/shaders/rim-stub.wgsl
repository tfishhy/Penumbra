// Stands in for rim.wgsl until bounce light loads (bounceGain is 0 till then).
fn glowRim(p: vec2f, s: Slab, sd: f32) -> vec3f {
  return vec3f(0.0);
}
fn veil(c: vec4f, p: vec2f, boost: f32, cap: f32) -> vec4f {
  // The bind group always has these two, and nothing else in fs_main and
  // fs_lowres may name them ("auto" layouts keep only what is used).
  _ = fluence;
  _ = lightingSampler;
  return c;
}
