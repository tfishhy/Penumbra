// Penumbra shading pass: soft cast shadows from a directional light.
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
// Only slabs in this pixel's tile list are considered (built by bin.wgsl),
// so cost per pixel depends on local density, not on the total slab count.

@group(0) @binding(2) var<storage, read> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read> tileSlabs: array<u32>;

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

// --- Fragment stage --------------------------------------------------------

// Shadow darkness (alpha) seen by a surface at height receiverZ, at point p.
// Every slab higher than the receiver blocks some light. Light that gets past
// one slab can still be blocked by the next, so visibilities multiply.
fn shadowAlpha(p: vec2f, receiverZ: f32, tile: u32) -> f32 {
  var visibility = 1.0;
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let s = slabs[tileSlabs[tile * MAX_PER_TILE + i]];
    let dz = s.params.y - receiverZ;
    if (dz <= 0.0) {
      continue; // level with or below the receiver: can't shadow it
    }
    // Shadow = the slab's own shape, slid away from the light by dz·cot(elev)
    // and blurred by a penumbra that widens linearly with the gap (similar
    // triangles from the light's apparent size). The 0.5px floor keeps a
    // softness-0 shadow anti-aliased instead of a jagged step.
    let center = slabCenter(s) + u.shadowStep * dz;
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
  let tileXY = vec2u(frag.xy) / TILE_SIZE;
  let tile = tileXY.y * u.tilesX + tileXY.x;
  let count = tileCounts[tile];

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
  for (var i = 0u; i < count; i++) {
    let s = slabs[tileSlabs[tile * MAX_PER_TILE + i]];
    let c = clamp(0.5 - sdRoundedBox(p - slabCenter(s), s.rect.zw, s.params.x) * u.pxPerCss, 0.0, 1.0);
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
  var a = shadowAlpha(p, topZ, tile);
  if (cover < 1.0) {
    a = mix(shadowAlpha(p, belowZ, tile), a, cover);
  }

  // 3. Output black at alpha a, premultiplied, so its colour is 0. Composited
  // "over" the page this gives page × (1 − a): a pure multiply, so text and
  // images inside a shadow darken exactly like the background does.
  return vec4f(0.0, 0.0, 0.0, a);
}
