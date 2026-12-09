// Shared by bin.wgsl and shadows.wgsl: the WGSL source of each pass is
// common.wgsl + the pass's own file, concatenated in shadow-pass.ts (WGSL
// has no #include). The TypeScript in src/sdf.ts, src/shadow.ts,
// src/light.ts and src/tiles.ts is the CPU reference, with unit tests.

// Must match TILE_SIZE / MAX_PER_TILE in src/tiles.ts.
const TILE_SIZE = 16u;
const MAX_PER_TILE = 64u;

struct Uniforms {
  // Document position of the viewport's top-left corner (window.scrollX/Y).
  // Slabs live in document space, so scrolling only changes this.
  scroll: vec2f,
  // Sideways shadow travel per px of height gap: direction × cot(elevation).
  shadowStep: vec2f,
  // Lighting-buffer pixels per CSS pixel.
  pxPerCss: f32,
  // Gaussian sigma per px of height gap (the light's apparent size).
  softness: f32,
  // Darkness of a fully shadowed surface (0..1).
  strength: f32,
  slabCount: u32,
  // Tile grid size (tiles of TILE_SIZE lighting pixels; see bin.wgsl).
  tilesX: u32,
  tilesY: u32,
  // Lighting-buffer pixels per canvas pixel: 1 ("high"), ½ or ¼.
  scale: f32,
}

struct Slab {
  // centre.xy, halfSize.xy in document CSS px (viewport px if fixed).
  rect: vec4f,
  // x = corner radius (pre-clamped on the CPU), y = absolute height z,
  // z = 1 if the slab is position: fixed, else 0.
  params: vec4f,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> slabs: array<Slab>;

// Centre of a slab in document space. A fixed slab's rect is stored in
// viewport coordinates, so adding the scroll offset puts it in the document
// wherever the viewport currently is. `params.z` is 0 or 1, so this is a
// branch-free "if fixed".
fn slabCenter(s: Slab) -> vec2f {
  return s.rect.xy + s.params.z * u.scroll;
}

// --- Signed distance to a rounded box (Inigo Quilez) -----------------------
//
// Negative inside, 0 on the outline, positive outside. Fold p into one
// quadrant (abs), measure against a box shrunk by r, then subtract r to
// "inflate" it back with round corners. See src/sdf.ts for the derivation.
fn sdRoundedBox(p: vec2f, halfSize: vec2f, r: f32) -> f32 {
  let q = abs(p) - halfSize + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// --- Gaussian-blurred rounded rectangle (Evan Wallace) ---------------------

// Error function, Abramowitz & Stegun 7.1.27 (max error ~5e-4).
// erf(x) is the area under a bell curve to the left of x, rescaled to -1..1.
fn erf2(x: vec2f) -> vec2f {
  let s = sign(x);
  let a = abs(x);
  var t = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
  t = t * t;
  return s - s / (t * t);
}

fn gaussian(x: f32, sigma: f32) -> f32 {
  return exp(-(x * x) / (2.0 * sigma * sigma)) / (2.5066282746 * sigma); // sqrt(2π)
}

// Exact blur along x for one horizontal line at height y. At that height the
// rounded rect is a segment [-w, w]: halfSize.x along the straight sides,
// pulled in by the corner arc (circle equation) near the top and bottom.
// A box blurred by a Gaussian is a difference of two erfs.
fn shadowX(x: f32, y: f32, sigma: f32, r: f32, halfSize: vec2f) -> f32 {
  let delta = min(halfSize.y - r - abs(y), 0.0);
  let w = halfSize.x - r + sqrt(max(0.0, r * r - delta * delta));
  let e = erf2((x + vec2f(-w, w)) * (0.7071067812 / sigma)); // 1/sqrt(2)
  return 0.5 * (e.y - e.x);
}

// Coverage 0..1 at p (relative to the shadow's centre). The x-blur is exact;
// the y-blur is a 4-sample midpoint integral, restricted to where both the
// Gaussian (±3σ) and the shape (±halfSize.y) are non-zero.
fn roundedBoxShadow(p: vec2f, halfSize: vec2f, r: f32, sigma: f32) -> f32 {
  let low = p.y - halfSize.y;
  let high = p.y + halfSize.y;
  let start = clamp(-3.0 * sigma, low, high);
  let end = clamp(3.0 * sigma, low, high);
  let step = (end - start) / 4.0;
  var y = start + step * 0.5;
  var value = 0.0;
  for (var i = 0; i < 4; i++) {
    value += shadowX(p.x, p.y - y, sigma, r, halfSize) * gaussian(y, sigma) * step;
    y += step;
  }
  return value;
}

// Bounding box (document CSS px) of everything slab s can influence: the
// slab itself, its shadow at every possible height gap (0..z), plus 3σ of
// blur and 1px of anti-aliasing. See influenceBox() in src/tiles.ts.
fn influenceBox(s: Slab) -> vec4f {
  let z = s.params.y;
  let off = u.shadowStep * z;
  let margin = 3.0 * max(z * u.softness, 0.5) + 1.0;
  let c = slabCenter(s);
  let lo = c - s.rect.zw + min(off, vec2f(0.0)) - margin;
  let hi = c + s.rect.zw + max(off, vec2f(0.0)) + margin;
  return vec4f(lo, hi);
}
