// Beams: light that leaves an opening and spreads along the page. Appended
// to common.wgsl + shadows.wgsl once a page has one (BeamLight in
// src/light.ts); the CPU reference is src/beam.ts.
//
// In the beam's own frame, `a` runs along it from the opening and `b`
// across it. At a, the lit wedge reaches
//   W(a) = H + a·tan
// to each side (H half the opening, tan of half the spread). How much light
// lands at a point is two factors:
//
//  - How far it has come: (1 − d/R)², d the distance along its ray from the
//    opening (p to lp) and R the reach. Full at the opening, a quarter at
//    half way, and flat where it meets 0, so the end shows no line.
//  - Whether it is inside: each edge fades over ± f around its line, with
//      f = f₀ + BEAM_SOFT · feather · a,
//    as a penumbra does: no width at the opening that cuts the light, wider
//    in proportion to the distance from it. Half way through the fade is
//    exactly on the line, so the width at half brightness is W whatever the
//    feather. The two edges multiply, so where a narrow ray's fades overlap
//    its middle dims instead of showing a crease.
//    f₀ is a lighting pixel: a sharp edge at half resolution, without steps.
const BEAM_SOFT = 0.35;

fn beamReach(index: u32, p: vec2f, lp: vec2f) -> f32 {
  let along = lightShapes[index].bar.xy;
  let spot = lightShapes[index].spot;
  let h = length(along);
  let d = p - lightPos(lights[index]);
  let a = dot(d, vec2f(-along.y, along.x)) / h;
  let px = 1.0 / u.pxPerCss;
  if (a <= -px) {
    return 0.0; // behind the opening
  }
  let f = px + BEAM_SOFT * spot.w * max(a, 0.0);
  let edge = h + max(a, 0.0) * spot.x;
  let b = dot(d, along) / h;
  // Distance to each edge's line: across the beam × cos of its half spread.
  let away = vec2f(edge - b, edge + b) / sqrt(1.0 + spot.x * spot.x);
  let in2 = smoothstep(vec2f(-f), vec2f(f), away);
  let far = select(1.0, saturate(1.0 - distance(p, lp) / max(spot.y, 1.0)), spot.y > 0.0);
  return in2.x * in2.y * far * far * smoothstep(-px, px, a);
}
