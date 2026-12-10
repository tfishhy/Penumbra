// Penumbra shading: shadows and highlights from directional, point, cursor
// and ambient lights.
//
// For every pixel:
//   1. find which surface we're looking at (the top-most slab here, or the
//      page at height 0): that is the *receiver*. Edge pixels blend two;
//   2. for every light: how much of it reaches the receiver past every
//      higher slab (Gaussian-blurred rounded rectangles: shifted away from a
//      sun, scaled away from a lamp, centred for sky light), and, on a slab,
//      what its material reflects toward the viewer (rim and sheen);
//   3. express the result as one *darken* factor k (shadows, a multiply)
//      and one *lighten* colour L (highlights, a screen), packed into a
//      single premultiplied colour (see `compose`).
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
@group(0) @binding(4) var lighting: texture_2d<f32>; // premultiplied colour
@group(0) @binding(5) var lightingSampler: sampler; // bilinear, clamp to edge
@group(0) @binding(8) var surfaces: texture_2d<f32>; // r = surface height or MIXED
// Bounce light arriving at each point of the viewport (bounce.wgsl), or a
// 1×1 black texture when there is none (then u.bounceGain = 0).
@group(0) @binding(9) var fluence: texture_2d<f32>;
// Haze (light scattered by the air), marched once per HAZE_CELL² CSS px by
// fs_haze: rgb = the air light, a = the height of the surface it was
// marched for. A 1×1 black texture while no light has haze.
@group(0) @binding(10) var hazeLight: texture_2d<f32>;
// fs_haze's raw output, before fs_haze_blur smooths it into hazeLight.
@group(0) @binding(11) var hazeRaw: texture_2d<f32>;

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

// --- Which surface is this pixel on? ---------------------------------------

// Index of the tile containing a point given in lighting-buffer pixels.
fn tileAt(lightingPx: vec2f) -> u32 {
  let t = min(vec2u(lightingPx) / TILE_SIZE, vec2u(u.tilesX - 1u, u.tilesY - 1u));
  return t.y * u.tilesX + t.x;
}

struct Receiver {
  topZ: f32,     // the highest slab touching this pixel (0 = the page)
  top: i32,      // its slab index (-1 = the page)
  topSd: f32,    // signed distance to its outline, CSS px (< 0 inside)
  cover: f32,    // how much of the pixel it covers (0..1)
  belowZ: f32,   // the highest *other* surface fully under the pixel
  below: i32,    // its slab index (-1 = the page)
  belowSd: f32,  // signed distance to its outline, CSS px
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
  var r = Receiver(0.0, -1, 0.0, 0.0, 0.0, -1, 0.0, 1e9);
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    let local = toLocal(s, p - slabCenter(s));
    var sdCss = sdRoundedBox(local, s.rect.zw, cornerRadius(s, local));
    if (FRAME && s.mask >= 0) {
      // An alpha-shaped slab (an icon) is a surface only where its shape
      // is. Sharp mask texels (lod 0) blend over about one texel, so
      // (0.5 − alpha) × width is a signed distance good to a texel: enough
      // for coverage and the edge-aware composite. The width is at least
      // 2 device px so a fully covered texel reads as fully inside
      // (coverage = 0.5 − sd·pxPerCss reaches 1).
      // The mask's edge is softer than the element's own, so the blend band
      // is moved inward (by at most ½ device px, keeping the inside fully
      // covered): the page's shading, often a shadow, then reaches right up
      // to the icon's edge. Outward, the band would show the unshaded page
      // between the icon and its shadow: a light seam.
      let texelCss = 2.0 * max(s.rect.z, s.rect.w) / 128.0;
      let width = max(texelCss, 2.0 / pxPerCss);
      let inward = min(0.35 * texelCss, 0.5 / pxPerCss);
      sdCss = (0.5 - maskCover(s.mask, local, s.rect.zw, 0.0)) * width + inward;
    }
    let sd = sdCss * pxPerCss;
    r.edgeDist = min(r.edgeDist, abs(sd));
    let c = clamp(0.5 - sd, 0.0, 1.0);
    if (c <= 0.0) {
      continue;
    }
    let z = s.params.y;
    if (z > r.topZ) {
      if (r.cover >= 1.0) {
        // The previous top fully covers the pixel: it's underneath.
        r.belowZ = r.topZ;
        r.below = r.top;
        r.belowSd = r.topSd;
      }
      r.topZ = z;
      r.top = i32(index);
      r.topSd = sdCss;
      r.cover = c;
    } else if (c >= 1.0 && z > r.belowZ) {
      r.belowZ = z;
      r.below = i32(index);
      r.belowSd = sdCss;
    }
  }
  return r;
}

// --- Highlights: what a slab's material reflects toward the viewer ---------
//
// The viewer looks straight down at a flat page, so a flat top reflects the
// same everywhere under a sun, and the page's own colours already show it.
// What makes an element *look* raised is its rim: every element gets a thin
// rounded bevel along its outline, and there the surface tilts toward or
// away from each light.
//
// Bevel profile: a quarter circle of radius `bevel`. At distance t inside
// the outline the surface tilts outward by θ with sin θ = 1 − t/bevel
// (vertical at the very edge, flat at t = bevel). With g the outward
// direction (the SDF gradient), the normal is n = (g·sin θ, cos θ).
//
// Per light, with ℓ the unit vector toward it:
//   diffuse  n·ℓ − ℓ.z: the change from the flat top. Positive on rims
//            facing the light (lighten), negative facing away (darken);
//   specular Blinn–Phong (n·h)^shininess, h = normalize(ℓ + view), view =
//            straight up. On a bevel this is a glint along the lit rim;
//            under a lamp it is also a hotspot on the flat top that moves
//            with the lamp (the "sheen" that follows the cursor).
// Plus, light-independent, a Fresnel rim for glass: bright where the bevel
// is steepest (glass reflects its surroundings at grazing angles).
// CPU reference: src/highlight.ts.

// How much of the diffuse change darkens the rim facing away (a softer
// touch than the lighten side reads better on white UI surfaces).
const RIM_SHADE = 0.35;

struct Surface {
  normal: vec3f,
  steepness: f32, // sin θ: 0 on the flat top, 1 at the very edge
}

// `sd` is the signed distance to the slab's outline, already known from
// receiverAt: most pixels are on a flat top, and skip the gradient.
fn surfaceAt(p: vec2f, s: Slab, m: Material, sd: f32) -> Surface {
  let bevel = m.a.y;
  let t = -sd; // inward distance from the outline
  // Alpha-shaped slabs have no rounded-box outline to bevel: flat tops.
  if (bevel <= 0.0 || t >= bevel || (FRAME && s.mask >= 0)) {
    return Surface(vec3f(0.0, 0.0, 1.0), 0.0);
  }
  let local = toLocal(s, p - slabCenter(s));
  let g = toWorld(s, sdgRoundedBox(local, s.rect.zw, cornerRadius(s, local)).yz);
  let sinT = saturate(1.0 - max(t, 0.0) / bevel);
  return Surface(vec3f(g * sinT, sqrt(1.0 - sinT * sinT)), sinT);
}

// Unit vector from a surface point at height z toward light l (a positioned
// light shining from lp).
fn toLight(l: Light, p: vec2f, z: f32, lp: vec2f) -> vec3f {
  if (lightKind(l) == KIND_DIRECTIONAL) {
    // geom.xy = dir·cot(e) points *away* from the sun; × sin(e) gives
    // dir·cos(e), the horizontal part of the vector toward it, negated.
    return vec3f(-l.geom.xy * l.geom.z, l.geom.z);
  }
  return normalize(vec3f(lp - p, l.geom.z - z));
}

// --- Shading -----------------------------------------------------------------

// How much of light l reaches a surface at height z at point p, past every
// higher slab in the tile (1 = fully lit), per colour channel. Light that
// gets past one slab can still be blocked by the next, so visibilities
// multiply.
//
// Glass lets part of the light through, and coloured glass filters what it
// lets through (stained glass): of the light inside the shadow, a share
// `transmission × filter` gets through, per channel (glassFilter: the
// glass's hue). So the slab blocks 1 − transmission × filter; for clear
// glass that is the plain opacity, 1 − transmission. Emitters have
// opacity 0 (slab.ts): they light the place their shadow would fall, so
// they cast none, and must not take the glass path (which would filter
// the light by their colour).
//
// Cost: opaque slabs, the common case, stay on one scalar product; only
// glass pays for the colour load and the per-channel maths. (On a software
// rasteriser, making the whole loop per-channel cost ~35% more shading time.)
// owner: the slab an element light comes from (lightOwner), which doesn't
// shadow its own light; −1 for any other light.
// --- Grounded shadows: elements as solid blocks (roadmap 9.6) ---------------
//
// By default a raised element is a thin plate floating at its height, so its
// shadow is a copy of its shape, slid away from the light and blurred evenly:
// right for cards that hover, but under a low sun those copies come loose
// from their cards and read as flat slabs. With `grounded`, an element is a
// solid block standing on the surface below it: every horizontal layer of
// the block, at gap g ∈ [0, dz] above the receiver, casts the plate shadow
// that a slab at that gap would. The shadow is their union: it starts at the
// block's base (where it is sharp: a layer touching the receiver casts no
// blur) and runs out to the tip, growing softer with distance (the penumbra
// of the layer at gap g is g × the light's spread). That is contact
// hardening, and it's what makes long shadows look real.
//
// The union is found per pixel as the layer whose (unblurred) shape is
// nearest: for a sun every layer is the same rounded box slid along a line,
// and a convex shape's distance along a line is a convex function of the
// position on it, so a golden-section search over g finds the nearest layer
// in GROUNDED_STEPS steps. That layer's blurred shadow is the coverage. For a
// lamp the layers also scale, which keeps the search close to exact.
override GROUNDED: bool = false;
const GROUNDED_STEPS = 7;
const GOLDEN = 0.618034;

