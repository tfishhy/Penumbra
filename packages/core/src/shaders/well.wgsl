// What is cut into the page (roadmap 67): an element with a depth below 0 is
// a hole in what it is on, its floor that many px further down.
//
//   rim ────┐            ┌──── rim      a ray to the light leaves the hole,
//           │  ╱         │              or meets its wall
//   floor   └─╱──────────┘
//
// A point p of the floor sees a light if its ray towards it leaves through
// the opening. That is the test for "p is in the shadow of a slab as large
// as the opening, at the height of the rim", with the answer turned round:
// light goes through where that slab would block it. So the same blurred box
// (castShadow, roundedBoxShadow) gives the light on the floor, soft edges
// included, for a sun, a lamp and the sky. Under the sky, whose shadow is the
// box blurred in place, half of the light is left at a wall, a quarter in a
// corner: the ambient occlusion of a hole.
//
// Packed over the slab's opacity (packWell in well-gpu.ts), which a hole has
// no use for in the shadow loops: −(its depth in 1/64 px, whole) − 0.98 ×
// how much of it there is to see. params.y is the height of its floor.

fn wellDepth(s: Slab) -> f32 {
  return floor(-s.params.w) / 64.0;
}

// The outermost rim around the point that is being shaded, and the innermost
// hole it is in (rimAt): what those holes are cut into is around the point,
// not over it.
var<private> wellRim: f32 = -1e6;
var<private> wellTop: i32 = -1;

// Whether hole s is what is seen where the highest so far is topZ: it is, but
// for what is above its rim. (What it is cut into comes before it, in the
// order of the page, and what is in it after it.)
fn isWell(s: Slab, topZ: f32) -> bool {
  return s.params.w < 0.0 && topZ < s.params.y + wellDepth(s) + 0.05;
}

fn inOutline(s: Slab, p: vec2f) -> bool {
  if (FRAME && s.mask >= 0) {
    return false; // nothing stands in a letter
  }
  let local = toLocal(s, p - slabCenter(s));
  return sdRoundedBox(local, s.rect.zw, cornerRadius(s, local)) < 0.0;
}

// The height of the rim of the holes that p, on slab `index` at height z, is
// in; z if it is in none.
fn rimAt(p: vec2f, tile: u32, z: f32, index: i32) -> f32 {
  wellRim = -1e6;
  wellTop = -1;
  let count = tileCounts[tile] & 0xffffu;
  for (var i = 0u; i < count; i++) {
    let k = tileSlabs[tile * MAX_PER_TILE + i];
    if (slabs[k].params.w >= 0.0) {
      continue;
    }
    let s = slab(k);
    let rim = s.params.y + wellDepth(s);
    if (z < rim - 0.05 && (i32(k) == index || inOutline(s, p))) {
      wellRim = max(wellRim, rim);
      wellTop = i32(k);
    }
  }
  return max(z, wellRim);
}

// What slab i leaves of light l at p, at height z, if holes have to do with
// it: a hole p is in, its walls' shadow; what that is cut into, and any other
// hole, all of it. −1: neither, it casts a shadow like any slab.
fn wellLight(p: vec2f, z: f32, i: u32, s: Slab, l: Light, lp: vec2f) -> f32 {
  if (s.params.w >= 0.0) {
    return select(-1.0, 1.0, i32(i) < wellTop && s.params.y < wellRim + 0.05);
  }
  let rim = s.params.y + wellDepth(s);
  if (z >= rim - 0.05 || (i32(i) != wellTop && !inOutline(s, p)) || materialOf(lookOf(i)).b.w > 0.0) {
    return 1.0; // not in it; or it glows, and its walls don't dim it
  }
  var opening = s;
  opening.params.y = rim;
  let sh = castShadow(opening, l, z, lp);
  if (sh.sigma <= 0.0) {
    return 1.0; // a lamp in the hole itself
  }
  let local = toLocal(s, p - sh.center);
  var light: f32;
  if (FRAME && s.mask >= 0) {
    light = maskCover(s.mask, local, sh.halfSize, sh.sigma); // letters, or an icon, cut in
  } else {
    light = roundedBoxShadow(local, sh.halfSize, cornerRadius(s, local) * sh.scale, sh.sigma);
  }
  return mix(1.0, light, saturate(fract(-s.params.w) / 0.98)); // (never below 0: that is "neither")
}
