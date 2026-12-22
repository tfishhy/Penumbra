// Faces that lean (roadmap 56): an element turned in 3D (rotateX, rotateY),
// as cards do under a pointer. Its top is no longer level, so it catches
// more of a light it leans to, and less of one it turns away from.

// How much of the difference is shown. All of it (1) made a white card in a
// tilt of 15° look dirty; its text is to be read at any angle.
const LEAN = 0.5;

// The level part of its top's normal: how far it leans to the right and down
// the screen, as sines. Packed over its colour (pack in tilt-gpu.ts).
fn leanOf(i: i32) -> vec2f {
  if (i < 0) {
    return vec2f(0.0);
  }
  let k = floor(slabs[i].look.xy * 0.5) % 2048.0; // (over it: its round edge)
  return select((k - 1024.0) / 1000.0, vec2f(0.0), k.x == 0.0);
}

// --- Round edges (data-bevel, roadmap 68) -----------------------------------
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
  let level = leanOf(i);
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
  if (r > b) {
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

// Where on its plane a point p of the screen is, for the tests against its
// outline, given back as a point of its level, foreshortened box (rect,
// turned by rot): the box itself is seen in perspective, its near side larger
// and, turned about both axes, its corners not square.
//
// From its middle, a point q of the screen is q·(1 − z/d) in space at height
// z, seen from d away, and there n · (that, z) = 0: so z. The turn that takes
// n upright then lays it level, still turned in its own plane by rot.
fn leanPoint(i: u32, s: Slab, p: vec2f) -> vec2f {
  let k = floor(slabs[i].look.z * 0.5);
  if (k == 0.0) {
    return p; // level
  }
  let c = slabCenter(s);
  let q = p - c;
  let code = (k - 1.0) % 2048.0; // (+ 2048: what it is on leans)
  if (code >= 1024.0) {
    // Seen from beside its middle: a box whose second side slants by this.
    let slant = (code - 1524.0) / 500.0;
    let ex = s.rot;
    let ey = vec2f(-ex.y, ex.x);
    let y = dot(q, ey);
    return c + ex * (dot(q, ex) - slant * y) + ey * (y * sqrt(1.0 + slant * slant));
  }
  let n = leanOf(i32(i));
  let up = sqrt(max(1.0 - dot(n, n), 1e-4));
  let bend = code / 2e5; // 1/d
  let z = -dot(n, q) / (up - dot(n, q) * bend);
  let flat = q * (1.0 - z * bend) - n * (z / (1.0 + up));
  // Its sides as they are, and as rect has them: foreshortened.
  let ex = s.rot;
  let ey = vec2f(-ex.y, ex.x);
  let seen = vec2f(length(ex - n * (dot(n, ex) / (1.0 + up))), length(ey - n * (dot(n, ey) / (1.0 + up))));
  return c + ex * (dot(flat, ex) * seen.x) + ey * (dot(flat, ey) * seen.y);
}

// What leaning changes of a light's share (Lambert): n·ℓ for the leaning top
// less n·ℓ for a level one, which is ℓ.z.
fn leanLight(lean: vec2f, ldir: vec3f) -> f32 {
  return LEAN * (dot(vec3f(lean, sqrt(max(1.0 - dot(lean, lean), 0.0))), ldir) - ldir.z);
}

// The shadow at p of a slab that leans: its near side is higher than the far
// one, so it falls further away and softer. The level slab's shadow (sh) says
// which point of the slab shades p; that point has a height of its own, whose
// shadow is where it is really cast; and so on. Each round leaves less than a
// third of the error (the shadow's slide per px of height × the slope), so
// three are plenty. A side that dips below the receiver touches it.
const LEAN_STEPS = 3;
const MAX_SLOPE = 0.35;
fn leanShadow(i: u32, s: Slab, l: Light, z: f32, lp: vec2f, p: vec2f, level: CastShadow) -> CastShadow {
  let k = floor(slabs[i].look.z * 0.5);
  if (k == 0.0 || k > 2048.0) {
    return level; // or it lies along what it is on, which leans as it does
  }
  let n = leanOf(i32(i));
  // Px of height per px, up to about 20°: steeper, the rounds below no longer
  // close in on an answer, and a card on its way over is soon past it.
  var slope = -n / sqrt(max(1.0 - dot(n, n), 1e-4));
  slope *= min(1.0, MAX_SLOPE / max(length(slope), 1e-4));
  let reach = rotatedExtent(s, s.rect.zw);
  var sh = level;
  var gap = 0.0;
  for (var step = 0; step < LEAN_STEPS && sh.sigma > 0.0; step++) {
    let q = clamp((p - sh.center) / sh.scale, -reach, reach);
    var part = s;
    gap = s.params.y + dot(slope, q) - z;
    part.params.y = z + max(gap, 0.5);
    sh = castShadow(part, l, z, lp);
  }
  // Where it touches, or would go through, nothing is to show around it.
  sh.halfSize = max(sh.halfSize - 8.0 * (1.0 - smoothstep(0.0, 12.0, gap)), vec2f(0.0));
  return sh;
}
