# 0061: Light held back on words without WebGPU, and one hash for both renderers

## Context

Two of the largest differences left between the renderers, over 117 scenes:

- **Light on a card's face.** By night a dark page has the lamps' light added to it, and hazy air is light in front of everything. The shader holds what it adds to a face to what the words on it bear (`glowCap`, 4.5:1). The CSS fallback added all of it: a muted card by a lamp was 79 where WebGPU has 50, and its words were lost in it.
- **Leaves.** Each gap's place comes from a hash of its cell, `fract(sin(x) · 43758)`. That is made of just the digits that differ between 32 and 64 bits, and between the `sin` of one GPU and the next. So everyone had leaves of their own (39 levels off by night on a light page), and a picture of a page didn't show the visitor's.

## Options

For the faces:

1. **A veil over each card** that takes the excess off again. It would lie over the words as well.
2. **No light on cards with words.** They would be black among lit neighbours.
3. **Holes in the light, not cut through,** which let `cap / L` of it by, `L` what gets there.

For the leaves:

1. **The picture of the pattern as a texture,** for both. A load, and a size for it.
2. **A hash of whole numbers.** WGSL and JavaScript have the same 32-bit multiplication (`Math.imul`), and it is exact in both.

## Decision

Option 3 for the faces, option 2 for the leaves.

- `holdBack` (`css-inner.ts`) works out `L` for each face with words, from the lamps, the haze and how dark the night is. Round a lamp the hole is a gradient about it, so the light is held where it is too much and nowhere else. By other lights it is as deep all over as it has to be at the brightest point.
- What stands on such a card and bears more has the rest put back.
- The same mask goes over the lit air, by day too.
- The caps are worked out once for each reading of the page, and anew when a class changes on something lit, or a transition of a colour ends.
- The leaves repeat after 16 cells in both renderers, and after 6 of the coarser noise that thins them out. The seed is the one of 400 with the most even spread.

## Consequences

- Haze by night on a dark page: 4.4 → 3.8 levels off, 1.4 % → 0.4 % of the px far off. Leaves: 39.5 → 3.0 and 15.4 → 1.4 by night.
- Pages with leaves have them elsewhere than before.
- Up to 48 holes more in a mask, only for faces that get too much, and only on the part of the page that is drawn.
- Light that goes with the cursor isn't held back, as cutting it would paint a layer at each move.
