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
//
// Letters that glow (an element that is a light and has a mask of its shape):
// the core is their mask blurred by LETTER_GLOW and by three times that, each
// a read of the mask's own blurred copies (maskCover), so it hugs each stroke
// and gathers where strokes are close, as real tubes light each other. The
// halo is that of a line through their middle, fainter: further away than the
// letters are tall nobody can tell it from theirs, and from their box, level
// all over it, it showed as a rectangle.
const GLARE_WHITE = 1.6;
const GLARE_HALO = 0.28; // light text on a dark page keeps 4.5:1 in it
const LETTER_GLOW = 0.045; // σ of the tight one, of the box's height
const LETTER_HALO = 0.5; // how bright the halo is beside a box's

fn glareAt(l: Light, index: u32, p: vec2f, lp: vec2f, top: i32) -> Glare {
  let glow = lightShapes[index].glow;
  // At most the intensity of a full light: a lamp over-driven to widen its
  // pool (intensity > 1) doesn't grow a fog ball.
  let g = lightGlare(l) * min(l.color.w, 1.0);
  var r2 = dot(p - lp, p - lp);
  let owner = lightOwner(index);
  var letters = -1.0; // how much the letters glow at p; < 0: not letters
  if (owner >= 0) {
    // A glowing element glows from its outline, round corners and all: out
    // over the page, and in over what stands on it. (Level inside, a button on a
    // glowing card lay under all of the rim's light, and its label was gone.)
    let s = slab(u32(owner));
    let local = toLocal(s, p - slabCenter(s));
    let sd = sdRoundedBox(local, s.rect.zw, cornerRadius(s, local));
    r2 = sd * sd;
    if (FRAME && s.mask >= 0) {
      let line = vec2f(max(abs(local.x) - max(s.rect.z - s.rect.w, 0.0), 0.0), local.y);
      r2 = dot(line, line);
      let sigma = LETTER_GLOW * 2.0 * s.rect.w;
      letters = 0.5 * maskCover(s.mask, local, s.rect.zw, sigma)
        + 1.0 * maskCover(s.mask, local, s.rect.zw, 3.0 * sigma);
    }
  }
  let end = 8.0 * glow.y;
  if (g <= 0.0 || r2 >= end * end || (owner >= 0 && owner == top)) {
    // (Its own face is its light already, with a label on it.)
    return Glare(vec3f(0.0), vec3f(0.0));
  }
  let core = select(exp(-r2 / (glow.x * glow.x)), letters, letters >= 0.0);
  let edge = 1.0 - r2 / (end * end);
  let halo = pow(1.0 + r2 / (glow.y * glow.y), -glow.z) * edge * edge;
  let color = warmFade(l.color.rgb, lightWarmth(l), halo);
  let peak = max(max(color.r, max(color.g, color.b)), 1e-3);
  let deep = peak * pow(color / peak, vec3f(2.0 - halo));
  // An element's face shows its colour, not white: nor does its rim, or it
  // would be a ring brighter than what glows.
  let source = select(l.color.rgb + GLARE_WHITE, 0.7 * l.color.rgb, owner >= 0);
  let far = select(1.0, LETTER_HALO, letters >= 0.0);
  // What stands higher than a glowing element is in front of its edge: a badge
  // on the corner of a card hides that, and has only the halo over it, which
  // is in the eye. (Under the core as well, its number was gone.)
  let hidden = owner >= 0 && top >= 0 && slab(u32(top)).params.y > slab(u32(max(owner, 0))).params.y;
  return Glare(select(g * core, 0.0, hidden) * source, g * GLARE_HALO * far * halo * deep);
}
