# 0018 · Presets as light lists

## Context

Phase 5 asked for named lighting presets (studio, desk-lamp, sunset, neon-night, overcast, gallery), a showcase page per preset, and complete API docs with images. Presets are the first API aimed at people who don't want to tune lights; they must look good on pages the engine has never seen, cost nothing unless used, and not change any existing API.

## Options

1. **Presets as engine state:** a preset id uploaded to the GPU, with rig-specific shader terms (a colour grade per preset, say).
2. **Presets as light lists:** a pure function `presetLights(name, view)` returning lights the engine already supports (and a theme), placed in viewport fractions; `createScene({ preset })` and `setPreset()` call it.
3. **Presets as full looks:** lights plus materials, quality and page colours.

## Decision

Option 2.
- A preset is data, not code in the shader: it adds no override, no uniform and no bundle weight beyond about 0.4 KB gzip.
- The rig only uses existing light types, so every preset inherits their tests, fallbacks and the CSS renderer's handling.
- Presets set lights and, for neon-night, the theme. They never touch materials, quality or page colours, so swapping one on a finished page changes only its light. The showcase pages choose page colours per preset in their own CSS, as an app would.
- An app's own `lights` win over `preset`, and an app's own theme wins over a preset's.
- The showcase gallery embeds six iframes, one scene each, rather than six scenes on one page: one scene lights one root, and frames keep each page's CSS and viewport-relative placement.
- The API docs reuse the roadmap's images, each rendered by the engine for a tested item, and a unit test reads the light types, material names and presets from the code, so a new one can't ship without a docs row.

## Consequences

- Presets are placed for the viewport when chosen and don't follow a resize (call `setPreset` again). A resize-following rig would need lights in viewport units, which only some light types have.
- Gallery-style multi-scene pages cost one GPU context per frame; fine for a screenshot page, not a pattern to recommend.
- Rig values were tuned by eye on SwiftShader renders; how they look on real displays is an owner check.
- Caustics were toned down (gain 0.7 to 0.5) after the gallery rig showed several lights drawing outline-like rings around glass.
