// Grounded shadows' layer search: appended to common.wgsl + shadows.wgsl
// once a page asks for `grounded` (shadows.wgsl explains it).
const GROUNDED_STEPS = 7;
const GOLDEN = 0.618034;

fn layerDistance(s: Slab, sh: CastShadow, p: vec2f) -> f32 {
  let local = toLocal(s, p - sh.center);
  return sdRoundedBox(local, sh.halfSize, cornerRadius(s, local) * sh.scale);
}

// The gap of the layer of slab s whose shadow is nearest p (see above).
fn nearestLayer(s: Slab, l: Light, z: f32, lp: vec2f, p: vec2f) -> f32 {
  var a = 0.0;
  var b = s.params.y - z;
  var c = b - GOLDEN * (b - a);
  var d = a + GOLDEN * (b - a);
  var fc = layerDistance(s, layerShadow(s, l, z, lp, c), p);
  var fd = layerDistance(s, layerShadow(s, l, z, lp, d), p);
  for (var i = 0; i < GROUNDED_STEPS; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - GOLDEN * (b - a);
      fc = layerDistance(s, layerShadow(s, l, z, lp, c), p);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + GOLDEN * (b - a);
      fd = layerDistance(s, layerShadow(s, l, z, lp, d), p);
    }
  }
  return 0.5 * (a + b);
}
