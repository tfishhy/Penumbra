// Penumbra bounce light (compute): glow from emissive elements, gathered
// with 2D radiance cascades (Sannikov 2023). The plan and the reasoning are
// in docs/plans/M4-bounce-light.md, and the layout maths (with unit tests)
// in src/cascades.ts; bounce.ts sizes the buffers and dispatches.
//
// Everything happens on a *probe grid* over the viewport: one texel every
// `gi.spacingCss` CSS px (2, 4 or 8 by quality). Three entry points:
//
//   gi_scene    one texel per grid cell: the surface there (the top-most
//               slab, from the bin pass's tile lists): its height, and its
//               emission if it glows. → the scene texture.
//   gi_cascade  cascade i ≥ 1, from the top down: each probe casts its rays
//               over its distance interval through the scene texture, then
//               continues each ray with the merged result of cascade i+1.
//               → one packed colour per ray in a storage buffer.
//   gi_final    cascade 0 (a probe per grid texel, 4 rays), merged with
//               cascade 1 and averaged over the 4 directions: the light
//               arriving at each texel from all around, its *fluence*.
//   gi_blur_x/y a small Gaussian blur of the fluence, in two passes.
//               → the fluence texture, which shading turns into a veil.
//
// Units: positions and distances along rays are in grid texels unless the
// name says Css.

@group(0) @binding(2) var<storage, read> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read> tileSlabs: array<u32>;

// One per cascade; see bounce.ts for the packing (64 bytes, padded to 256).
struct Gi {
  // Cascade-0 grid size (texels), and CSS px per grid texel.
  grid: vec2u,
  spacingCss: f32,
  // Horizon slope: a sample at distance t (CSS px) blocks a ray that left a
  // surface at height z if it is higher than z + slope·t.
  slope: f32,
  // This cascade: probes per axis, rays per probe, probe spacing (texels).
  probes: vec2u,
  directions: u32,
  probeSpacing: u32,
  // Cascade i+1's probes per axis; (0, 0) for the top cascade (no merge).
  upper: vec2u,
  // This cascade's ray interval, texels from the probe: [start, end).
  start: f32,
  end: f32,
  // How far glow reaches, texels (see reachWindow).
  reach: f32,
  // The fluence blur's σ, texels (see blur()).
  blurSigma: f32,
}

@group(0) @binding(10) var<uniform> gi: Gi;
// The scene texture: rgb = emission, a = surface height (CSS px). Written
// as storage by gi_scene, read (bilinear) by the cascade passes.
@group(0) @binding(11) var sceneOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var scene: texture_2d<f32>;
@group(0) @binding(13) var sceneSampler: sampler; // bilinear, clamp to edge
// Ray results, one per ray: rgb as 3 × f16 (packed in 2 × u32). Cascade i
// reads cascade i+1's (upperRays) and writes its own (rays); bounce.ts
// swaps the two buffers between cascades.
@group(0) @binding(14) var<storage, read> upperRays: array<vec2u>;
@group(0) @binding(15) var<storage, read_write> rays: array<vec2u>;
@group(0) @binding(16) var fluenceOut: texture_storage_2d<rgba16float, write>;
// The blur's input: gi_final's raw fluence (x pass), or the x pass's
// result (y pass).
@group(0) @binding(17) var blurIn: texture_2d<f32>;

const TAU = 6.283185307;

// --- 1. The scene ------------------------------------------------------------

@compute @workgroup_size(8, 8)
fn gi_scene(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= gi.grid)) {
    return;
  }
  // The texel's centre in viewport CSS px, then in document px (slabs).
  let q = (vec2f(id.xy) + 0.5) * gi.spacingCss;
  let p = q + u.view; // the probe grid covers the viewport, not the canvas's margins
  // Its tile (tiles are in the canvas's lighting px, from u.scroll;
  // u.pxPerCss = lighting px per CSS px).
  let t = min(vec2u((p - u.scroll) * u.pxPerCss) / TILE_SIZE, vec2u(u.tilesX - 1u, u.tilesY - 1u));
  let tile = t.y * u.tilesX + t.x;

  // The top-most slab containing the texel centre. Coverage doesn't matter
  // here: the glow is smooth, and bilinear reads soften the outlines.
  var top = -1;
  var z = 0.0;
  var lists = 1u; // those p is in: what is in one shows only there (boxes in shadows.wgsl)
  let count = tileCounts[tile] & 0xffffu; // the high bits: lights (bin.wgsl)
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slabFrameAt(index);
    let code = u32(s.params.z / 512.0);
    if (((lists >> (code & 31u)) & 1u) == 0u) {
      continue;
    }
    let local = toLocal(s, p - slabCenter(s));
    // (A hole is seen, not what it is cut into, up to its rim: well.wgsl.)
    let hole = s.params.w < 0.0 && z < s.params.y + floor(-s.params.w) / 64.0 + 0.05;
    var inside = sdRoundedBox(local, s.rect.zw, cornerRadius(s, local)) < 0.0;
    if (inside && s.mask >= 0) {
      inside = maskCover(s.mask, local, s.rect.zw, 0.0) > 0.5; // an icon, letters, a cut-out: glows from its shape
    }
    if (inside) {
      lists |= 1u << ((code >> 5u) & 31u);
    }
    if ((top < 0 || s.params.y > z || hole) && inside) {
      top = i32(index);
      z = s.params.y;
    }
  }
  var emission = vec3f(0.0);
  if (top >= 0) {
    let look = lookOf(u32(top));
    emission = look.rgb * materialOf(look).b.w; // colour × the material's emission
  }
  textureStore(sceneOut, id.xy, vec4f(emission, z));
}

