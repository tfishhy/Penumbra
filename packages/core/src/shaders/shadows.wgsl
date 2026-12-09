// Penumbra shading: soft cast shadows from directional, point and cursor
// lights.
//
// For every pixel:
//   1. find which surface we're looking at (the top-most slab here, or the
//      page at height 0): that is the *receiver*. Edge pixels blend two;
//   2. for every light, and every slab higher than the receiver, compute how
//      much of that light the slab blocks at this point (a Gaussian-blurred
//      rounded rectangle: shifted away from a sun, or scaled away from a
//      lamp, by the height gap);
//   3. combine those into one darkness value and output a translucent black
//      that darkens the page underneath.
//
// Only slabs in this pixel's tile list are considered (built by bin.wgsl),
// so cost per pixel depends on local density, not on the total slab count.
//
// Three fragment entry points share that code (see shadow-pass.ts):
//   fs_main       quality "high": shade every canvas pixel directly.
//   fs_lowres     quality "medium"/"low": shade a ½- or ¼-resolution
//                 *lighting texture*, recording per texel which surface
//                 (height) it was lit for.
//   fs_composite  upsample that texture to the canvas, edge-aware: blend
//                 neighbouring texels only when they lit the same surface as
//                 this pixel; otherwise (next to an edge) shade exactly.

@group(0) @binding(2) var<storage, read> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read> tileSlabs: array<u32>;
// Only fs_composite reads these; "auto" pipeline layouts include a binding
// only for the pipelines whose shaders actually use it.
@group(0) @binding(4) var lighting: texture_2d<f32>;
@group(0) @binding(5) var lightingSampler: sampler; // bilinear, clamp to edge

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

// --- Shared fragment code --------------------------------------------------

// Index of the tile containing a point given in lighting-buffer pixels.
fn tileAt(lightingPx: vec2f) -> u32 {
  let t = min(vec2u(lightingPx) / TILE_SIZE, vec2u(u.tilesX - 1u, u.tilesY - 1u));
  return t.y * u.tilesX + t.x;
}

struct Receiver {
  topZ: f32,     // the highest slab touching this pixel (0 = the page)
  cover: f32,    // how much of the pixel it covers (0..1)
  belowZ: f32,   // the highest *other* surface fully under the pixel
  edgeDist: f32, // distance to the nearest slab edge, in the caller's pixels
}

// Which surface is the pixel at p on? Usually one answer, but a pixel on a
// slab's outline is partly on the slab and partly on whatever is below, and
// the browser anti-aliases the real HTML edge there. A hard yes/no would leave
// jagged steps along rounded corners, so coverage is tracked too.
// Pixel coverage from an SDF: the edge crosses the pixel when |sd| is under
// half a pixel, so cover = clamp(0.5 − sd_in_pixels, 0, 1). `pxPerCss` is the
// size of "a pixel" for the caller (canvas or lighting-buffer pixels).
fn receiverAt(p: vec2f, tile: u32, pxPerCss: f32) -> Receiver {
  var r = Receiver(0.0, 0.0, 0.0, 1e9);
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let s = slabs[tileSlabs[tile * MAX_PER_TILE + i]];
    let sd = sdRoundedBox(p - slabCenter(s), s.rect.zw, s.params.x) * pxPerCss;
    r.edgeDist = min(r.edgeDist, abs(sd));
    let c = clamp(0.5 - sd, 0.0, 1.0);
    if (c <= 0.0) {
      continue;
    }
    let z = s.params.y;
    if (z > r.topZ) {
      if (r.cover >= 1.0) {
        r.belowZ = r.topZ; // the previous top fully covers the pixel: it's underneath
      }
      r.topZ = z;
      r.cover = c;
    } else if (c >= 1.0) {
      r.belowZ = max(r.belowZ, z);
    }
  }
  return r;
}

// Shadow darkness (alpha) seen by a surface at height receiverZ, at point p.
//
// Per light: every slab higher than the receiver blocks some of it. Light
// that gets past one slab can still be blocked by the next, so visibilities
// multiply. The light's share of the darkness is then strength × falloff ×
// (1 − visibility).
//
// Across lights: each one darkens what the others left, so the lit fractions
// multiply too: lit = Π (1 − darknessᵢ). That keeps every light's knob
// independent and the result in 0..1 however many lights overlap.
fn shadowAlpha(p: vec2f, receiverZ: f32, tile: u32) -> f32 {
  var lit = 1.0;
  let count = tileCounts[tile];
  for (var li = 0u; li < u.lightCount; li++) {
    let l = lights[li];
    let reach = l.params.y * lightFalloff(l, p);
    if (reach <= 0.0) {
      continue; // out of this light's range: it can't be blocked either
    }
    var visibility = 1.0;
    for (var i = 0u; i < count; i++) {
      let s = slabs[tileSlabs[tile * MAX_PER_TILE + i]];
      if (s.params.y <= receiverZ) {
        continue; // level with or below the receiver: can't shadow it
      }
      let sh = castShadow(s, l, receiverZ);
      if (sh.sigma > 0.0) {
        visibility *= 1.0 - roundedBoxShadow(p - sh.center, sh.halfSize, sh.radius, sh.sigma);
      }
    }
    lit *= 1.0 - reach * (1.0 - visibility);
  }
  return 1.0 - lit;
}

