# 0007 — Opt-in worker rendering (OffscreenCanvas)

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M5

## Context

The brief (§5) asks for the GPU work to be movable off the main thread, for pages whose main thread is already busy. WebGPU is available in dedicated workers, and an `<canvas>` can be handed to one with `transferControlToOffscreen()`.

What cannot move: reading the DOM. Element rectangles, styles and scroll position only exist on the main thread, so the slab list must still be built there. The worker can own the device, the shadow pass, the bounce cascades and the canvas.

## Options

1. **Main thread only.** Simplest; the main-thread cost is already small (0.2 ms p50 per changed frame at n = 100 and n = 500, medium, SwiftShader bench).
2. **Always use a worker where supported.** Moves command encoding and submission off the main thread, but every frame now arrives one message later than the DOM it shows.
3. **Worker as an opt-in (`createScene({ worker: true })`).**

## Decision: option 3

- The main thread keeps `DomSync` (the same reads as before) and posts `{ slabs, view }` per changed frame; the worker draws on the transferred canvas and posts back pass timings.
- The worker is **inlined as a blob URL** (`?worker&inline`) inside a lazily imported chunk, with its own dynamic imports bundled in (`codeSplitting: false`). Consumers' bundlers need no worker configuration, and the core bundle doesn't grow (core 14.6 KB gzip; the worker chunk is 11.2 KB, loaded only when asked for).
- If a worker can't get a WebGPU adapter, the scene falls back to the main-thread renderer, then to CSS, as before. `scene.gpu` stays `null` in worker mode: the device lives in the worker.

## Measurements (SwiftShader, Chromium, medium, 3 s scripted scroll and animation)

| n | main thread: engine CPU p50 | worker: engine CPU p50 |
|---|---|---|
| 100 | 0.2 ms | 0.0 ms |
| 500 | 0.2 ms | 0.1 ms |

Idle frames and ticker frames are 0 in both. GPU time is the same (it is the same shaders). The saving is real but small, because the main-thread cost was already mostly the DOM reads, which can't move.

## Consequences

- **Latency.** In worker mode, a frame is drawn after a `postMessage` round, so during fast scrolling the lighting can trail the content by a frame. This is why it is not the default.
- **CSP.** Blob workers need `worker-src blob:` on sites with a strict Content-Security-Policy. Without it, the worker fails to start and the scene falls back to the main thread.
- **Hardware numbers pending.** The table above is from a software rasteriser; real integrated-GPU numbers will be added when measured.
