// The screen-fixed layer (fixed-layer.ts): two small passes.

// --- 1. Holes in the page's canvas, where a fixed element is on top --------
// Each instance is one rounded box, in canvas px: rect = its middle and half
// size, shape.x = its corner radius. The canvas is multiplied by 1 − cover.
struct Hole {
  rect: vec4f,
  shape: vec4f,
}
struct HoleOut {
  @builtin(position) at: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) box: vec3f,
}
@group(0) @binding(0) var<storage, read> holes: array<Hole>;

@vertex
fn vs_hole(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> HoleOut {
  let hole = holes[i];
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let corner = corners[v];
  let local = corner * (hole.rect.zw + 1.0);
  let px = hole.rect.xy + local;
  // shape.yz: the canvas's size.
  return HoleOut(vec4f(px / hole.shape.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), local, vec3f(hole.rect.zw, hole.shape.x));
}

@fragment
fn fs_hole(in: HoleOut) -> @location(0) vec4f {
  let q = abs(in.local) - in.box.xy + in.box.z;
  let sd = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - in.box.z;
  return vec4f(0.0, 0.0, 0.0, saturate(0.5 - sd));
}

// --- 2. What turns the page's canvas into the whole picture ----------------
//
// Both canvases go over the page with ordinary "over" blending. The page's
// canvas A has already made of the page P
//   P·(1 − aₐ) + Lₐ,
// and what should be there is F's  P·(1 − a_f) + L_f. The layer's own colour
// C and alpha b, laid over A's result, give
//   C + (1 − b)·(P·(1 − aₐ) + Lₐ).
// Both hold for every P if
//   1 − b = (1 − a_f) / (1 − aₐ)   and   C = L_f − (1 − b)·Lₐ.
// A fixed element only takes light from what is below it, so the ratio is at
// most 1; where the element itself is on top, A has a hole (aₐ = 0).
//
// On a dark page a lamp's light is added (Lₐ), and a shadow takes some of that
// away: C would be below 0, which blending can't do. There the layer is made
// exact for one P, the page's own colour, as tinted() does for coloured
// shadows: with R what A made of it and T what it should be, 1 − b is the
// least T / R of the three channels, and C = T − (1 − b)·R. Text in such a
// shadow darkens a little more than it should.
@group(0) @binding(0) var whole: texture_2d<f32>;
@group(0) @binding(1) var below: texture_2d<f32>;
@group(0) @binding(2) var<uniform> ground: vec4f; // the page's colour

@vertex
fn vs_all(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_layer(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let f = textureLoad(whole, vec2i(at.xy), 0);
  let a = textureLoad(below, vec2i(at.xy), 0);
  var keep = min((1.0 - f.a) / max(1.0 - a.a, 1.0 / 255.0), 1.0);
  var color = f.rgb - keep * a.rgb;
  if (min(color.r, min(color.g, color.b)) < 0.0) {
    let is = ground.rgb * (1.0 - a.a) + a.rgb;
    let want = ground.rgb * (1.0 - f.a) + f.rgb;
    let share = want / max(is, vec3f(1.0 / 255.0));
    keep = min(min(share.r, min(share.g, share.b)), 1.0);
    color = want - keep * is;
  }
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0 - keep)), 1.0 - keep);
}
