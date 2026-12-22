// The colour that coloured lights lay over the page: loaded with the first
// light that has one (HUE).
//
// On a white page the veil's colour is the lights' summed chroma, and its
// opacity their combined weight × that sum's saturation. One light gives
// β = w × saturation in its own colour; red, green and blue together sum to
// white and tint nothing, as white light wouldn't, while where one of them is
// blocked the other two tint the ground their mix (cyan, say).
//
// A dark page shows light by being brighter, and there the same sum left a
// dark seam between a blue light and an orange one, where both shine. So on it
// each light adds its own share a = w × saturation, together √Σa² of it: more
// than either alone, but no bright patch where they meet, as Σa was. (Of one
// light both ways give the same.)
//
// `sum` is Σ w·chroma and `clear` Π (1 − w); `lit` is Σ a·chroma with Σ a,
// `share` √Σa², and `dark` how dark the page is.
fn hueVeil(sum: vec3f, clear: f32, lit: vec4f, share: f32, dark: f32) -> vec4f {
  let top = max(sum.r, max(sum.g, sum.b));
  if (top <= 0.0) {
    return vec4f(0.0);
  }
  let mixed = sum / top;
  let light = (1.0 - clear) * (1.0 - min(mixed.r, min(mixed.g, mixed.b)));
  var veil = mix(
    vec4f(mixed * light, light),
    vec4f(lit.rgb * (share / max(lit.w, 1e-4)), share),
    dark,
  );
  // At night the lamps' pools carry their colour already (nightRoom): the tint
  // fades out, or it would light the dark room evenly.
  veil *= 1.0 - u.night;
  return veil * min(1.0, TINT_MAX / max(veil.a, 1e-4));
}
