# 0058: A layer for each light that is cut

## Context

Without WebGPU a light's pattern (blinds, leaves) was a shade over the page, and a shadow a `box-shadow`. By day that is close: both are a share taken from the page. By night the lamps are what lights the room, and what one of them doesn't reach is as bright as the room without that lamp.

- The shade of a pattern lay under the night as well, in the day's colour: navy on a white page, up to 37 levels off on average.
- The shadow of a card half in a spotlight was as dark all round it, so it was darker than the night where there was no light to miss.

## Options

1. **Fit the darkness better.** One number for each light or element can't be right on both sides of a cone's edge, or in a colour the light doesn't have.
2. **Cut the closed parts out of the night's gradients with masks.** A mask is for the whole layer: with two lamps the blinds of one would cut the other's light too.
3. **Give such a light its own part of the night's layer.** In the night's group (ADR 0057) each light is screened over the others, and black adds nothing to a `screen`. So the closed parts and the shadows are painted in black on that light alone.

## Decision

Option 3 (`gateIn` in `css-room.ts`, drawn by `css-pattern.ts`), by night, for lights with a pattern and for every spotlight and beam. On a dark page the light that a night adds is the same layer once more, over the page and fainter.

In each layer what stands on the page comes in the order of its height: the page with the shadows on it, then the faces of what is 10 px up with the shadows on those, and so on, each cut to its outlines with a `clip-path`. A pattern is laid on each of them at its own height, by day as well, so a stripe breaks at a card's edge.

Other lamps keep their `box-shadow`, weighed by the light at the edge where the shadow comes out.

## Consequences

- A spotlight and a beam by night are the same with and without WebGPU, to within 4 to 7 levels on average, inside of the cone and out of it.
- A moved card changes one box in that layer, and the outline it is in. On a page of 60 cards a frame in which one moves takes 89 ms instead of 78 by a spotlight, painted in software, and 170 instead of 94 through leaves: each height has a sheet of its own. Scrolling costs what it did.
- With a header that stays while the page scrolls there are no levels, as they would show on it: patterns fall on cards as on the page under them, and cones have their `box-shadow`.