// The plate shadow of slab s's layer at gap g above the receiver.
fn layerShadow(s: Slab, l: Light, receiverZ: f32, lp: vec2f, g: f32) -> CastShadow {
  var layer = s;
  layer.params.y = receiverZ + g;
  return castShadow(layer, l, receiverZ, lp);
}

fn layerDistance(s: Slab, sh: CastShadow, p: vec2f) -> f32 {
  let local = toLocal(s, p - sh.center);
  return sdRoundedBox(local, sh.halfSize, cornerRadius(s, local) * sh.scale);
}

// The gap of the layer of slab s whose shadow is nearest p (see above).
fn nearestLayer(s: Slab, l: Light, z: f32, lp: vec2f, p: vec2f) -> f32 {
  var a = 0.0;
  var b = s.params.y - z;
  var c = b - GOLDEN * (b - a);
  var d = a + GOLDEN * (b - a);
  var fc = layerDistance(s, layerShadow(s, l, z, lp, c), p);
  var fd = layerDistance(s, layerShadow(s, l, z, lp, d), p);
  for (var i = 0; i < GROUNDED_STEPS; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - GOLDEN * (b - a);
      fc = layerDistance(s, layerShadow(s, l, z, lp, c), p);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + GOLDEN * (b - a);
      fd = layerDistance(s, layerShadow(s, l, z, lp, d), p);
    }
  }
  return 0.5 * (a + b);
}

fn visibility(p: vec2f, z: f32, tile: u32, l: Light, lp: vec2f, owner: i32) -> vec3f {
  var v = 1.0;               // through opaque slabs
  var filtered = vec3f(1.0); // through glass
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    if (s.params.y <= z || i32(index) == owner) {
      continue; // level with or below the receiver (or the light itself)
    }
    var sh = castShadow(s, l, z, lp);
    if (GROUNDED && sh.sigma > 0.0 && !(FRAME && s.mask >= 0)) {
      sh = layerShadow(s, l, z, lp, nearestLayer(s, l, z, lp, p));
    }
    if (sh.sigma > 0.0) {
      let local = toLocal(s, p - sh.center);
      var cover: f32;
      if (FRAME && s.mask >= 0) {
        cover = maskCover(s.mask, local, sh.halfSize, sh.sigma);
      } else {
        cover = roundedBoxShadow(local, sh.halfSize, cornerRadius(s, local) * sh.scale, sh.sigma);
      }
      let opacity = s.params.w;
      if (TINT && opacity < 1.0 && opacity > 0.0) {
        filtered *= 1.0 - cover * (1.0 - (1.0 - opacity) * glassFilter(index));
      } else {
        v *= 1.0 - opacity * cover;
      }
    }
  }
  return v * filtered;
}

// --- Bloom: bright highlights bleed past their edges ------------------------
//
// A lamp's reflection in chrome or gloss is far brighter than the page
// around it, and a lens (an eye, a camera) scatters a little of any very
// bright point into a halo around it. The halo spills past the element's
// edge onto whatever is beside it, which is what makes a highlight read as
// blinding rather than merely white.
//
// For a point lamp seen from straight above, the brightest highlight on a
// flat top is right under the lamp (there the half-vector is the normal).
// So: find the surface under the lamp (receiverAt at the lamp's footprint),
// take how much of a peak its material makes (bloomOf), and add a Gaussian
// halo of BLOOM_RADIUS around that point, to every pixel near it. Only
// pages with a material sharp enough to bloom compile this (BLOOM), and
// only pixels within 3 radii of a lamp pay for the lookup.
override BLOOM: bool = false;

// --- Glare: the light itself glows (roadmap 9.3) ----------------------------
//
// A lamp in a photo (or to the eye) isn't a point: light scattered in the
// lens and the eye spreads it into a halo, which is most of what says "a
// light is on here". The spread is the eye's or lens's point-spread
// function, which has two parts:
//  - a bright core about the size of the source: a Gaussian of radius c
//    (half the lamp's size, at least GLARE_CORE px);
//  - a long, faint skirt from scattering, falling off with distance as an
//    inverse power: GLARE_SKIRT / (1 + (r / (GLARE_REACH·c))²)^{3/2}.
// It's drawn where the light hangs (its footprint; along a tube or panel,
// its nearest point, so a tube glows along its length), in its colour and
// intensity, × the light's glare. Only pages with a glaring light compile
// this (GLARE).
override GLARE: bool = false;
const GLARE_CORE = 6.0;
const GLARE_SKIRT = 0.35;
const GLARE_REACH = 4.0;

fn glareAt(l: Light, p: vec2f, lp: vec2f) -> f32 {
  let g = lightGlare(l);
  if (g <= 0.0) {
    return 0.0;
  }
  let c = max(l.params.z * 0.5, GLARE_CORE);
  let r2 = dot(p - lp, p - lp) / (c * c);
  let s = 1.0 + r2 / (GLARE_REACH * GLARE_REACH);
  return g * (exp(-r2) + GLARE_SKIRT / (s * sqrt(s)));
}
const BLOOM_RADIUS = 22.0;
const BLOOM_GAIN = 0.5;

// How strongly a material's highlight blooms: its sheen × how concentrated
// the highlight is (log2 of the exponent over 16, in six octaves: gloss
// 0.26, chrome 1). Mirrors bloomOf() in src/material.ts.
fn bloomOf(m: Material) -> f32 {
  return m.a.z * clamp(log2(max(m.a.w, 1.0) / 16.0) / 6.0, 0.0, 1.0);
}

fn bloomAt(p: vec2f, l: Light, li: u32, lp: vec2f) -> f32 {
  let d = distance(p, lp);
  if (d > 3.0 * BLOOM_RADIUS || any(lightShapes[li].bar.xyz != vec3f(0.0))) {
    return 0.0; // far from the lamp, or a light with extent (no single point)
  }
  let px = (lp - u.scroll) * u.pxPerCss;
  if (any(px < vec2f(0.0))) {
    return 0.0; // the lamp's footprint is off screen
  }
  let r = receiverAt(lp, tileAt(px), u.pxPerCss);
  if (r.top < 0 || r.cover < 0.5 || l.geom.z <= r.topZ) {
    return 0.0; // over the page itself, or the lamp is below that top
  }
  let look = lookOf(u32(r.top));
  var m = materialOf(look);
  if (KNOBS && look.w >= 16.0) {
    m = withKnobs(m, u32(look.w) / 16u);
  }
  return bloomOf(m) * BLOOM_GAIN * exp(-d * d / (2.0 * BLOOM_RADIUS * BLOOM_RADIUS));
}

// --- Caustics: light focused by glass edges --------------------------------
//
// A glass slab's rounded edge is a lens: light that crosses it is bent
// inward and focused into a bright band just inside the slab's shadow, as
// under a glass of water. Model the band as the difference of two tight
// covers of the same cast shadow, shrunk by CAUSTIC_INSET and CAUSTIC_INSET
// + CAUSTIC_WIDTH: a ring CAUSTIC_WIDTH px wide just inside the shadow's
// edge. It is sharper than the penumbra (σ × CAUSTIC_SHARP), since a lens
// focuses, and it carries the glass's transmission and colour. The returned
// light is added to the receiver like a highlight. Only glass pages run it
// (GLASS), and only glass slabs above the receiver pay for the two covers.
const CAUSTIC_INSET = 1.5;
const CAUSTIC_WIDTH = 3.0;
const CAUSTIC_SHARP = 0.35;
const CAUSTIC_GAIN = 0.5; // 0.7 at 4.1; several lights drew outline-like rings

fn causticAt(p: vec2f, z: f32, tile: u32, l: Light, lp: vec2f) -> vec3f {
  var sum = vec3f(0.0);
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    let opacity = s.params.w;
    if (s.params.y <= z || opacity >= 1.0 || opacity <= 0.0 || (FRAME && s.mask >= 0)) {
      continue; // only glass above this point focuses light onto it
    }
    let sh = castShadow(s, l, z, lp);
    if (sh.sigma <= 0.0) {
      continue;
    }
    let local = toLocal(s, p - sh.center);
    let sigma = max(sh.sigma * CAUSTIC_SHARP, 0.5);
    let r = cornerRadius(s, local) * sh.scale;
    let outer = sh.halfSize - vec2f(CAUSTIC_INSET);
    let inner = outer - vec2f(CAUSTIC_WIDTH);
    if (min(inner.x, inner.y) <= 0.0) {
      continue; // too small to focus a ring
    }
    let ring = roundedBoxShadow(local, outer, max(r - CAUSTIC_INSET, 0.0), sigma) -
      roundedBoxShadow(local, inner, max(r - CAUSTIC_INSET - CAUSTIC_WIDTH, 0.0), sigma);
    if (ring > 0.0) {
      sum += glassFilter(index) * (ring * (1.0 - opacity) * CAUSTIC_GAIN);
    }
  }
  return sum;
}

