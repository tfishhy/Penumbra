# 0003 — Live DOM sync, tile binning and half-resolution lighting

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M2

## Context

M1 lit a fixed list of slabs. The cost was O(pixels × slabs), and the slabs were read once. M2's exit criterion (brief §7) is **100 lit elements at 60 fps on a mid laptop while scrolling**. The budgets are ≤ 4 ms GPU at "medium" on integrated graphics and ≤ 1 ms main-thread JS when idle.

M2 had three problems to solve:

1. **Keeping slabs in sync with a live page**, without paying for it every frame.
2. **GPU cost growing with slab count.** Every pixel looped over every slab.
3. **GPU cost growing with pixel count.** A 1440p display at DPR 2 means ~15 M shaded pixels, for a signal (soft shadows) that is mostly low-frequency.

## Decision 1: sync is event-driven, batched and cached

### Options

| | Poll every frame | Event-driven (chosen) |
|---|---|---|
| Idle cost | One `getBoundingClientRect` per element per frame, forever, plus a forced layout. 500 elements ≈ 0.3 ms + layout, every frame. | **Zero**: nothing runs until an observer fires. |
| Catches | Everything | Whatever some event reports (see the gaps below) |
| Complexity | Trivial | Observer bookkeeping and change classification |

### How it works (`dom-sync.ts`)

- **Observers only mark dirty.** These are:
  - a `MutationObserver` on the root, plus `<head>` for stylesheets;
  - a `ResizeObserver` on the root and on every lit element;
  - window `resize` and `document.fonts` `loadingdone`;
  - capture-phase `load`, `transitionend` and `animationend` on the whole document. An image loading *above* the root shifts it too.
- **One batched read per frame.** At the start of the rAF callback, every needed rect is read in one go, with no DOM writes in between. So the browser lays out at most once: no layout thrashing.
- **Two levels of dirty.** A *rescan* finds the elements again and caches what needs `getComputedStyle`: depth, radius, fixed/sticky ancestry and animation opt-in. A *re-read* only calls `getBoundingClientRect`. Each mutation record is classified:
  - **rescan:** `data-depth*` changes, a class/style/hidden change on an element that is lit or contains lit elements, lit nodes added or removed, stylesheets added, text inside a `<style>`;
  - **re-read:** anything else (text edits, unlit nodes coming and going). It can still reflow the page.
- **Diff upload.** Only the range of slabs whose packed bytes changed is written to the GPU.
- **Skip the draw when nothing changed.** If a re-read finds the same slabs, and the light, quality, scroll and canvas size are unchanged, the frame submits nothing. It never calls `getCurrentTexture()`, so the canvas keeps its previous image.
- **Coordinate spaces.** Slabs live in document space, so scrolling changes one uniform and nothing is re-read. `position: fixed` slabs live in viewport space with a flag, and the shader adds the scroll back. `position: sticky` slabs are re-read on scroll.
- **Animations are opt-in.** Web Animations, transforms and transitions move elements without any event. Elements marked `data-depth-animated` (and their lit descendants) are re-read every frame, and only while such elements exist.

### Measurements (bench, SwiftShader, this container)

The case is a clock ticking 10×/s somewhere on the page: a DOM change the engine can't rule out without reading layout.

| Elements | Before: frames drawn / CPU per tick | After |
|---|---|---|
| 100 | 10/10, 0.6 ms | 0/10, 0.13–0.18 ms |
| 500 | 10/10, 1.8 ms | 0/10, 0.43–0.45 ms |

The 1.8 ms broke down as follows:

| Part | Cost at 500 elements | Fixed by |
|---|---|---|
| Full rescan (`getComputedStyle`) on every mutation | ~0.9 ms | Classifying mutations |
| Reading `window.scrollX/Y` per element | 0.4 ms | Reading them once per frame |
| 500 bare `getBoundingClientRect` calls | 0.30 ms | (a floor, not removable) |
| Forced layout | ~0.2 ms | (the browser does it before painting anyway) |

Other numbers:

- **Idle:** 0 frames per second, in every configuration.
- **Engine CPU while scrolling:** p50 0.1–0.2 ms per frame, for 100 and 500 elements at every quality.

### Gaps (documented, not solved)

- **Layout changes with no event:**
  - a `:hover` rule that moves a sibling;
  - CSSOM `insertRule`, used by some CSS-in-JS libraries;
  - sibling combinators (`+`, `~`) restyling a lit element when an unlit sibling changes.

  `scene.refresh()` forces a rescan.
