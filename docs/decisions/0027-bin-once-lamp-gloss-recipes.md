# 0027 · Binning once, lamps on gloss, and recipes

## Context

Phase 13's cost study (13.5) found binning walked every light for every element in every tile, so a page with a few backlights doubled its binning time. The glossy floor reflected elements but not the lamps over it, and had no fallback. React's `<Depth>` lagged the attributes Phases 12–13 added, and nothing showed how to compose the tools into a mood.

## Options

1. **Binning:** (a) cache each slab's influence box in workgroup shared memory per tile; (b) a separate compute entry that writes every slab's box once per frame into a storage buffer, read by binning.
2. **A lamp on gloss:** (a) a Phong/Blinn highlight, which needs a view direction; (b) the lamp's own mirror image, dropped and blurred by the same model as the elements' reflections.
3. **Gloss without WebGPU:** (a) a second fixed layer drawing reflections; (b) one more box-shadow per element in its own background colour.
4. **Recipes:** (a) helper functions per mood; (b) plain `createScene` options plus attributes, on one shared page.

## Decision

1b, 2b, 3b, 4b.
- **Boxes once (1b):** shared memory still recomputes per workgroup (per tile); a buffer written once per frame makes binning cost independent of the number of lights. Binning in the effects scene fell from 38.7 to 4.0 ms (software).
- **Mirror image (2b):** the page has no view vector, and one model for every reflection keeps lamps and elements consistent. Making the recipes showed text-shaped headings reflected as plates; reflections now read the element's mask.
- **Box-shadow (3b):** the fallback stays one stylesheet with no layout reads; elements with no background reflect nothing.
- **Plain options (4b):** the product is tools, not presets; a recipe a developer can read and change line by line teaches the tools.

## Consequences

- One storage buffer of 16 B per slab; binning cost now scales with tiles × elements only.
- On a glossy page lamps leave soft patches; shaped elements reflect their shape (WebGPU), nothing (fallback, transparent).
- `<Depth>` has `hover`, `press`, `shape`, `light`, `backlight`.
- `docs/recipes.md` and `apps/dev/recipes.html` (five moods). Core 29.68 KB gzip: 0.32 KB of headroom, so room in the core is the next phase's first engineering item.
