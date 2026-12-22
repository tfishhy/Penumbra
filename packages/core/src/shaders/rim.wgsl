// Bounce light on the page: appended once it loads.

// --- Rims lit by glowing elements (roadmap 8.1) ---------------------------
//
// The veil tints everything near a glowing element evenly, but a real light
// also lights the faces turned toward it more than the rest: a card's edge
// facing a glowing button catches its colour. The direction the glow comes
// from is the direction the fluence grows fastest, its gradient, taken by
// central differences GLOW_RIM_STEP px apart (4 more samples, only within
// GLOW_RIM_BAND px of an outline, where the fluence is non-zero).
//
// Which way the edge faces is the outline's outward normal (the gradient of
// the slab's signed distance, as for bevels). A glow sits on the page, so
// its light grazes the top and its rounded edge: the edge catches it as
// much as it faces it (n̂·ℓ̂ in 2D), fading inward over GLOW_RIM_PX, which
// stands in for the edge's rounding whatever the material's own bevel. It
// is as bright as the veil there (β) and in the glow's hue.
const GLOW_RIM = 1.4;
const GLOW_RIM_PX = 3.0;
const GLOW_RIM_STEP = 6.0;

// --- Bounce light: a coloured veil ----------------------------------------
//
// Coloured light on a white card looks tinted because the card's other
// channels are relatively darker. The overlay can only blend over the page,
// and a lighten (screen) can't tint white, but an "over" can: out =
// page·(1 − β) + colour·β. The colour is the light's own hue (fluence
// normalised to its brightest channel); its opacity grows with the
// light's brightness, β = 1 − exp(−gain·luminance): linear for faint glow,
// saturating smoothly next to the emitter.
// The veil goes over the shadow/highlight colour c, and two "over"s
// combine into one premultiplied colour: veil + c·(1 − β).
fn veil(c: vec4f, p: vec2f, boost: f32, cap: f32) -> vec4f {
  let f = textureSampleLevel(fluence, lightingSampler, (p - u.view) * u.bounceScale, 0.0).rgb;
  let peak = max(f.r, max(f.g, f.b));
  if (peak <= 0.0) {
    return c;
  }
  var beta = 1.0 - exp(-u.bounceGain * boost * dot(f, vec3f(0.2126, 0.7152, 0.0722)));
  // Held to `cap` for the sake of the text (glowCap), it eases there from half
  // of it on, with the same slope. Cut off, the halo of a lamp on a dark card
  // was a flat plate with an edge.
  let half = 0.5 * cap;
  if (cap < 1.0 && beta > half) {
    beta = half + half * (1.0 - exp((half - beta) / max(half, 1e-3)));
  }
  return vec4f(f / peak * beta, beta) + c * (1.0 - beta);
}

fn glowRim(p: vec2f, s: Slab, sd: f32) -> vec3f {
  let uv = (p - u.view) * u.bounceScale;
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
