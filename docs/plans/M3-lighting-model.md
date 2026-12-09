# M3 — Lighting model (plan)

**Status: built** (commits def7b38 … this one). Decisions and measurements: [ADR 0004](../decisions/0004-lighting-model-and-materials.md). Deviations from this plan are marked *(changed)*.

**Exit criterion (brief §7):** a material showcase page that looks clearly better than CSS shadows.

Lucas asked for the milestones to run without stopping for approval, so the open questions below record the defaults chosen, to be revisited at the M5 API freeze.

## The model in one paragraph

Every pixel of the page is a surface: the page itself at z = 0, or the top face of a lit element at its height. What reaches that surface is:

- **ambient light**, partly blocked by elements just above it (ambient occlusion: contact shadows);
- **each light's direct light**, blocked by elements between the surface and that light (cast shadows);
- **light reflected toward the viewer** by the surface's material: edge highlights where the rim of an element bevels toward a light, and specular sheen on glossy tops under point and cursor lights.

The engine can't change the page's colours. So it expresses all of this as one **darken** factor (shadows and AO, a multiply) and one **lighten** colour (highlights, a screen), composed into a single premultiplied canvas.

## Steps (each lands as its own commit, with tests)

### 1. Multiple lights: directional, point, cursor

- `lights: Light[]` replaces the single `light`.
- **Directional** works as now.
- **Point** lights sit at `(x, y)` in document space, `height` above the page, with a `radius` of influence.
- **Cursor** is a point light whose `(x, y)` follows the pointer, in viewport space like fixed elements. It stays put under `prefers-reduced-motion`. *(changed: it is switched off instead, see step 4.)*

**Shadow geometry for a point light.** The shadow of a rectangle under a point light is that rectangle *scaled about the light's footprint* by s = (h_light − z_receiver) / (h_light − z_occluder), so the existing Gaussian-blurred rounded-rect formula still applies. The light's `size` (an area light's radius) sets the penumbra: σ grows with size × (z_occ − z_recv) / (h_light − z_occ).

**Combining lights.** Visibilities combine per light, and the lights combine multiplicatively: `k = Π (1 − strengthᵢ · falloffᵢ · occlusionᵢ)`. It is bounded, and each light keeps an independent knob.

**Binning.** The tile influence box becomes the union over lights.

**Tests.** A CPU reference with unit tests for the projection, and e2e tests that a point light's shadows point away from it.

### 2. Contact shadows / ambient occlusion

An ambient term: each higher element blocks part of the sky above a surface. Approximated by the element's footprint blurred with σ ∝ Δz and no offset. Low elements get a tight, dark contact line; high ones a wide, faint pool. This is the "ambient + key shadow" pair real lighting produces, which a CSS designer fakes with two stacked box-shadows. It is independent of light direction.

**Tests.** CPU reference, and an e2e check that the gap under an element is darker than under the plain page.

### 3. Lighten layer, materials and edge highlights

**Composite.** The darken factor k and lighten colour L compose in one premultiplied output: `rgb = L`, `a = 1 − k·(1 − max(L))`. Over the page this gives `L + page·k·(1 − L)`: exactly "multiply by k, then screen L" for white light, and close for tinted light. The approximation is written up in ADR 0004.

**Edge highlights.** Each element's rim is a small bevel. Its normal comes from the SDF gradient and a bevel profile. Rims facing a light brighten, and rims facing away darken slightly. The bevel is thin (≈ 1–3 CSS px), so the half-res composite's "exact" band widens to cover it.

**Specular sheen.** Blinn–Phong on flat tops (the viewer looks straight down) for point and cursor lights: a soft hotspot that follows the cursor over glossy cards.

**Materials.** `data-material` selects a material, which is read at rescan. `background-color` is also read at rescan, as albedo (tints metal):

| Material | Behaviour |
|---|---|
| matte (default) | Faint rim, no sheen |
| gloss | Crisp rim, sharp sheen |
| metal | Strong rim and sheen, tinted by albedo |
| glass | Bright all-round Fresnel rim; casts lighter shadows (light passes through) |
| frosted | Like glass, softer |
| emissive | Parsed now; glow and bounce come in M4 |

**Slab layout.** Grows to 3 × vec4: rect, params, colour.

### 4. Themes: light, dark, auto; reduced motion; contrast

- `theme: "light" | "dark" | "auto"`. Auto follows `prefers-color-scheme` and reacts to changes. Default "light": "auto" suits only pages that follow the OS setting themselves. A theme is the default light rig; explicit `lights` are left alone.
- On dark pages, multiply shadows barely show, so the dark preset leans on rims and sheen and uses fainter, wider shadows.
- `prefers-contrast: more` reduces the effect (every light's strength and intensity × 0.5).
- `prefers-reduced-motion` switches cursor lights off. (Planned: freeze them. But a frozen cursor light leaves a stray lit spot where the pointer last was, so it is dropped instead.)

### 5. Material showcase page and ADR 0004

`apps/dev/showcase.html` shows every material, under directional, point and cursor lights, in light and dark themes. Beside it, the same layout styled with a well-made CSS `box-shadow` stack (the best CSS can do) for an honest comparison. Playwright screenshots of both go into `docs/images`.

ADR 0004 covers the lighting model, the one-canvas compositing and its approximation, and materials.

## Open questions (defaults chosen)

- **Light combination.** Multiplicative per-light darkening, not energy-normalised sums. It is simpler to tune and never overshoots. Revisit if multi-light scenes look too dark.
- **Bevel width.** A material parameter (default 1.5 CSS px), not a per-element attribute, until there's a use case.
- **API shape.** `light` is kept as sugar for `lights: [directional]` until the M5 API freeze.
