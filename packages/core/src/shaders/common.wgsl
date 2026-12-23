// Shared by bin.wgsl and shadows.wgsl: the WGSL source of each pass is
// common.wgsl + the pass's own file, concatenated in shadow-pass.ts (WGSL
// has no #include). The TypeScript in src/sdf.ts, src/shadow.ts,
// src/light.ts and src/tiles.ts is the CPU reference, with unit tests.

// Must match TILE_SIZE / MAX_PER_TILE in src/tiles.ts, MAX_LIGHTS and
// MAX_SHADOW_SCALE in src/light.ts.
const TILE_SIZE = 16u;
const MAX_PER_TILE = 64u;
const MAX_LIGHTS = 8u;
const OUTLINE_SLOTS = 16u; // src/beam.ts
const MAX_SHADOW_SCALE = 8.0;
// Light kinds (Light.params.x); must match LIGHT_KIND in src/light.ts.
const KIND_DIRECTIONAL = 0u;
const KIND_POSITIONED = 1u; // point and cursor
const KIND_AMBIENT = 2u;

struct Uniforms {
  // Document position of the canvas's top-left corner. Slabs live in
  // document space, so scrolling only changes this. The canvas scrolls with
  // the page and reaches a margin above and below the viewport (roadmap
  // 21.1, overlay.ts), so this is window.scroll minus that margin.
  scroll: vec2f,
  // Lighting-buffer pixels per CSS pixel.
  pxPerCss: f32,
  // Lighting-buffer pixels per canvas pixel: 1 ("high"), ½ or ¼.
  scale: f32,
  slabCount: u32,
  // Tile grid size (tiles of TILE_SIZE lighting pixels; see bin.wgsl).
  tilesX: u32,
  tilesY: u32,
  lightCount: u32,
  // Bounce light (see bounce.wgsl): viewport CSS px × bounceScale = uv in
  // the fluence texture; bounceGain = veil strength, 0 when off.
  bounceScale: vec2f,
  bounceGain: f32,
  // The page's own grain (texture.wgsl): a code as a slab's, 0 for none.
  ground: f32,
  // The page's background colour (0..1 RGB; white if unknown): coloured
  // shadows are made exact for it (see tinted() in shadows.wgsl).
  pageColor: vec3f,
  // The least a shadow may keep of the page's colour (0 on light pages; up
  // to SHADOW_FLOOR on near-black ones; see shadowFloor() in shadow-pass.ts).
  shadowFloor: f32,
  // How dark the room is away from the lights, 0 (day) .. 1 (night); see
  // nightRoom() in shadows.wgsl.
  night: f32,
  // Dust in hazy beams (see dustAt in haze.wgsl): how much, 0..1, and how
  // far the motes have drifted, seconds.
  dust: f32,
  dustTime: f32,
  // How glossy the page is, 0..1 (see reflected() in reflect.wgsl).
  gloss: f32,
  // Document position of the viewport's top-left corner (window.scrollX/Y):
  // what fixed elements and viewport-fixed lights are placed against.
  view: vec2f,
  // How much of the lighting is shown, 0..1: the load fade (SceneOptions
  // .fadeIn) ramps it up once; 1 otherwise. Applied in dither().
  fade: f32,
  // The canvas's size in its own pixels (vs_edges).
  canvas: vec2f,
}

// One light; see LIGHT_FLOATS in src/light.ts for the packing.
struct Light {
  // Directional: xy = sideways shadow travel per px of height gap
  // (direction × cot(elevation)). Point/cursor: xy = position, z = height,
  // w = 1 if xy is in viewport px (the cursor), else document px.
  // Ambient: w = sky lift (see liftAt in shadows.wgsl). Directional: w = 1
  // for the default sun, which sets with the night: what is left of it then
  // isn't moonlight falling on a dark page.
  geom: vec4f,
  // x = kind (KIND_*), y = strength (darkness of a fully shadowed surface),
  // z = softness (directional), spread (ambient) or lamp size (point),
  // w = reach radius (0 = unlimited).
  params: vec4f,
  // rgb + intensity, for highlights (not used for shadows).
  color: vec4f,
  // x = haze (0..1): light scattered by the air (see airLight in shadows.wgsl).
  // yzw = shadow colour: what a full shadow multiplies the page by, before
  // strength (black = grey shadows).
  extra: vec4f,
}

