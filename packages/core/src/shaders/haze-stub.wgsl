// Stands in for haze.wgsl until a page has haze (HAZE is false till then).
// It still names hazeLight: pipelines use "auto" layouts, which keep only
// the bindings the shader uses, and the bind group always has this one.
fn hazeAt(p: vec2f, z: f32) -> vec3f {
  _ = hazeLight;
  return vec3f(0.0);
}