// --- Haze: light made visible by the air ------------------------------------
//
// In clear air a light is invisible until it hits something. In hazy air,
// every bit of air the light reaches scatters some of it toward the viewer,
// so the light's whole volume glows, and anything in the way leaves a dark
// shaft in that glow: sunbeams through a window, "god rays".
//
// Technique: screen-space light scattering (Mitchell, GPU Gems 3, ch. 13),
// adapted to a page of slabs. For each pixel, march toward the light and
// ask at each sample "is there an element here, higher than this pixel's
// surface?". The glow at the pixel is the light's brightness times the
// share of samples that are clear. A pixel behind an element (seen from the
// light) has blocked samples, so it gets less glow: a shaft that streams
// away from the light behind every element.
//
// Three changes from the classic version, which marches over a rendered
// occluder image:
//  - the occluders are the slabs themselves, found through the tile lists
//    (a slab is in every tile its outline touches);
//  - height: a slab blocks in proportion to how far it rises above the
//    surface the pixel is on (up to SHAFT_HEIGHT), so tall elements cut
//    dark shafts and low ones faint ones, and nothing blocks the glow on
//    a surface from below;
//  - colour: glass lets through `transmission × colour`, per channel, as
//    for its shadow, so stained glass throws coloured rays.
// Samples nearer the pixel weigh more (weights fall off along the march),
// so shafts fade with distance from the element that casts them.
//
// Brightness: haze × colour × how much light reaches that air. For a lamp,
// that falls off with distance like the light on a surface below it,
// h² / (h² + d²) (h the lamp's height, d the horizontal distance), times
// the lamp's reach window. A sun lights all the air evenly, so its haze is
// one even veil; SUN_HAZE scales it down so the same setting reads alike.
// --- Glass: what a thick, clear slab does to light ---------------------------
//
// Two effects inside the outline of a transmissive slab, both within
// GLASS_EDGE CSS px of it (t = inward distance, g = the outline's outward
// direction):
//   - a refraction hint: light entering the lit side bends through the slab
//     and exits at the opposite inner edge, so the edge turned *away* from a
//     light glows softly: REFRACT · transmission · light · max(−g·ℓ, 0) ·
//     (1 − t/GLASS_EDGE)², ℓ the light's horizontal direction;
//   - a soft inner shadow: the slab's sides are thicker glass seen at a
//     slant, so less light comes through near the outline:
//     k × (1 − INNER_SHADE · transmission · (1 − t/GLASS_EDGE)²).
// Only glass pixels near an edge pay for the outline's gradient.
const GLASS_EDGE = 8.0;
const REFRACT = 0.35;
const INNER_SHADE = 0.14;

struct GlassEdge {
  dir: vec2f,   // the outline's outward direction (world space)
  falloff: f32, // (1 − t/GLASS_EDGE)², 0 beyond GLASS_EDGE
}

fn glassEdgeAt(p: vec2f, s: Slab, sd: f32) -> GlassEdge {
  let t = -sd;
  if (t >= GLASS_EDGE || t < 0.0) {
    return GlassEdge(vec2f(0.0), 0.0);
  }
  let local = toLocal(s, p - slabCenter(s));
  let g = toWorld(s, sdgRoundedBox(local, s.rect.zw, cornerRadius(s, local)).yz);
  let f = 1.0 - t / GLASS_EDGE;
  return GlassEdge(g, f * f);
}

// Pipelines are compiled with HAZE = false unless a light uses haze (see
// shadow-pass.ts). The constant is fixed at pipeline creation, so the
// compiler drops the haze code entirely when it is off: just having it in
// the shader, never run, made shading ~25% slower on a software rasteriser.
override HAZE: bool = false;
// Likewise TINT: true only while some glass on the page has a colour (see
// visibility()); without it every glass shadow is grey and the loop stays
// scalar.
override TINT: bool = false;
// True when some slab is rotated (a CSS transform) or has uneven corner
// radii: only then do the loops below load each slab's frame (rotation and
// corners). Otherwise slab() returns the plain slab, and toLocal() and
// cornerRadius() fold away.
override FRAME: bool = false;
// True while some light is coloured (see TINT_GAIN): white-lit pages skip
// the coloured-light veil's per-light maths, which cost ~9% of shading on a
// software rasteriser even when its branch was never taken.
override HUE: bool = false;
// True while some light has extent (a bar or a panel, roadmap Phase 2): only
// then do the light loops find each pixel's nearest point of the light
// (lightPoint). Otherwise a positioned light shines from its own position.
// Having lightPoint in the loop, never taken, cost ~5% of a frame on a
// software rasteriser.
override SHAPED: bool = false;
// True while some slab is glass: only then is the glass edge code (refraction
// hint, inner shadow) compiled in. Having it in the light loop, never run,
// cost ~12% of shading on a software rasteriser.
override GLASS: bool = false;
// True while some light is a spotlight: only then is the cone (spotReach)
// evaluated in the light loops.
override SPOT: bool = false;
// True while the sky has a gradient (AmbientLight.gradient): only then are
// bottom bevels shaded by it.
override SKY: bool = false;
// True while some slab uses an extended material (paper, acrylic, velvet,
// iridescent, translucent: Material.c.z and .d): only then are their terms
// compiled in. See src/material.ts.
override MATX: bool = false;
// True while some slab has per-element knobs (data-roughness,
// data-metalness, data-transmission): only then is the material slot decoded
// for them (withKnobs).
override KNOBS: bool = false;

// A material with an element's own knobs applied. `code` is the slot over 16:
// three 6-bit fields (roughness, metalness, transmission), 0 = unset, else
// 1 + value × 62.
fn withKnobs(base: Material, code: u32) -> Material {
  var m = base;
  let rough = code & 63u;
  let metal = (code >> 6u) & 63u;
  let through = (code >> 12u) & 63u;
  if (rough > 0u) {
    // Roughness r → Blinn–Phong exponent by the usual Beckmann match:
    // α = r², n = 2/α² − 2 (r 0.25 → 510, 0.5 → 30, 1 → 1 after the clamp). A
    // rough surface spreads its reflection over more angles, so its peak is
    // lower: the sheen falls from 0.5 to 0.05 as well.
    let r = f32(rough - 1u) / 62.0;
    let a = max(r * r, 0.02);
    m.a.w = clamp(2.0 / (a * a) - 2.0, 1.0, 2000.0);
    m.a.z = mix(0.5, 0.05, r);
  }
  if (metal > 0u) {
    let k = f32(metal - 1u) / 62.0;
    m.b.x = k;                 // highlights in the element's colour
    m.c.y = max(m.c.y, 0.8 * k); // and mirrors nearby glows, as metal does
  }
  if (through > 0u) {
    m.b.y = f32(through - 1u) / 62.0; // transmission: the glass terms
  }
  return m;
}

// Paper's subsurface light: how far in from the outline it fades (1/e),
// CSS px. Light scattered through the sheet's fibres re-emerges near the
// edge it entered by, within a few times the fibres' scattering length.
const SUBSURFACE_PX = 7.0;
// Acrylic's edge glow: how far in from the outline it fades (1/e), CSS px.
// Light that enters a thick sheet is trapped by total internal reflection
// and travels to the cut edges, which glow; seen from above, that is a
// narrow band just inside the outline.
const EDGE_GLOW_PX = 2.5;
// Translucency: how bright a low light's glow through the body is (× the
// material's translucency × sinθ).
const TRANSLUCENT_GLOW = 1.0;
// The most a translucent top's glow may lighten it, all lights together
// (roadmap 7.3). The glow covers the whole top, labels included, and the
// overlay lightens text as much as the surface under it: a low lamp
// brought 7.6:1 body text down to 2.8:1. Screening by L turns ink T and
// surface S into L + T(1 − L) and L + S(1 − L); for text at 7:1 to keep
// WCAG AA's 4.5:1 (dark ink on white, or light ink on a dark top, which
// work out alike), L may be at most ~0.18; 0.15 leaves room for the
// lamp's diffuse light and sheen on the same top. Rims, glints and the sheen
// hotspot are narrow and stay as they were.
const TRANSLUCENT_MAX = 0.15;
// How far inside an outline the per-slab glow cap starts (roadmap 9.1):
// past the bevel and edge glows, where a label's padding begins.
const GLOW_CAP_INSET = 6.0;
// Highlights at least this sharp (shininess: polished metal, chrome, sharp
// knobs) are glints: kept out of the cap, as are bloom, caustics and glare.
const GLINT_SHININESS = 40.0;

// --- Night: a room lit only by its lamps (roadmap 9.2) ----------------------
//
// By day the page is lit and lights only take light away (shadows). At night
// (u.night = 1) the page is dark and lamps *give* light: each point is as
// bright as the light that reaches it, so the page is a few warm pools in a
// near-black room, as in a photo of a lamp-lit room.
//
// How much of a lamp reaches a point on a surface: a small lamp at height h
// above the surface, d px away along it, lights it with irradiance
//   E ∝ cos θ / r² = h / (h² + d²)^{3/2}
// (inverse square, times the cosine of the angle the light arrives at).
// Relative to the spot right under the lamp (d = 0, E ∝ 1/h²) that is
//   E / E₀ = (1 + d²/h²)^{−3/2},
// which is the classic pool of light: flat right under the lamp, half as
// bright at d ≈ 0.77 h, then fading as 1/d³. A low lamp makes a small, bright
// pool; a high one a wide, even one. It is multiplied by the light's reach
// window (falloff to 0 at its radius) so there's no cut-off ring, and by
// the light's visibility, so things cast shadows on the pool.
//
// The room's brightness is then NIGHT_FLOOR (a dark room never quite reaches
// black: some light bounces around it) up to 1 in full lamplight, in the
// lamp's colour. Sky and directional light fill in too (see the light
// loop). Light E maps to brightness 1 − exp(−NIGHT_GAIN·E), the
// way film (or the eye) takes exposure: linear for dim light, rolling off
// softly toward 1 for bright light, so an over-driven lamp's pool has no
// flat-topped disc.
const NIGHT_FLOOR = 0.03;
// A lamp at full strength (E = 1) lights the spot under it to 1 − e^−2 ≈ 86 %.
const NIGHT_GAIN = 2.0;
// A sky (ambient) light of strength s fills a night room with s × NIGHT_SKY:
// strength 0.3 lifts the darkest parts to about half the page's colour,
// enough for muted body text to keep 3:1.
const NIGHT_SKY = 1.2;