// A slab's geometry: everything the shadow loops need. Kept to two vec4s
// because those loops read it for every slab in the tile, for every pixel
// and light: on the GPU, bytes read there are the cost (measured: loading a
// third, unused vec4 made shading ~15% slower on SwiftShader).
struct Slab {
  // centre.xy, halfSize.xy in document CSS px (viewport px if fixed).
  rect: vec4f,
  // x = corner radius (pre-clamped on the CPU), y = absolute height z,
  // z = 1 if the slab is position: fixed, else 0, plus 2 × its glow cap
  //     in 255ths (slabGlowCap),
  // w = opacity: the share of light it blocks (1 − its material's transmission).
  params: vec4f,
  // (cos θ, sin θ) of its rotation θ about the centre (clockwise on screen,
  // as CSS rotate()); (1, 0) if unrotated. rect.zw is the unrotated half size.
  rot: vec2f,
  // Corner radii: top-left, top-right, bottom-right, bottom-left (CSS
  // order), each already clamped. All equal to params.x unless the element
  // has uneven corners (border-radius: 10px 30px).
  corners: vec4f,
  // Its slot in the mask atlas (alpha-shaped shadow), or −1 for a box.
  mask: i32,
}

// How the slab's own surface looks, read only for the receiving surface.
// rgb = the element's own colour (albedo), w = material index.
alias Look = vec4f;

// The storage layout, one record per slab (see packSlabs in src/slab.ts).
struct SlabRecord {
  rect: vec4f,
  params: vec4f,
  look: vec4f,
  // xy = (cos θ, sin θ); zw = the corner radii, two per float (see
  // unpackRadii).
  frame: vec4f,
}

// One row of the material table; see src/material.ts for what each knob does.
struct Material {
  a: vec4f, // rim, bevel (CSS px), sheen, shininess
  b: vec4f, // metal, transmission, fresnel, emission
  c: vec4f, // anisotropy, reflect, translucency, unused
  d: vec4f, // subsurface, edgeGlow, velvet, iridescence (MATX)
}

const MAX_MATERIALS = 16u;

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> slabs: array<SlabRecord>;
@group(0) @binding(6) var<uniform> lights: array<Light, MAX_LIGHTS>;
// Each positioned light's shape (roadmap Phase 2): the light is an oriented
// rectangle centred on geom.xy. xy = half its length as a vector (its
// direction × half length), z = half its width across that, w unused. A
// point light is 0 × 0; a bar or tube has width 0. See lightPoint(). Kept
// out of `Light`, so the record every light loop copies stays four vec4s
// and only lights with extent read this (the SHAPED override in
// shadows.wgsl).
// bar: xy = direction × half length, z = half width, w = a spotlight's
// cos(inner angle). spot: xyz = a spotlight's unit axis, w = cos(outer
// half-angle); all 0 for other lights, but x for an element's that runs round it
// (ends.wgsl). A beam has spot.z > 0 (a spotlight's
// is negative: it points down); its layout is packBeam's in src/beam.ts.
// See packLights() in src/light.ts. After the lights' own records come the
// points of beams' outlines, eight to a record.
struct LightShape {
  bar: vec4f,
  spot: vec4f,
  // A projected pattern (gobo, see goboAt in shadows.wgsl): x = shape
  // (GOBO_*) + the pattern's turn as a fraction, y = cell size, z = how far
  // above the page it hangs (px), w = its motion phase. All 0: none.
  gobo: vec4f,
  // Glare: x = its core's radius, y = its halo's size, z = half the power it
  // falls off with. All 0: none. w: a second colour (ends.wgsl).
  glow: vec4f,
}
@group(0) @binding(12) var<uniform> lightShapes: array<LightShape, MAX_LIGHTS + OUTLINE_SLOTS>;
@group(0) @binding(7) var<uniform> materials: array<Material, MAX_MATERIALS>;

