// Projected patterns (gobos): appended to common.wgsl + shadows.wgsl once a
// page uses a pattern (shadows.wgsl explains the projection and blur).
const GOBO_WINDOW = 1u;
const GOBO_BLINDS = 2u;
const GOBO_LEAVES = 3u;
const GOBO_WATER = 4u;
// Window frame bars, half their width in cells; blind slats' open half-gap.
const GOBO_BAR = 0.035;
const GOBO_GAP = 0.22;
// The leaves' average openness (measured over 10⁶ points).
const GOBO_LEAF_MEAN = 0.28;

fn goboHash(c: vec2f) -> f32 {
  return fract(sin(dot(c, vec2f(127.1, 311.7))) * 43758.5453);
}

// Smooth value noise in [0, 1]: a hash at each lattice point, blended with
// a cubic so it has no creases.
fn goboNoise(c: vec2f) -> f32 {
  let i = floor(c);
  let f = c - i;
  let w = f * f * (3.0 - 2.0 * f);
  let a = mix(goboHash(i), goboHash(i + vec2f(1.0, 0.0)), w.x);
  let b = mix(goboHash(i + vec2f(0.0, 1.0)), goboHash(i + vec2f(1.0, 1.0)), w.x);
  return mix(a, b, w.y);
}

// An open band [−h, h] around 0 seen through a blur of half-width fw:
// 1 inside, 0 outside, a linear ramp 2·fw wide at each edge.
fn goboBand(e: f32, h: f32, fw: f32) -> f32 {
  return saturate((h - e) / (2.0 * fw) + 0.5);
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
    let e = abs(fract(c + 0.5) - 0.5);
    open = (1.0 - goboBand(e.x, GOBO_BAR, f)) * (1.0 - goboBand(e.y, GOBO_BAR, f));
    mean = (1.0 - 2.0 * GOBO_BAR) * (1.0 - 2.0 * GOBO_BAR);
  } else if (shape == GOBO_BLINDS) {
    // Slats: an open gap in each cell, across its height.
    open = goboBand(abs(fract(c.y) - 0.5), GOBO_GAP, f);
    mean = 2.0 * GOBO_GAP;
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
    let bough = goboNoise(c * 0.37 + 11.0);
    let soft = min(0.06 + f, 0.3);
    var shade = 1.0;
    for (var k = 0u; k < 9u; k++) {
      let o = cell + vec2f(f32(k % 3u), f32(k / 3u)) - 1.0;
      let h = goboHash(o);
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
    let a = sin(c.x * 3.1 + sin(c.y * 2.3 + g.w) * 1.4);
    let b = sin(c.y * 2.9 + sin(c.x * 1.9 - g.w * 0.8) * 1.4);
    let line = 1.0 - smoothstep(0.0, 0.16 + 3.0 * f, abs(a * b));
    open = 0.6 + 0.4 * line;
    mean = 0.66;
  }
  // Blurred wider than a cell the pattern can't be seen: its average.
  return mix(open, mean, smoothstep(0.25, 0.8, f));
}