// Warm falloff (roadmap 9.5): an incandescent lamp dimmed, or the edge of
// its pool in a photo, is redder than its core: less of the light reaches,
// and what does is seen as deeper amber (a photo's tone curve saturates
// the dim parts; a dimmer filament is cooler and so redder). For a light
// with warmth w, where e (0..1) of its full light arrives, each channel is
// multiplied by WARM_FADE^(w·(1 − e)): unchanged at the core (e = 1), then
// green and above all blue drop away toward the edge, leaving orange, then
// red-brown. Red is never reduced, so the light only warms.
const WARM_FADE = vec3f(1.0, 0.6, 0.25);

fn warmFade(color: vec3f, warmth: f32, e: f32) -> vec3f {
  if (warmth <= 0.0) {
    return color;
  }
  return color * pow(WARM_FADE, vec3f(warmth * (1.0 - saturate(e))));
}

fn nightPool(l: Light, p: vec2f, z: f32, lp: vec2f) -> f32 {
  let h = max(l.geom.z - z, 1.0);
  let d = p - lp;
  let q = 1.0 + dot(d, d) / (h * h);
  return 1.0 / (q * sqrt(q));
}

// The room's brightness at night from the lamplight that reaches a point.
// It multiplies the page's encoded (sRGB) colour directly, which is darker
// than the same share of linear light: deliberately. The exposure curve
// acts as a photograph's tone curve, whose toe crushes the dim parts of a
// lamp-lit room to near-black; converting to linear light (× E^(1/2.2))
// was tried and turned every night scene a flat, foggy grey.
fn nightRoom(lamps: vec3f) -> vec3f {
  let room = NIGHT_FLOOR + (1.0 - NIGHT_FLOOR) * (1.0 - exp(-lamps * NIGHT_GAIN));
  return mix(vec3f(1.0), room, u.night);
}
// Iridescence: colour cycles per unit of sinθ (θ the light's angle from
// straight down). About a third of a cycle 50 px from a lamp 220 px up.
const IRIDESCENT_CYCLES = 1.6;

// How strongly a sky gradient shades a bevel facing straight down the screen
// (× the sky's strength, × gradient). geom.y holds gradient × SKY_SHIFT
// (src/light.ts).
const SKY_UNDERSIDE = 0.6;
const SKY_SHIFT = 0.3;

// How much of spotlight `index` reaches point (p, z): 1 inside its cone, 0
// outside, smoothstep across the cone's feathered edge (between the cosines
// of its outer and inner half-angles). 1 for any other light (spot = 0).
// The direction is from the lamp's own position, not lightPoint's: a spot
// is a point lamp. See spotReach() in src/light.ts.
fn spotReach(l: Light, index: u32, p: vec2f, z: f32) -> f32 {
  let spot = lightShapes[index].spot;
  if (spot.w == 0.0 && spot.z == 0.0) {
    return 1.0; // not a spotlight
  }
  let d = normalize(vec3f(p - lightPos(l), z - l.geom.z));
  return smoothstep(spot.w, lightShapes[index].bar.w, dot(d, spot.xyz));
}

// Where positioned light `index` shines on p from: its nearest point when
// some light has extent (SHAPED), else its own position. Unused for other
// kinds.
// The slab light `index` comes from if it is an element light (data-light:
// a panel, so only with SHAPED), stored as −(slab + 1) in its bar's w; else
// −1. (A spotlight's w is a positive cosine.)
fn lightOwner(index: u32) -> i32 {
  if (SHAPED) {
    let w = lightShapes[index].bar.w;
    if (w < 0.0) {
      return i32(-w + 0.5) - 1;
    }
  }
  return -1;
}

// --- Projected patterns (gobos, roadmap 9.8) ------------------------------
//
// Light through a window, blinds or leaves reaches the page in a pattern:
// the bright panes crossed by the frame's shadow, slats of light, dappled
// spots, the moving net of light off water. A light's pattern is a sheet
// hanging `distance` px above the page between it and the page; the page
// sees it along the ray toward the light:
//   sun:  q = p − step·(D − z)  (step = the shadow's travel per px of height)
//   lamp: q = p + (L − p)·(D − z)/(H − z)  (L at height H; the pattern is
//         magnified, more for a lamp just above it)
// and its edges blur like any shadow's penumbra, by how far the sheet is
// from the surface: the sun's softness × (D − z), or for a lamp of size s
// the similar triangles s·(D − z)/(H − z), measured in the sheet's own px.
// The pattern's transmission (1 = open) scales the light's visibility, so
// its dark parts are this light's shadow (filled by the others, in its
// shadow colour), and at night only its open parts light the room.
// GOBO is an override: pages without patterns skip all of it. The code
// itself (goboAt) is in gobo.wgsl, loaded the first time a page uses a
// pattern; until then gobo-stub.wgsl stands in (see shadow-pass.ts).
override GOBO: bool = false;

fn shinesFrom(l: Light, index: u32, p: vec2f) -> vec2f {
  if (SHAPED) {
    return lightPoint(l, index, p);
  }
  return lightPos(l);
}

fn slab(i: u32) -> Slab {
  if (FRAME) {
    return slabFrameAt(i);
  }
  return slabAt(i);
}
const HAZE_SAMPLES = 16u;
const HAZE_GAIN = 0.6;
const SUN_HAZE = 0.15;
const SHAFT_HEIGHT = 40.0; // CSS px of rise for a slab to block fully
const SHAFT_LENGTH = 700.0; // CSS px: the longest march (and a sun's)
const SHAFT_FADE = 2.0; // weight falls by e^-2 from the pixel to the march's end
const SHAFT_SOFT = 4.0; // CSS px: the narrowest a shaft's edge fades over
const SHAFT_SOFT_MAX = 36.0; // CSS px: most extra softening (tile lists reach this far)

// How much of the haze light the slabs at document point q block, per
// channel, for a surface at height z. `soft` is how wide (CSS px) a slab's
// outline fades: the shaft's penumbra at q.
fn occlusionAt(q: vec2f, z: f32, soft: f32) -> vec3f {
  let tile = tileAt((q - u.scroll) * u.pxPerCss);
  var clear = vec3f(1.0);
  let count = tileCounts[tile];
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    let rise = s.params.y - z;
    if (rise <= 0.0) {
      continue;
    }
    // Soft outline, so shafts have soft edges.
    let local = toLocal(s, q - slabCenter(s));
    var inside = saturate(0.5 - sdRoundedBox(local, s.rect.zw, cornerRadius(s, local)) / soft);
    if (FRAME && s.mask >= 0) {
      inside = maskCover(s.mask, local, s.rect.zw, 0.5 * soft); // the same softness
    }
    if (inside <= 0.0) {
      continue;
    }
    let opacity = s.params.w;
    var block = vec3f(opacity);
    if (TINT && opacity < 1.0 && opacity > 0.0) {
      block = 1.0 - (1.0 - opacity) * glassFilter(index);
    }
    clear *= 1.0 - block * (inside * saturate(rise / SHAFT_HEIGHT));
  }
  return 1.0 - clear;
}

// `noise` (0..1, per pixel) jitters where the samples fall, turning the
// banding of a few samples into fine grain.
//
// Shaft edges: a light of radius `size` at height h seen past an edge at
// distance d spreads that edge over about size × d / h (similar triangles,
// as for a lamp's penumbra). So a sample's occluders fade over
// SHAFT_SOFT + that, capped at SHAFT_SOFT_MAX: shafts from a big light (a
// softbox) blur as they stream away, instead of keeping the hard, straight
// edges of a single ray direction. A sun keeps the fixed SHAFT_SOFT.
fn airLight(p: vec2f, z: f32, l: Light, lp: vec2f, reach: f32, noise: f32) -> vec3f {
  var toward: vec2f;
  var light = reach;
  var spread = 0.0; // extra softness per px marched
  if (lightKind(l) == KIND_POSITIONED) {
    let d = lp - p;
    let h2 = l.geom.z * l.geom.z;
    light *= h2 / (h2 + dot(d, d));
    let len = length(d);
    toward = d * (min(len, SHAFT_LENGTH) / max(len, 1e-3));
    spread = l.params.z / max(l.geom.z, 1.0);
  } else {
    // geom.xy points away from the sun.
    toward = -normalize(l.geom.xy + vec2f(1e-6, 0.0)) * SHAFT_LENGTH;
    light = SUN_HAZE;
  }
  if (light <= 0.001) {
    return vec3f(0.0);
  }
  var clear = vec3f(0.0);
  var total = 0.0;
  let marched = length(toward);
  for (var j = 0u; j < HAZE_SAMPLES; j++) {
    let t = (f32(j) + noise) / f32(HAZE_SAMPLES);
    let w = exp(-SHAFT_FADE * t);
    let soft = SHAFT_SOFT + min(spread * marched * t, SHAFT_SOFT_MAX);
    clear += w * (1.0 - occlusionAt(p + toward * t, z, soft));
    total += w;
  }
  return l.color.rgb * (l.extra.x * HAZE_GAIN * light) * (clear / total);
}

