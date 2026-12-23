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

// Makes of hole s, if p at height z is in it, its opening: a slab at the
// height of the rim that blocks as much as there is of the hole to see. Its
// shadow, taken from 1, is what the walls keep out (visibility() in
// shadows.wgsl, which then has one way to draw both). Returns 1 for that.
// What p's hole is cut into, and any other hole, is put far below, where it
// casts nothing.
fn asOpening(p: vec2f, z: f32, i: u32, s: ptr<function, Slab>) -> f32 {
  let w = (*s).params.w;
  if (w >= 0.0) {
    if (i32(i) < wellTop && (*s).params.y < wellRim + 0.05) {
      (*s).params.y = -1e6;
    }
    // In a hole that clips it (1025 + the height of its rim, over 512 in z:
    // popups.ts), as a card in a tray that scrolls: none of its shadow falls
    // on what the hole is cut into. In there it does, on whatever is lower.
    let clip = floor((*s).params.z / 512.0) % 2048.0;
    if (clip > 1024.0) {
      (*s).params.z %= 512.0;
      if (abs(z + 1025.0 - clip) < 0.5) {
        (*s).params.y = -1e6;
      }
    }
    return 0.0;
  }
  let rim = (*s).params.y + wellDepth(*s);
  if (z >= rim - 0.05 || (i32(i) != wellTop && !inOutline(*s, p)) || materialOf(lookOf(i)).b.w > 0.0) {
    (*s).params.y = -1e6; // p isn't in it; or it glows, and its walls don't dim it
    return 0.0;
  }
  // (Without what is over 512 in z: the box that clips it. It is lit in there.)
  (*s).params = vec4f((*s).params.x, rim, (*s).params.z % 512.0, saturate(fract(-w) / 0.98));
  return 1.0;
}
