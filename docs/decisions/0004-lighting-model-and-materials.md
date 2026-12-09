# 0004 — Lighting model, one-canvas compositing and materials

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M3

## Context

After M2 the engine drew one kind of thing: a directional light's soft cast shadows, as a darkening overlay. M3's exit criterion (brief §7) is **a material showcase page that looks clearly better than CSS shadows**. That needs:

- more lights: lamps, a light that follows the cursor, and sky light (contact shadows);
- the lit side as well as the dark side: edge highlights, sheen, glass;
- dark pages, where a darkening overlay barely shows;
- all without touching the page's own pixels. The overlay is a canvas on top of real HTML (brief §4): it can only blend over the page, never read it.

The model is described step by step in [`docs/plans/M3-lighting-model.md`](../plans/M3-lighting-model.md). This record covers the decisions and what they cost.

![The showcase under the default sun: Penumbra on the left, a layered CSS box-shadow on the right](../images/showcase-sun-light.png)

## Decision 1: lights multiply, each with its own shadow geometry

Up to 8 lights, in a uniform array. Every light reuses M1's one primitive, an analytic Gaussian-blurred rounded rectangle ([ADR 0002](0002-analytic-shadows.md)). Only where the rectangle lands and how blurred it is change per light:

| Light | Shadow of a slab Δz above the receiver |
|---|---|
| directional (sun) | the slab's shape, slid by Δz·cot(elevation) away from the sun; σ = Δz·softness |
| point (lamp at height h) | the slab scaled about the lamp's footprint by s = (h − z_recv)/(h − z_occ), by similar triangles; σ = size·Δz/(h − z_occ). s is capped at 8 as an occluder nears the lamp's height |
| cursor | a point light whose (x, y) is the pointer, in viewport space |
| ambient (sky) | a sun straight overhead with a huge apparent size: no offset, σ = Δz·spread |

The sky model is not just convenient. For a wide element at height h, the share of the sky hidden from a point d px outside its edge is ½(1 − d/√(d² + h²)): ½ at the edge, ~0.15 at d = h. A blurred rectangle with σ = h gives ½ and 0.16. Low elements get a tight, dark contact line and high ones a wide, faint pool, with no extra machinery.

**Combining.** Each light darkens by `strength × falloff × (1 − visibility)`, and lights darken what the others left: `k = Π (1 − sᵢ·fᵢ·(1 − vᵢ))`. Rejected: an energy-normalised sum. The product is bounded to 0..1 whatever the number of lights, and each light's strength stays an independent knob a designer can turn.

## Decision 2: one canvas does both darken and lighten

Shadows are a multiply (`page × k`). Highlights are a screen (`L + page·(1 − L)`).

| | Two canvases + `mix-blend-mode` | One premultiplied canvas (chosen) |
|---|---|---|
| Exact for | everything | white light: exact; tinted light: approximate (below) |
| GPU memory, compositor fill | 2 full-screen layers | 1 |
| Compositing | blend modes force the browser to isolate and blend the layers below | ordinary "over", which every compositor does at no extra cost |
| Frame sync | two canvases must present in the same frame | one present |

Packing: `rgb = L`, `a = 1 − k(1 − max L)`. "Over" gives `out = rgb + page·(1 − a) = L + page·k·(1 − max L)`.

For white light (L the same in every channel) that is exactly multiply-then-screen. For tinted light, the single alpha must use the brightest channel, so the other channels come out darker by `page·k·(max L − L)`. With the faint, near-white highlights a UI wants, that error is under a few levels. `rgb ≤ a` holds, as premultiplied alpha requires. The CPU reference and tests are in `packages/core/src/highlight.ts`.

## Decision 3: highlights from a bevel, not a height map

A page has no normals: every element's top is flat. What makes an element *look* raised is its rim catching light. So every element gets a thin quarter-round bevel along its outline, and the normal there comes from the **SDF gradient** (`sdgRoundedBox`, tested against finite differences): sin θ = 1 − t/bevel at distance t inside the outline, n = (g·sin θ, cos θ).

Per light, with ℓ toward the light:

- **Diffuse change** `n·ℓ − ℓ.z`: zero on the flat top, so the designer's colours are untouched there. It lightens rims facing the light and darkens, at 0.35×, rims facing away.
- **Specular**, Blinn–Phong, with the viewer straight above.
  - Under a lamp or the cursor it gives a hotspot that moves with the light: the "sheen".
  - Under a sun, h is the same everywhere, so it would lift a whole flat top evenly, only shifting the element's colour (+26 levels on a dark frosted tile). So a sun's specular is taken relative to the flat top, like diffuse: a glint on the rim only.
- **Fresnel** (glass): a bright rim wherever the bevel is steep, on every side, whatever the lights.

Rejected: a height map or per-element normal texture. It costs memory per pixel and a rasterisation pass, and it gives nothing a bevel doesn't for flat UI.

## Decision 4: materials are a tiny table; shadows need only one number from it

`data-material` picks a row of an 8-entry uniform table. The rows are matte (default), gloss, metal, glass, frosted, and emissive (gloss until M4). The columns are rim, bevel, sheen, shininess, metal, transmission and fresnel. The albedo comes from the element's computed `background-color` (metal reflects in its own colour).

**Layout matters more than the maths.** The shadow loops read every slab near a pixel, per light, per pixel. The slab record is therefore split:

- *geometry*: 2 × vec4 (rect, radius, z, fixed, **opacity = 1 − transmission**), read in those loops;
- *look*: 1 × vec4 (albedo, material id), read once per pixel for the surface it's on.

Glass's transmission is precomputed into the geometry, so the inner loop never touches the material table.

