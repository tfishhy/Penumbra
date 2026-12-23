// Caustics: appended to common.wgsl + shadows.wgsl once a page has glass
// (shadows.wgsl explains them).
const CAUSTIC_INSET = 1.5;
const CAUSTIC_WIDTH = 3.0;
const CAUSTIC_SHARP = 0.35;
const CAUSTIC_GAIN = 0.5; // 0.7 at 4.1; several lights drew outline-like rings

const CAUSTIC_GROUND = 2.2;

fn causticAt(p: vec2f, z: f32, tile: u32, l: Light, lp: vec2f, ground: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  let count = tileCounts[tile] & 0xffffu; // the high bits: lights (bin.wgsl)
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    var s = slab(index);
    let hole = asOpening(p, z, index, &s);
    let opacity = s.params.w;
    if (s.params.y <= z || opacity >= 1.0 || opacity <= 0.0 || (FRAME && s.mask >= 0) || hole > 0.0 || isOutside(s)) {
      continue; // only glass above this point focuses light onto it
    }
    let sh = castShadow(s, l, z, lp);
    if (sh.sigma <= 0.0) {
      continue;
    }
    let local = toLocal(s, p - sh.center);
    let sigma = max(sh.sigma * CAUSTIC_SHARP, 0.5);
    let r = cornerRadius(s, local) * sh.scale;
    let outer = sh.halfSize - vec2f(CAUSTIC_INSET);
    let inner = outer - vec2f(CAUSTIC_WIDTH);
    if (min(inner.x, inner.y) <= 0.0) {
      continue; // too small to focus a ring
    }
    let ring = roundedBoxShadow(local, outer, max(r - CAUSTIC_INSET, 0.0), sigma) -
      roundedBoxShadow(local, inner, max(r - CAUSTIC_INSET - CAUSTIC_WIDTH, 0.0), sigma);
    if (ring > 0.0) {
      // As much as passes through it, of what there is of it: o T, with
      // o = opacity / (1 - T) (blockedBy). None through a card, faded or not.
      let f = glassFilter(index);
      sum += f.rgb * (ring * f.w * opacity / (1.0 - f.w) * CAUSTIC_GAIN);
    }
  }
  // What it falls on gives back its own colour of it: a dark page next to
  // nothing. (Added in full, as at first, a dark page had two thin outlines
  // round each pane's shadow.) From a middling grey up, all of it: a caustic
  // is far brighter than a screen's white.
  return sum * min(ground * CAUSTIC_GROUND, vec3f(1.0));
}

// The outline's direction and falloff near a glass slab's edge.
fn glassEdgeAt(p: vec2f, s: Slab, sd: f32) -> GlassEdge {
  let t = -sd;
  if (t >= GLASS_EDGE || t < 0.0) {
    return GlassEdge(vec2f(0.0), 0.0);
  }
  let local = toLocal(s, p - slabCenter(s));
  let g = toWorld(s, sdgRoundedBox(local, s.rect.zw, cornerRadius(s, local)).yz);
  let f = 1.0 - t / GLASS_EDGE;
  return GlassEdge(g, f * f);
}
