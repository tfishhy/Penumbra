# 0019 · Real pages: clipping, scroll boxes and graceful degradation

## Context

Phase 6 took the library from demo pages to pages it wasn't written against (brief §8, §9, §10). Testing real-page cases showed two errors in the DOM sync: content hidden by an `overflow` ancestor still cast shadows, and elements inside a scroll box kept their old positions when the box scrolled. Quality "auto" also lowered only resolution, so a weak GPU with bounce light and haze could stay over budget at "low" and drag the page below 60 fps.

## Options

1. **Clipping:** (a) cut each slab to its clipping ancestors' visible boxes; (b) clip shadows per receiver to the box that contains it; (c) document it as a limitation.
2. **Scroll boxes:** (a) a capturing scroll listener on the document, re-reading the elements inside scroll boxes; (b) one listener per scroll box, registered at scan time; (c) per-box scroll offsets uploaded to the GPU.
3. **Degradation:** (a) more steps in the existing auto controller (effects off, then spread-out draws); (b) switch to the CSS renderer when the GPU can't keep up; (c) detect weak or mobile devices up front.

## Decision

1a, 2a, 3a.
- Cutting slabs costs one rect intersection per clipped element per read and needs no shader change. Clipping receivers would need a clip region per pixel, for the rare shadow that reaches a few px past a clipping box's edge.
- One capturing listener catches every scroll box, including ones added later, without bookkeeping. Re-reading only the elements inside scroll boxes keeps a box's scroll as cheap as a sticky element's.
- Extending the controller reuses its window, hysteresis and twice-left rule, so effect switching can't flicker any more than resolution can. Spreading draws keeps the look and only slows lighting updates; switching renderers mid-page would change the look abruptly. Measurement decides on every device; there is no user-agent sniffing.
- Bounce goes before haze. It runs whole-frame cascade passes whenever a page has an emitter, whereas haze costs only where a light asks for it.

## Consequences

- Hidden and scrolled-away content casts nothing, and scroll boxes keep their shadows. A partly hidden rotated or shaped element keeps its whole shape, and a visible part's soft edge can reach past the clipping box.
- `z-index` doesn't change lighting (depth does), and iframes need their own scene. Both are documented in `docs/api.md`.
- A full rescan of 1,200 lit elements reads about 10 ms of layout. It happens only when lit elements are added, removed or restyled, but a page that restyles many lit elements every frame would pay it every frame.
- `stats()` gains `effectsOff` and `drawInterval`. The worker drops effects but still draws every frame it is sent.
- Cross-engine visual regression (6.1) needs WebKit and Firefox, which this environment can't install; it waits for a machine that has them.