// Light and shade for the surface at height z (slab `index`, or -1 for the
// page) at point p, as a premultiplied colour for the overlay, with the
// bounce light's veil on top.
//
// Darken: each light darkens by strength × falloff × (its blocked share);
// lights darken what the others left, so the lit fractions multiply. That
// keeps each light's knob independent and the result within 0..1.
// `sd` is the signed distance to that slab's outline (from receiverAt).
// Sky lift: how much lighter a surface at height z (CSS px) comes out under
// an ambient light with lift 1. A raised top sees more open sky than the
// page around it, and on dark pages that, not its shadow, is what shows its
// height (a shadow on a near-black page has almost nothing to darken).
// Rises quickly for the first few px and levels off, like the elevation
// overlays of dark UI systems (≈ 5% white at 8 px, 9% at 24, 11% at 48):
//   lift(z) = LIFT_MAX · (1 − exp(−z / LIFT_HEIGHT)).
const LIFT_MAX = 0.12;
const LIFT_HEIGHT = 16.0;
fn liftAt(z: f32) -> f32 {
  return LIFT_MAX * (1.0 - exp(-z / LIFT_HEIGHT));
}

// Coloured light on the page. A warm lamp should warm what it reaches, not
// only tint its highlights. The overlay can't multiply the page by a colour
// that is brighter in one channel than the page itself (and on dark pages a
// multiply shows nothing), so, like bounce light, it is an "over": a veil
// of the light's hue whose opacity is, for one light,
//   β = TINT_GAIN · intensity · reach · visibility · saturation,
// saturation = 1 − min/max of the light's colour. White light (saturation 0)
// adds nothing and skips this; in a shadow the colour goes with the light,
// so lit ground is warm and shadows stay neutral, as outdoors. Several
// coloured lights add (their chromas sum, so red + green + blue tint
// nothing): see the end of shade().
const TINT_GAIN = 0.22;
const TINT_MAX = 0.3; // caps the veil, so text under it keeps its contrast

// --- Energy: how several lights' shadows combine ----------------------------
//
// The page's colour is what it looks like with every light reaching it. Each
// light supplies a share of that light; a shadow removes the share of the
// lights it blocks, and the others still fill it. With weights w (the page's
// own base light = 1), a point that sees fraction v_i of light i keeps
//   k = (1 + Σ w_i·v_i) / (1 + Σ w_i) = 1 − Σ w_i·(1 − v_i) / (1 + Σ w_i).
// A light's `strength` s is how dark *its* full shadow is when it is the only
// light: k = 1 − s, so w = s / (1 − s). One light therefore looks exactly as
// before, and adding lights:
//   - fills each other's shadows (a lamp's shadow under a second lamp is
//     lighter than under that lamp alone, as in a real room);
//   - never reaches black: where every light is blocked, k = 1 / (1 + Σ w).
// The old rule multiplied the lights' k together, so three overlapping
// shadows at strength 0.4 compounded to 0.22, and nothing was ever filled.
// Shadow colour C (see Light.extra) scales each light's loss per channel.
//
// This holds for the *direct* lights (sun, lamps, cursor). Ambient
// occlusion (contact shadows) multiplies on top, as in most real-time
// engines: physically a sun would fill it too, halving every contact shadow
// in the default sun + sky rig and losing the grounding that makes elements
// sit on the page. So one sun plus sky looks exactly as before.
// CPU reference: combineShadows() in src/shadow.ts.
const MAX_STRENGTH = 0.95; // w = 19: keeps the weights finite
fn shadowWeight(strength: f32) -> f32 {
  let s = min(strength, MAX_STRENGTH);
  return s / (1.0 - s);
}

// Highlights from several lights add up; instead of clipping at white (a
// flat, blown-out patch), they roll off: unchanged up to KNEE, then easing
// toward 1 with matching slope.
const KNEE = 0.5;
fn rollOff(g: vec3f) -> vec3f {
  if (max(g.r, max(g.g, g.b)) <= KNEE) {
    return g; // nearly every pixel: no exp()
  }
  let over = max(g - KNEE, vec3f(0.0));
  return min(g, vec3f(KNEE)) + (1.0 - KNEE) * (1.0 - exp(-over / (1.0 - KNEE)));
}

// Brushing lines: the sheen of a brushed surface varies from one fine
// groove to the next. One random level per groove (half a CSS px tall,
// document space so it doesn't crawl while scrolling), smoothed over its
// neighbours along y, ±strength/5 around 1.
fn brushLines(p: vec2f, strength: f32) -> f32 {
  let row = floor(p.y * 2.0);
  let a = fract(sin(row * 12.9898) * 43758.5453);
  let b = fract(sin((row + 1.0) * 12.9898) * 43758.5453);
  let n = mix(a, b, fract(p.y * 2.0)); // 0..1
  return 1.0 + (n - 0.5) * strength * 0.4;
}

