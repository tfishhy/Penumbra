// Beams: light that leaves an opening and spreads along the page, or that is
// cut to another shape. Appended to common.wgsl + shadows.wgsl once a page
// has one (BeamLight in src/light.ts); the CPU reference is src/beam.ts.
//
// Everything is worked out in the beam's own frame, where the light goes
// down: `a` runs along it from the opening, `b` across it to the right.
// How much light lands at a point is two factors:
//
//  - How far it has come: (1 − d/R)², d the distance along its ray (p to
//    lp, where the light comes from) and R the reach. Full at the opening,
//    a quarter at half way, and flat where it meets 0, so the end shows no
//    line. No reach (R = 0): even.
//  - Whether it is inside the shape: with s the signed distance to the
//    outline (< 0 inside), it fades over ± f around it, half way exactly on
//    the outline, so the lit size at half brightness is the shape's
//    whatever the softness. f = f₀ + BEAM_SOFT · feather · D, as a penumbra
//    grows with distance: D is the way from the opening for light that
//    leaves one, and half the shape's width for the shapes lit from above.
//    f₀ is a lighting pixel: a sharp edge at half resolution, without steps.
//
// `tan` (of half the spread) widens every shape along the light: at a, what
// was drawn b wide is b · (1 + a·tan/H) wide, H half the opening. A straight
// strip becomes a wedge, a rectangle the patch a window throws on a floor.
const BEAM_SOFT = 0.35;
// Shapes; BEAM_KIND in src/beam.ts. From BEAM_RING on, lit from above.
const BEAM_WEDGE = 1u;
const BEAM_HALF = 2u;
const BEAM_RING = 3u;
const BEAM_RECT = 4u;

// Point i of the outlines, stored after the lights' own records: two to a
// vec4, eight to a record.
fn outlinePoint(i: u32) -> vec2f {
  let slot = lightShapes[MAX_LIGHTS + i / 8u];
  let k = i % 8u;
  let pair = select(select(slot.glow, slot.gobo, k < 6u), select(slot.spot, slot.bar, k < 2u), k < 4u);
  return select(pair.xy, pair.zw, k % 2u == 1u);
}

// Signed distance to a polygon (Inigo Quilez): the least distance to any of
// its edges, and inside if a ray to the right crosses an odd number of them.
fn sdOutline(p: vec2f, first: u32, count: u32) -> f32 {
  var d = 1e12;
  var inside = false;
  var j = outlinePoint(first + count - 1u);
  for (var n = 0u; n < count; n++) {
    let i = outlinePoint(first + n);
    let e = j - i;
    let w = p - i;
    let q = w - e * saturate(dot(w, e) / max(dot(e, e), 1e-6));
    d = min(d, dot(q, q));
    if ((i.y > p.y) != (j.y > p.y) && w.x < e.x * w.y / e.y) {
      inside = !inside;
    }
    j = i;
  }
  return select(sqrt(d), -sqrt(d), inside);
}

fn beamReach(index: u32, p: vec2f, lp: vec2f) -> f32 {
  let bar = lightShapes[index].bar;
  let spot = lightShapes[index].spot;
  let kind = u32(spot.z);
  let above = kind >= BEAM_RING;
  let h = length(bar.xy);
  let d = p - lightPos(lights[index]);
  let a = dot(d, vec2f(-bar.y, bar.x)) / h;
  let b = -dot(d, bar.xy) / h;
  let px = 1.0 / u.pxPerCss;
  if (!above && a <= -px) {
    return 0.0; // behind the opening
  }
  let f = px + BEAM_SOFT * spot.w * select(max(a, 0.0), h, above);
  var inside: f32;
  if (kind == BEAM_WEDGE) {
    // Its two edges, each a line: the distance is what is left across the
    // beam × the cosine of half the spread. They multiply, so where a narrow
    // ray's fades overlap its middle dims instead of showing a crease.
    let edge = h + max(a, 0.0) * spot.x;
    let away = vec2f(edge - b, edge + b) / sqrt(1.0 + spot.x * spot.x);
    let both = smoothstep(vec2f(-f), vec2f(f), away);
    inside = both.x * both.y;
  } else {
    let q = vec2f(b / max(1.0 + a * spot.x / h, 0.05), a);
    let long = bar.w;
    var sd: f32;
    if (kind == BEAM_HALF) {
      sd = length(vec2f(q.x, q.y * h / long)) - h;
    } else if (kind == BEAM_RING) {
      sd = abs(length(vec2f(q.x, 2.0 * q.y * h / long)) - h + 0.5 * bar.z) - 0.5 * bar.z;
    } else {
      sd = sdRoundedBox(q, vec2f(h, 0.5 * long), select(0.0, bar.z, kind == BEAM_RECT));
      if (kind > BEAM_RECT && sd < f) {
        // An outline: only within reach of its box (just measured).
        let points = u32(bar.z);
        sd = sdOutline(q, points % 1024u, points / 1024u);
      }
    }
    inside = smoothstep(-f, f, -sd);
  }
  let far = select(1.0, saturate(1.0 - distance(p, lp) / max(spot.y, 1.0)), spot.y > 0.0);
  return inside * far * far * select(smoothstep(-px, px, a), 1.0, above);
}