// --- 2. Rays -------------------------------------------------------------------

// March one ray over this cascade's interval: from the probe at o, in
// direction dir, for a receiver at height zr. Samples sit in the middle of
// each 1-texel step, so consecutive cascades' samples interleave evenly.
//
// Returns the light found (rgb) and whether the ray got through (a = 1) or
// was stopped (a = 0). It stops at the first:
//   - emitter: its colour. Emitters are opaque: nothing behind one shows;
//   - blocker: a surface standing above the ray's path. The page is a
//     heightfield and glow skims along it, rising at `gi.slope`: a card
//     next to the receiver at the same height doesn't block, a tall
//     element does, and its "glow shadow" ends where the path clears it;
//   - edge of the viewport: nothing is known beyond it (no light, a = 0).
fn march(o: vec2f, dir: vec2f, zr: f32) -> vec4f {
  let size = vec2f(gi.grid);
  let steps = u32(gi.end - gi.start);
  for (var k = 0u; k < steps; k++) {
    let t = gi.start + f32(k) + 0.5;
    let x = o + dir * t;
    if (any(x < vec2f(0.0)) || any(x >= size)) {
      return vec4f(0.0);
    }
    let s = textureSampleLevel(scene, sceneSampler, x / size, 0.0);
    if (max(s.r, max(s.g, s.b)) > 0.0) {
      return vec4f(s.rgb * reachWindow(t), 0.0);
    }
    if (s.a > zr + gi.slope * t * gi.spacingCss) {
      return vec4f(0.0);
    }
  }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}

// Light in a flat (2D) world fades only as the emitter's apparent size
// shrinks, ~1/distance: a slow fade that tints far more of a page than a UI
// glow should. So emission seen from distance t is also weighted by a smooth
// window, (1 − t²/reach²)², that is exactly 0 at the reach: the same shape
// as a point light's falloff (lightFalloff in common.wgsl). t is measured
// from this cascade's probe, within a probe spacing of the receiver.
//
// On top of that, the inverse-square fade of a light that stands above the
// page: 1 / (1 + (t/t0)²), with t0 = reach × NEAR_SHARE. That is what a
// point at height t0 sends to the page at horizontal distance t: full
// strength close in, a quarter by t = t0·√3, then the 1/t² tail. Without it
// the flat world's slow fade leaves a long, even wash of colour (muddy on
// dark pages); with it the glow has a bright core and a soft tail, like a
// lamp's pool of light (roadmap 0.4).
const NEAR_SHARE = 0.22;

fn reachWindow(t: f32) -> f32 {
  let x = saturate(1.0 - (t * t) / (gi.reach * gi.reach));
  let q = t / (gi.reach * NEAR_SHARE);
  return x * x / (1.0 + q * q);
}

fn unpackRay(v: vec2u) -> vec3f {
  return vec3f(unpack2x16float(v.x), unpack2x16float(v.y).x);
}

fn packRay(c: vec3f) -> vec2u {
  return vec2u(pack2x16float(c.rg), pack2x16float(vec2f(c.b, 0.0)));
}