fn shade(p: vec2f, tile: u32, z: f32, index: i32, sd: f32) -> vec4f {
  var lost = vec3f(0.0); // Σ w·(1 − v)·(1 − C): direct light blocked, per channel
  var weights = 0.0;     // Σ w: all the direct lights' light
  var occlusion = vec3f(1.0); // ambient occlusion, multiplied on top
  var rimK = vec3f(1.0); // rims turned away from lights (a surface property)
  var glow = vec3f(0.0); // highlight colour added on top
  var lift = 0.0;        // sky lift (white), before this point's shadows
  var direct = vec3f(0.0); // Σ colour × intensity × reach × visibility (MATX)
  var through = vec3f(0.0); // translucent glow, all lights (MATX; capped below)
  var hueSum = vec3f(0.0); // Σ w·chroma over the coloured lights (see below)
  var hueClear = 1.0;      // Π (1 − w): how little of the page they tint
  var lamps = vec3f(0.0);  // night: Σ colour × intensity × pool × visibility
  var glint = vec3f(0.0);  // small, sharp highlights: not held by the text cap
  var look = Look(1.0, 1.0, 1.0, 0.0);
  var m: Material;
  var surf = Surface(vec3f(0.0, 0.0, 1.0), 0.0);
  if (index >= 0) {
    look = lookOf(u32(index));
    m = materialOf(look);
    if (KNOBS && look.w >= 16.0) {
      m = withKnobs(m, u32(look.w) / 16u);
    }
    surf = surfaceAt(p, slab(u32(index)), m, sd);
  }
  // Glass and frosted glass (m.b.y = transmission), not alpha-shaped slabs.
  var glass = GlassEdge(vec2f(0.0), 0.0);
  if (GLASS && index >= 0 && m.b.y > 0.0 && m.b.w <= 0.0) {
    let s = slab(u32(index));
    if (!(FRAME && s.mask >= 0)) {
      glass = glassEdgeAt(p, s, sd);
    }
  }
  // On a flat top n = up, so n·ℓ − ℓ.z = 0: no rim light or shade, and the
  // only highlight left is the sheen. Most pixels of a matte page (all of
  // them but the bevels) therefore skip the highlight maths entirely.
  let highlights = index >= 0 && (surf.steepness > 0.0 || m.a.z > 0.0);
  for (var li = 0u; li < u.lightCount; li++) {
    let l = lights[li];
    let lp = shinesFrom(l, li, p); // where this light shines on p from
    let reach = lightFalloff(l, p, lp);
    if (reach <= 0.0) {
      continue; // out of this light's range: no shadow, no highlight
    }
    if (GLARE && lightKind(l) == KIND_POSITIONED) {
      let g = glareAt(l, p, lp);
      if (g > 0.0) {
        // Its skirt warms too (e: the share of the core's brightness).
        let e = g / max(lightGlare(l) * (1.0 + GLARE_SKIRT), 1e-4);
        // At most the intensity of a full light: a lamp over-driven to widen
        // its pool (intensity > 1) doesn't grow a fog ball.
        glint += warmFade(l.color.rgb, lightWarmth(l), e) * (min(l.color.w, 1.0) * g);
      }
    }
    var vc = visibility(p, z, tile, l, lp, lightOwner(li));
    if (BLOOM && lightKind(l) == KIND_POSITIONED) {
      // Bloom: a halo around a sharp highlight under this lamp.
      glint += l.color.rgb * (l.color.w * reach * bloomAt(p, l, li, lp));
    }
    if (GLASS && lightKind(l) != KIND_AMBIENT) {
      // Caustics: light the glass above focuses here (added, like a glint).
      glint += l.color.rgb * (l.color.w * reach) * causticAt(p, z, tile, l, lp);
    }
    if (SPOT) {
      // Outside a spotlight's cone the page is in its shadow: the pool of
      // light is everything the cone leaves unshadowed.
      vc *= spotReach(l, li, p, z);
    }
    if (GOBO && lightKind(l) != KIND_AMBIENT) {
      vc *= goboAt(l, li, p, z, lp);
    }
    if (u.night > 0.0) {
      if (lightKind(l) == KIND_POSITIONED) {
        let e = reach * nightPool(l, p, z, lp);
        lamps += warmFade(l.color.rgb, lightWarmth(l), e) * (l.color.w * e) * vc;
      } else if (lightKind(l) == KIND_DIRECTIONAL) {
        // Moonlight (or a sun at night's edge): even light from one
        // direction, its colour × intensity, where nothing blocks it.
        lamps += l.color.rgb * l.color.w * vc;
      } else {
        // The sky's fill: light bounced around the room or from the sky,
        // strength × what reaches past the contact shadows (vc). This is the
        // developer's control over how much detail the dark keeps.
        // In its colour: a lamp-lit room's fill is the lamps' own light
        // bounced around, so it's warm.
        lamps += l.color.rgb * (l.params.y * NIGHT_SKY) * vc;
      }
    }
    // This light's share, toward its shadow colour C (alone: k = 1 − s·(1 −
    // v)·(1 − C), a mix from 1 toward C; for black C the plain 1 − s·(1 − v)).
    if (lightKind(l) == KIND_AMBIENT) {
      occlusion *= 1.0 - l.params.y * reach * (1.0 - vc) * (1.0 - l.extra.yzw);
      if (SKY && index >= 0) {
        // A sky brighter above: a bevel facing down the screen (normal.y > 0,
        // CSS y runs down) sees its darker part, and is shaded.
        let under = max(surf.normal.y, 0.0) * l.geom.y / SKY_SHIFT;
        occlusion *= 1.0 - SKY_UNDERSIDE * l.params.y * under;
      }
    } else {
      let w = shadowWeight(l.params.y * reach);
      lost += w * (1.0 - vc) * (1.0 - l.extra.yzw);
      weights += w;
    }
    if (lightKind(l) == KIND_AMBIENT) {
      lift += l.geom.w * reach;
    } else if (HUE) {
      let peak = max(l.color.r, max(l.color.g, l.color.b));
      let saturation = 1.0 - min(l.color.r, min(l.color.g, l.color.b)) / max(peak, 1e-4);
      if (saturation > 0.01) {
        let lit = max(vc.r, max(vc.g, vc.b));
        let w = saturate(TINT_GAIN * l.color.w * reach * lit);
        // Coloured lights add: sum their chromas (colour over its brightest
        // channel), each weighted by how strongly it tints here.
        hueSum += l.color.rgb / peak * w;
        hueClear *= 1.0 - w;
      }
    }
    // Highlights use the brightest channel: a rim lit through red glass is
    // still lit.
    let v = max(vc.r, max(vc.g, vc.b));
    if (MATX && lightKind(l) != KIND_AMBIENT) {
      // The direct light reaching this point, for the extended materials.
      direct += l.color.rgb * (l.color.w * reach * v);
    }

    if (!highlights || lightKind(l) == KIND_AMBIENT || l.color.w <= 0.0) {
      continue; // highlights: only on slabs, only from lights with a direction
    }
    if (lightKind(l) == KIND_POSITIONED && l.geom.z <= z) {
      continue; // a lamp below this surface can't light its top
    }
    let ldir = toLight(l, p, z, lp);
    if (GLASS && glass.falloff > 0.0) {
      // Refraction hint: the edge facing away from the light glows.
      let away = max(-dot(glass.dir, normalize(ldir.xy + vec2f(1e-5, 0.0))), 0.0);
      glow += l.color.rgb * (l.color.w * reach * v * REFRACT * m.b.y * away * glass.falloff);
    }
    // Highlights fade with the light's reach and vanish in its shadow.
    let c = l.color.rgb * (l.color.w * reach * v);
    let tint = mix(vec3f(1.0), look.rgb, m.b.x); // metal reflects in its colour
    if (MATX && m.c.z > 0.0) {
      // Translucent: light entering the body scatters through it and comes
      // out of the top in the body's colour. Straight from above, the top's
      // own diffuse light swamps it; the lower the light (the more it comes
      // from behind, through the body), the more it shows: × sinθ (|ℓ.xy|,
      // θ from straight down).
      let dye = look.rgb / max(max(look.r, max(look.g, look.b)), 1e-3);
      through += c * dye * (m.c.z * TRANSLUCENT_GLOW * length(ldir.xy));
    }
    let diffuse = dot(surf.normal, ldir) - ldir.z;
    glow += c * tint * (m.a.x * max(diffuse, 0.0));
    rimK *= 1.0 - RIM_SHADE * m.a.x * reach * v * max(-diffuse, 0.0);
    var h = normalize(ldir + vec3f(0.0, 0.0, 1.0));
    if (m.c.x > 0.0) {
      // Brushed (anisotropic): the surface's micro-grooves run along x, so
      // it reflects over a wide range of angles across them and a narrow
      // one along them. Shrinking h's x before the Blinn–Phong lobe makes
      // the lobe that much wider in x: a glint becomes a horizontal streak.
      h = normalize(vec3f(h.x * (1.0 - m.c.x), h.y, h.z));
    }
    var spec = pow(max(dot(surf.normal, h), 0.0), m.a.w);
    if (lightKind(l) == KIND_DIRECTIONAL) {
      // A sun reflects evenly off a whole flat top (h is the same
      // everywhere), which would only shift the element's own colour. Keep
      // just the change from the flat top, as for diffuse: a glint on the rim.
      spec = max(spec - pow(h.z, m.a.w), 0.0);
    }
    var sheen = m.a.z;
    if (m.c.x > 0.0) {
      sheen *= brushLines(p, m.c.x);
    }
    var specTint = tint;
    if (MATX && m.d.w > 0.0) {
      // Iridescent (a thin film, as on a soap bubble or holographic foil):
      // light reflected off the film's top and bottom interferes, and which
      // wavelengths add up depends on the path difference, which changes
      // with the angle of incidence. So the highlight's hue cycles with the
      // light's angle: rings of colour around a lamp, a rainbow along a rim.
      // sinθ (|ℓ.xy|) is cheap and monotonic; IRIDESCENT_CYCLES colour cycles
      // per unit of it, and the three channels peak a third of a cycle apart.
      let phase = IRIDESCENT_CYCLES * length(ldir.xy) + 0.15;
      let film = 0.5 + 0.5 * cos(6.2831853 * (phase + vec3f(0.0, 0.333, 0.667)));
      // Half-saturated: a real film also reflects some white off its top.
      specTint = mix(tint, mix(vec3f(1.0), film, 0.55), m.d.w);
    }
    // A sharp reflection is a small spot that leaves the label around it
    // readable, so it isn't held by the text cap; a broad sheen is.
    if (m.a.w >= GLINT_SHININESS) {
      glint += c * specTint * (sheen * spec);
    } else {
      glow += c * specTint * (sheen * spec);
    }
  }
  if (MATX) {
    // Capped as a whole (TRANSLUCENT_MAX), keeping its hue.
    let peak = max(through.r, max(through.g, through.b));
    glow += through * min(1.0, TRANSLUCENT_MAX / max(peak, 1e-6));
  }
  if (highlights) {
    glow += vec3f(m.b.z * surf.steepness * surf.steepness); // Fresnel rim
  }
  // Edges facing a glowing element catch its light (emitters don't; an
  // alpha shape has no outline to light).
  if (u.bounceGain > 0.0 && index >= 0 && m.b.w <= 0.0 && sd > -GLOW_RIM_BAND) {
    let s = slab(u32(index));
    if (!(FRAME && s.mask >= 0)) {
      glow += glowRim(p, s, sd);
    }
  }
  if (MATX && index >= 0) {
    let inward = max(-sd, 0.0); // px inside the outline
    let albedo = look.rgb;
    if (m.d.x > 0.0) {
      // Paper: light that entered the sheet scatters and comes back out
      // near the edge, in the paper's colour, fading inward.
      glow += direct * albedo * (m.d.x * exp(-inward / SUBSURFACE_PX));
    }
    if (m.d.y > 0.0) {
      // Acrylic: the light trapped in the sheet leaves through its edges,
      // all around (not only the lit side), coloured by the dye it crossed:
      // the element's hue at full strength (albedo / its largest channel),
      // since the path inside the sheet is long.
      let dye = albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 1e-3);
      glow += direct * dye * (m.d.y * exp(-inward / EDGE_GLOW_PX));
    }
    if (m.d.z > 0.0) {
      // Velvet: the pile's fibres stand up from the cloth, so where the
      // surface turns away from the viewer (the bevel, toward the
      // silhouette) we look along them and see their lit sides: a sheen
      // that grows with steepness² whichever side the light is on (fibres
      // scatter forward as well as back). Its colour is the cloth's, paled
      // by the fibres' own sheen.
      let fuzz = mix(albedo, vec3f(1.0), 0.35);
      glow += direct * fuzz * (m.d.z * surf.steepness * surf.steepness);
    }
  }
  // The veil's colour is the lights' summed chroma, and its opacity their
  // combined weight × that sum's saturation. One light gives β = w ×
  // saturation in its own colour; red, green and blue together sum to white
  // and tint nothing, as white light wouldn't, while where one of them is
  // blocked the other two tint the ground their mix (cyan, say).
  var hue = vec3f(0.0);  // coloured-light veil, premultiplied
  var hueAlpha = 0.0;    //   and its opacity
  if (HUE) {
    let top = max(hueSum.r, max(hueSum.g, hueSum.b));
    if (top > 0.0) {
      let mixed = hueSum / top;
      // At night the lamps' pools carry their colour already (nightRoom):
      // the tint fades out, or it would light the dark room evenly.
      hueAlpha = (1.0 - hueClear) * (1.0 - min(mixed.r, min(mixed.g, mixed.b))) * (1.0 - u.night);
      hue = mixed * hueAlpha;
    }
  }
  // On dark pages a shadow has almost nothing to darken (the page is L* ~5),
  // but light text in it loses most of its contrast. So there shadows keep
  // at least u.shadowFloor of the colour beneath: depth on dark pages comes
  // from the sky lift instead (liftAt).
  var inner = 1.0; // glass's soft inner shadow
  if (GLASS) {
    inner -= INNER_SHADE * m.b.y * glass.falloff;
  }
  if (HAZE) {
    glow += hazeAt(p, z); // every hazy light's air light, from fs_haze
  }
  var k = max((1.0 - lost / (1.0 + weights)) * occlusion * rimK * inner, vec3f(u.shadowFloor));
  // Emitters are light sources: the dark room doesn't dim them.
  if (u.night > 0.0 && !(index >= 0 && m.b.w > 0.0)) {
    k *= nightRoom(lamps);
  }
  // Raised tops only (the page is the reference), not emitters (they are
  // their own light; their opacity is 0 anyway). Shadows on the top take its
  // lift away with them: a card in a taller card's shadow is darker *and*
  // unlifted, so the shadow stays visible where the page's colour alone
  // would hide it. Glass reflects only its opaque share (its colour comes
  // from what's behind it, and a white lift would wash it out).
  if (lift > 0.0 && index >= 0 && z > 0.0 && m.b.w <= 0.0) {
    let opacity = slab(u32(index)).params.w;
    glow += vec3f(min(lift, 1.0) * liftAt(z) * opacity * max(k.r, max(k.g, k.b)));
  }
  // Text on this top keeps its contrast (roadmap 9.1): away from the rim
  // (where labels sit; rims, glints and edge glows stay as they are), the
  // lightening is held to the slab's glow cap, keeping its hue.
  // The veil (below) screens more light on top, so it shares the same cap:
  // light L then veil β lighten by 1 − (1 − L)(1 − β), which stays ≤ cap
  // while β ≤ (cap − L) / (1 − L).
  // Glints are added on top: the cap takes away only the broad glow's excess
  // (rollOff is increasing, so rollOff(glow + glint) ≥ rollOff(glow) and the
  // result stays ≥ 0).
  var light = rollOff(glow + glint);
  var veilCap = 1.0;
  if (index >= 0 && sd < -GLOW_CAP_INSET) {
    let cap = slabGlowCap(slab(u32(index)));
    let broad = rollOff(glow);
    var peak = max(broad.r, max(broad.g, broad.b));
    if (peak > cap) {
      light -= broad * (1.0 - cap / peak);
      peak = cap;
    }
    veilCap = max(cap - peak, 0.0) / max(1.0 - peak, 1e-3);
  }
  var c = tinted(saturate(k), light);
  if (HUE && hueAlpha > 0.0 && !(index >= 0 && m.b.w > 0.0)) {
    // Emitters keep their own colour; elsewhere the veil goes over the rest.
    let a = min(hueAlpha, TINT_MAX);
    c = vec4f(hue * (a / hueAlpha), a) + c * (1.0 - a);
  }
  // Emitters are the source of the glow: they aren't veiled by it.
  if (u.bounceGain <= 0.0 || (index >= 0 && m.b.w > 0.0)) {
    return c;
  }
  // Metals mirror nearby glowing elements: more of their light, in the
  // glow's own hue (m.c.y = reflect).
  return veil(c, p, 1.0 + m.c.y, veilCap);
}

