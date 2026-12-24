// Projected patterns (gobos): appended to common.wgsl + shadows.wgsl once a
// page uses a pattern (shadows.wgsl explains the projection and blur).
const GOBO_WINDOW = 1u;
const GOBO_BLINDS = 2u;
const GOBO_LEAVES = 3u;
const GOBO_WATER = 4u;
const GOBO_OUTLINE = 5u;
// Window frame bars, half their width in cells; blind slats' open half-gap.
const GOBO_BAR = 0.035;
const GOBO_GAP = 0.22;
// The leaves' average openness (measured over 10⁶ points).
const GOBO_LEAF_MEAN = 0.28;

// The hash of a lattice point, 0..1. In whole numbers (MurmurHash3's last step), so
// that each gap is at the same place on every GPU and without one (css-pattern.ts).
// The usual fract(sin(x) · 43758) is made of the digits that a GPU's sin gets wrong:
// each had leaves of its own. It repeats after n points, as the tile there does.
const GOBO_TILE = 16; // cells
const GOBO_SEED = 181u; // of 400 the one with the most even spread at that average
fn goboHash(c: vec2f, n: i32) -> f32 {
  let k = vec2u((vec2i(c) % n + n) % n);
  var h = k.x + k.y * u32(n) + GOBO_SEED;
  h = (h ^ (h >> 16u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  h ^= h >> 16u;
  return f32(h >> 8u) / 16777216.0; // the 24 bits that an f32 holds
}

// Smooth value noise in [0, 1]: a hash at each lattice point, blended with
// a cubic so it has no creases. `c` in cells of leaves: 6 points to a tile's 16.
const GOBO_BOUGHS = 6;
fn goboNoise(c: vec2f) -> f32 {
  let at = c * (f32(GOBO_BOUGHS) / f32(GOBO_TILE));
  let i = floor(at);
  let f = at - i;
  let w = f * f * (3.0 - 2.0 * f);
  let a = mix(goboHash(i, GOBO_BOUGHS), goboHash(i + vec2f(1.0, 0.0), GOBO_BOUGHS), w.x);
  let b = mix(goboHash(i + vec2f(0.0, 1.0), GOBO_BOUGHS), goboHash(i + vec2f(1.0, 1.0), GOBO_BOUGHS), w.x);
  return mix(a, b, w.y);
}

// A band [−h, h] around 0 seen through a blur of half-width fw: how much of
// [e − fw, e + fw] lies in it. 1 well inside, 0 outside, a linear ramp 2·fw wide at
// each edge, and a thin one is never all there: a narrow bar fades as it blurs.
fn goboBand(e: f32, h: f32, fw: f32) -> f32 {
  return (clamp(e + h, -fw, fw) - clamp(e - h, -fw, fw)) / (2.0 * fw);
}

// Holes of a page's own outline (LightPattern.outline), one in the middle of each cell.
// Its points are after the lights' own records, among the beams' (outlinePoint in
// beam.wgsl, which may not be loaded): two to a vec4, eight to a record.
fn goboPoint(i: u32) -> vec2f {
  let slot = lightShapes[MAX_LIGHTS + i / 8u];
  let k = i % 8u;
  let pair = select(select(slot.glow, slot.gobo, k < 6u), select(slot.spot, slot.bar, k < 2u), k < 4u);
  return select(pair.xy, pair.zw, k % 2u == 1u);
}

// The signed distance to it, in cells: the least to any of its edges, and inside if a
// ray to the right crosses an odd number of them.
fn goboHole(p: vec2f, first: u32, count: u32) -> f32 {
  var d = 1e6;
  var inside = false;
  var j = goboPoint(first + count - 1u);
  for (var n = 0u; n < count; n++) {
    let i = goboPoint(first + n);
    let e = j - i;
    let w = p - i;
    let q = w - e * saturate(dot(w, e) / max(dot(e, e), 1e-9));
    d = min(d, dot(q, q));
    if ((i.y > p.y) != (j.y > p.y) && w.x < e.x * w.y / e.y) {
      inside = !inside;
    }
    j = i;
  }
  return select(sqrt(d), -sqrt(d), inside);
}

fn goboAt(l: Light, index: u32, p: vec2f, z: f32, lp: vec2f) -> f32 {
  let g = lightShapes[index].gobo;
  let shape = u32(g.x);
  if (shape == 0u) {
    return 1.0;
  }
  let gap = max(g.z - z, 0.0);
  // One that hangs low, as it does under a wide sun, may be lower than a card
  // is high. It is no sharper there than this, or the stripes on the card and
  // those on the page beside it look like two lights'.
  let far = max(gap, 0.6 * g.z);
  var q: vec2f;
  var fw: f32;
  if (lightKind(l) == KIND_DIRECTIONAL) {
    q = p - l.geom.xy * gap;
    fw = l.params.z * far;
  } else {
    let h = max(l.geom.z - z, 1.0);
    if (l.geom.z <= g.z) {
      return 1.0; // the sheet hangs above the lamp: it can't shade the page
    }
    q = p + (lp - p) * (gap / h);
    fw = max(l.params.z, 1.0) * far / h;
  }
  // Into cells, turned by the pattern's angle.
  let turn = fract(g.x) * 6.2831853;
  let cs = vec2f(cos(turn), sin(turn));
  let c = vec2f(q.x * cs.x + q.y * cs.y, q.y * cs.x - q.x * cs.y) / g.y;
  let f = fw / g.y + 0.01; // blur in cells (≥ a sliver, against aliasing)
  var open = 1.0;
  var mean = 1.0; // what the pattern averages to once blurred past seeing
  if (shape == GOBO_WINDOW) {
    // Panes: the frame's bars run along both axes, a cell apart.
    // (g.w: how much of the area is open, (1 − 2 bar)², if that is said.)
    let bar = select(GOBO_BAR, 0.5 - 0.5 * sqrt(g.w), g.w > 0.0);
    let e = abs(fract(c + 0.5) - 0.5);
    open = (1.0 - goboBand(e.x, bar, f)) * (1.0 - goboBand(e.y, bar, f));
    mean = (1.0 - 2.0 * bar) * (1.0 - 2.0 * bar);
  } else if (shape == GOBO_BLINDS) {
    // Slats: an open gap in each cell, across its height.
    let half = select(GOBO_GAP, 0.5 * g.w, g.w > 0.0);
    let e = abs(fract(c.y) - 0.5);
    open = goboBand(e, half, f) + goboBand(1.0 - e, half, f); // and the next one's
    mean = 2.0 * half;
  } else if (shape == GOBO_LEAVES) {
    // Dappled light. A gap between leaves is a pinhole: whatever its own
    // shape, it projects a round image of the sun, so the ground is covered
    // in soft overlapping discs, not in leaf outlines. One disc per cell,
    // its centre, size and brightness from the cell's hash; the 3 × 3 cells
    // around p are all that can reach it (a centre is within 0.4 of its cell's
    // middle, so the next ring's are over 1.1 away; radius + blur ≤ 0.9). The shade left is the product of what
    // each disc leaves, so overlaps brighten without a seam.
    // The boughs sway together; each gap also opens and closes on its own.
    let at = c + vec2f(sin(g.w * 1.3), cos(g.w * 0.9)) * 0.2;
    let cell = floor(at);
    // Boughs: a slow noise thins the gaps out in places, so the light
    // comes in drifts instead of an even polka dot.
    let bough = goboNoise(c);
    let soft = min(0.06 + f, 0.3);
    var shade = 1.0;
    for (var k = 0u; k < 9u; k++) {
      let o = cell + vec2f(f32(k % 3u), f32(k / 3u)) - 1.0;
      let h = goboHash(o, GOBO_TILE);
      let j = fract(h * vec2f(17.3, 61.7)); // more numbers from the one hash
      let r = min((0.16 + 0.34 * j.x * j.x + 0.05 * sin(g.w * 3.0 + h * 40.0)) * (0.65 + bough), 0.6);
      let d = distance(at, o + 0.5 + (j.yx - 0.5) * 0.5 + (h - 0.5) * vec2f(0.3, -0.3));
      shade *= 1.0 - (0.55 + 0.45 * j.y) * (1.0 - smoothstep(r - soft, r + soft, d));
    }
    open = 1.0 - shade;
    mean = GOBO_LEAF_MEAN;
  } else if (shape == GOBO_WATER) {
    // Light off water: a bright net where the ripples focus it, over a
    // steady base. Two crossed, wobbling sine fields; their product is near
    // 0 along a web of lines, which drifts with the phase.
    // (Whole numbers of waves in 2π cells, the tile of css-pattern.ts.)
    let a = sin(c.x * 3.0 + sin(c.y * 2.0 + g.w) * 1.4);
    let b = sin(c.y * 3.0 + sin(c.x * 2.0 - g.w * 0.8) * 1.4);
    let line = 1.0 - smoothstep(0.0, 0.16 + 3.0 * f, abs(a * b));
    open = 0.6 + 0.4 * line;
    mean = 0.66;
  }
  if (shape == GOBO_OUTLINE) {
    let code = u32(g.w); // packHole in pack-extras.ts
    let at = fract(c) - 0.5;
    open = saturate(0.5 - goboHole(at, code / 1024u, code % 1024u) / (2.0 * f));
    // Near the cell's edge the next hole may reach over it, or join this one.
    if (abs(at.x) > 0.5 - f) {
      open += saturate(0.5 - goboHole(at - vec2f(sign(at.x), 0.0), code / 1024u, code % 1024u) / (2.0 * f));
    }
    if (abs(at.y) > 0.5 - f) {
      open += saturate(0.5 - goboHole(at - vec2f(0.0, sign(at.y)), code / 1024u, code % 1024u) / (2.0 * f));
    }
    open = min(open, 1.0);
    return mix(open, fract(g.w), smoothstep(0.12, 0.5, f));
  }
  // Blurred wider than a cell the pattern can't be seen: its average.
  return mix(open, mean, smoothstep(0.25, 0.8, f));
}
