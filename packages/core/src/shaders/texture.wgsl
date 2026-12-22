// Surfaces with a grain (data-texture, roadmap 70).
//
// A texture here is no picture but a relief: at each point the surface leans
// a little, by the slope of its bumps, and what lights a leaning card
// (leanLight in shadows.wgsl, and the highlights by its normal) lights the
// bumps. So the grain is seen because of the light: from the side it stands
// out, from straight above it is gone, and it turns as the light moves.
//
// All are in px of the element (toLocal), so they move and turn with it.
// The code packed over params.z (texture-gpu.ts): kind + 5 × size.

fn grainNoise(c: vec2f) -> vec2f {
  // Two numbers, 0..1, for a cell: a sine of its place, far past the point
  // where its digits repeat to the eye.
  let k = vec2f(dot(c, vec2f(127.1, 311.7)), dot(c, vec2f(269.5, 183.3)));
  return fract(sin(k) * 43758.5453);
}

// From the middle of the irregular cell q is in to q, in cells (Worley): one
// point in each square of a grid, shaken, and the nearest of the nine around.
// Not the nearest alone: a mean of them all, each weighing e^(−k·d²), which is
// the nearest but for a soft seam where two are as near. A hard one is
// jagged in light worked out for every other pixel.
const CELL_SHARP = 16.0;
fn grainCell(q: vec2f) -> vec2f {
  let base = floor(q);
  var sum = vec3f(0.0, 0.0, 1e-6);
  for (var i = 0; i < 9; i++) {
    let c = base + vec2f(f32(i % 3), f32(i / 3)) - 1.0;
    let d = q - c - 0.15 - 0.7 * grainNoise(c);
    sum += vec3f(d, 1.0) * exp(-CELL_SHARP * dot(d, d));
  }
  return sum.xy / sum.z;
}

// The slope of a smooth, random relief one bump to a cell (value noise).
// Between four corners a, b, c, d it is a + (b−a)u + (c−a)v + (a−b−c+d)uv, with
// u = x²(3−2x); its derivative is worked out, not sampled.
fn grainSlope(q: vec2f) -> vec2f {
  let i = floor(q);
  let f = q - i;
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = grainNoise(i).x;
  let b = grainNoise(i + vec2f(1.0, 0.0)).x;
  let c = grainNoise(i + vec2f(0.0, 1.0)).x;
  let d = grainNoise(i + vec2f(1.0, 1.0)).x;
  return du * (vec2f(b - a, c - a) + (a - b - c + d) * u.yx);
}

fn grainAt(i: i32, p: vec2f) -> vec2f {
  // The page's own (i = −1), or the slab's.
  var code = u32(u.ground);
  var at = p;
  var s: Slab;
  s.rot = vec2f(1.0, 0.0);
  if (i >= 0) {
    code = u32(slabs[i].params.z / 1048576.0);
    s = slab(u32(i));
    at = toLocal(s, p - slabCenter(s));
  }
  if (code == 0u) {
    return vec2f(0.0);
  }
  let kind = (code - 1u) % 5u;
  let size = array<f32, 3>(1.0, 0.6, 1.8)[(code - 1u) / 5u];
  // How many px one thread, pebble or dent takes, and how steep it is.
  let px = size * array<f32, 5>(5.0, 10.0, 26.0, 9.0, 16.0)[kind];
  let q = at / px;
  var n: vec2f;
  switch kind {
    case 0u: {
      // Linen: threads over and under each other. On every other square of
      // the weave the upright one is on top, and rounded across.
      let over = (i32(floor(q.x)) + i32(floor(q.y))) % 2 == 0;
      let across = 2.0 * fract(q) - 1.0;
      let slub = 0.6 + 0.8 * grainNoise(floor(q)); // no thread is even
      n = 0.32 * slub * select(vec2f(0.0, across.y), vec2f(across.x, 0.0), over);
    }
    case 1u: {
      n = 0.42 * grainCell(q); // Leather: pebbles, each a low dome.
    }
    case 2u: {
      n = -0.36 * grainCell(q); // Hammered: dents, each a shallow bowl.
    }
    case 3u: {
      n = vec2f(0.4 * sin(6.2831853 * q.x), 0.0); // Ribbed: upright ribs.
    }
    default: {
      // Plaster: broad waves of the trowel, with a finer grain on them.
      n = -0.16 * grainSlope(q) - 0.12 * grainSlope(q * 3.7 + 17.0);
    }
  }
  // Finer than the texels light is worked out for, it would only flicker.
  let texels = px * u.pxPerCss;
  return toWorld(s, n) * smoothstep(1.5, 3.5, texels);
}