// Load only the geometry of slab i. Reading `slabs[i]` whole would also
// load `look`; even when unused, not every shader compiler drops that read.
// Without its rotation: for passes that only run where nothing is rotated
// (see slab() in shadows.wgsl). (1, 0) is no rotation.
fn slabAt(i: u32) -> Slab {
  let params = slabs[i].params;
  return Slab(slabs[i].rect, params, vec2f(1.0, 0.0), vec4f(params.x), -1);
}

// With its rotation and corner radii (one more 16-byte load).
// frame.x is cos θ + 4·(mask slot + 1): |cos θ| ≤ 1, so rounding x/4
// recovers the slot part exactly. A slot of 128 or more is a shape that shows
// only as that: packed 4096 px too low, so that slabAt, which knows no shapes,
// neither draws a shadow of its box nor takes it for a surface.
fn slabFrameAt(i: u32) -> Slab {
  let f = slabs[i].frame;
  let m = round(f.x / 4.0);
  var params = slabs[i].params;
  params.y += 4096.0 * floor(m / 129.0);
  let rot = vec2f(f.x - 4.0 * m, f.y);
  return Slab(slabs[i].rect, params, rot, vec4f(unpackRadii(f.z), unpackRadii(f.w)), i32(m) - 1);
}

// Two radii in one float, as packed by packSlabs: a + 4096·b, with a and b
// in half-pixel steps (0 … 4095, i.e. up to 2047.5 px). Integers below 2^24
// are exact in an f32, so this round-trips exactly.
fn unpackRadii(v: f32) -> vec2f {
  let b = floor(v / 4096.0);
  return vec2f(v - b * 4096.0, b) * 0.5;
}

// The radius of the corner on the side of `local` (a point in the slab's
// frame, relative to its centre or its shadow's centre; y points down).
// Rounding only changes the SDF near a corner, and every point near a
// corner is in that corner's quadrant, so picking by quadrant is exact for
// the outline. For a blurred shadow it is a close approximation: across the
// centre lines, where the choice switches, the corners are far away.
fn cornerRadius(s: Slab, local: vec2f) -> f32 {
  // (tl, tr) on top, (bl, br) below; then left or right.
  let row = select(s.corners.wz, s.corners.xy, local.y < 0.0);
  return select(row.y, row.x, local.x < 0.0);
}

// A vector d from the slab's centre (or its shadow's), in the slab's own
// unrotated frame, where its SDF is an axis-aligned rounded box: d rotated
// by −θ. Rotating the query point instead of the box is exact for the SDF,
// and for the blurred shadow too, since a Gaussian blur looks the same in
// every direction. The shadow of a rotated slab is the same shape slid
// (sun) or scaled about the lamp (point light), so it has the same θ.
fn toLocal(s: Slab, d: vec2f) -> vec2f {
  let c = s.rot.x;
  let sn = s.rot.y;
  return vec2f(c * d.x + sn * d.y, -sn * d.x + c * d.y);
}

// The reverse, for directions (SDF gradients → screen): rotate by +θ.
fn toWorld(s: Slab, d: vec2f) -> vec2f {
  let c = s.rot.x;
  let sn = s.rot.y;
  return vec2f(c * d.x - sn * d.y, sn * d.x + c * d.y);
}

// Half size of the axis-aligned box around a box of half size h rotated
// like s.
fn rotatedExtent(s: Slab, h: vec2f) -> vec2f {
  let c = abs(s.rot.x);
  let sn = abs(s.rot.y);
  return vec2f(c * h.x + sn * h.y, sn * h.x + c * h.y);
}

// The most the overlay may lighten slab s's top, so its own text keeps its
// contrast (src/contrast.ts): packed as 2 × the cap in 255ths on top of the
// fixed flag (packSlabs). 1 = no limit.
fn slabGlowCap(s: Slab) -> f32 {
  return (floor(s.params.z * 0.5) % 256.0) / 255.0;
}

fn lookOf(i: u32) -> Look {
  // (Over 2: how its top leans, tilt.wgsl.)
  let k = slabs[i].look;
  return vec4f(fract(k.rgb * 0.5) * 2.0, k.w);
}

