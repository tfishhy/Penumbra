# 0013 · Adaptive quality, and haze at low resolution

## Context

Two performance items from Phase 1:
- `quality: "auto"` (the default) was fixed to medium. The brief's budget
  is ≤ 4 ms GPU at medium on integrated graphics; weaker GPUs need to drop
  resolution, and strong ones can afford full resolution.
- Haze cost +41% GPU: it marched 16 samples toward each hazy light for every
  lighting texel, and each sample looped over that tile's slabs.

## Options

**Auto quality.**
1. Use the frame rate (requestAnimationFrame intervals). This measures the
   whole page, not the engine, and an idle page has no frames to measure.
2. Use GPU time per drawn frame. Timestamp queries where the browser has
   them; otherwise the time from submit until `onSubmittedWorkDone`, an
   upper bound.

**Haze.**
1. Fewer samples: cheaper, but grainier and banded.
2. Skip samples in empty tiles: helps only on sparse pages.
3. A separate, low-resolution pass: air light varies slowly, so it can be
   marched per cell and read back filtered.

## Decision

- **Auto:** option 2, in the shadow pass so the worker path gets it too.
  - Decide on the median of 12 drawn frames: down above 4 ms, up below 1 ms.
  - A level left twice is never chosen again.
  - Samples from the old resolution are skipped for 3 frames after a change.
  - `stats().level` reports the level in use.
- **Haze:** option 3.
  - `fs_haze` marches once per 4×4 CSS px cell (fixed at every quality and
    DPR, so haze looks the same at each), into an rgba16float texture with
    the surface height it was marched for in alpha.
  - `fs_haze_blur` applies a 5×5 Gaussian over cells of the same height.
  - Shading reads the result with a height-aware bilinear filter: one gather
    plus one filtered sample away from slab edges.

## Consequences

- Haze 0.6 costs +13% instead of +41% on the software renderer, with less
  grain and softer shaft edges.
- Haze can't resolve detail finer than ~5 CSS px. Shafts never had any;
  very thin slabs (< 4 px) fall back to plain bilinear and may pick up the
  page's haze.
- On SwiftShader (hundreds of ms per frame) auto always settles at low, so
  e2e pixel tests pin `quality=medium` unless they test auto itself.
- Auto never turns effects off; that, and a 60 fps floor, are roadmap 6.3.
- Real-GPU thresholds are unverified: listed under Owner checks.
