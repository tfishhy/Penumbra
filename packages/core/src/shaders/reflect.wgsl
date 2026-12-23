// A glossy page (roadmap 13.2), loaded once a page sets floor.gloss > 0.
//
// On a polished desk or a wet street, what stands on the surface shows a
// faint mirror image of itself just below it, toward the viewer. The page
// is seen from the front and a little above, so an element h px up has its
// reflection about REFLECT_DROP × h below its own outline (the mirror image
// is as far under the surface as the element is over it, and the eye sees
// the gap between them foreshortened). Real gloss is never a perfect
// mirror: the microfacets spread each reflected ray, so the image blurs in
// proportion to its distance from the surface (1 + REFLECT_BLUR × h px),
// and it fades the same way (half strength at REFLECT_FADE px up).
//
// Each slab above the visible surface at p is tested at the point whose
// reflection lands on p, q = p − (0, REFLECT_DROP × gap), with a soft
// edge as wide as its blur. Its colour is the element's own (its albedo),
// so a white card on a white page leaves no visible reflection, as in life,
// while a coloured button tints the gloss below it. Partly transparent
// elements (glass) reflect in proportion to what they block.
//
// A reflection is specular: light from the element that bounces off the
// surface's top coat, which the element's own shadow (a lack of light
// reaching the surface from the lamp) does not dim. So it goes over the
// overlay's shadows and light c: out = reflection over c, one
// premultiplied colour. Under a card's shadow on a glossy floor, the card's
// pale mirror image shows through, as it does on a polished table.
// Lamps on a glossy page (roadmap 14.2). A lamp hanging over a polished
// desk shows as a soft bright patch: its own mirror image, seen where the
// elements' images are, REFLECT_DROP × its height below where it hangs.
// It is blurred like them, so a high lamp's patch is broad and soft (σ =
// half the lamp's size, at least LAMP_SHEEN_MIN, plus REFLECT_BLUR × its
// height above the surface), in its colour, as strong as gloss ×
// LAMP_SHEEN × its intensity (up to 1). For a bar or panel the patch is
// its nearest point's, so a tube leaves a streak.
const LAMP_SHEEN = 0.35;
const LAMP_SHEEN_MIN = 6.0;

const REFLECT_MAX = 0.45; // a reflection's opacity at gloss 1, touching the surface
const REFLECT_FADE = 64.0; // px of height at which it is half as strong

fn reflected(c: vec4f, p: vec2f, tile: u32, r: Receiver) -> vec4f {
  if (u.gloss <= 0.0) {
    return c;
  }
  var col = vec3f(0.0); // premultiplied reflection colour
  var a = 0.0; // its opacity
  let rim = rimAt(p, tile, r.topZ, r.top); // (what a hole is in is around it, not over it)
  let count = tileCounts[tile] & 0xffffu; // the high bits: lights (bin.wgsl)
  for (var i = 0u; i < count; i++) {
    let index = tileSlabs[tile * MAX_PER_TILE + i];
    let s = slab(index);
    let gap = s.params.y - rim;
    if (gap <= 0.5 || s.params.w < 0.0 || isOutside(s)) {
      continue; // at or below the surface seen here, or in a list that p isn't
      // in: nothing to reflect
    }
    let q = p - vec2f(0.0, REFLECT_DROP * gap);
    let local = toLocal(s, q - slabCenter(s));
    let sd = sdRoundedBox(local, s.rect.zw, cornerRadius(s, local));
    let blur = 1.0 + REFLECT_BLUR * gap;
    var cover = 1.0 - smoothstep(-blur, blur, sd);
    if (FRAME && s.mask >= 0) {
      // An alpha- or text-shaped element mirrors its shape, not its box:
      // a heading leaves its letters, not a pale plate (the mask blurred
      // as much as the box's edge would be).
      cover = maskCover(s.mask, local, s.rect.zw, 0.5 * blur);
    }
    if (cover <= 0.0) {
      continue;
    }
    let k = u.gloss * REFLECT_MAX * cover * s.params.w / (1.0 + gap / REFLECT_FADE);
    // Nearer reflections go over farther ones; overlapping ones are rare
    // and faint, so plain "over" in tile order is close enough.
    col = lookOf(index).rgb * k + col * (1.0 - k);
    a = k + a * (1.0 - k);
  }
  for (var li = 0u; li < u.lightCount; li++) {
    let l = lightAt(li, p);
    let gap = l.geom.z - r.topZ;
    if (lightKind(l) != KIND_POSITIONED || gap <= 0.0 || l.color.w <= 0.0) {
      continue;
    }
    let drop = vec2f(0.0, REFLECT_DROP * gap);
    let d = p - (lightPoint(l, li, p - drop) + drop);
    let sigma = max(l.params.z * 0.5, LAMP_SHEEN_MIN) + REFLECT_BLUR * gap;
    let k = u.gloss * LAMP_SHEEN * min(l.color.w, 1.0) * exp(-dot(d, d) / (2.0 * sigma * sigma));
    if (k > 0.002) {
      col = l.color.rgb * k + col * (1.0 - k);
      a = k + a * (1.0 - k);
    }
  }
  return vec4f(col + c.rgb * (1.0 - a), a + c.a * (1.0 - a));
}
