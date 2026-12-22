// Glare: appended once a light has glare (shadows.wgsl explains it).
//
// With r the distance to where the light hangs, c the radius of its core and
// H the size of its halo (glow.x and glow.y; packLights in src/light.ts):
//
//   core  e^(−r²/c²), in the light's colour plus GLARE_WHITE of white. A
//         source is far brighter than anything around it, so it overexposes
//         every channel of an eye or a film, not only its own: that is why a
//         red neon tube looks nearly white inside its red glow. rollOff()
//         does the overexposing.
//   halo  GLARE_HALO / (1 + (r/H)²)^(n/2) · (1 − (r/8H)²)²: level near the
//         light, a third of that at r = H (n = 3, the falloff), then falling
//         as 1/rⁿ. The window at the end is flat where it reaches 0, at 8H,
//         so the halo has no rim. Its colour deepens as it thins: each
//         channel is raised to a power that goes from 1 to 2, which leaves
//         the strongest channel and lowers the others, as in a photo, where
//         the faint outer glow is the most saturated.
//
// Both only fall with r, so their sum has no ring.
const GLARE_WHITE = 1.6;
const GLARE_HALO = 0.28; // light text on a dark page keeps 4.5:1 in it

fn glareAt(l: Light, index: u32, p: vec2f, lp: vec2f, top: i32) -> Glare {
  let glow = lightShapes[index].glow;
  // At most the intensity of a full light: a lamp over-driven to widen its
  // pool (intensity > 1) doesn't grow a fog ball.
  let g = lightGlare(l) * min(l.color.w, 1.0);
  var r2 = dot(p - lp, p - lp);
  let owner = lightOwner(index);
  if (owner >= 0) {
    // A glowing element glows from its outline, round corners and all.
    let s = slab(u32(owner));
    let local = toLocal(s, p - slabCenter(s));
    let sd = max(sdRoundedBox(local, s.rect.zw, cornerRadius(s, local)), 0.0);
    r2 = sd * sd;
  }
  let end = 8.0 * glow.y;
  if (g <= 0.0 || r2 >= end * end || (owner >= 0 && owner == top)) {
    // (Its own face is its light already, with a label on it.)
    return Glare(vec3f(0.0), vec3f(0.0));
  }
  let core = exp(-r2 / (glow.x * glow.x));
  let edge = 1.0 - r2 / (end * end);
  let halo = pow(1.0 + r2 / (glow.y * glow.y), -glow.z) * edge * edge;
  let color = warmFade(l.color.rgb, lightWarmth(l), halo);
  let peak = max(max(color.r, max(color.g, color.b)), 1e-3);
  let deep = peak * pow(color / peak, vec3f(2.0 - halo));
  // An element's face shows its colour, not white: nor does its rim, or it
  // would be a ring brighter than what glows.
  let source = select(l.color.rgb + GLARE_WHITE, 0.7 * l.color.rgb, owner >= 0);
  return Glare(g * core * source, g * GLARE_HALO * halo * deep);
}
