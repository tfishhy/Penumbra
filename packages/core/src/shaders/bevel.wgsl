// Round edges (data-bevel, roadmap 68).
//
// An edge rounded over b px is a top that leans a little differently at every
// point: not at all b px in, and further out the nearer the outline. What
// lights a leaning card (leanLight, and the highlights by its normal) lights
// this too, given the lean at p.
//
// How far it leans is worked out for each axis apart: 0 up to b px from the
// side, then in a straight line to 1 at the side itself,
//   lean = (sign(x) · max(1 − (w − |x|) / b, 0),  the same for y).
// For a circle of radius b that is (x, y) / b, the normal of a ball. For a box
// it is a pillow, smooth all over, where the direction to the nearest side
// (the outline's gradient) would jump at the diagonals and show a crease from
// each corner. A corner rounder than b has no such crease within b px, and
// there the gradient is right and this is not: it would leave the corner flat.
// Where a flat top is left between the edges, the line is squared: a slope
// that starts at once shows as a line where it does.
const ROUND = 0.75; // the sine of its slope at the very edge

fn bevelOf(i: i32) -> f32 {
  let k = floor(floor(slabs[i].look.xy * 0.5) / 2048.0); // 3 bits in each
  return k.x + 8.0 * k.y;
}

fn leanAt(i: i32, p: vec2f) -> vec2f {
  let level = leanOf(i, p);
  if (i < 0) {
    return level;
  }
  let b = bevelOf(i);
  if (b == 0.0) {
    return level;
  }
  let s = slab(u32(i));
  let local = toLocal(s, p - slabCenter(s));
  let r = cornerRadius(s, local);
  var n: vec2f;
  if (FRAME && s.mask >= 0) {
    // Letters, or an icon: there is no formula for how far the outline is,
    // but the shape blurred over the edge's width falls from 1 inside to 0
    // outside, and the way it falls is the way the edge turns.
    if (maskCover(s.mask, local, s.rect.zw, b) > 0.995) {
      return level; // further in than the edge is wide: most of it
    }
    let e = 0.5 * b;
    let x = vec2f(e, 0.0);
    let falls = vec2f(
      maskCover(s.mask, local - x, s.rect.zw, 0.5 * e) - maskCover(s.mask, local + x, s.rect.zw, 0.5 * e),
      maskCover(s.mask, local - x.yx, s.rect.zw, 0.5 * e) - maskCover(s.mask, local + x.yx, s.rect.zw, 0.5 * e),
    );
    n = falls;
  } else if (r > b) {
    let g = sdgRoundedBox(local, s.rect.zw, r);
    let t = saturate(1.0 + g.x / b);
    n = g.yz * t * t;
  } else {
    // (Never past the middle: two edges that meet make a ridge that is flat.)
    let w = min(vec2f(b), s.rect.zw);
    let t = saturate(1.0 - (s.rect.zw - abs(local)) / w);
    n = sign(local) * select(t * t, t, w == s.rect.zw);
  }
  n *= ROUND / max(length(n), 1.0);
  if (s.params.w < 0.0) {
    n = -n; // cut in, a bowl (well.wgsl)
  }
  n = level + toWorld(s, n);
  return n * min(1.0, 0.95 / max(length(n), 1e-4));
}
