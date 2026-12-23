// Bloom: appended to common.wgsl + shadows.wgsl once a page needs it
// (shadows.wgsl explains it).
const BLOOM_RADIUS = 22.0;
const BLOOM_GAIN = 0.5;

// How strongly a material's highlight blooms: its sheen × how concentrated
// the highlight is (log2 of the exponent over 16, in six octaves: gloss
// 0.26, chrome 1). Mirrors bloomOf() in src/material.ts.
fn bloomOf(m: Material) -> f32 {
  return m.a.z * clamp(log2(max(m.a.w, 1.0) / 16.0) / 6.0, 0.0, 1.0);
}

fn bloomAt(p: vec2f, l: Light, li: u32, lp: vec2f) -> f32 {
  let d = distance(p, lp);
  if (d > 3.0 * BLOOM_RADIUS || any(lightShapes[li].bar.xyz != vec3f(0.0))) {
    return 0.0; // far from the lamp, or a light with extent (no single point)
  }
  let px = (lp - u.scroll) * u.pxPerCss;
  if (any(px < vec2f(0.0))) {
    return 0.0; // the lamp's footprint is off screen
  }
  let own = boxes; // the pixel's, not the lamp's
  let r = receiverAt(lp, tileAt(px), u.pxPerCss);
  boxes = own;
  if (r.top < 0 || r.cover < 0.5 || l.geom.z <= r.topZ) {
    return 0.0; // over the page itself, or the lamp is below that top
  }
  let look = lookOf(u32(r.top));
  var m = materialOf(look);
  if (KNOBS && look.w >= 16.0) {
    m = withKnobs(m, u32(look.w) / 16u);
  }
  return bloomOf(m) * BLOOM_GAIN * exp(-d * d / (2.0 * BLOOM_RADIUS * BLOOM_RADIUS));
}
