# M2 — Live DOM sync + performance harness (plan)

> **Status: built.** All six steps landed, plus one extra: frames that change nothing are skipped, and re-reads got cheaper. Decisions and measurements are in [ADR 0003](../decisions/0003-live-sync-and-half-res-lighting.md).
>
> **Exit criterion pending real hardware.** "100 elements at 60 fps on a mid laptop" can't be checked in CI, which has no GPU. The benchmark is published to GitHub Pages for that run (`/bench/?n=100&quality=medium&auto`). Record the result in ADR 0003 when it is done. The scroll-lag limitation below is documented in ADR 0003 with a candidate mitigation; it is not measured yet.

**Exit criterion (brief §7):** 100 lit elements at 60fps on a mid laptop while scrolling; numbers recorded.

## Steps (each lands as its own commit, with tests)

1. **Tile binning (GPU compute).** M1 costs O(pixels × slabs): every pixel loops over every slab. A compute pass first splits the screen into 16×16 tiles. For each tile it lists only the slabs whose *influence box* reaches it: the slab, its shadow shifted by `z·cot(e)` (the largest possible gap is down to the page), grown by 3σ. The fragment shader then loops over its tile's short list. Off-screen slabs end up in no list, which **is** the culling, done on the GPU, so scrolling needs no CPU work. CPU reference of the influence box + unit tests.
2. **DOM sync in the engine.** `createScene({ root })` finds `[data-depth]` elements itself:
   - triggers mark the layout *dirty*: `MutationObserver` (subtree: added/removed nodes, `data-depth*`/`class`/`style` changes), `ResizeObserver` (root + every lit element), window resize, font loading, image loads;
   - one rAF later, **one batched read phase** (`getBoundingClientRect` for all lit elements, no DOM writes in between), then pack;
   - **diff-upload**: only slab ranges whose packed data changed are written to the GPU;
   - `data-depth-animated` elements are re-read every frame (a rAF loop runs only while any exist; otherwise idle cost is zero);
   - scroll changes only a uniform (already true since M1).
3. **Half-resolution lighting + edge-aware upsample.** Shadows are low-frequency, so lighting renders at ½ (or ¼) resolution into an offscreen texture that also stores *which surface* (height) each texel was lit for. The full-res composite works out each pixel's own surface. If all 4 neighbouring low-res texels lit the same surface, it uses the bilinear blend. If not (the pixel is next to an edge), it **evaluates the shadow exactly at full resolution**. So edges stay pin-sharp and only edge pixels pay full price. `quality: "low" | "medium" | "high"` picks the scale (¼, ½, 1).
4. **Stats + GPU timing.** `scene.stats()`: slab count, last layout-read cost, CPU ms per frame, GPU ms per pass via `timestamp-query` when the device supports it.
5. **Benchmark package (`/bench`).** A page with N cards (`?n=100`) that auto-scrolls and records frame times, engine CPU time and GPU pass times as JSON. A Playwright harness runs it and writes results. CI runs it as a smoke test (SwiftShader numbers are *not* performance data); real numbers come from real hardware.
6. **ADR 0003** (sync strategy + upsampling) and updated ADR 0002 with measurements.

## Known limitation to document, not solve, in M2

Browsers scroll on the compositor thread. A `position: fixed` canvas redrawn in rAF can lag the content by a frame during fast scrolling. Measure and document; investigate mitigations later.
