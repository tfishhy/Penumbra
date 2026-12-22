// Spotlights: appended to common.wgsl + shadows.wgsl with a page's first.

// How much of spotlight `index` reaches point (p, z): 1 inside its cone, 0
// outside, smoothstep across the cone's feathered edge (between the cosines
// of its outer and inner half-angles). 1 for any other light (spot = 0).
// The direction is from the lamp's own position, not lightPoint's: a spot
// is a point lamp. See spotReach() in src/light.ts.
fn spotReach(l: Light, index: u32, p: vec2f, z: f32) -> f32 {
  let spot = lightShapes[index].spot;
  if (spot.z >= 0.0) {
    return 1.0; // not a spotlight (its axis points down)
  }
  let d = normalize(vec3f(p - lightPos(l), z - l.geom.z));
  return smoothstep(spot.w, lightShapes[index].bar.w, dot(d, spot.xyz));
}