// The colour of the light that comes through slab i, and in w how much (T).
// The colour is the hue of its own, scaled so the brightest channel is 1:
// only the hue tints what passes through. So grey or black glass (a dark
// "glass" button) stays neutral, and red glass passes all of the red and less
// of the rest. T is the material's transmission or translucency
// (lightThrough in src/material.ts), or its data-transmission: the last knob
// in look.w, 1 + 62 T in steps of 16 * 64^2.
fn glassFilter(i: u32) -> vec4f {
  let c = lookOf(i);
  let m = materials[u32(c.w) % MAX_MATERIALS];
  let own = (floor(c.w / 65536.0) - 1.0) / 62.0; // (below 0: not set)
  let through = max(select(own, m.b.y, own < 0.0), m.c.z);
  return vec4f(c.rgb / max(max(c.r, max(c.g, c.b)), 1e-3), through);
}

// How much of each colour slab i keeps back, for its packed opacity a.
//
// Faded to o (CSS opacity), a pane is there on o of the page and not on the
// rest: a = o (1 - T), and it keeps back o (1 - T filter). The packed a has
// both in one, so o = a / (1 - T). For an opaque card T is 0 and that is just
// a: half faded, it lets half the light by, but it is no coloured glass. (Where
// T is 1, a is 0: nothing kept back.)
fn blockedBy(i: u32, a: f32) -> vec3f {
  let f = glassFilter(i);
  return a * (1.0 - f.w * f.rgb) / max(1.0 - f.w, 0.01);
}

// look.w is the material slot: the table index plus 16 × any per-element
// knobs (packMaterialSlot in src/material.ts); the index is the low 4 bits.
fn materialOf(look: Look) -> Material {
  return materials[u32(look.w) % MAX_MATERIALS];
}

// Centre of a slab in document space. A fixed slab's rect is stored in
// viewport coordinates, so adding the scroll offset puts it in the document
// wherever the viewport currently is. The fixed flag (0 or 1) is params.z
// mod 2 (the glow cap rides above it), so this is a branch-free "if fixed".
fn slabCenter(s: Slab) -> vec2f {
  let fixed = s.params.z - 2.0 * floor(s.params.z * 0.5);
  return s.rect.xy + fixed * u.view;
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

// The same distance plus its gradient (x = distance, yz = unit gradient,
// pointing outward), after Inigo Quilez's "sdgBox". Outside the shrunk box
// the nearest point is on a corner arc or a side, and the gradient points
// from it to p; inside, it points out through the nearest side. The quadrant
// fold (abs) is undone by multiplying with the sign of p. See
// sdgRoundedBox() in src/sdf.ts.
fn sdgRoundedBox(p: vec2f, halfSize: vec2f, r: f32) -> vec3f {
  let s = select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); // sign, with sign(0) = +1
  let w = abs(p) - halfSize + r;
  let g = max(w.x, w.y);
  let q = max(w, vec2f(0.0));
  let l = length(q);
  let inside = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), w.x > w.y);
  let grad = s * select(inside, q / max(l, 1e-6), g > 0.0);
  return vec3f(select(g, l, g > 0.0) - r, grad);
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

// --- Lights and the shadows they cast --------------------------------------

fn lightKind(l: Light) -> u32 {
  return u32(l.params.x + 0.5);
}

// A positioned light's footprint in document space (the cursor's position is
// in viewport px, like a fixed slab's: add the scroll back).
fn lightPos(l: Light) -> vec2f {
  return l.geom.xy + lightViewport(l) * u.view;
}

// geom.w of a positioned light packs three things: 1 if it's in viewport px
// (else 0), plus 2 × (glare + 1001 × warmth), each in thousandths (see
// packLights). All are integers below 2²⁴, so f32 holds them exactly.
fn lightViewport(l: Light) -> f32 {
  return l.geom.w - 2.0 * floor(l.geom.w * 0.5);
}
fn lightGlare(l: Light) -> f32 {
  let code = floor(l.geom.w * 0.5);
  return (code - 1001.0 * floor(code / 1001.0)) / 1000.0;
}
fn lightWarmth(l: Light) -> f32 {
  return floor(floor(l.geom.w * 0.5) / 1001.0) / 1000.0;
}