// What lies beyond this cascade's interval in direction d: cascade i+1's
// results for the two directions that split d's arc (2d and 2d + 1, see
// "Why ×2" in src/cascades.ts), averaged, and interpolated bilinearly
// between the 4 upper probes around o (upperProbes() in src/cascades.ts).
fn upper(o: vec2f, d: u32) -> vec3f {
  if (gi.upper.x == 0u) {
    return vec3f(0.0); // the top cascade: nothing beyond
  }
  let spacing = f32(gi.probeSpacing * 2u);
  let uv = o / spacing - 0.5; // upper probe j sits at (j + ½)·spacing
  let base = floor(uv);
  let f = uv - base;
  let dirs = gi.directions * 2u;
  let last = vec2f(gi.upper - 1u);
  var sum = vec3f(0.0);
  for (var c = 0u; c < 4u; c++) {
    let corner = vec2f(f32(c & 1u), f32(c >> 1u));
    let w = mix(1.0 - f.x, f.x, corner.x) * mix(1.0 - f.y, f.y, corner.y);
    let probe = vec2u(clamp(base + corner, vec2f(0.0), last));
    let first = (probe.y * gi.upper.x + probe.x) * dirs + 2u * d;
    sum += w * (unpackRay(upperRays[first]) + unpackRay(upperRays[first + 1u]));
  }
  return sum * 0.5;
}

// The light arriving at the probe at o along ray d, from its interval and
// (if the ray got through) from everything beyond it.
fn trace(o: vec2f, d: u32) -> vec3f {
  let angle = TAU * (f32(d) + 0.5) / f32(gi.directions); // rayAngle() in src/cascades.ts
  let dir = vec2f(cos(angle), sin(angle));
  // The receiver: the surface at the probe's centre.
  let zr = textureLoad(scene, vec2i(min(vec2u(o), gi.grid - 1u)), 0).a;
  let hit = march(o, dir, zr);
  if (hit.a > 0.0) {
    return upper(o, d);
  }
  return hit.rgb;
}

// --- 3. Cascades i ≥ 1 ------------------------------------------------------------

// One invocation per ray: x = probe column × directions + direction, y = row.
@compute @workgroup_size(64)
fn gi_cascade(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x / gi.directions;
  let d = id.x % gi.directions;
  if (px >= gi.probes.x || id.y >= gi.probes.y) {
    return;
  }
  let o = (vec2f(f32(px), f32(id.y)) + 0.5) * f32(gi.probeSpacing);
  rays[(id.y * gi.probes.x + px) * gi.directions + d] = packRay(trace(o, d));
}

// --- 4. Cascade 0 and the fluence ------------------------------------------------

// One invocation per grid texel: its 4 rays, merged with cascade 1, and
// averaged. That average over the full circle is the fluence.
@compute @workgroup_size(8, 8)
fn gi_final(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= gi.grid)) {
    return;
  }
  let o = vec2f(id.xy) + 0.5;
  var sum = vec3f(0.0);
  for (var d = 0u; d < 4u; d++) {
    sum += trace(o, d);
  }
  textureStore(fluenceOut, id.xy, vec4f(sum * 0.25, 1.0));
}

// --- 5. Smoothing ------------------------------------------------------------------
//
// Radiance cascades leave artifacts a smooth UI glow can't hide: faint rings
// where one cascade's interval hands over to the next, and lobes along each
// cascade's few ray directions (cascade 0 has only 4). Real glow from an
// area light is smooth wherever nothing blocks it, so a Gaussian blur of the
// fluence over a few texels removes them and loses nothing a viewer would
// miss: the edges of glow shadows soften a little, as they would behind
// a real soft light. A 2D Gaussian is the product of two 1D ones, so it runs
// as an x pass and a y pass: 2 × (2r + 1) taps a texel instead of (2r + 1)².
// σ is a fixed size on screen (bounce.ts: 10 CSS px, at least 1.5 texels),
// so the halo looks the same at every quality; r = ⌈2.5σ⌉ taps each side
// covers the Gaussian to within 1%. The grid is small (a texel per 2–8 CSS
// px), so this costs little.

const BLUR_MAX_RADIUS = 16; // taps each side (σ up to 6.4 texels)

fn blur(id: vec2u, axis: vec2i) {
  if (any(id.xy >= gi.grid)) {
    return;
  }
  let last = vec2i(gi.grid) - 1;
  let sigma = gi.blurSigma;
  let radius = min(i32(ceil(2.5 * sigma)), BLUR_MAX_RADIUS);
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var k = -radius; k <= radius; k++) {
    let w = exp(-f32(k * k) / (2.0 * sigma * sigma));
    let q = clamp(vec2i(id.xy) + axis * k, vec2i(0), last); // edges: repeat
    sum += w * textureLoad(blurIn, q, 0).rgb;
    total += w;
  }
  textureStore(fluenceOut, id.xy, vec4f(sum / total, 1.0));
}

@compute @workgroup_size(8, 8)
fn gi_blur_x(@builtin(global_invocation_id) id: vec3u) {
  blur(id.xy, vec2i(1, 0));
}

@compute @workgroup_size(8, 8)
fn gi_blur_y(@builtin(global_invocation_id) id: vec3u) {
  blur(id.xy, vec2i(0, 1));
}