// --- Rims lit by glowing elements (roadmap 8.1) ---------------------------
//
// The veil tints everything near a glowing element evenly, but a real light
// also lights the faces turned toward it more than the rest: a card's edge
// facing a glowing button catches its colour. The direction the glow comes
// from is the direction the fluence grows fastest, its gradient, taken by
// central differences GLOW_RIM_STEP px apart (4 more samples, only within
// GLOW_RIM_BAND px of an outline, where the fluence is non-zero).
//
// Which way the edge faces is the outline's outward normal (the gradient of
// the slab's signed distance, as for bevels). A glow sits on the page, so
// its light grazes the top and its rounded edge: the edge catches it as
// much as it faces it (n̂·ℓ̂ in 2D), fading inward over GLOW_RIM_PX, which
// stands in for the edge's rounding whatever the material's own bevel. It
// is as bright as the veil there (β) and in the glow's hue.
const GLOW_RIM = 1.4;
const GLOW_RIM_PX = 3.0;
const GLOW_RIM_BAND = 10.5; // 3.5 × GLOW_RIM_PX: past it the band is < 3 %
const GLOW_RIM_STEP = 6.0;
fn glowRim(p: vec2f, s: Slab, sd: f32) -> vec3f {
  let uv = (p - u.scroll) * u.bounceScale;
  let luma = vec3f(0.2126, 0.7152, 0.0722);
  let at = textureSampleLevel(fluence, lightingSampler, uv, 0.0).rgb;
  let peak = max(at.r, max(at.g, at.b));
  if (peak <= 0.0) {
    return vec3f(0.0);
  }
  let dx = vec2f(GLOW_RIM_STEP * u.bounceScale.x, 0.0);
  let dy = vec2f(0.0, GLOW_RIM_STEP * u.bounceScale.y);
  let g = vec2f(
    dot(textureSampleLevel(fluence, lightingSampler, uv + dx, 0.0).rgb, luma) -
      dot(textureSampleLevel(fluence, lightingSampler, uv - dx, 0.0).rgb, luma),
    dot(textureSampleLevel(fluence, lightingSampler, uv + dy, 0.0).rgb, luma) -
      dot(textureSampleLevel(fluence, lightingSampler, uv - dy, 0.0).rgb, luma),
  );
  let len = length(g);
  if (len <= 1e-6) {
    return vec3f(0.0);
  }
  let local = toLocal(s, p - slabCenter(s));
  let outward = toWorld(s, sdgRoundedBox(local, s.rect.zw, cornerRadius(s, local)).yz);
  let facing = max(dot(outward, g / len), 0.0);
  let band = exp(-max(-sd, 0.0) / GLOW_RIM_PX);
  let beta = 1.0 - exp(-u.bounceGain * dot(at, luma));
  return at / peak * (beta * facing * band * GLOW_RIM);
}

// --- Bounce light: a coloured veil ----------------------------------------
//
// Coloured light on a white card looks tinted because the card's other
// channels are relatively darker. The overlay can only blend over the page,
// and a lighten (screen) can't tint white, but an "over" can: out =
// page·(1 − β) + colour·β. The colour is the light's own hue (fluence
// normalised to its brightest channel); its opacity grows with the
// light's brightness, β = 1 − exp(−gain·luminance): linear for faint glow,
// saturating smoothly next to the emitter.
// The veil goes over the shadow/highlight colour c, and two "over"s
// combine into one premultiplied colour: veil + c·(1 − β).
fn veil(c: vec4f, p: vec2f, boost: f32, cap: f32) -> vec4f {
  let f = textureSampleLevel(fluence, lightingSampler, (p - u.scroll) * u.bounceScale, 0.0).rgb;
  let peak = max(f.r, max(f.g, f.b));
  if (peak <= 0.0) {
    return c;
  }
  let beta = min(1.0 - exp(-u.bounceGain * boost * dot(f, vec3f(0.2126, 0.7152, 0.0722))), cap);
  return vec4f(f / peak * beta, beta) + c * (1.0 - beta);
}

// Pack "multiply the page by k, then screen L on top" into one premultiplied
// colour, so a single canvas composited with ordinary "over" blending does
// both. "Over" gives out = rgb + page × (1 − a). Screen after multiply is
// L + page·k·(1 − L). For white light (L the same in every channel) these
// match exactly with rgb = L and a = 1 − k(1 − L). For tinted light the
// single alpha must use the brightest channel, which darkens the weaker
// channels by page·k·(max L − L), slightly: small for the faint, near-white
// highlights a UI wants (ADR 0004). rgb ≤ a holds, as premultiplied requires.
// See compose() in src/highlight.ts.
fn compose(k: f32, L: vec3f) -> vec4f {
  let lmax = max(L.r, max(L.g, L.b));
  return vec4f(L, 1.0 - k * (1.0 - lmax));
}

// Shadows through coloured glass darken each channel by a different amount,
// k = (kr, kg, kb), but one canvas with "over" blending has a single alpha.
// Split k into a grey darken by its brightest channel, kmax, and a colour
// filter t = k / kmax (t's largest channel is 1). The filter goes on as a
// second "over" layer with colour C and opacity β, chosen to be exact on a
// white page:  C + (1 − β)·kmax = kmax·t  for every channel, with
//   β = 1 − min(t),  C = kmax·(t − min(t)).
// On darker page colours the layer keeps min(t) of their contrast, so text
// under a coloured shadow stays readable. For uncoloured shadows t = 1:
// β = 0 and this is just compose().
fn tinted(k: vec3f, L: vec3f) -> vec4f {
  let kmax = max(k.r, max(k.g, k.b));
  let c = compose(kmax, L);
  if (kmax <= 0.0) {
    return c;
  }
  let t = k / kmax;
  let tmin = min(t.r, min(t.g, t.b));
  if (tmin >= 1.0) {
    return c;
  }
  let beta = 1.0 - tmin;
  // Scaled by the page colour P, the colour layer is exact on the page's
  // background rather than only on white: there the result is
  //   P·kmax·(t − tmin) + P·kmax·tmin = P·k.
  // Unscaled, on a dark page it *added* coloured light (a red pool under red
  // glass, brighter than the page, which cost text in it most of its
  // contrast). Text keeps kmin of its own colour plus a tint no brighter
  // than the page's.
  return vec4f(u.pageColor * kmax * (t - tmin), beta) + c * (1.0 - beta);
}

// --- Haze at low resolution (roadmap 1.18) ---------------------------------
//
// Air light varies slowly: a shaft is tens of px wide and its edge is a
// soft fade. Marching it for every lighting texel (16 samples × the slabs
// in each sample's tile, per light) made haze cost +40%. So it is marched
// once per HAZE_CELL × HAZE_CELL CSS px cell instead, into its own small
// texture (fs_haze), and shading reads that back (hazeAt).
//
// What it can't do is blur across a slab's edge: the air light over a
// card's top and over the page beside it differ (the card blocks the
// page's samples, not its own). So each texel stores the height it was
// marched for, and hazeAt interpolates only the texels marched for the
// same height as the pixel: a bilateral (edge-aware) bilinear filter. If
// none matches (a slab narrower than a cell), it falls back to plain
// bilinear.
const HAZE_CELL = 4.0;

