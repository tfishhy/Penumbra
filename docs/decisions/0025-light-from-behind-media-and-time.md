# 0025 · Light from behind, from media, and over time

## Context

Phase 12 widened what lights can be: the scenarios' last open ask (a light behind an element), screens that light a room in what they show, display type that casts letter-shaped shadows, changes of light that happen over time, and night pages without WebGPU. The core had 0.66 KB of its 30 KB budget left at the start.

## Options

1. **Light from behind:** (a) a new light type; (b) the element light, hung under the element.
2. **Media colour:** (a) read the frame on the GPU (an external texture per video); (b) average an 8 × 8 drawImage on the main thread, a few times a second.
3. **Letter shapes:** (a) serialise the element into an SVG `foreignObject` image; (b) redraw its text with its own font at each character's laid-out box.
4. **Easing:** (a) interpolate on the GPU between two packed light buffers; (b) blend light lists on the CPU in the existing frame loop.
5. **Fallback night:** (a) a darkening box-shadow per element; (b) one fixed overlay with the pools masked out.

## Decision

1b, 2b, 3b, 4b, 5b.
- **Under the element (1b):** everything element lights have (area shape, packing, self-exclusion) carries over; one shader rule (a light below a surface doesn't light it) keeps its top dark, and is right for any low lamp.
- **A tiny average (2b):** a light's colour needs one value, not a texture; 64 pixels at 4 Hz cost nothing measurable, and nothing runs on pages without media lights.
- **Redraw the text (3b):** `foreignObject` images can taint canvases and lose web fonts; the browser has already laid the text out, so each character's box plus its font is enough, and the page's pixels are never read.
- **CPU blend (4b):** the frame loop already re-sends animated lights each frame; a blend there needs no shader or buffer changes, and pairing by position covers the common cases (a lamp slides, a colour shifts, day turns to night).
- **One overlay (5b):** per-element shadows can't darken the page between elements; a fixed pseudo-element adds no element and takes no pointer events.
- Every new piece of code that only some pages use is a lazy chunk: media sampling (0.78 KB), letter rasterising (0.61 KB), easing (0.63 KB), and the fallback's night lives in its chunk.

## Consequences

- Core 29.34 → 29.97 KB gzip: the budget is spent. The next phase starts by moving code only some pages use out of the core.
- New API: `data-backlight`, `data-depth-shape="text"`, a bare `data-light` on media, `setLights(…, { duration })`, `setNight(…, { duration })`, `TransitionOptions`.
- A positioned light no longer lights surfaces above its height (no test changed).
- Letter shapes aren't redrawn when their text changes; media lights from cross-origin pictures without CORS keep their background colour.
