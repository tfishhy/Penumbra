// Edges catching a glow: appended once bounce light loads (shadows.wgsl
// explains it, next to the GLOW_RIM constants).
fn glowRim(p: vec2f, s: Slab, sd: f32) -> vec3f {
  let uv = (p - u.scroll) * u.bounceScale;
  let luma = vec3f(0.2126, 0.7152, 0.0722);
  let at = textureSampleLevel(fluence, lightingSampler, uv, 0.0).rgb;
  let peak = max(at.r, max(at.g, at.b));
  if (peak <= 0.0) {
    return vec3f(0.0);
  }
  let dx = vec2f(GLOW_RIM_STEP * u.bounceScale.x, 0.0);
  let dy = vec2f(0.0, GLOW_RIM_STEP * u.bounceScale.y);
  let g = vec2f(
    dot(textureSampleLevel(fluence, lightingSampler, uv + dx, 0.0).rgb, luma) -
      dot(textureSampleLevel(fluence, lightingSampler, uv - dx, 0.0).rgb, luma),
    dot(textureSampleLevel(fluence, lightingSampler, uv + dy, 0.0).rgb, luma) -
      dot(textureSampleLevel(fluence, lightingSampler, uv - dy, 0.0).rgb, luma),
  );
  let len = length(g);
  if (len <= 1e-6) {
    return vec3f(0.0);
  }
  let local = toLocal(s, p - slabCenter(s));
  let outward = toWorld(s, sdgRoundedBox(local, s.rect.zw, cornerRadius(s, local)).yz);
  let facing = max(dot(outward, g / len), 0.0);
  let band = exp(-max(-sd, 0.0) / GLOW_RIM_PX);
  let beta = 1.0 - exp(-u.bounceGain * dot(at, luma));
  return at / peak * (beta * facing * band * GLOW_RIM);
}
