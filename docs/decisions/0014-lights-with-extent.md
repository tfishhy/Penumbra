# 0014 · Lights with extent: one representative point

## Context

Phase 2 asked for many new kinds of light: an overhead bar, window light from an edge, a softbox, a neon tube, a spotlight, and elements that glow as real lights. Each has a size and shape. Point lamps already had a `size` that sets the penumbra. The engine must stay within budget (≤ 4 ms at medium on integrated GPUs), and pages that use none of these lights must pay nothing.

## Options

1. **Sample the light's area** (several shadow evaluations per light per pixel, or a stochastic integral with denoising). Correct soft shadows from any shape, but 4–16× the shadow cost per light.
2. **A separate code path per kind** (bar, panel, tube...). Each would be exact for its shape, but the shader would grow, and so would the binning and haze code.
3. **The representative point** (as in real-time area lights for games): light each pixel from the nearest point of the light's shape, and let the light's size set a PCSS-like penumbra (`size × gap / (height − z)`).

## Decision

Option 3, with one shape record per light: an oriented rectangle, with a centre, a half-length vector `along` and a half width. A point is 0 × 0, a bar or tube is a segment, and a panel is a rectangle. `lightPoint()` clamps the pixel onto it, and the shadow, highlights, falloff and haze all use that point.

The shapes live in a separate uniform array (binding 12, two vec4s per light). The second vec4 holds a spotlight's cone. The bar's spare w holds a spotlight's inner cosine, or an element light's owner slab, negated.

It all compiles in only under the `SHAPED` override. `SPOT` and `SKY` gate the cone and the sky gradient the same way.

Element lights (`data-light`) are area lights built by the shadow pass from the slab list. They sit 40 px above the element's top, and the element is excluded from its own light's shadows.

## Consequences

- One code path serves overhead, edge, area, tube and element lights. Each kind is mostly packing code, and there's a CPU twin of each for the unit tests.
- Contact-hardening comes for free: low elements keep crisp shadows under a softbox, and high ones blur.
- Not exact for wide panels. The penumbra is a disc-like blur, not a true 2D integral, so the shape of a very elongated softbox's penumbra is approximate. This is acceptable for softboxes under about 3:1.
- No cost for pages without such lights: 379.8 ms with `SHAPED` off vs 377 before; the always-compiled version cost 5%.
- Element lights count toward the 8 lights, after the app's own. They have no haze, and the CSS fallback ignores them, as it ignores every positioned light.
