// Haze's passes: appended to common.wgsl + shadows.wgsl once a page has
// haze (shadows.wgsl explains the technique), with hazeAt, which reads
// the result back while shading.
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
  let count = tileCounts[tile] & 0xffffu; // the high bits: lights (bin.wgsl)
  var lists = 1u; // the lists q is in, as `boxes` in shadows.wgsl has them for the pixel
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    let rise = s.params.y - z;
    if (LISTS) {
      let code = u32(s.params.z / 512.0);
      if (((lists >> (code & 31u)) & 1u) == 0u) {
        continue; // hidden by its list
      }
      let own = (code >> 5u) & 31u;
      if (own != 0u) {
        let at = toLocal(s, q - slabCenter(s));
        if (sdRoundedBox(at, s.rect.zw, cornerRadius(s, at)) < 0.0) {
          lists |= 1u << own;
        }
      }
    }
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
    let opacity = max(s.params.w, 0.0); // (below 0: a hole, well.wgsl)
    var block = vec3f(opacity);
    if (TINT && opacity < 1.0) {
      block = blockedBy(index, opacity);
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
  let rim = rimAt(p, tile, z, r.top); // (what a hole is in is around it, not over it)
  let noise = hazeNoise(floor(p / HAZE_CELL));
  var air = vec3f(0.0);
  for (var li = 0u; li < u.lightCount; li++) {
    let l = lightAt(li, p);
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
    if (isBeam(li)) {
      // The beam seen in the air: as bright as where it lands. airLight's
      // fading from a lamp's height is undone, since beamReach has a
      // beam's own. Its brightness counts too: the air is where a beam is seen.
      let h2 = l.geom.z * l.geom.z;
      reach *= l.color.w * beamReach(li, p, lp) * (h2 + dot(p - lp, p - lp)) / h2;
    }
    if (reach > 0.0) {
      air += airLight(p, rim, l, lp, reach, noise);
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

// Cells are HAZE_CELL × HAZE_CELL CSS px (shadows.wgsl explains why).
const HAZE_CELL = 4.0;

// The air light at p over a surface at height z, with the beam's dust.
fn hazeAt(p: vec2f, z: f32) -> vec3f {
  let air = hazeCells(p, z);
  if (u.dust <= 0.0) {
    return air;
  }
  return air * (1.0 + DUST_GAIN * u.dust * dustAt(p, u.dustTime));
}

// Dust in the beam: motes are specks of the haze's own light, so a mote is
// only lit where the air is (the beam), and only as brightly: the air light
// times DUST_GAIN at a mote's centre. Seen out of focus they are soft
// dots a few px across, not points.
//
// The motes come from a grid of DUST_CELL px cells in document space (so
// they stay with the page while scrolling): each cell holds one mote, or
// none (DUST_EMPTY of them), at a random spot. Every mote drifts on its
// own: a slow fall and a wander of DUST_WANDER px along two sines at its
// own frequencies, so no two move together, and it twinkles as it turns.
// The wander and radius stay under half a cell, so only the 3×3 cells
// around p can reach it.
const DUST_GAIN = 14.0;
const DUST_CELL = 44.0; // CSS px
const DUST_EMPTY = 0.45; // share of cells without a mote
const DUST_WANDER = 10.0; // CSS px
const DUST_FALL = 3.0; // CSS px per second, downward
const DUST_RADIUS = 3.5; // CSS px, the largest mote's (the least: 0.5×)

// Three random numbers in [0, 1) for a cell (a small integer hash).
fn dustHash(cell: vec2i) -> vec3f {
  var h = vec3u(bitcast<vec2u>(cell), 0u) * vec3u(1597334673u, 3812015801u, 2798796415u);
  h = (h.x ^ h.y ^ h.z) * vec3u(1597334673u, 3812015801u, 2798796415u);
  return vec3f(h >> vec3u(8u)) / 16777216.0;
}

fn dustAt(p: vec2f, t: f32) -> f32 {
  // The whole field falls slowly; each mote wanders around its spot.
  let q = p - vec2f(0.0, DUST_FALL * t);
  let home = vec2i(floor(q / DUST_CELL));
  var sum = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let cell = home + vec2i(dx, dy);
      let h = dustHash(cell);
      if (h.z < DUST_EMPTY) {
        continue;
      }
      let k = (h.z - DUST_EMPTY) / (1.0 - DUST_EMPTY); // 0..1: size and pace
      let f = 0.07 + 0.11 * h.xy; // Hz, its own
      let wander = DUST_WANDER * vec2f(sin(6.2832 * f.x * t + 40.0 * h.y), sin(6.2832 * f.y * t + 40.0 * h.x));
      let at = (vec2f(cell) + 0.25 + 0.5 * h.xy) * DUST_CELL + wander;
      let r = DUST_RADIUS * (0.5 + 0.5 * k);
      let d = length(q - at) / r;
      let twinkle = 0.55 + 0.45 * sin(6.2832 * (0.2 + 0.3 * k) * t + 20.0 * h.x);
      sum += exp(-2.0 * d * d) * twinkle;
    }
  }
  return sum;
}

// The air light at p over a surface at height z: bilinear over the 4
// nearest cells, counting only those marched for the same height.
fn hazeCells(p: vec2f, z: f32) -> vec3f {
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
