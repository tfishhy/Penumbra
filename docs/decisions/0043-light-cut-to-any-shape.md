# 0043 · Light cut to any shape, as a distance in the light's own frame

## Context

The owner asked for light in any shape: a cone leaving a lamp's shade, and whatever else someone draws, with plain settings. A `spot` shines from one point down onto the page, so what it lights is where a cone meets a plane: an oval. Nothing lit a wedge along the page, or a ring, or a logo.

## Options

1. **The light:** (a) an opening on `spot`; (b) a type of its own.
2. **The shapes:** (a) a shader function for each, with its own settings; (b) one distance to an outline in the light's own frame, and everything else shared; (c) any shape as a texture, like the alpha masks.
3. **An outline of one's own:** (a) the browser reads the path (`getPointAtLength`); (b) a small parser of ours; and the points (c) in a buffer of their own, or (d) after the lights' records.
4. **Without WebGPU:** (a) CSS gradients clipped to the shape; (b) SVG shapes with a blur; (c) the light worked out on a coarse grid, as a picture.

## Decision

1b, 2b, 3b with 3d, 4c.

- **1b.** The two share little: a spot has a height and a target and fades with the inverse square, a beam has a direction and an opening and fades along itself. One type with both sets of fields would leave half of them without meaning at any time.
- **2b.** Softness is a fade over ± f around distance 0, so the lit size at half brightness is the shape's, whatever the softness. Turning and spreading happen before the distance is taken, so they work for every shape without knowing it. A texture (2c) would blur sharp edges and cost an upload for every slider step.
- **3b, 3d.** The rendering worker has no DOM. The points use records the light array already had room for, so a page without an outline has no new binding, and every pipeline keeps its layout.
- **4c.** A gradient can't soften an edge more the further it runs, and can't follow an outline. The CPU twin of the shader, which the tests need anyway, gives every shape at once, and the picture moves without being redrawn.

## Consequences

- A new shape is one distance function in two places (`beam.wgsl`, `beam.ts`).
- After a spread the distance is no longer exact away from the outline; only the width of the fade is off, never where the outline is.
- An outline costs one step per point for each pixel in its box. At most 64 points are kept, 128 on a page.
- The page beside a beam is in its shadow, as outside a spotlight's cone, so a strong beam makes a light page darker. That is what makes it read as light.
- The code is 3.6 KB gzip with WebGPU and 3.9 without, loaded with the first beam.
