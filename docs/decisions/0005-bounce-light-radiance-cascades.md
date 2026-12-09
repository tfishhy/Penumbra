# 0005 — Bounce light: 2D radiance cascades and a coloured veil

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M4

## Context

M4's exit criterion (brief §7): **a glowing button visibly tints neighbouring cards, within the perf budget at "high", degrading gracefully at lower qualities.**

Glow is global: a point's light depends on every emitter in view and on everything standing between them. Per-light shadow maths, as in M1–M3, can't answer that: an emitter is an area light of any shape, and there can be many. So bounce light needs a global-illumination method that:

- runs every frame the page changes or scrolls, with no temporal accumulation (the engine draws only on change, so it can't converge over frames);
- costs the same whatever the number of emitters;
- stays inside one overlay that can only blend over the page (ADR 0004).

The step-by-step plan is [`docs/plans/M4-bounce-light.md`](../plans/M4-bounce-light.md).

![The glow bench page in the dark theme: an orange button lights the page and the near card; the wall below it casts a glow shadow](../images/glow-dark.png)

## Decision 1: radiance cascades over a probe grid

**Options:**
1. Per-emitter analytic glow (a blurred rounded rect per emitter, like a shadow): cheap, but there is no occlusion, and the cost grows with the number of emitters.
2. Screen-space ray marching per pixel, with many random rays: noisy without accumulation.
3. **2D radiance cascades** (Sannikov 2023): deterministic and noise-free, with a fixed cost per probe whatever the scene holds.

**Chosen: 3.** Glow is gathered on a probe grid over the viewport, one texel every 2/4/8 CSS px (high/medium/low). Cascade *i* has probes every 2^i texels, 4·2^i rays each, covering distances [2^i − 1, 2^(i+1) − 1]. Doubling the spacing, the direction count and the interval together satisfies the *penumbra condition* (a probe can stand in for its neighbours, and a ray for its neighbouring directions, when both errors stay under a texel). Each cascade then costs the same, ≈ 4 samples per grid texel.

Merging runs top-down: a ray that gets through its interval continues with the two child directions of the cascade above, interpolated bilinearly between the 4 upper probes around it. Cascade 0 is averaged over its 4 directions into a fluence texture.

The layout maths is in [`cascades.ts`](../../packages/core/src/cascades.ts) (with unit tests) and the shader in [`bounce.wgsl`](../../packages/core/src/shaders/bounce.wgsl).

## Decision 2: occlusion is a horizon test on the heightfield

The page is a heightfield of slabs. Glow skims along it: a sample at distance t blocks the ray if it stands higher than the receiver's height + 0.25·t (≈ 14°).

- Cards at the same height don't block each other.
- A tall element casts a glow shadow that ends where the path clears it.
- Emitters are opaque and are checked first.

Only emitters seed light: lit cards don't bounce it on (single bounce).

The receiver height comes from each cascade's own probe. Upper probes can sit on a different surface than the final receiver, so near tall edges light can leak a little or be blocked a little. That is the known parallax error of radiance cascades. It is accepted because the glow is low-frequency and the e2e tests pin the visible behaviour.

## Decision 3: a coloured veil, not a lighten

A lighten (screen) can't tint a white card: screen over white is white. Coloured light on a white card looks coloured because its other channels are relatively darker. An "over" of the glow colour expresses exactly that: `page·(1 − β) + colour·β`.

- The colour is the fluence's hue (normalised to its brightest channel).
- β = 1 − exp(−gain·luminance): linear when faint, saturating smoothly near the emitter.
- The veil goes over the shadow and highlight colour, and two "over"s fold into one premultiplied output, so compositing cost doesn't change.
- Emitters themselves aren't veiled.

## Decision 4: a reach window, because 2D light fades too slowly

In a 2D world an emitter's light fades only as its apparent size shrinks, ~1/distance. On the first render, a single button tinted half the page. Emission seen from distance t is therefore weighted by (1 − t²/reach²)², the same window the point lights use. Glow reaches zero exactly at `reach` (default 512 CSS px), which also bounds the cascade count: n = ⌈log2(reach/spacing + 1)⌉.

## Decision 5: a lazy chunk, and no work without emitters

The GPU code ([`bounce.ts`](../../packages/core/src/bounce.ts) + WGSL) is a separate 4.9 KB gzip chunk. It is imported the first time an emissive element appears, and a page without one never requests it (an e2e test checks the network). Without emitters there is no bounce pass at all. Shading then samples a 1×1 black texture with gain 0.

## Measurements

SwiftShader, 1280×720, n=100, 4 glowing cards, GPU p50 per frame (`--emissive=0,4`). As ADR 0004 explains, SwiftShader is not the budget measure:

| quality | grid | cascades | samples/frame | bounce | total, without → with |
|---|---|---|---|---|---|
| high | 640×360 | 9 | ~8.3 M | 146 ms | 263 → 419 ms |
| medium | 320×180 | 8 | ~1.8 M | 37 ms | 269 → 303 ms |
| low | 160×90 | 7 | ~0.4 M | 12 ms | 218 → 230 ms |

The cost scales ~4× per quality step, with the probe count, as designed. Engine CPU p50 stays at 0.35–0.5 ms. Idle frames and ticker frames stay at 0 with emitters on the page.

The e2e tests pin the visible behaviour ([`bounce.spec.ts`](../../apps/dev/e2e/bounce.spec.ts)):

- The near card's side facing the button loses > 10 of blue (it turns orange). Its far side loses less than half as much. The far card doesn't change.
- Above the button the page is tinted by 35. Behind the depth-40 wall, at the same distance, it is under a third of that. With occlusion disabled the test fails (38 behind the wall).
- `data-emission` changes the hue.

## Consequences

- **The budget at "high" is unproven.** ~8 M bilinear samples is a few ms on an integrated GPU by bandwidth estimates. The benchmark page has a "Glowing" field to measure it on real hardware. If "high" is over budget, the first levers are: compute the cascades at medium spacing even at "high" (glow is smooth, and only the composite needs full resolution), and skip probes beyond `reach` of every emitter.
- **Off-screen emitters don't glow into view.** The grid covers the viewport only, so an emitter scrolled just off-screen stops lighting the visible page. A margin would cost (1 + 2·margin/size)² more probes.
- **Scrolling recomputes everything.** The grid is in viewport space. Caching in document space would let scroll reuse it, at the cost of re-centring and resolution changes.
- **Single bounce.** Lit surfaces don't re-emit. UIs rarely need it, and it would need the shading output as an input to the cascades.
- **The visual criterion is met on the glow page and the showcase:** the emissive button tints its tile, where the CSS column has only a halo hugging the button. The images are regenerated with `pnpm --filter @penumbra/dev screenshots`.