Measured on SwiftShader: loading the unused third vec4 in the loops alone cost ~15% of shading time (168 → 147 ms in an isolated test).

**The composite's exact band follows the bevel.** The half-res composite interpolates lighting only away from edges ([ADR 0003](0003-live-sync-and-half-res-lighting.md)). Rims change within 1.5–3 CSS px, so a texel on a slab widens its "mixed" band by that slab's bevel. The page side stays at 1 texel.

The proof extends: an interpolated pixel on a bevel would need a texel on the same surface within 0.71 texels of it, and that texel would be inside the band. Without the widening, frosted's 3 px rim at 2× medium is off by up to 8 levels. With it, medium matches high exactly (e2e test, which fails with the widening removed).

## Decision 5: the overlay draws over text, so highlights stay faint

The overlay covers everything, labels included. A lighten over dark text lowers its contrast.

The first sheen values (0.45 for gloss) took muted grey text on white from 6.4:1 to ~3:1 at a lamp's hotspot. Sheen is now 0.15 for gloss (0.25 metal, 0.2 glass, 0.1 frosted). That keeps such text at or above WCAG AA (4.5:1) at the hotspot's peak.

Rims sit on element outlines, where text rarely is. Readers who ask for more contrast get everything at half strength (Decision 7).

## Decision 6: dither the 8-bit output

The canvas is 8 bits per channel. A faint, slowly varying, tinted highlight (metal under a lamp) steps every 1/255. Colour and alpha step at different places, and the composite showed visible vertical stripes.

The final output now adds ±½ step of interleaved gradient noise (Jimenez 2014) before the GPU rounds:

- the same offset goes on colour and alpha, so premultiplication holds;
- pixels with no effect stay exactly transparent;
- the noise is a function of the pixel position only, so a frame that doesn't change stays bit-identical.

## Decision 7: themes are light rigs; preferences adapt any rig

- **`theme`**: `"light"` (default), `"dark"` or `"auto"` (follows `prefers-color-scheme`, live).
  - A theme only chooses the default sun and sky. Explicit `lights` are never changed by it.
  - Dark rig: on a near-black page a multiply barely shows, so depth comes from the lit side: highlight intensity 1.4 (vs 0.8), softer sun shadow (0.9 vs 0.6), wider sky (spread 1.4).
  - The default is `"light"` because `"auto"` only suits pages that follow the OS setting themselves.
- **`prefers-contrast: more`**: every light's strength and intensity × 0.5. Measured: the shadow depth beside a card drops to 0.35–0.65 of full (e2e).
- **`prefers-reduced-motion: reduce`**: cursor lights are switched off. The plan said "freeze". But a frozen cursor light leaves a stray lit spot where the pointer last was, which is worse than none.

![Dark theme, cursor light over the gloss tile](../images/showcase-cursor-dark.png)

## Measurements

Rims at 2× on a dark (#1d1d1f) button, default sun + sky, quality high. Lit rim / far rim, relative to the face (red channel):

| matte | gloss | metal | glass | frosted |
|---|---|---|---|---|
| +8 / −5 | +17 / −2 | +3 / −7 | +40 / +34 | +32 / +18 |

(Metal on a near-black element reflects little: its highlights take its colour.) Glass's contact shadow is 0.36× as deep as matte's; 0.35 is expected from transmission 0.65.

**Cost on SwiftShader (CI's software GPU), p50 per frame:**

| | before M3.3 | after |
|---|---|---|
| n=100 high | 140 ms | 254 ms |
| n=100 medium | 136 ms | 243 ms |
| n=500 high | 181 ms | 295 ms |

Engine CPU p50 is unchanged at 0.2–0.3 ms; idle frames are still 0, and the ticker still skips 10/10.

**Why SwiftShader is not the budget.** SwiftShader runs both sides of a branch under a lane mask, so its cost tracks the shader's total code per pixel. The highlight code cost it ~60 ms even where every pixel skips it (measured by deleting the code: 241 → 182 ms). Its half-res composite likewise pays for the exact-shading fallback on nearly every pixel, which is why its "medium" is barely cheaper than "high".

Real GPUs skip coherent branches. Flat matte pixels, most of a page, skip the highlight maths and the gradient. So the ≤ 4 ms "medium" budget can only be checked on real hardware: the [benchmark page](https://tfishhy.github.io/Penumbra/bench/) on an integrated GPU (pending since M2).

## Consequences

- One canvas keeps compositing cheap. Tinted highlights are approximate (Decision 2), and highlights draw over text (Decision 5): sheen stays faint by design.
- Glass is a lighting effect only. It lets light through and glints, but it does not blur or refract the page behind it; CSS `backdrop-filter` still does that part.
- Materials are a fixed table until the M5 API freeze. Custom materials (a `materials` option) are an easy extension: the table is already a uniform.
- The shader is larger. On real GPUs only bevel pixels and glossy surfaces under lamps pay for highlights. The real-hardware numbers will tell whether that holds within budget; if not, the first lever is a shadow-only pipeline variant for scenes with no highlights.
- The M3 exit criterion is a judgement call. The showcase is at [`apps/dev/showcase.html`](../../apps/dev/showcase.html) (online: [showcase](https://tfishhy.github.io/Penumbra/showcase.html)). Its images are regenerated with `pnpm --filter @penumbra/dev screenshots`. What the CSS column cannot do:
  - shadows that land on each surface at its own height (the toast's shadow shifts more on the page than on the tiles);
  - lamps and a cursor light whose shadows point away from them per element;
  - contact shadows that tighten for low elements;
  - glass that casts a pale shadow;
  - rims that turn with the light.
