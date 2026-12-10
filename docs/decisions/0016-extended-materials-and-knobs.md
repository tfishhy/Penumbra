# 0016 · Extended material terms from one direct-light sum; knobs packed in the material float

## Context

Phase 3 added materials whose looks the existing terms (rim, Blinn–Phong sheen, Fresnel, metal tint, transmission) can't make:
- paper's softly glowing edges;
- acrylic's coloured cut edges;
- velvet's silhouette sheen;
- a holographic film's shifting hue;
- a translucent body's glow.

It also asked for per-element knobs (`data-roughness`, `data-metalness`, `data-transmission`). Two constraints shaped the design:
- a new effect must cost nothing on pages that don't use it;
- the slab record (16 floats) is read for every slab near every pixel, so growing it costs every page.

## Options

**Terms.**
1. A second light loop per extended material: each term iterates the lights itself.
2. Sum the direct light once in the existing loop and derive each term from that sum plus the surface (outline distance, bevel steepness).
3. Precompute per-slab light totals in a compute pass.

**Knobs.**
1. Grow the slab record to 20 floats.
2. Make a material-table entry per distinct knob combination: the table has 16 slots and 14 are used.
3. Pack the knobs into the record's material float.

## Decision

- **Terms: option 2.** The loop adds `direct += colour × intensity × reach × visibility` for every light with a direction. Paper, acrylic and velvet are falloffs in `sd` or `steepness` times that sum. Iridescence and translucency need each light's angle, so they sit inside the loop, next to the sheen. Everything is behind `override MATX`, true only while some slab uses an extended material. The material record grew from 12 to 16 floats; it is a uniform read once per surface pixel, not per slab per pixel.
- **Knobs: option 3.** The float holds index + 16 × (roughness + 64·metalness + 4096·transmission), each knob coded 0 (unset) or 1 + round(v·62). The largest value, about 4.2 M, is below 2²⁴, so it is exact in a float32. The shader takes the index as `u32(look.w) % 16` everywhere, and decodes the knobs (`withKnobs`) only under `override KNOBS`. The CPU applies the transmission knob to the shadow opacity it already packs (`opacityOf`).

## Consequences

- No cost on default pages: the bench is unchanged within the machine's drift (366–389 ms across Phase 3).
- Terms that use the sum see the light at each pixel, not the element's total. A shadow across an acrylic sheet dims its edge glow there, and a velvet card in shadow loses its sheen. The alternative, per-slab totals, would need a reduction pass.
- Knobs are quantised to 63 levels, finer than the eye can tell on a highlight. Only three fit; a fourth knob would need the record to grow, or the table to hold variants.
- Whole-top effects (plastic's broad sheen, iridescence, translucency) lower the contrast of a dark label on the element. A text-aware highlight is left to the text work in Phase 4.
