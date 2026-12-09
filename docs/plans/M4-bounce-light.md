# M4 — Bounce light (plan)

> **Status: built.** Decisions and measurements: [ADR 0005](../decisions/0005-bounce-light-radiance-cascades.md). One addition to this plan: a reach window, (1 − t²/reach²)², on emission (ADR 0005, Decision 4). Without it, 2D light's ~1/distance fade tinted half the page.

**Exit criterion (brief §7):** a glowing button visibly tints neighbouring cards; within the perf budget at "high" quality; degrades gracefully at lower qualities.

As in M3, the milestones run without stopping for approval. The open questions at the end record the defaults chosen.

## The model

Emissive elements (`data-material="emissive"`) emit their colour. The colour comes from `data-emission`, or else the element's `background-color`. Their light spreads over the page and the cards around them, and is blocked by elements standing in its way. Each surface point's **fluence** is the light arriving from all directions. It is computed with **2D radiance cascades** over a probe grid covering the viewport, and shown as a coloured **veil** over the page.

### Why a veil, not a lighten

The overlay can only blend over the page (one canvas, "over" compositing; ADR 0004). A lighten (screen) cannot tint a white card: screen over white is white. Real coloured light on a white card *looks* tinted because its other channels are relatively darker.

The overlay can express exactly that as an "over" of the glow colour at partial opacity: `out = page·(1 − β) + colour·β`. It composes with the shadow/highlight colour into the same single premultiplied output (a chain of "over"s is one "over"), so it costs nothing at composite time.

Opacity β = 1 − exp(−gain·luminance(fluence)): linear for faint glow, saturating smoothly near an emitter. The colour is the fluence's chroma (normalised to its brightest channel).

### Occlusion: a horizon test

The page is a heightfield. Light from an emitter travels close to the surfaces and is blocked by anything that stands taller than its path. Along a ray leaving a receiver at height z, a sample at distance t blocks if the surface there is higher than `z + SLOPE·t` (light arrives at a shallow angle, SLOPE = 0.25 ≈ 14°).

So:
- a neighbouring card at the same height doesn't block;
- a tall element casts a "glow shadow" behind it;
- the page right next to a raised card is shadowed from glow beyond it, but sees over the card farther away.

Emitters are opaque and are checked first: a ray that reaches one takes its colour.

### Radiance cascades (Sannikov 2023), 2D, branching ×2

Cascade i has:
- probes every 2^i grid texels;
- 4·2^i ray directions;
- rays covering the distance interval [2^i − 1, 2^(i+1) − 1] texels, marched in 1-texel steps.

Spacing ×2, angular resolution ×2 and interval ×2 per level satisfy the *penumbra condition* exactly (the angular step shrinks as distance grows; the spacing grows with it). Each cascade then costs the same: (probes / 4^i) × (4·2^i rays) × 2^i steps = 4 samples per grid texel.

Merging runs top-down. A ray's result (radiance, transmittance) continues with the next cascade's two child directions, bilinearly interpolated between its 4 nearest probes:

```
R_i(p, d) = radiance_i(p, d) + transmittance_i(p, d) · ½ Σ_children bilinear(R_{i+1}, p, child)
```

Cascade 0's 4 directions are then averaged into the fluence texture.

The number of cascades follows from the glow's reach: n = ceil(log2(reach / spacing + 1)).

### Resolution and cost

| quality | probe spacing (CSS px) | 1280×720 grid | samples / frame (≈ 4 × texels × cascades) |
|---|---|---|---|
| high | 2 | 640×360 | ~8.3 M (9 cascades, reach 512) |
| medium | 4 | 320×180 | ~1.8 M (8 cascades) |
| low | 8 | 160×90 | ~0.4 M (7 cascades) |

Each sample is one bilinear texture read. Merges add 8 buffer reads per ray. No emitters means no GI passes at all.

### Pipeline (one compute pass, "bounce")

1. **Scene**: one texel per probe. Which surface is here (the tile lists from the bin pass), its height, and its emission if it is an emitter. Written to an rgba16float storage texture: rgb = emission, a = height.
2. **Cascades**, from the top down: march + merge, ping-ponging two storage buffers (radiance and transmittance packed as 4 × f16).
3. **Cascade 0 + fluence**: march + merge the 4 base directions and write their average to the fluence texture.

The shading passes sample the fluence texture (bilinear) and apply the veil. Emitters themselves are not veiled: they are the source.

### Lazy loading

The GI code (TS + WGSL) is a separate chunk, imported the first time an emissive element appears. Pages without emitters never download it (brief: core ≤ ~30 KB gzip, excluding optional GI chunks).

## Steps

1. **Plumbing.** The emissive look (emission colour in the slab's look; `data-emission`), the GI layout maths in TS (cascade intervals, directions, probe sizes) with unit tests, and options (`bounce: { strength, reach }` / `false`).
2. **GPU.** Scene, cascade and fluence passes; the veil in shading; skipped without emitters; a GPU timing slot.
3. **Lazy chunk**, quality presets, bench mode (`?emissive=`), e2e tests:
   - a glowing button tints the neighbouring card (hue shifts toward the emission colour near it and fades with distance);
   - a tall element casts a glow shadow;
   - no emitters means no GI work.
4. **Showcase** emissive tile, screenshots, **ADR 0005**, README.

## Open questions (defaults chosen)

- **Off-screen emitters** don't contribute: the grid covers the viewport only. A margin would cost (reach/viewport)² more. Revisit if scrolling an emitter out of view looks abrupt.
- **Surfaces don't re-bounce** (only emitters seed light; no multi-bounce from lit cards). It would need the shadow pass's output as a seed, and UIs rarely need it.
- **No temporal accumulation.** Frames are drawn only when something changes, and the result is deterministic.
