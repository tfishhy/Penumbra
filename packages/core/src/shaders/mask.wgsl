// Shadows of alpha shapes: appended once a page has one (common.wgsl explains
// the atlas).
// A shape takes 1, 2 or 4 cells side by side: `slot` is its first cell
// + 32·log2(cells), + 128 if it shows only as its shape (maskCode, SHAPE_ONLY in
// src/mask.ts).
fn maskCells(slot: i32) -> f32 {
  return f32(1 << u32(slot / 32 % 4));
}
// CSS px per texel of level 0, the coarser way, for a shape of half size
// `half`.
fn maskTexel(slot: i32, half: vec2f) -> f32 {
  return max(2.0 * half.x / maskCells(slot), 2.0 * half.y) / 128.0;
}

// Level `level` of the atlas at uv, smooth: weighed by a cubic B-spline over
// 4 × 4 texels. Between texels the sampler goes in straight lines, and in the
// coarse levels, whose texels are as wide as the blur, those showed: a wide
// halo came out in blocks. Each axis has the weights w0…w3 (they add up to 1);
// the sampler reads two neighbours at once, in the ratio of their weights,
// from a point between them, so 2 × 2 reads are enough.
fn maskSmooth(uv: vec2f, level: f32) -> f32 {
  let size = vec2f(textureDimensions(maskAtlas, u32(level)));
  let x = uv * size - 0.5; // in texels, whole at their centres
  let i = floor(x);
  let f = x - i;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let w3 = f * f * f / 6.0;
  let low = w0 + w1;
  let high = 1.0 - low;
  let a = (i - 0.5 + w1 / low) / size;
  let b = (i + 1.5 + w3 / high) / size;
  return low.y * (low.x * textureSampleLevel(maskAtlas, maskSampler, a, level).a
      + high.x * textureSampleLevel(maskAtlas, maskSampler, vec2f(b.x, a.y), level).a)
    + high.y * (low.x * textureSampleLevel(maskAtlas, maskSampler, vec2f(a.x, b.y), level).a
      + high.x * textureSampleLevel(maskAtlas, maskSampler, b, level).a);
}

// How much of the shadow of mask `slot` covers `local` (relative to the
// shadow's centre, in the slab's frame), for a shadow of half size `half`.
fn maskCover(slot: i32, local: vec2f, half: vec2f, sigma: f32) -> f32 {
  let t = local / (2.0 * half); // the element's box spans −½ … ½
  let texel = maskTexel(slot, half);
  // Past the slot's padding, or as far from the box as no blur reaches.
  if (any(abs(t) >= vec2f(1.0)) || any(abs(local) > half + 3.0 * sigma + texel)) {
    return 0.0;
  }
  let cells = maskCells(slot);
  let first = slot % 32;
  let inSlot = (0.5 + 0.5 * t) * vec2f(cells, 1.0); // the box covers its middle half
  let uv = (vec2f(f32(first % 4), f32(first / 4)) + inSlot) * vec2f(0.25, 0.125);
  // Which level blurs by sigma: one with texels T wide is averaged over them
  // (a box, σ = T/√12) and then by the spline (σ = T/√3), 0.645 T in all, so
  // T = 1.55 sigma. Between two levels, a mix of both.
  let lod = min(log2(max(1.55 * sigma / texel, 1.0)), 6.0);
  if (lod <= 0.0) {
    return textureSampleLevel(maskAtlas, maskSampler, uv, 0.0).a; // as sharp as it is
  }
  let level = min(floor(lod), 5.0);
  var fine: f32;
  if (level == 0.0) {
    fine = textureSampleLevel(maskAtlas, maskSampler, uv, 0.0).a;
  } else {
    fine = maskSmooth(uv, level);
  }
  return mix(fine, maskSmooth(uv, level + 1.0), lod - level);
}

// Level `lod` of the shape at `local`, as the sampler has it.
fn maskUv(slot: i32, local: vec2f, half: vec2f) -> vec2f {
  let first = slot % 32;
  let inSlot = (0.5 + 0.25 * local / half) * vec2f(maskCells(slot), 1.0);
  return (vec2f(f32(first % 4), f32(first / 4)) + inSlot) * vec2f(0.25, 0.125);
}
fn maskRead(slot: i32, local: vec2f, half: vec2f, lod: f32) -> f32 {
  return textureSampleLevel(maskAtlas, maskSampler, maskUv(slot, local, half), min(lod, 5.0)).a;
}

const DEPTH_BLUR = 6.0; // CSS px

// The signed distance to an alpha-shaped slab's outline at `local`, where its
// box's is sdCss, for the test of which surface a pixel is on (receiverAt).
// `deep`: how far inside is wanted, not only whether (it takes more reads).
fn maskDistance(s: Slab, local: vec2f, sdCss: f32, pxPerCss: f32, deep: bool) -> f32 {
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
  let texelCss = maskTexel(s.mask, s.rect.zw);
  if (sdCss > texelCss) {
    return sdCss; // outside of the element's box: at least as far from the shape
  }
  let width = max(texelCss, 2.0 / pxPerCss);
  let inward = min(0.35 * texelCss, 0.5 / pxPerCss);
  let alpha = maskCover(s.mask, local, s.rect.zw, 0.0);
  var off = (0.5 - alpha) * width;
  if (alpha > 0.01 && alpha < 0.99 && texelCss * pxPerCss > 1.5) {
    // A texel is several px here, and in straight lines from one to the next an
    // edge that slants goes up in steps. Smoothed over its neighbours it doesn't:
    // the edge is then a bell curve of σ = 0.645 texels (maskCover), so a share c
    // of it is σ·Φ⁻¹(c) from its middle. That rounds off a tip and thins out a
    // fine stroke: where the two are far apart, it is one of those, and is left.
    let sigma = 0.645 * texelCss;
    let c = clamp(maskSmooth(maskUv(s.mask, local, s.rect.zw), 0.0), 0.01, 0.99);
    let even = -sigma * log(c / (1.0 - c)) / 1.7;
    let straight = (0.5 - alpha) * texelCss;
    off = mix(even, off, smoothstep(0.2, 0.4, abs(even - straight) / texelCss));
  }
  var shape = off + inward;
  if (alpha > 0.99) {
    // How deep inside. That it is well inside matters to every page: without
    // it all of a shape was as near its edge as a texel, and the composite
    // shaded all of it once more.
    if (deep) {
      // For what shows along an edge (paper's glow, acrylic's), from the shape
      // blurred by σ: t px in from a straight edge that covers Φ(t/σ), the bell
      // curve's share up to there. Turned round, with Φ⁻¹(c) ≈
      // ln(c / (1 − c)) / 1.7, it is good to about 3 σ, and smooth.
      let c = clamp(maskCover(s.mask, local, s.rect.zw, DEPTH_BLUR), 0.5, 0.997);
      shape = min(shape, -DEPTH_BLUR * log(c / (1.0 - c)) / 1.7);
    } else if (maskRead(s.mask, local, s.rect.zw, log2(max(DEPTH_BLUR / texelCss, 1.0))) > 0.995) {
      // One read of a coarse copy: by a texel of that, all of its neighbours
      // are inside.
      shape = -DEPTH_BLUR;
    }
  }
  // Outside the element's box the shape is at least as far as the box.
  // The mask alone says half its width however far away it is, which
  // marked every texel of a bevelled card with an icon on it MIXED, and
  // edgeCells (bin.wgsl) counts on distances being real.
  return select(shape, max(shape, sdCss), sdCss > 0.0);
}
