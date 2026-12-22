# 0046 · A hole is a shadow turned round

## Context

Everything the engine lit stood on the page. Fields, switch tracks, grooves and trays go the other way, and pages draw them with an inset `box-shadow` that stays where it is when the light moves. An element with a `data-depth` below 0 was lower than what it is in, and simply not lit.

## Options

1. March a ray from each point through a height field, as a 3D engine would.
2. Darken a band along the edges that face the light.
3. Use the shadow the opening would cast on the floor as the light that gets in.

For how to ask for it: a new attribute (`data-inset`), or the depths that already exist, going on below 0.

## Decision

3, with a `data-depth` below 0. A ray from the floor to the light leaves through the opening exactly where a slab as large as the opening would stop it. So the function that draws every shadow draws this too, with soft edges, lamps, the sky and letters, and one more slab in the loop costs what one slab costs. A height field (1) needs resolution the lighting texture doesn't have at a 4 px wall. A band (2) is right for a sun and wrong for a lamp, a corner and a knob.

Heights already add up, and hover, press, variables and the bindings already carry a number, so none of them needed to change.

## Consequences

- The rule that the highest surface is the one seen has an exception. What a hole is cut into covers it and is higher; it is passed over because it comes before the hole in the page and is no higher than its rim.
- How deep a hole is rides on the slab's opacity, which a hole has no use for. Nothing was added to what the shadow loops read, and a page without holes is as fast as before.
- The shader comes with a page's first hole (0.7 KB gzip), like the other parts.
- Without WebGPU an inset `box-shadow` gives the same picture from the same numbers, but for letters, for which CSS has nothing.
- A hole has straight walls and a flat floor. No bowls, no slopes.
