# 0017 · Phase 4 effects without post-processing passes

## Context

Phase 4 asked for caustics, glossy reflections, bloom, light leaks, embossed text, hover and press, and parallax. Two of them, bloom and reflections, are usually done in screen space: threshold the frame, blur it, add it back; or trace a reflection pass. The engine's budgets argue against more passes:
- ≤ 4 ms GPU at medium on integrated graphics;
- an idle page that draws nothing.

So does the rule that an unused effect costs nothing.

## Options

1. Screen-space passes: a bloom chain (threshold, mip blur, add) and a reflection pass.
2. Analytic terms in the existing shading loop, each behind an override, plus CPU-side or CSS-side solutions where the effect isn't really a lighting term.

## Decision

Option 2, effect by effect:
- **Caustics:** a difference of two tight covers of a glass slab's cast shadow, in the light loop, on glass pages only.
- **Reflections:** gloss reuses the bounce field's veil boost that metal has (`reflect`).
- **Bloom:** one analytic halo per lamp, centred where the highlight peaks (under the lamp), sized by the material there. `BLOOM` override; only pixels near a lamp pay.
- **Light leaks:** already produced by the shadow model; kept by a regression test.
- **Embossed text:** CSS `text-shadow` driven by the key light's direction, not text rasterised into masks.
- **Hover and press:** eased z in the DOM sync, reusing the partial-read path.
- **Parallax:** a sun packed as a viewport-fixed lamp at a finite height, reusing the positioned-light path.

## Consequences

- Default-page GPU time is unchanged within the machine's drift (378–387 ms across Phase 4). No new render passes or textures.
- Bloom covers lamps' highlights only. Lights with extent, and highlights that don't peak under the lamp (sun glints on rims), don't bloom. A frame-wide bloom pass remains possible later if real hardware has room.
- Caustics are a ring of uniform brightness, not a true refraction pattern; the side facing the light isn't brighter.
- Gloss reflections are as soft as the bounce field. A sharp mirror image of a neighbour would need a reflection pass.
- Embossed text overrides an element's own `text-shadow`, which is why it is opt-in.
- Tilt (device orientation) for parallax is left for a real device and its permission prompt.
