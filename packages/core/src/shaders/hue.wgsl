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
// The sums of one shade(): hueAdd() adds a light, hueVeil() uses them and sets
// them back, as an edge pixel is shaded twice.
var<private> hueSum = vec3f(0.0); // Σ w·chroma over the coloured lights
var<private> hueClear = 1.0; // Π (1 − w): how little of the page they tint
var<private> hueLit = vec4f(0.0); // for a dark page: Σ a·chroma, and Σ a
var<private> hueEnergy = 0.0; //   and Σ a²

fn hueAdd(l: Light, pool: f32, vc: vec3f) {
  let peak = max(l.color.r, max(l.color.g, l.color.b));
  let saturation = 1.0 - min(l.color.r, min(l.color.g, l.color.b)) / max(peak, 1e-4);
  if (saturation > 0.01) {
    let lit = max(vc.r, max(vc.g, vc.b));
    // Where its light lands: a lamp warms its pool, not its whole reach.
    let w = saturate(TINT_GAIN * l.color.w * pool * lit);
    // Coloured lights add: sum their chromas (colour over its brightest
    // channel), each weighted by how strongly it tints here.
    hueSum += l.color.rgb / peak * w;
    hueClear *= 1.0 - w;
    let a = w * saturation;
    hueLit += vec4f(l.color.rgb / peak, 1.0) * a;
    hueEnergy += a * a;
  }
}

// `dark` is how dark the page is.
//
// The veil goes over `c`, the rest of the lighting. Under one of opacity β, ink
// and the surface below it come together by β of the way, dark or light, so it
// takes from the text's share (`cap`, see glowCap) as the other glows do: it is
// held to it, eased as the veil of bounce light is (rim.wgsl), and leaves that
// what 1 − (1 − hue)(1 − β) ≤ cap allows.
fn hueVeil(c: vec4f, dark: f32, emits: f32, cap: ptr<function, f32>) -> vec4f {
  let sum = hueSum;
  let clear = hueClear;
  let lit = hueLit;
  let share = sqrt(hueEnergy);
  hueSum = vec3f(0.0);
  hueClear = 1.0;
  hueLit = vec4f(0.0);
  hueEnergy = 0.0;
  let top = max(sum.r, max(sum.g, sum.b));
  if (top <= 0.0 || emits >= 1.0) {
    return c;
  }
  let mixed = sum / top;
  let light = (1.0 - clear) * (1.0 - min(mixed.r, min(mixed.g, mixed.b)));
  var veil = mix(
    vec4f(mixed * light, light),
    vec4f(lit.rgb * (share / max(lit.w, 1e-4)), share),
    dark,
  );
  // At night the lamps' pools carry their colour already (nightRoom): the tint
  // fades out, or it would light the dark room evenly. What shines keeps its colour.
  veil *= (1.0 - u.night) * (1.0 - emits);
  veil *= min(1.0, TINT_MAX / max(veil.a, 1e-4));
  let half = 0.5 * *cap;
  if (veil.a > half) {
    veil *= (half + half * (1.0 - exp((half - veil.a) / max(half, 1e-3)))) / veil.a;
  }
  let rest = 1.0 - veil.a;
  *cap = max(1.0 - (1.0 - *cap) / rest, 0.0);
  return veil + c * rest;
}