// Exact shadow at p: on the top surface, and on edge pixels blended with the
// shadow on the surface below by coverage (only edge pixels pay twice).
fn shadeExact(p: vec2f, tile: u32, r: Receiver) -> f32 {
  var a = shadowAlpha(p, r.topZ, tile);
  if (r.cover < 1.0) {
    a = mix(shadowAlpha(p, r.belowZ, tile), a, r.cover);
  }
  return a;
}

// Black at alpha a, premultiplied, so its colour is 0. Composited "over" the
// page this gives page × (1 − a): a pure multiply, so text and images inside
// a shadow darken exactly like the background does.
fn darken(a: f32) -> vec4f {
  return vec4f(0.0, 0.0, 0.0, a);
}

// --- Entry point 1: direct, full resolution ("high") -----------------------

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  // frag.xy is this pixel's centre in canvas pixels (= lighting pixels here).
  // Convert to CSS px, then to document space, where the slabs live.
  let p = frag.xy / u.pxPerCss + u.scroll;
  let tile = tileAt(frag.xy);
  return darken(shadeExact(p, tile, receiverAt(p, tile, u.pxPerCss)));
}

// --- Entry point 2: low-resolution lighting texture ------------------------

// Marks a texel near a slab edge: interpolating it onto neighbouring pixels
// could put one surface's shadow on another surface (see fs_composite).
const MIXED = -1.0;

// Output (rg16float): r = shadow alpha, g = height of the surface it was
// computed for, or MIXED if any slab edge passes within 1 lighting pixel of
// the texel centre. Half floats store any height a UI uses (integers up to
// 2048 exactly) far more precisely than the 0.25 match tolerance below.
@fragment
fn fs_lowres(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = frag.xy / u.pxPerCss + u.scroll; // u.pxPerCss = lighting px per CSS px
  let tile = tileAt(frag.xy);
  let r = receiverAt(p, tile, u.pxPerCss);
  return vec4f(shadeExact(p, tile, r), select(r.topZ, MIXED, r.edgeDist < 1.0), 0.0, 1.0);
}

// --- Entry point 3: edge-aware upsample to the canvas ----------------------
//
// Shadows are smooth *within* one surface but jump at surface edges (the
// card's own shadow ends exactly at the card). Plain bilinear upsampling
// would smear that jump across a lighting texel, i.e. 2–4 canvas pixels of
// halo. So a pixel may only interpolate texels that lit *its* surface.
//
// The trick that makes this cheap: the pixel doesn't need to work out its
// own surface. Claim: if the 4 texels around it all lit the same surface and
// none is MIXED, the pixel is on that surface too.
//   Proof: suppose some point q in the cell between the 4 texel centres were
//   on a different surface. Surfaces only change at slab edges, so the
//   segment from q's nearest texel centre c to q crosses an edge. That
//   segment is at most half the cell diagonal long, √2/2 ≈ 0.71 texels, so
//   the edge passes within 0.71 < 1 texel of c, and c would be MIXED.
//
// So: one textureGather reads the 4 heights; if they agree (and none is
// MIXED, −1), one hardware-filtered sample gives the bilinear shadow. Only
// pixels within ~1 texel of an edge (a thin band) fall back to working out
// their surface and shading exactly at full resolution.
@fragment
fn fs_composite(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let lxy = frag.xy * u.scale; // this pixel's position in lighting pixels
  let uv = lxy / vec2f(textureDimensions(lighting));
  // Component 1 (g) of the same 2×2 footprint that bilinear filtering uses.
  let z4 = textureGather(1, lighting, lightingSampler, uv);
  if (z4.x >= 0.0 && all(abs(z4 - z4.x) < vec4f(0.25))) {
    return darken(textureSampleLevel(lighting, lightingSampler, uv, 0.0).r);
  }

  // Near an edge: find this pixel's surface and shade it exactly.
  let canvasPxPerCss = u.pxPerCss / u.scale;
  let p = frag.xy / canvasPxPerCss + u.scroll;
  let tile = tileAt(lxy);
  return darken(shadeExact(p, tile, receiverAt(p, tile, canvasPxPerCss)));
}