// The point of a positioned light that lights p: for a point light, the
// light itself; for a light with extent (a bar, a tube, a panel), the point
// of its shape nearest to p. This is the "representative point" trick used
// for area lights in real-time rendering: instead of integrating over the
// whole light, light p from the one point of it that matters most, and let
// the shadow's penumbra (from the light's size) stand in for the rest.
// For a long bar along the top of the viewport that point is straight above
// p, so every shadow falls straight down the page, and the light fades with
// distance from the bar. See lightPoint() in src/light.ts.
fn lightPoint(l: Light, index: u32, p: vec2f) -> vec2f {
  let c = lightPos(l);
  let shape = lightShapes[index].bar;
  let along = shape.xy;
  let len2 = dot(along, along);
  if (len2 <= 0.0) {
    return c; // a point light
  }
  let d = p - c;
  let spot = lightShapes[index].spot;
  if (spot.z > 0.0) {
    // A beam: its rays fan out from the opening, and the one that reaches p
    // left it at the same share of its width as p is across the beam. At a
    // px along it, the beam is H + a·tan to each side (H = half the
    // opening), so p at b across came from the share b / (H + a·tan). That
    // is the ray from the point where the two edges would meet behind the
    // opening, without dividing by a spread that may be 0. The shapes lit
    // from above (kinds from 3) shine from their middle. beam.ts.
    if (spot.z > 2.5) {
      return c;
    }
    let h = sqrt(len2);
    let a = dot(d, vec2f(-along.y, along.x)) / h;
    return c + along * clamp(dot(d, along) / (h * (h + max(a, 0.0) * spot.x)), -1.0, 1.0);
  }
  var q = c + along * clamp(dot(d, along) / len2, -1.0, 1.0);
  if (shape.z > 0.0) {
    // A panel: also clamp across, within ± its half width.
    let across = vec2f(-along.y, along.x) * (shape.z / sqrt(len2));
    q += across * clamp(dot(d, across) / (shape.z * shape.z), -1.0, 1.0);
  }
  return q;
}

// How much of light l reaches point p (document px): 1, or for a positioned
// light with a reach radius, a smooth (1 − d²/r²)² window that is exactly 0
// at the radius, d measured from lp, the light's point for p (lightPoint).
// See falloff() in src/light.ts.
fn lightFalloff(l: Light, p: vec2f, lp: vec2f) -> f32 {
  let radius = l.params.w;
  if (lightKind(l) != KIND_POSITIONED || radius <= 0.0) {
    return 1.0;
  }
  let d = p - lp;
  let t = saturate(1.0 - dot(d, d) / (radius * radius));
  return t * t;
}

// A cast shadow: a rounded rect (centre, half size, corner radius) blurred
// by sigma. sigma < 0 means "no shadow".
// --- Alpha-shaped shadows (mask atlas, see src/mask.ts) ---------------------
//
// The atlas holds MASK_SLOTS cells of 256 px, 4 × 8; a shape takes one, or
// for a wide heading two or four side by side (maskSpan). Each has the
// element's box drawn over its middle 128 px (the rest is room for blur),
// and a mip chain: level L averages 2^L texels. A shadow blurred by σ is read
// from the levels that are blurred by as much (maskCover in mask.wgsl).

@group(0) @binding(20) var maskAtlas: texture_2d<f32>;
@group(0) @binding(21) var maskSampler: sampler; // trilinear, clamp

// The sampling (maskTexel, maskCover) is in mask.wgsl, loaded with a page's first
// shape.
struct CastShadow {
  center: vec2f,
  halfSize: vec2f,
  // The shadow's size over the slab's (1 for a sun, k for a lamp): its
  // corner radii are the slab's × this.
  scale: f32,
  sigma: f32,
}

