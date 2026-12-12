# 0039 · Lighting that holds while scrolling, a fallback that doesn't restyle on scroll, per-element transmission, fading shadows past a light's end

## Context

The owner reported choppy scrolling on iPhone Safari: the lighting "tries to stay in place but won't", then snaps back. 21.1 had anchored the WebGPU canvas to the document and moved it to the new scroll offset on every drawn frame, in the same task as its image. That only holds if the browser shows a frame's new place and its new image together. Nothing guarantees that for a WebGPU canvas, and if they land a frame apart, everything on the canvas is one frame's scroll out of place for as long as the page scrolls, then snaps back when it stops.

The CSS fallback had the 21.1 problem too, never fixed: its night, pool and tint layers were `position: fixed`, with their pools and cut-outs drawn for document positions. A browser that scrolls on its own thread leaves a fixed layer in place until the next repaint, so the pools slide off their elements and snap back. And they were rewritten on every scroll frame. 24.3 had timed only the fallback's own JS for that (0.5 ms). A trace of the whole main thread (Chromium's Performance metrics) showed the real cost: 29 style recalcs in 30 scrolled frames, and 33–108 ms of main thread a frame in software paint (lab lamp, lamp at night, tube).

The GPU honours `data-transmission` per element; the fallback read only the material's light-through. And a shadow past a tube's end ("Clear" in the lab) was tiled by 24.2 into copies with one darkness each, which stepped where the GPU's shadow fades with the light's reach.

## Options

1. **The WebGPU canvas on a touch screen:** (a) keep moving it every frame and hope the browser syncs; (b) move it after the GPU's work is done (`onSubmittedWorkDone`), which on a browser that does sync (Chromium) would put it a frame late; (c) let it stay put while the viewport is inside it, with a larger margin, and move it only near its edge.
2. **The fallback's layers:** (a) keep them fixed and rewrite them each frame; (b) the same anchoring as the canvas: elements in a document-sized box, placed at the scroll offset, larger than the viewport; (c) as (b), and also leave them still while the viewport is inside them, so their rules don't change at all.
3. **Per-element transmission:** (a) a rule per transmission value; (b) one shared `shadowOpacity(material, transmission)` for slabs and the fallback, and an inline `--penumbra-shadow` for each element that sets it (as 24.1 did for stained glass).
4. **Shadows past a light's end:** (a) more tiles; (b) for a short sweep with a steep falloff, the overlapping layers, one blur apart, which fade in small steps.

## Decision

1c, 2c, 3b, 4b.

- On a coarse pointer the canvas reaches `ANCHOR_MARGIN` (96 px) past the viewport and moves only when the viewport comes within `ANCHOR_SLACK` (48 px) of its edge, leaving the most room on the side the page scrolls towards. A canvas that stays put can't be out of step with itself: what it draws at document positions stays on its elements. The canvas keeps the tallest viewport seen at its width, so iPhone Safari's toolbar collapsing doesn't resize (and clear) it mid-scroll. The renderer redraws when the viewport moves inside a still canvas, for fixed elements and viewport-fixed lights. With a mouse nothing changes (no margin, moved every frame).
- The fallback's layers are elements in a document-sized box (`anchor.ts`, shared with the canvas). With no light fixed to the viewport they reach `LAYER_REACH` (320 px) past it and stay put until the viewport comes within 48 px of their edge; their rules then don't change while the page scrolls. With a cursor or a bar they are rewritten every frame anyway, so they stay centred with a 48 px margin. The box is re-measured only when the viewport passes the document's end (asking for the layers' far edge re-laid the page out every frame).
- `shadowOpacity` in material.ts is the one formula: an emitter blocks nothing; otherwise `1 − max(transmission, translucency)` with the element's own transmission, or the material's light-through.
- `stretchedShadow` keeps tiling unless the light's reach a box length out has fallen below half its reach at the element and the sweep is shorter than half the box; then it uses the overlapping layers, now one blur apart (up to 10).

## Consequences

- On a touch screen the canvas moves once every ~144 px of scrolling instead of every frame (30 moves → 1 over 120 px; 9 style writes in 10 frames → 1). Whether that fixes the iPhone symptom needs the owner's phone: no WebKit runs here. It costs drawing area: +23 % on a 390 × 844 phone (+11 % before).
- Scrolling the fallback restyles nothing (29 → 0 style recalcs in 30 frames) and costs 9–13 ms of main thread a frame in software paint instead of 40–108; on real hardware the paint is far cheaper, but the per-frame restyle is gone either way. Its layers scroll with the page between repaints, so pools no longer slide.
- A glass card set to `data-transmission="0.2"` casts the same near-opaque shadow in CSS as on the GPU (luma 100.7 vs 96.5).
- "Clear"'s shadow past the tube's end fades smoothly (distance from a line 1.7 vs the GPU's 3.4; 7.1 before).
- Core 29.78 → 29.99 KB gzip (budget 30 KB): little room is left for the main chunk; the next additions belong in lazy chunks. CSS chunk 8.76 → 9.33 KB (lazy).
