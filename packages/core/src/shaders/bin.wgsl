// Penumbra tile binning (compute).
//
// One invocation per screen tile. It walks every slab and records the
// indices of those whose influence box overlaps the tile, so the shading
// pass only loops over slabs that can matter for its pixels. Slabs whose
// influence lies entirely off-screen land in no tile: that is the culling,
// done here on the GPU, so scrolling costs the CPU nothing.
//
// Cost: tiles × slabs box tests (e.g. 3,600 × 100 for 720p), tiny next to
// the per-pixel shading it saves. If a tile ever holds more than
// MAX_PER_TILE slabs the extra ones are dropped (their shadows would be
// missing in that tile). That is far beyond realistic UI density; see ADR 0002.

@group(0) @binding(2) var<storage, read_write> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read_write> tileSlabs: array<u32>;
// Each slab's influence box (document CSS px: lo.xy, hi.xy), written by
// box_main once per frame and read by every tile in bin_main.
@group(0) @binding(4) var<storage, read_write> slabBoxes: array<vec4f>;

// Pass 1: one invocation per slab. A slab's influence box depends only on
// the slab and the lights (every light's shadow at the extreme gaps; see
// influenceBox in common.wgsl), not on the tile, so it is worked out once
// here rather than once per tile: with L lights, T tiles and S slabs that
// is S × L shadow bounds instead of T × S × L (roadmap 14.1).
@compute @workgroup_size(64)
fn box_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u.slabCount) {
    return;
  }
  slabBoxes[id.x] = influenceBox(slabFrameAt(id.x));
}

// Pass 2: one invocation per tile, reading the boxes.

@compute @workgroup_size(8, 8)
fn bin_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u.tilesX || id.y >= u.tilesY) {
    return; // the dispatch rounds up to whole workgroups
  }
  let tile = id.y * u.tilesX + id.x;

  // This tile's rectangle in document CSS px (see tileBox() in src/tiles.ts).
  let size = f32(TILE_SIZE) / u.pxPerCss;
  let lo = vec2f(id.xy) * size + u.scroll;
  let hi = lo + size;

  var count = 0u;
  for (var i = 0u; i < u.slabCount && count < MAX_PER_TILE; i++) {
    let b = slabBoxes[i];
    if (b.x <= hi.x && lo.x <= b.z && b.y <= hi.y && lo.y <= b.w) {
      tileSlabs[tile * MAX_PER_TILE + count] = i;
      count++;
    }
  }
  tileCounts[tile] = count | (tileLights(lo, hi) << 16u);
}

// Tiled light culling (roadmap 17.4): which lights the tile's pixels need
// to visit, one bit per light, stored above the slab count (≤ MAX_PER_TILE,
// so 16 bits are plenty for each). shade() loops over the set bits only, so
// a light that can't affect the tile costs its pixels nothing at all, not
// even a loop trip: early exits inside the loop don't save time everywhere
// (a software rasteriser such as SwiftShader runs the loop body masked off
// in every lane, so its cost was the trip count, whatever the body skipped).
// Only element lights (data-light, data-backlight) are culled: they light
// nothing past their reach radius (lightFalloff is exactly 0 there) and,
// unlike lamps, have no day pool to account for away from it. At night
// every positioned light also lights the room past its reach (litBounce),
// and a light with glare draws a halo of its own size: those stay in.
fn tileLights(lo: vec2f, hi: vec2f) -> u32 {
  var mask = 0u;
  for (var i = 0u; i < u.lightCount; i++) {
    let l = lights[i];
    let bar = lightShapes[i].bar;
    let radius = l.params.w;
    let element = lightKind(l) == KIND_POSITIONED && bar.w < 0.0;
    if (element && radius > 0.0 && u.night <= 0.0 && lightGlare(l) <= 0.0) {
      // Its reach: the panel's box widened by its radius.
      let len = length(bar.xy);
      var half = abs(bar.xy);
      if (len > 0.0 && bar.z > 0.0) {
        half += abs(vec2f(-bar.y, bar.x)) * (bar.z / len);
      }
      let rlo = lightPos(l) - half - vec2f(radius);
      let rhi = lightPos(l) + half + vec2f(radius);
      if (rlo.x > hi.x || lo.x > rhi.x || rlo.y > hi.y || lo.y > rhi.y) {
        continue; // out of its reach: leave it off
      }
    }
    mask |= 1u << i;
  }
  return mask;
}
