# M1 — Static shadows prototype (plan + rendering explainer)

> **Status: done (2026-12-09).** Exit criterion met and asserted on real pixels in CI (`apps/dev/e2e/shadows.spec.ts`): the badge shadows its card on the side away from the light; cards shadow the page; the penumbra widens with height (11px at depth 8 vs 33px at depth 24). Screenshots: `docs/images/m1-default.png`, `docs/images/m1-low-sun.png`. Decision record: ADR 0002.
>
> Deviations from the plan: edge pixels blend two receivers by SDF coverage (fixes stair-stepped corners). Carried into M2: tile binning, and edge-aware upsampling (also needed at >2× DPR).

**Exit criterion (brief §7):** screenshots where a small badge visibly casts a shadow onto the card beneath it, and cards cast onto the background with height-dependent softness.

## The rendering approach, explained

### The world we model

Every lit element is a **slab**: a rounded rectangle floating at height `z` above the page, like a sheet of card on a table. The page is the table (height 0). A light far away (the sun: a *directional* light) comes in from a direction (`angle`, as on a compass) and an *elevation* above the horizon.

A point on any surface is in shadow from a slab if the line from that point toward the light passes through the slab. Only slabs **higher** than the point can shadow it. That one rule produces "the badge shadows its card, the card shadows the page, and the card never shadows its own badge".

### Step 1 — where does a slab's shadow land? (projection)

Take a slab at height `z_o` and a receiving surface at height `z_r` below it. The gap is `Δz = z_o − z_r`. Light arriving at elevation `e` travels `Δz / tan(e)` sideways while it drops `Δz`. So the shadow is **the slab's own shape, shifted away from the light** by

```
offset = Δz / tan(e)        (in the direction opposite the light)
```

A low sun (small `e`) gives long shadows; a high sun gives short ones. Higher slabs (bigger `Δz`) throw their shadows further.

### Step 2 — why shadows are soft (penumbra)

A real light isn't a point; it has a size (the sun covers about 0.5° of the sky, a window much more). Each point near the shadow's edge "sees" part of the light, so the edge is a gradient: the **penumbra**. By similar triangles, its width grows **linearly with the gap**:

```
penumbra width ≈ Δz × softness
```

This is the physical reason a card raised 2px has a crisp shadow and one raised 40px has a soft, spread-out one.

### Step 3 — computing a blurred rounded rectangle exactly (no blur pass)

A soft shadow is "the shadow shape, blurred by the light's shape". Blurring is normally expensive: you sample many neighbours per pixel. But our shapes are rectangles, and there is a closed form.

- Blurring a 1D *box* with a Gaussian gives a difference of two **error functions** (`erf`). A Gaussian blur is separable (do x, then y), so a **sharp rectangle** blurred by a Gaussian is just `erfX × erfY`: a handful of math ops per pixel, no texture reads.
- **Rounded** corners break separability slightly. Evan Wallace's *"Fast Rounded Rectangle Shadows"* technique (used for years by browsers and UI toolkits) integrates exactly along one axis and samples a few points along the other. It is accurate and cheap.

A good property falls out for free: when the penumbra gets wider than the slab itself (a small badge floating high), the blurred shadow **never reaches full darkness**. High, small things cast faint, diffuse shadows, as in reality. We don't fake that with an opacity rule; it emerges from the maths.

### Step 4 — which surface is each pixel on? (the height lookup)

For each pixel we need the height of the surface we're looking at (page, card, or badge). That's the **top-most slab containing the pixel**, found with the rounded-box **SDF** we already have (`sdRoundedBox < 0` means inside). The brief's full design stores this in a *heightfield texture*. For M1's handful of slabs, the fragment shader just loops over all slabs. The texture arrives in M2, when we need half-resolution lighting and edge-aware upsampling.

### Step 5 — combining several occluders

Light that gets past slab A can still be blocked by slab B, so visibilities **multiply**:

```
visibility = Π over slabs higher than me (1 − shadowCoverage_i)
```

### Step 6 — compositing over the HTML

The canvas outputs **black with alpha = 1 − visibility (× shadow strength)**. With premultiplied alpha, "black at alpha a over the page" equals **page colour × (1 − a)**, exactly a multiply. So for shadows we don't need `mix-blend-mode` at all, and text inside a shadowed card darkens correctly. (Highlights in M3 *lighten*, which needs a second, additively blended layer.)

### Why analytic instead of ray-marching (for now)

The brief lists two options: march rays through a heightfield texture, or evaluate slab shapes analytically. For M1, analytic is **exact** (no step-size artefacts), cheap at this scale, and easy to test against a CPU reference. Its cost grows with *pixels × slabs*. That is the M2 problem, solved with **tile binning**: each screen tile only checks the slabs whose shadow could reach it. ADR 0002 will record this.

## Build steps

1. `packages/core/src/shaders/shadows.wgsl`: full-screen pass (one triangle covering the screen). It reads a storage buffer of slabs and does steps 1–6, commented line by line.
2. `packages/core/src/scene.ts`: slab and light types, packed into a `Float32Array` with a documented layout (unit-tested). The same TS functions are a CPU reference for the shadow maths (projection, erf coverage), with unit tests.
3. Overlay gets `setScene({ slabs, light })`, which uploads the buffer and invalidates.
4. Dev page: `data-depth` attributes on the cards and badge. **Read once at load** (live sync is M2) and converted to slabs. A small control panel for angle / elevation / softness, for exploring.
5. Playwright: screenshots at fixed light settings, plus pixel assertions:
   - darker just "downlight" of the badge on the card than far from it;
   - card shadow on the page offset in the expected direction;
   - a high card's shadow edge is wider than a low card's (measure the 10–90% ramp).
6. ADR 0002: analytic shadows vs heightfield marching.

## Open questions (my default in brackets; I'll proceed with these unless you say otherwise)

1. Default light: top-left sun, angle 135°, elevation 40°, softness 0.6, as in the brief's example. [yes]
2. Units: `z` in CSS px. [yes, so the brief's "data-depth=8" means 8px of elevation]
3. Shadow colour: neutral black for M1. Tinted shadows (picking up the light's complementary colour) are an M3 material/lighting concern. [yes]
