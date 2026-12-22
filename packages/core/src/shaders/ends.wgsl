// Lights that differ along their length, in colour (`colorEnd`) or because
// one runs along them (`chase`): appended once a page has one. Every
// loop over the lights then takes them from here (shadeCode in
// shadow-pass.ts puts `lightAt(li, p)` for its `lights[li]`), so whatever a light does at p
// (its pool, tint, highlight, glare, haze) is in its colour there.
//
// How much of the second colour there is at p, t in 0..1:
//  - a tube, a panel, or an element that is a light (from its left edge to
//    its right; its panel may be smaller, a round element's is a point): each
//    end gives light by the inverse square of its distance, so the second's
//    share is t = A / (A + B), A and B the squared distances to the first and
//    the second end, the light's height included. Beside an end that is its
//    colour, and further away the two run together, as they do in a room; how
//    far along p is, instead, drew a straight column out from a small lamp.
//  - a beam from an opening: the way it has come, a, over END_AT of its
//    reach, since past that too little light is left to show a colour;
//  - a beam's other shapes: across the shape, the way the light goes.
//
// The two are mixed as light, not as the numbers a screen is sent: those go
// about with the square root of the light, so √((1 − t)·a² + t·b²). Mixed as
// numbers, the middle of pink and blue would be darker than either.
//
// A running light: with s how far along the tube p is and h where the light
// is now, b = fract(h − s) is how far behind it p lies, and the brightness
// there CHASE_REST + (1 − CHASE_REST)·e^(−CHASE_TAIL·b), rising with a
// Gaussian of σ = CHASE_NOSE ahead of it, where b comes round from 1. That is
// wider by as much as p is away from the tube: light from the head reaches as
// far ahead as aside, and without that it stopped at a straight wall across
// the page. From the end of its reach on it is the mean over a run, so a page
// that is only dimmed by the tube (its pool) doesn't waver.
const END_AT = 0.65;
const CHASE_REST = 0.12;
const CHASE_TAIL = 4.5;
const CHASE_NOSE = 0.018;
const CHASE_MEAN = 0.335;

fn chased(s: f32, away: f32, h: f32, reach: f32, long: f32) -> f32 {
  let b = fract(h - s);
  let ahead = (1.0 - b) / (CHASE_NOSE + 0.75 * away / long);
  let nose = exp(-0.5 * ahead * ahead);
  let k = mix(CHASE_REST, 1.0, max(exp(-CHASE_TAIL * b), nose));
  return mix(k, CHASE_MEAN, smoothstep(0.75, 1.0, away / reach));
}

fn lightAt(i: u32, p: vec2f) -> Light {
  var l = lights[i];
  // 1 + the colour as one number, 0xrrggbb; 0: the light has one colour.
  let code = u32(lightShapes[i].glow.w);
  let run = lightShapes[i].bar.w;
  if (run >= 1.0 && lightShapes[i].spot.z <= 0.0 && lightShapes[i].spot.w == 0.0) {
    let along = lightShapes[i].bar.xy;
    let d = p - lightPos(l);
    let s = saturate(0.5 + 0.5 * dot(d, along) / max(dot(along, along), 1e-6));
    let away = distance(d, along * (2.0 * s - 1.0));
    let k = chased(s, away, run - 1.0, select(600.0, l.params.w, l.params.w > 0.0),
      2.0 * length(along));
    l.color.w *= k;
    l.params.y *= k;
  }
  if (code == 0u) {
    return l;
  }
  let c = code - 1u;
  let end = vec3f(f32(c >> 16u), f32((c >> 8u) & 255u), f32(c & 255u)) / 255.0;
  let bar = lightShapes[i].bar;
  let spot = lightShapes[i].spot;
  let d = p - lightPos(l);
  let reach = max(length(bar.xy), 1e-3);
  var to = bar.xy; // from its middle to its second end
  var off = d; // to p from its middle
  let owner = lightOwner(i);
  if (owner >= 0) {
    let s = slab(u32(owner));
    to = toWorld(s, vec2f(s.rect.z, 0.0));
    off = p - slabCenter(s);
  }
  let h2 = l.geom.z * l.geom.z;
  let near = dot(off + to, off + to) + h2;
  let far = dot(off - to, off - to) + h2;
  var t = near / (near + far);
  if (spot.z > 0.0) {
    let a = dot(d, vec2f(-bar.y, bar.x)) / reach;
    let shape = max(bar.w, 1.0);
    // (The kinds in beam.wgsl: 1 leaves an opening, 2 starts at one, and
    // from 3 on they lie around their middle.)
    t = a / shape + select(0.0, 0.5, spot.z >= 3.0);
    if (spot.z < 2.0) {
      t = a / (END_AT * select(700.0, spot.y, spot.y > 0.0));
    }
  }
  t = saturate(t);
  l.color = vec4f(sqrt(mix(l.color.rgb * l.color.rgb, end * end, t)), l.color.w);
  return l;
}
