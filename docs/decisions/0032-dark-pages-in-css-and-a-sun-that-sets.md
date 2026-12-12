# 0032 · Dark pages without WebGPU, and a default sun that sets with night

## Context

Phase 18 made positioned lights show on dark pages by day on the GPU, and made night pages readable before the pointer arrives. The CSS fallback had neither. A pass over partial nights (0.3–0.7) then showed that with the default lights `night` barely dimmed the page. Two performance ideas carried over from Phase 18 (culling haze and reflections, a cheaper tint) were still open.

## Options

1. **Dark pages in CSS:** (a) a second fixed layer; (b) reuse the pool layer (17.1), switching it from the grey dim to screened colour on dark pages, with the raised elements cut out of its mask.
2. **The resting cursor in CSS:** (a) a CSS-only rest; (b) nothing, if the scene already hands the rest point to both renderers (check and test).
3. **The default sun at night:** (a) leave it: a directional light at night is moonlight at its own intensity; (b) the default rig's sun sets with night; explicit lights stay as given.
4. **The tint's cost:** measure, then decide.

## Decision

1b, 2b, 3b, 4: no change.
- On a dark page the pool layer paints each pool in its light's colour at CSS_DAY_ADD × (1 − e^(−2·i·E)) × (1 − night), screened, with the page's raised elements cut out of its mask. The page's darkness comes from its background colour, on the GPU's curve.
- The scene sends the rest point to whichever renderer it has; the fallback follows it.
- The default sun's strength and intensity × (1 − night). A developer's own sun is their statement of the moon.
- The tint costs +37 ms (3.5 %) with one coloured light in software. Avoiding it needs per-light precomputed chroma, and the light struct has no free floats: not worth it for ~3 %.

## Consequences

- Without WebGPU, a spotlight's cone and a lamp's pool read on dark pages too (the cone's centre +8 over the page outside, was 0).
- With the default lights, night 0.7 now dims the page clearly (by more than 40 of 240 at the far corner, was 18).
- A page that used the default lights with night and expected the sun to stay bright will be darker; api.md says how to keep a sun at night (pass it in `lights`).
- docs/dark-themes.md explains how light reads on dark pages.
