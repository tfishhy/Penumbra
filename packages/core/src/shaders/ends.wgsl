// Lights of two colours (`colorEnd`): appended once a page has one. Every
// loop over the lights then takes them from here (shadeCode in
// shadow-pass.ts puts `lightAt(li, p)` for its `lights[li]`), so whatever a light does at p
// (its pool, tint, highlight, glare, haze) is in its colour there.
//
// How far along the light p is, t in 0..1:
//  - a tube: where p's nearest point is between its two ends;
//  - a beam from an opening: the way it has come, a, over END_AT of its
//    reach, since past that too little light is left to show a colour;
//  - a beam's other shapes: across the shape, the way the light goes.
//
// The two are mixed as light, not as the numbers a screen is sent: those go
// about with the square root of the light, so √((1 − t)·a² + t·b²). Mixed as
// numbers, the middle of pink and blue would be darker than either.
const END_AT = 0.65;

fn lightAt(i: u32, p: vec2f) -> Light {
  var l = lights[i];
  // 1 + the colour as one number, 0xrrggbb; 0: the light has one colour.
  let code = u32(lightShapes[i].glow.w);
  if (code == 0u) {
    return l;
  }
  let c = code - 1u;
  let end = vec3f(f32(c >> 16u), f32((c >> 8u) & 255u), f32(c & 255u)) / 255.0;
  let bar = lightShapes[i].bar;
  let spot = lightShapes[i].spot;
  let d = p - lightPos(l);
  let reach = max(length(bar.xy), 1e-3);
  var t = 0.5 + 0.5 * dot(d, bar.xy) / (reach * reach);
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
