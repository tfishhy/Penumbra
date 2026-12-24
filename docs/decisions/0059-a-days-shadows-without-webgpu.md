# 0059: A day's shadows without WebGPU

## Context

By day a shadow without WebGPU was a `box-shadow`: one darkness all round the element, its light's `strength`. The comparison of the two renderers showed three things that one number can't say:

- **Where the light ends.** A card half in a spotlight had its shadow all round it. Beside the cone the page is in the shade already, so there it was twice as dark (69 on a page of 115). A wide card under the cursor had a dark ring round it, far beyond the reach of that light.
- **What else shines.** With WebGPU lights fill each other's shadows: each supplies the share `w / (1 + Σ w)`, `w = s / (1 − s)`. Without it two lamps of strength 0.5 each threw a shadow of 0.5, where it should be a third.
- **Other shapes.** Cut-outs (`clip-path`, `mask`) had shadows of suns, skies and lamps with a place only. The cursor, tubes, panels at the screen's edge gave them none.

## Options

1. **Take the darkness at another point,** or on average. Tried for the cursor: too little beside the light (219 where WebGPU has 171), or too much far from it.
2. **Draw every shadow in a layer** with the light as its mask. Right everywhere. In software a frame in which the cursor moves took 28 ms instead of 18, on a page of 24 cards.
3. **A layer where it shows, a `box-shadow` elsewhere.**

## Decision

Option 3.

- Spotlights and beams have the layer of ADR 0058 by day too, cropped to the cone.
- What the light doesn't reach isn't masked but painted over, in white of `1 − E`: the layer is multiplied with the page, so that leaves `E` of the shadows, exactly as a mask would. The mask was all that the layer cost: 27 ms a frame with it, 20 without, and 20 for the old `box-shadow`.
- A lamp with a `radius`, and the cursor, have one as large as their light, which moves with them. Only elements more than 0.3 of the radius to a side are in it: a smaller one has about the same light all round, and keeps its `box-shadow`. A usual grid of cards costs what it did.
- The darkness of every shadow is the light's share among the others (`filledBy`, the fallback's `combineShadows`).
- The shade beside several cones is one picture of the shader's sum (`missingAt`), not a cut for each.
- A cut-out's shadows are drawn once for each light, moved, enlarged and blurred, inside of an SVG mask that has the picture of the cone. They ask the renderer where a lamp is (`Lamps` in `css-layers.ts`), as everything else does.
- What stays with the screen itself (fixed, sticky) keeps a `box-shadow`: the layers scroll. What lies over a shadow and casts its own elsewhere (a cut-out, a dialog) still has its place in the layer, so nothing falls on it.
- **Under a header that stays,** such a layer has a white sheet in it that is fixed to the screen and cut to the header. The layer is multiplied with the page, so white takes the shadows off the header, and nothing is written as the page scrolls.

## Consequences

- By day the two renderers are within 5 levels on average for each kind of light on a page of settings; px that are more than 25 off: 0.7 % or less, with up to 3.9 before.
- Shadows of a sun beside a lamp without a `radius` are lighter than they were without WebGPU, by a third at strength 0.4 each. That is how they always looked with it.
- Towards the evening the day's shade is a share of a room that is darker already, `(1 − n)(1 − k) / room`. It was `(1 − n)(1 − k)`: beside a spotlight at a night of 0.3 the page was 12 levels too bright on average, and is within 5 now.
- A sun under some 32° has such a layer too: its shadows are longer than the usual gap between two cards, and as a `box-shadow` lay on the next one's face. With a page's own `transition` on `box-shadow` they don't glide any more when a card rises.
- A cut-out in a layer has a sheet of its own there, cut by its own `clip-path` or `mask`.
- What draws the colour of lights (`css-tint.ts`, `css-tint-cuts.ts`) is loaded with the first coloured one, which made the room for this: the fallback is 30.48 KB, from 30.78. The colour comes a moment after the shadows.
- Lights with a pattern keep their `box-shadow` under such a header: the header would show the pattern of the cards that pass under it.
