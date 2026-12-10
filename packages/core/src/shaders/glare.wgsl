// Glare: appended once a light has glare (shadows.wgsl explains it).
fn glareAt(l: Light, p: vec2f, lp: vec2f) -> f32 {
  let g = lightGlare(l);
  if (g <= 0.0) {
    return 0.0;
  }
  let c = max(l.params.z * 0.5, GLARE_CORE);
  let r2 = dot(p - lp, p - lp) / (c * c);
  let s = 1.0 + r2 / (GLARE_REACH * GLARE_REACH);
  return g * (exp(-r2) + GLARE_SKIRT / (s * sqrt(s)));
}
