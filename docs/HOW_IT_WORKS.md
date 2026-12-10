# How it works

How Penumbra's lighting works, written to be explained out loud. Each section is the idea, a diagram in words, and the key formula. A section is added after each phase of `docs/LIGHTING_ROADMAP.md`. Decisions and their trade-offs are in `docs/decisions/`.

## The frame in one paragraph

1. Every `[data-depth]` element becomes a *slab*: a rounded rectangle at a height above the page.
2. A compute pass sorts slabs into 16 px screen tiles, so each pixel only looks at the slabs that can affect it.
3. A fragment pass shades every pixel:
   - **darken:** soft shadows (an analytic blurred rounded box per light and slab);
   - **lighten:** rim highlights and sheen from each material;
   - **veil:** coloured bounce light from glowing elements, if there are any.
4. The result is one premultiplied colour, drawn on a transparent canvas laid over the page. The page's own pixels are never read.

## Glow: bounce light from emissive elements (Phase 0)

**The idea.** An element with `data-material="emissive"` is a light source. Its light spreads over the page and the elements beside it, and tall elements block it. We need, for every point of the page, how much light arrives from all directions: the *fluence*.

**Diagram in words.**
```
scene texture (emission + height per 4 px cell)
   → radiance cascades: rays from probes, near rays short and dense,
     far rays long and sparse; each cascade merges the one above it
   → fluence: light arriving at each cell, averaged over all directions
   → blur (x pass, y pass): smooths cascade artifacts
   → veil: each pixel samples the fluence and lays the glow's colour over itself
```

**Radiance cascades.** Tracing many rays from every pixel is too slow. Two observations save it:
- near a probe, light changes quickly with position but slowly with direction;
- far away, the opposite holds.

So cascade *i* places probes every 2^i cells and casts 4·2^i rays, each covering only the distance interval [2^i − 1, 2^(i+1) − 1). Every cascade then costs about the same, and together they cover the whole reach. A ray that finds nothing in its interval continues with what the next cascade up saw in the same direction (bilinear between its 4 nearest probes).

**Falloff.**
```
weight(t) = (1 − t²/reach²)² × 1 / (1 + (t / t0)²),   t0 = 0.22 × reach
```
The first factor is a window that ends the glow smoothly at `reach`. The second is the inverse-square fade of a light standing a height t0 above the page: full strength close in, then 1/t². Without it, light in a flat 2D world fades only as 1/t, which left a long, muddy wash.

**Smoothing.** A cascade only has a few ray directions, and its intervals end abruptly. Both show up as faint rings and star-shaped lobes. A Gaussian blur (σ = 10 CSS px, so the same at every quality) removes them. It runs as an x pass then a y pass, because a 2D Gaussian is the product of two 1D ones: at medium, 2 × 13 taps instead of 169.

**Veil.** The canvas can only be laid *over* the page. To tint a white card orange, we lay the glow's hue over it with an opacity that grows with the light's brightness:
```
β = 1 − exp(−gain × luminance(fluence))
out = page × (1 − β) + hue × β
```
That is linear for faint light and saturates smoothly near the emitter. The hue is the fluence divided by its brightest channel, so the colour stays the emitter's own.

**The emitter itself.**
- It shows its own CSS colour: no highlights, and no veil on its face.
- It casts no shadow: its own light fills where the shadow would fall.
- Its anti-aliased edge pixels take the veil, so that one-pixel ring isn't darker either.

**How we know it looks right** (`apps/dev/e2e/glow.spec.ts`):
- hue within 10° of the emitter's along a line outward;
- brightness rising pixel by pixel up to the edge;
- the face equal to its CSS colour;
- a bloom past the edge;
- curvature (second difference) below a limit: rings would make spikes;
- text contrast inside the glow above 7:1 in both themes.

## Haze and stained glass (light effects)

**Haze** makes a light visible in the air. For each pixel, march 16 steps toward the light, asking at each step: "is a slab standing here, higher than my surface?" The glow is the light's brightness times the share of clear steps, weighted toward the near ones. Behind a tall card most steps are blocked, so a dark shaft streams away from the light. This is screen-space light scattering (GPU Gems 3, ch. 13), using slabs instead of an occluder image. Air light changes slowly, so this march runs once per 4×4 CSS px cell in its own small pass, not per pixel; each cell also stores the height it was marched for, and a pixel blends only the cells marched for its own surface, so a card's top doesn't borrow the page's haze. A second tiny pass blurs those cells (again only among cells of the same height), which removes the grain the march's random offsets leave and softens the shafts' edges. A sun lights all the air evenly, so its haze is kept faint: an even veil only greys out a dark page, and what reads as god rays is the contrast between lit air and the shafts.

**Stained glass.** A glass slab lets through `transmission × hue` of the light, per colour channel, so its shadow takes its colour. One canvas has a single alpha, though, so a colour shadow is written as two layers: a grey darken by the brightest channel, plus a colour "over" whose opacity is 1 − min(t), where t is the per-channel filter. On a white page this is exact.

Both effects are compiled out (WGSL `override` constants) on pages that don't use them.