// The shadow slab s casts onto a surface at height receiverZ under light l
// (a positioned light shining from lp, see lightPoint; unused otherwise).
// The caller guarantees s is higher than the receiver.
fn castShadow(s: Slab, l: Light, receiverZ: f32, lp: vec2f) -> CastShadow {
  let z = s.params.y;
  let dz = z - receiverZ;
  let c = slabCenter(s);
  if (lightKind(l) != KIND_POSITIONED) {
    // Directional: the slab's own shape, slid away from the light by
    // dz·cot(elevation) and blurred by a penumbra that widens linearly with
    // the gap (similar triangles from the sun's apparent size). The 0.5px
    // floor keeps a softness-0 shadow anti-aliased instead of a jagged step.
    // Ambient is the same with blur = gap × spread and a slide straight down
    // the screen for a sky gradient (geom.xy = (0, shift); else 0)
    // spread: a huge overhead light (see AmbientLight in src/light.ts).
    return CastShadow(c + l.geom.xy * dz, s.rect.zw, 1.0, max(dz * l.params.z, 0.5));
  }
  // Point light at height h: the shadow is the slab scaled about the light's
  // footprint by k = (h − receiverZ) / (h − z) (similar triangles), with a
  // penumbra of size × dz / (h − z). See pointShadow() in src/light.ts,
  // including why k is capped.
  let h = l.geom.z;
  if (h <= z) {
    return CastShadow(vec2f(0.0), vec2f(0.0), 0.0, -1.0); // light below the slab
  }
  let denom = max(h - z, h / MAX_SHADOW_SCALE);
  let k = (h - receiverZ) / denom;
  return CastShadow(lp + (c - lp) * k, s.rect.zw * k, k, max(l.params.z * dz / denom, 0.5));
}

// Bounding box (document CSS px) of everything slab s can influence: the
// slab itself, plus its shadow under every light at every possible height
// gap, plus 3σ of blur and 1px of anti-aliasing. For each light the two
// extreme gaps (0 and z, the page) bound all the others. See influenceBox()
// in src/tiles.ts.
//
// A light with extent lights each pixel from a different point (lightPoint),
// so the shadow is bounded over the light points that the slab's own
// footprint sees: those nearest its centre and its four corners. For a bar
// along the top of the viewport they lie straight above the slab, so the
// box is the slab's shadow falling straight down, not a smear along the bar.
fn influenceBox(s: Slab) -> vec4f {
  let c = slabCenter(s);
  let e = rotatedExtent(s, s.rect.zw);
  var lo = c - e - 1.0;
  var hi = c + e + 1.0;
  for (var i = 0u; i < u.lightCount; i++) {
    let l = lights[i];
    var corners = 1u;
    if (lightKind(l) == KIND_POSITIONED && dot(lightShapes[i].bar.xy, lightShapes[i].bar.xy) > 0.0) {
      corners = 5u;
    }
    for (var k = 0u; k < corners; k++) {
      // k = 0: the centre; 1..4: the corners (±e.x, ±e.y).
      var at = c;
      if (k > 0u) {
        at += e * vec2f(select(-1.0, 1.0, (k & 1u) == 1u), select(-1.0, 1.0, k >= 3u));
      }
      let sh = castShadow(s, l, 0.0, lightPoint(l, i, at)); // on the page: the largest gap
      if (sh.sigma < 0.0) {
        continue;
      }
      let margin = 3.0 * sh.sigma + 1.0;
      let she = rotatedExtent(s, sh.halfSize);
      lo = min(lo, min(c - e, sh.center - she) - margin);
      hi = max(hi, max(c + e, sh.center + she) + margin);
    }
  }
  // On a glossy page its reflection shows below it (reflect.wgsl), at most
  // REFLECT_DROP × its height down, blurred by 1 + REFLECT_BLUR × height.
  if (u.gloss > 0.0) {
    let z = s.params.y;
    let blur = 2.0 + 2.0 * REFLECT_BLUR * z;
    lo.x = min(lo.x, c.x - e.x - blur);
    hi = max(hi, c + e + vec2f(blur, REFLECT_DROP * z + blur));
  }
  return vec4f(lo, hi);
}

// A reflection on a glossy page is seen this far below the element, per px
// of its height, and blurred over this many px per px of height (see
// reflect.wgsl). In common.wgsl because tile binning reserves room for it.
const REFLECT_DROP = 0.75;
const REFLECT_BLUR = 0.35;
