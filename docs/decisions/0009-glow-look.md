# 0009 — The look of the glow: fluence blur, inverse-square falloff, emitter fill

- **Status:** accepted
- **Date:** 2026-12-10
- **Milestone:** roadmap Phase 0 (docs/LIGHTING_ROADMAP.md)

## Context

The owner found the glow "super low quality" in dark mode, with "white in the orange". Measuring pixels (roadmap 0.1) found five defects, not one:
1. a white rim (highlights on the emitter);
2. a dark ring (the emitter's own shadow);
3. a canvas at half resolution under emulated DPR;
4. rings and lobes from the radiance cascades;
5. a long, flat fade that read as a muddy brown film on dark pages.

The hue itself was correct.

## Options and decisions

- **Rim.** Emitters take no rim, sheen or Fresnel highlights. A light source outshines what it reflects.
- **Ring.** Emitters cast no shadow (opacity 0 in slab.ts; first 70% filled, which still read as a brown blob, roadmap A3). Their anti-aliased edge pixels take the veil too.
- **Canvas size.** Chromium under an emulated DPR reports `devicePixelContentBoxSize` in CSS px. The device size is trusted only when it agrees with CSS size × DPR.
- **Rings and lobes.** Options were:
  - more cascade-0 directions;
  - the "bilinear fix" (merging each upper ray with the matching ray of the 4 upper probes);
  - a blur of the fluence.

  **Chosen: a separable Gaussian blur** (σ 2.5 texels, 13 taps × 2 passes) on the probe grid. It removes all three artifacts at once. Glow from an area light is smooth, so nothing real is lost, though glow shadows soften slightly. It costs ~6 ms on SwiftShader (bounce 37.7 → 43.6 ms), a small share on real GPUs. The other two fix one artifact each and cost more code.
- **Falloff.** Each ray's emission is weighted by 1 / (1 + (t/t0)²), with t0 = reach × 0.22: the inverse-square fade of a light above the page, on top of the reach window. 0.125 looked tightest, but the card beside an emitter lost its tint; 0.22 keeps it.
- **Dark-mode veil.** It stays an "over" in the glow's hue. An additive veil would keep white text white, but premultiplied colour > alpha is undefined in WebGPU canvases. Text contrast inside the glow was measured and stays > 7:1 (dark 11.8 → 10.5).

## Consequences

- Five tests in `e2e/glow.spec.ts` pin the look: hue, edge, bloom, smoothness and contrast.
- Two thresholds in older tests were loosened, each with a comment:
  - the matte far rim −3 → −1 (it held only because of the half-res blur);
  - the cyan glow's red drop 10 → 6 (less light at the card, by design).
- A second, additive overlay canvas (`mix-blend-mode: plus-lighter`) remains an option for future light effects that should only ever brighten.
