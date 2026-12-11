# 0029 · Lamp pools by day, a mirror that needs light, and long lights in CSS

## Context

15.5's screenshots ranked what still looked wrong. On a light page a warm lamp beside the default sun tinted the page peach, but its pool was no brighter than the page away from it, and its shadows barely showed; the cursor light was invisible on light pages; glass kept a light outline at night far from any lamp; the CSS fallback drew tube and area shadows as blobs grown on every side.

The overlay can only darken the page (multiply) and lighten it (screen, or an "over" veil). A near-white page has almost no room to get brighter, and screening light over it greys its text.

## Options

1. **A lamp's pool on a light page:** (a) brighten the pool (screen): no headroom, text loses contrast; (b) take the page's colour as the brightest it gets, under the lamp, and dim the page where the lamp's share is missing; (c) a local vignette around each lamp that returns to the page's colour at its radius: a ring, not light.
2. **The pool's shape:** (a) the inverse-square, cosine-weighted law of a point h above; (b) the lamp's reach window when it has a radius, the law otherwise.
3. **The cursor:** (a) leave it out of the pool (the page would jump as the pointer arrives); (b) include it and fade it in and out with the pointer.
4. **The glass rim at night:** (a) scale it by the night room; (b) by the lamps' light reaching the point.
5. **Long lights in CSS:** (a) one point at the shape's nearest point; (b) the GPU's per-axis model as translated box-shadows.

## Decision

1b, 2b, 3b, 4b, 5b.
- By day the page dims by POOL_SHARE (7 %) × the brightest lamp's intensity × the intensity-weighted mean of what each lamp is missing, 1 − pool·visibility, grey. The far page keeps its hue within 8 % of its colour; a lamp's shadow loses its share even inside its pool. Night has its own room, so the dim is blended out by `night`.
- A radius is the developer's stated reach, so it sets the pool; a low lamp's inverse-square pool lit a third of the area asked for and mostly dimmed the page.
- Every positioned scene light has a pool, cursor and window bars included; a sun with `parallax` (packed as a lamp, tagged 1.25) and element lights don't. The cursor fades over 300 ms.
- The Fresnel rim mirrors bright surroundings: at night only the lamps' light, not the sky's fill or the room's floor (they keep the dark readable, they aren't bright).
- On the GPU a shape's nearest point clamps per axis, so a shadow is the element's extent mapped per axis (unchanged over the shape, scaled past its edge): the box translated over a rectangle of offsets. CSS spread covers its short side, translated layers (≤ 6) the rest, each layer's opacity chosen so overlaps total the light's.

## Consequences

- Light pages with a lamp, a cursor or a window bar are a little darker away from the light (≤ 7 %). Two tests that assumed the page beyond a lamp is untouched were adjusted.
- With a lamp and a cursor, the two share one pool share: the lamp's pool reads less while the pointer is far from it.
- The CSS fallback's tube and area shadows are within 17 luma of the GPU's in the lab (were 31–35 off); a shape turned off the screen's axes is approximated along its own axes.
- The pool, the cursor fade and the rim are a few ALU ops and a few lines of JS; bench unchanged within noise (≈ +4 %).
