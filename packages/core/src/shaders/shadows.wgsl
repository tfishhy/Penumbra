// Penumbra M1: soft cast shadows from a directional light.
//
// One full-screen pass. For every pixel:
//   1. find which surface we're looking at (the top-most slab here, or the
//      page at height 0): that is the *receiver*. Edge pixels blend two;
//   2. for every slab higher than the receiver, compute how much of the light
//      it blocks at this point (a Gaussian-blurred rounded rectangle, shifted
//      away from the light by its height gap);
//   3. combine those into one visibility value and output a translucent black
//      that darkens the page underneath.
//
// The TypeScript in src/shadow.ts, src/light.ts and src/sdf.ts is the CPU
// reference for this file, with unit tests. Keep them in sync.

struct Uniforms {
  // Document position of the viewport's top-left corner (window.scrollX/Y).
  // Slabs live in document space, so scrolling only changes this.
  scroll: vec2f,
  // Sideways shadow travel per px of height gap: direction × cot(elevation).
  shadowStep: vec2f,
  // Canvas (device) pixels per CSS pixel.
  pxPerCss: f32,
  // Gaussian sigma per px of height gap (the light's apparent size).
  softness: f32,
  // Darkness of a fully shadowed surface (0..1).
  strength: f32,
  slabCount: u32,
}

struct Slab {
  // centre.xy, halfSize.xy in document CSS px.
  rect: vec4f,
  // x = corner radius (pre-clamped on the CPU), y = absolute height z.
  params: vec4f,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> slabs: array<Slab>;

// --- Vertex stage: one triangle that covers the whole screen ---------------
//
// Three vertices at (-1,-1), (3,-1), (-1,3) in clip space make a triangle
// whose inside contains the entire [-1,1]² screen. It's slightly cheaper than
// two triangles (no diagonal seam where pixels get shaded twice) and needs no
// vertex buffer: positions are derived from the vertex index.
@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); // (0,0), (2,0), (0,2)
  return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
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

// --- Fragment stage --------------------------------------------------------

// Shadow darkness (alpha) seen by a surface at height receiverZ, at point p.
// Every slab higher than the receiver blocks some light. Light that gets past
// one slab can still be blocked by the next, so visibilities multiply.
fn shadowAlpha(p: vec2f, receiverZ: f32) -> f32 {
  var visibility = 1.0;
  for (var i = 0u; i < u.slabCount; i++) {
    let s = slabs[i];
    let dz = s.params.y - receiverZ;
    if (dz <= 0.0) {
      continue; // level with or below the receiver: can't shadow it
    }
    // Shadow = the slab's own shape, slid away from the light by dz·cot(elev)
    // and blurred by a penumbra that widens linearly with the gap (similar
    // triangles from the light's apparent size). The 0.5px floor keeps a
    // softness-0 shadow anti-aliased instead of a jagged step.
    let center = s.rect.xy + u.shadowStep * dz;
    let sigma = max(dz * u.softness, 0.5);
    visibility *= 1.0 - roundedBoxShadow(p - center, s.rect.zw, s.params.x, sigma);
  }
  return u.strength * (1.0 - visibility);
}

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  // frag.xy is this pixel's centre in canvas pixels. Convert to CSS px, then
  // to document space, where the slabs live.
  let p = frag.xy / u.pxPerCss + u.scroll;

  // 1. Which surface is this pixel on? Usually one answer, but a pixel on a
  // slab's outline is partly on the slab and partly on whatever is below,
  // and the browser anti-aliases the real HTML edge there. A hard yes/no
  // would leave jagged steps along rounded corners, so track:
  //   topZ     the highest slab touching this pixel,
  //   cover    how much of the pixel it covers (0..1),
  //   belowZ   the highest *other* surface fully under the pixel (page = 0).
  // Pixel coverage from an SDF: the edge crosses the pixel when |sd| is under
  // half a pixel, so cover = clamp(0.5 − sd_in_pixels, 0, 1).
  var topZ = 0.0;
  var cover = 0.0;
  var belowZ = 0.0;
  for (var i = 0u; i < u.slabCount; i++) {
    let s = slabs[i];
    let c = clamp(0.5 - sdRoundedBox(p - s.rect.xy, s.rect.zw, s.params.x) * u.pxPerCss, 0.0, 1.0);
    if (c <= 0.0) {
      continue;
    }
    let z = s.params.y;
    if (z > topZ) {
      if (cover >= 1.0) {
        belowZ = topZ; // the previous top fully covers the pixel: it's underneath
      }
      topZ = z;
      cover = c;
    } else if (c >= 1.0) {
      belowZ = max(belowZ, z);
    }
  }

  // 2. Shadow on the top surface; on edge pixels, blend with the shadow on
  // the surface below by coverage. Only edge pixels pay for the second pass.
  var a = shadowAlpha(p, topZ);
  if (cover < 1.0) {
    a = mix(shadowAlpha(p, belowZ), a, cover);
  }

  // 3. Output black at alpha a, premultiplied, so its colour is 0. Composited
  // "over" the page this gives page × (1 − a): a pure multiply, so text and
  // images inside a shadow darken exactly like the background does.
  return vec4f(0.0, 0.0, 0.0, a);
}
