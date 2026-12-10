# 0023 · Room to grow, and how dim rooms look

## Context

Phase 9 left the core at 29.93 KB of its 30 KB budget, so every new effect meant cutting another. The scenarios (docs/LIGHTING_SCENARIOS.md) still asked for four things: a spotlight that follows the pointer, dust visible in beams, the colourless, bluish look of a dark room, and the soft light a lit floor throws around a room.

## Options

1. **Size:** (a) trim effects; (b) move more optional shader code (haze's passes, glare, material knobs, glass edges, glow rims) into chunks loaded on first use, like Phase 9's.
2. **Follow-spots:** (a) a new light type; (b) `target: "cursor"` on the existing spotlight, resolved by the scene each pointer move.
3. **Dust:** (a) per light, in the haze march; (b) one field per page, applied where the haze is read back at full resolution.
4. **Dim rooms:** (a) new options for night vision and lit-surface bounce; (b) both as part of `night`, as analytic terms.
5. **Bounce from lit surfaces:** (a) seed the radiance cascades from the lit page and run them again; (b) a smooth far-field term per lamp.

## Decision

1b, 2b, 3b, 4b, 5b.
- **Chunks (1b):** effects then cost only the pages that use them. A stub must still name any binding only its file's functions use: pipelines use "auto" layouts, which drop unused bindings, while the bind group always carries them (the first haze stub broke every page this way; `lazy-shaders.test.ts` now checks it).
- **A target, not a type (2b):** a follow-spot is a spotlight aimed somewhere else; everything spotlights do (cones, haze, patterns, the CSS fallback) keeps working. It keeps its aim when the pointer leaves (a stage spot holds its mark) and stills under reduced motion.
- **One dust field (3b):** the haze march runs per 4 px cell and is blurred, too coarse for motes; per-light dust at full resolution would need a texture per light. Motes are the haze's own light gathered into specks, so they only show in beams.
- **Part of night (4b):** both are how a dark room looks to the eye and the camera, not looks to opt into. Both are kept gentle (night vision 0.45 at most, bounce 0.07 of the page's colour) so a warm fill stays warm and a lamp's far side stays dark.
- **Analytic bounce (5b):** the second bounce through a room is very smooth; a per-lamp term R0²-shaped around its pool gets the look for a few ALU ops, where a second cascade pass would double the bounce cost.

## Consequences

- Core 29.34 KB gzip after all of Phase 10 (28.72 after 10.1); haze's chunk 1.4 KB.
- New: spot `target: "cursor"`, `dust` and `dustPhase` (internal) on lights, two uniforms (`dust`, `dustTime`) in the struct's padding.
- Night pages change slightly: dark corners are greyer and bluer, and the dark near a lamp is lighter and takes the page's colour. Light pages by day are unchanged.
- Dust is faint on light pages, by design: a beam's air adds little light there.
