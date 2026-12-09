# 0002 — Analytic slab shadows (instead of heightfield ray-marching) for M1

- **Status:** accepted; revisited in M2 (see the addendum below and ADR 0003)
- **Date:** 2026-12-09
- **Milestone:** M1

## Context

The brief (§4.1) names two ways to compute cast shadows from slabs:

1. **Heightfield ray-marching:** rasterise all slabs into a height texture, then for each pixel step toward the light through the texture, checking whether something is higher than the ray.
2. **Analytic evaluation:** for each pixel, compute each slab's shadow in closed form from its rectangle, radius and height.

## Options

| | Heightfield marching | Analytic (chosen) |
|---|---|---|
| Quality | Step size trades speed against banding and missed thin occluders. Soft shadows need many rays or a penumbra *estimate* (e.g. Inigo Quilez's "soft shadows" trick). | Exact for our shapes: a Gaussian-blurred rounded rect (Evan Wallace's technique). No banding. Correct faint shadows for small, high slabs fall out of the maths. |
| Cost per pixel | ~steps × texture reads, roughly independent of slab count | ~slabs × (1 SDF + 4 erf samples) |
| Extra GPU passes | Needs a heightfield texture pass first | None (one full-screen pass) |
| Testability | Compare images | A TypeScript copy of the exact formula is unit-tested (`shadow.ts`) |
| Generalises to | Arbitrary height shapes, GI (radiance cascades also march) | Rounded-rect slabs only (our whole v1 scope, brief §2) |

## Decision

Analytic, for M1. The scene is a handful of slabs. Exactness and testability matter more than scaling yet, and v1's scope is rounded-rect slabs only.

How it works, per pixel (see `shaders/shadows.wgsl`):

1. **Receiver:** the top-most slab under the pixel (via the rounded-box SDF), else the page at z = 0. On a slab's outline, the pixel's coverage (from the SDF) blends the shadow on the slab with the shadow on the surface below. Without that, rounded corners show stair steps against the browser's anti-aliased HTML edge.
2. **Each higher slab** contributes a Gaussian-blurred copy of its shape, shifted by `Δz · cot(elevation)` away from the light, with σ = `Δz · softness`.
3. **Visibilities multiply:** `alpha = strength × (1 − Π(1 − coverageᵢ))`.
4. **Composite:** premultiplied black at that alpha, which equals a multiply blend over the page.

Measured (Playwright, SwiftShader): the soft edge's 90%→10% width is **11px at depth 8 and 33px at depth 24**, the 3× the model predicts.

## Consequences

- Cost is O(pixels × slabs). Fine for M1. **M2 must fix it for 100+ elements:** tile binning (each screen tile lists only slabs whose shadow can reach it, bounded by offset + 3σ). The heightfield texture comes back in M2 anyway, for half-resolution lighting with edge-aware upsampling. Revisit this ADR with GPU timestamp numbers then.
- The overlay caps its resolution (`maxDpr`, default 2). On a 3× display, the shadow next to a hard slab edge is drawn at lower resolution than the HTML. Barely visible (½ CSS px), but it is the same edge problem M2's edge-aware upsampling must solve.
- `data-depth` is currently **relative to the nearest lit ancestor** (badge 4 on card 8 → z 12). This is an API decision to confirm in M5.

## Addendum (M2): the cost problem, solved without changing the model

The analytic model stays. M2 removed both of the costs it scaled with (ADR 0003):

- **× slabs → × slabs per tile.** GPU tile binning gives each 16×16 tile only the slabs whose shadow can reach it (at most 64). Output identical within 1/255.
- **× pixels → × pixels at ½ or ¼ scale.** Lighting renders at reduced resolution. An edge-aware composite shades only the thin band of pixels near slab edges at full resolution:

| Quality | Pixels shaded exactly | Max difference vs full resolution |
|---|---|---|
| medium | 2.65% | 6/255 |
| low | 5.3% | 11/255 |

The heightfield texture predicted above did arrive: the lighting texture's second channel stores the receiving surface's height per texel. It is not used for marching, though.

**Still open:** whether shading cost is acceptable at quality "high" on integrated GPUs. SwiftShader can't tell us: its texture-sampling costs are inverted relative to real GPUs. That needs the GitHub Pages benchmark on real hardware.