// Per-cell jitter for the march: interleaved gradient noise on the cell's
// position in the document, so it stays put while scrolling. The bilinear
// fetch then turns it into a soft grain instead of banding.
fn hazeNoise(cell: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(cell, vec2f(0.06711056, 0.00583715))));
}

@fragment
fn fs_haze(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  // frag.xy is the cell's centre in haze texels; p its document position.
  let p = frag.xy * HAZE_CELL + u.scroll;
  let tile = tileAt((p - u.scroll) * u.pxPerCss);
  let r = receiverAt(p, tile, u.pxPerCss);
  // The surface most of the cell centre is on.
  let z = select(r.belowZ, r.topZ, r.cover >= 0.5);
  let noise = hazeNoise(floor(p / HAZE_CELL));
  var air = vec3f(0.0);
  for (var li = 0u; li < u.lightCount; li++) {
    let l = lights[li];
    if (l.extra.x <= 0.0 || lightKind(l) == KIND_AMBIENT) {
      continue;
    }
    let lp = shinesFrom(l, li, p);
    var reach = lightFalloff(l, p, lp);
    if (SPOT) {
      // The cone through the air, taken where it meets this surface: a
      // visible cone of light over the pool (the air above, a few hundred px
      // up, would widen toward the lamp; this keeps one evaluation a cell).
      reach *= spotReach(l, li, p, z);
    }
    if (reach > 0.0) {
      air += airLight(p, z, l, lp, reach, noise);
    }
  }
  return vec4f(air, z);
}

// The march's jitter leaves grain (one random offset per cell), and a
// shaft's edge is only as soft as one cell. A small blur over the cells
// fixes both: 5×5 Gaussian taps (σ = 1.2 cells ≈ 5 CSS px), again counting
// only cells marched for the same height as the centre, so the blur never
// crosses a slab's edge. 25 loads per cell over 1/16 of the CSS pixels:
// about 1.5 loads per pixel.
const HAZE_BLUR_SIGMA = 1.2;

@fragment
fn fs_haze_blur(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(hazeRaw));
  let c = vec2i(frag.xy);
  let z = textureLoad(hazeRaw, c, 0).a;
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var dy = -2; dy <= 2; dy++) {
    for (var dx = -2; dx <= 2; dx++) {
      let texel = textureLoad(hazeRaw, clamp(c + vec2i(dx, dy), vec2i(0), dims - 1), 0);
      if (abs(texel.a - z) < 0.5) {
        let w = exp(-f32(dx * dx + dy * dy) / (2.0 * HAZE_BLUR_SIGMA * HAZE_BLUR_SIGMA));
        sum += w * texel.rgb;
        total += w;
      }
    }
  }
  return vec4f(sum / total, z); // total ≥ 1: the centre always matches
}

// The air light at p over a surface at height z: bilinear over the 4
// nearest cells, counting only those marched for the same height.
fn hazeAt(p: vec2f, z: f32) -> vec3f {
  let dims = vec2i(textureDimensions(hazeLight));
  let f = (p - u.scroll) / HAZE_CELL - 0.5; // in texels, from texel centres
  // Usual case, away from slab edges: all 4 cells were marched for this
  // height, so one hardware-filtered sample is the answer (one gather of
  // the heights to check, as in fs_composite).
  let uv = (f + 0.5) / vec2f(dims);
  let z4 = textureGather(3, hazeLight, lightingSampler, uv);
  if (all(abs(z4 - z) < vec4f(0.5))) {
    return textureSampleLevel(hazeLight, lightingSampler, uv, 0.0).rgb;
  }
  let base = vec2i(floor(f));
  let t = f - floor(f);
  var same = vec3f(0.0);
  var sameW = 0.0;
  var plain = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let texel = textureLoad(hazeLight, clamp(base + o, vec2i(0), dims - 1), 0);
    let wx = select(1.0 - t.x, t.x, o.x == 1);
    let wy = select(1.0 - t.y, t.y, o.y == 1);
    let w = wx * wy;
    plain += w * texel.rgb;
    if (abs(texel.a - z) < 0.5) {
      same += w * texel.rgb;
      sameW += w;
    }
  }
  if (sameW > 1e-4) {
    return same / sameW;
  }
  return plain;
}

// Exact shading at p: on the top surface, and on edge pixels blended with
// the surface below by coverage (only edge pixels pay twice). Premultiplied
// colours blend linearly, so mixing them is correct.
//
// An emitter's edge pixel is part emitter, part page. One overlay pixel
// can't veil only the page part: the page's veil, at (1 − cover) of its
// strength, would also go over the emitter part and darken it, a dark ring
// around the brightest thing on the page (roadmap 0.1). So there the
// emitter part takes the veil too. The veil's colour is the glow's hue,
// which next to an emitter is the emitter's own hue: veiling it changes it
// little, and only on that one ring of pixels.
fn shadeExact(p: vec2f, tile: u32, r: Receiver) -> vec4f {
  var c = shade(p, tile, r.topZ, r.top, r.topSd);
  if (r.cover < 1.0) {
    if (u.bounceGain > 0.0 && r.top >= 0 && materialOf(lookOf(u32(r.top))).b.w > 0.0) {
      c = veil(c, p, 1.0, 1.0);
    }
    c = mix(shade(p, tile, r.belowZ, r.below, r.belowSd), c, r.cover);
  }
  return c;
}

// --- Entry point 1: direct, full resolution ("high") -----------------------

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  // frag.xy is this pixel's centre in canvas pixels (= lighting pixels here).
  // Convert to CSS px, then to document space, where the slabs live.
  let p = frag.xy / u.pxPerCss + u.scroll;
  let tile = tileAt(frag.xy);
  return dither(shadeExact(p, tile, receiverAt(p, tile, u.pxPerCss)), frag.xy);
}

// The canvas stores 8 bits per channel. A faint, slowly varying highlight
// then steps every 1/255, and colour and alpha step at different places,
// which composites into visible stripes. Adding ±½ step of noise before the
// GPU rounds turns the steps into fine grain the eye averages away.
// Interleaved gradient noise (Jimenez 2014): cheap, no texture, and
// deterministic per pixel (frames that don't change stay identical).
// The same offset on colour and alpha keeps colour ≤ alpha (premultiplied);
// pixels with no effect at all stay exactly transparent.
fn dither(c: vec4f, px: vec2f) -> vec4f {
  if (c.a <= 0.0) {
    return c;
  }
  let noise = fract(52.9829189 * fract(dot(px, vec2f(0.06711056, 0.00583715))));
  let d = (noise - 0.5) / 255.0;
  let a = saturate(c.a + d);
  return vec4f(min(saturate(c.rgb + d), vec3f(a)), a);
}

// --- Entry point 2: low-resolution lighting texture ------------------------

// Marks a texel near a slab edge: interpolating it onto neighbouring pixels
// could put one surface's light on another surface (see fs_composite).
const MIXED = -1.0;

struct LowresOut {
  // Premultiplied colour (rgba16float).
  @location(0) color: vec4f,
  // r = height of the surface it was computed for, or MIXED if a slab edge,
  // or a bevel (highlights change fast there), is within reach of the texel
  // centre (r16float: stores any height a UI uses, integers up to 2048
  // exactly, far more precisely than the 0.25 match tolerance below).
  @location(1) surface: vec4f,
}

@fragment
fn fs_lowres(@builtin(position) frag: vec4f) -> LowresOut {
  let p = frag.xy / u.pxPerCss + u.scroll; // u.pxPerCss = lighting px per CSS px
  let tile = tileAt(frag.xy);
  let r = receiverAt(p, tile, u.pxPerCss);
  // Widen the band by the bevel of the surface this texel is on (none on
  // the page): an interpolated pixel on a bevel would need a texel on the
  // same surface within 0.71 texels of it, which lies within this band.
  var bevel = 0.0;
  if (r.top >= 0) {
    bevel = materialOf(lookOf(u32(r.top))).a.y;
  }
  let band = 1.0 + bevel * u.pxPerCss; // in lighting px
  let z = select(r.topZ, MIXED, r.edgeDist < band);
  return LowresOut(shadeExact(p, tile, r), vec4f(z, 0.0, 0.0, 1.0));
}

// --- Entry point 3: edge-aware upsample to the canvas ----------------------
//
// Light is smooth *within* one surface but jumps at surface edges (the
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
// A texel on a slab widens its MIXED band by that slab's bevel width, so by
// the same argument no interpolated pixel is on a bevel either (if it were,
// its nearest texel would be on the same surface, within 0.71 texels of the
// bevel, so within the band): rims are always shaded exactly.
//
// So: one textureGather reads the 4 heights; if they agree (and none is
// MIXED, −1), one hardware-filtered sample gives the bilinear colour. Only
// pixels in a thin band around edges fall back to working out their surface
// and shading exactly at full resolution.
@fragment
fn fs_composite(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let lxy = frag.xy * u.scale; // this pixel's position in lighting pixels
  let uv = lxy / vec2f(textureDimensions(lighting));
  // The same 2×2 footprint that bilinear filtering uses.
  let z4 = textureGather(0, surfaces, lightingSampler, uv);
  if (z4.x >= 0.0 && all(abs(z4 - z4.x) < vec4f(0.25))) {
    return dither(textureSampleLevel(lighting, lightingSampler, uv, 0.0), frag.xy);
  }

  // Near an edge: find this pixel's surface and shade it exactly.
  let canvasPxPerCss = u.pxPerCss / u.scale;
  let p = frag.xy / canvasPxPerCss + u.scroll;
  let tile = tileAt(lxy);
  return dither(shadeExact(p, tile, receiverAt(p, tile, canvasPxPerCss)), frag.xy);
}