- **Rotated or skewed transforms** use the element's axis-aligned bounding box.
- **Stacking contexts.** The overlay sits above everything (one canvas). A lit element inside a modal still casts onto the page as if it were above it.
- **Compositor scroll lag.** Browsers scroll on the compositor thread, but the overlay is redrawn in rAF on the main thread. During fast scrolling, the shadows of a `position: fixed` canvas can trail the content by about a frame. Not measured yet: that needs the real on-screen frames of a GPU-backed browser (a frame timeline or a high-speed capture), which this container can't provide.

  A candidate mitigation: an absolutely positioned canvas covering the viewport plus an overscan margin. The compositor would then move the shadows *with* the content, and rAF would re-centre the canvas near the margin. Fixed elements would then need their own handling. To be decided with real-hardware tests.

## Decision 2: tile binning on the GPU

A compute pass (`bin.wgsl`) splits the lighting buffer into 16×16-pixel tiles. For each tile, it lists the slabs (at most 64) whose *influence box* reaches it. The influence box is the slab's rect, united with that rect shifted by its largest possible shadow offset, grown by 3σ + 1 px. The shading pass then loops over only its tile's list.

Off-screen slabs land in no list. **That is the culling**, done on the GPU, so scrolling needs no CPU culling work.

Measured: identical output to M1 within 1/255 at 2× DPR.

## Decision 3: half-resolution lighting with an edge-aware composite

Lighting renders at a `quality`-dependent scale into an `rg16float` texture:

| Quality | Scale |
|---|---|
| high | 1 (no composite pass) |
| medium (= auto) | ½ |
| low | ¼ |

Each texel stores two values:

- **r:** the shadow alpha;
- **g:** the height of the surface it was lit for, or **MIXED** (−1) if any slab edge passes within 1 lighting pixel of the texel centre.

The full-resolution composite gathers the 4 neighbouring heights (`textureGather`). Then:

- **If they agree and none is MIXED:** one hardware-filtered bilinear sample is exact enough.
- **Otherwise:** the pixel is near an edge, and it works out its own surface and shades exactly at full resolution.

**Why that is safe.** Any point in the unit cell between 4 texel centres is within √2⁄2 ≈ 0.71 texels of one of them. Surfaces only change at slab edges. So an edge through the cell would make that nearest centre MIXED. With no MIXED corner, the whole cell is one surface, and the shadow there is a smooth sum of blurred rectangles, which bilinear filtering reproduces well. Edges therefore stay pin-sharp, and only a thin band of pixels pays full price.

Measured against quality "high" (SwiftShader, 2× DPR):

| Quality | Max difference | Pixels differing by > 5/255 | Pixels falling back to exact shading |
|---|---|---|---|
| medium | 6/255 | 0.015% | 2.65% |
| low | 11/255 | — | 5.3% |

The worst cases are the soft corners of small, low elements (the button, the badge). Medium is visually indistinguishable from high.

### SwiftShader inverts texture costs

GPU timings under SwiftShader (1280×720):

| Pass | Time |
|---|---|
| Empty composite pass | ~2 ms |
| One bilinear texture sample per pixel | ~31 ms |
| Shading a whole frame at quality "high" | ~33 ms |

On real GPUs, a filtered sample is close to free and the shading maths dominates. So **the default (auto = medium) and the high/medium trade-off must be decided from real-hardware numbers**, not from CI. This is why the benchmark is published (Decision 4).

## Decision 4: benchmark and budgets

- `bench/` is a page with N generated lit elements. It measures four phases:
  1. warm-up;
  2. idle;
  3. a clock ticker;
  4. auto-scroll, recording frame times, engine CPU and GPU pass times (`timestamp-query`).
- `bench/run.ts` drives it with Playwright over element counts × quality.
- **CI** runs it with SwiftShader and enforces only the budgets software rendering can judge:
  - 0 idle frames;
  - 0 frames drawn for the ticker;
  - engine CPU p50 ≤ 1 ms.

  It gates on p50 because p95 reaches 2–5 ms at 500 elements and quality "low". That is probably back-pressure from the ~50 ms-per-frame software GPU (not verified).
- **GitHub Pages** hosts the dev page and the bench (`.github/workflows/pages.yml`), so real hardware can be measured from a link: on a mid laptop for the M2 exit criterion, and on integrated graphics for the 4 ms budget.

## Consequences

- **The M2 exit criterion needs a real-hardware run.** It can't be checked here: there's no GPU. The tooling is in place; the numbers are pending.
- **Tests count frames, not screenshots.** A Playwright screenshot makes the canvas re-render about twice (device-pixel resize), which once let a broken animation test pass. Frame-sensitive tests read `overlay.frames` and `overlay.skippedFrames`.
- **Overlay contract.** The frame callback may return `false` to skip a frame. The canvas texture is acquired lazily, so skipping costs nothing on the GPU.
- **Heightfield.** The lighting texture's height channel is the heightfield ADR 0002 anticipated. M3's ambient occlusion and M4's cascades can build on it.
