# 0008 — Haze (light shafts) and stained-glass shadows

- **Status:** accepted
- **Date:** 2026-12-10
- **Milestone:** lighting work after M5 (docs/LIGHTING_ROADMAP.md)

## Context

The owner asked for new kinds of light, beyond shadows and highlights. Two effects give a page a lot of atmosphere for little cost:
- light that is visible in the air, with shafts behind raised elements;
- glass that colours the light passing through it.

Both have to fit the engine's model: one fragment pass shades each pixel from the slab lists of its tile, and the result is a single premultiplied overlay colour.

## Options

**Haze.**
1. A column model: each pixel's glow is the light's brightness times how much of the column of air above it is lit. Cheap, but the shafts came out faint. The e2e shaft test failed: gain 19 against 21.8 needed.
2. Screen-space light scattering (Mitchell, GPU Gems 3 ch. 13): march from the pixel toward the light, asking at each sample whether a slab higher than the pixel's surface stands there. Classic and robust. Cost: 16 samples × the tile's slab list per pixel.
3. A shadow-volume ray march in 3D: correct, but far too expensive per pixel.

**Coloured glass.**
1. Per-channel visibility everywhere: simple, but it cost ~35% more shading time on SwiftShader.
2. Per-channel only for glass slabs, with a scalar fast path for opaque ones.

## Decision

- **Haze: option 2.** The occluders are the slabs themselves, found through the tile lists. A slab blocks in proportion to its rise over the pixel's surface (up to `SHAFT_HEIGHT`), so tall elements cut dark shafts and low ones faint ones. Glass blocks per channel, so stained glass throws coloured rays. Samples nearer the pixel weigh more (exp(−2t)).
- **Coloured glass: option 2.** `visibility()` returns a vec3. Glass lets through `transmission × hue`, where the hue is its colour divided by its brightest channel, so grey glass stays neutral. `tinted()` writes a per-channel darken as one premultiplied colour: a grey darken plus a colour "over", exact on a white page.
- **Zero cost when unused.** Both are WGSL `override` constants (`HAZE`, `TINT`). The shading pipelines are compiled per feature set and cached, and switched when lights or slabs change. A page without haze or coloured glass runs the same code as before.

## Consequences

- SwiftShader bench (n = 100, medium): GPU p50 264 ms → 277 ms with both overrides off (from the extra vec3 plumbing). With haze on it is about 370 ms. That is software rendering; the ratio is what matters.
- Up to four shading pipelines can exist. They are created lazily, so most pages compile one.
- A near-black "glass" button (#1d1d1f) must not tint, hence `isTintedGlass`'s min/max < 0.9 threshold.
- An emitter's shadow is partly filled by its own light (ADR 0009). With `TINT` on, that shadow takes the emitter's hue, a consistent extension of the same model.
