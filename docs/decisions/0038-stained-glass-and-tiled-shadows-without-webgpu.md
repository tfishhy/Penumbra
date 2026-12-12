# 0038 · Stained glass and tiled long shadows without WebGPU, the fallback's own timing, assistants that know the element

## Context

Phase 23's tube screenshot put the CSS fallback next to the GPU and showed two flaws. A red glass card's shadow is red on the GPU (glass lets `transmission × hue` of the light through, per channel) and grey in CSS (lab lamp: r − b 63 vs 2). And a tube's long shadow, drawn as up to six overlapping box-shadows sharing its darkness, showed bands and faded toward its far end, where the GPU's is even with a sharp far edge (the red glass's shadow ran 223 → 140 in CSS against an even 165 → 145).

23.2 made a coloured sun repaint the fallback on every scroll, like lamps. The brief's budget is ≤ 1 ms of main-thread JS per frame when idle, and nothing measured the fallback's repaint.

The MCP server sent no server-level instructions, and the skill taught only React, so an assistant wiring the tools' output into an Angular, Solid or Lit app had nothing to go on, although `<penumbra-scene>` and `docs/frameworks.md` exist.

## Options

1. **Coloured glass shadows:** (a) keep them grey; (b) a CSS `mix-blend-mode: multiply` layer per glass shadow (exact, but a new element per glass card, and blend modes force compositing); (c) keep the box-shadow and pick its colour and alpha so its "mix toward C" equals the GPU's multiply on the page's own colour.
2. **Long shadows:** (a) more overlapping layers, spaced at most one blur apart (the plan); (b) copies of the box laid end to end, each at the full darkness; (c) a gradient image per shadow.
3. **Scroll cost:** (a) cache mask images up front; (b) measure first, with the renderer's own timing in `stats().lastFrame`, and optimise only if over budget.
4. **Assistants:** (a) a new MCP tool that emits framework code; (b) MCP `instructions` and the skill naming the element and the attribute/property rule per framework.

## Decision

1c, 2b where it is exact and 2a's old layering elsewhere, 3b, 4b.

- `glassShade(opacity, albedo, page)`: on the GPU the glass blocks b = 1 − t·hue per channel and the page is multiplied by 1 − s·b. A box-shadow gives P·(1 − a) + C·a; with a = s·max(b) and C = P·(1 − w) + S·w, w = b / max(b) (S the light's shadow colour), that is P·(1 − s·b) + S·s·b. Clear and grey glass (min/max ≥ 0.9, as `isTintedGlass`) keep the plain shadow. Each coloured glass element gets its own `--penumbra-shadow` for the sun; `lampShadow` tints lamp, tube and bar layers.
- Overlapping layers can't give an even union: a point near the far end lies under fewer of them than one in the middle, whatever their spacing; the only even layout is copies end to end. So `stretchedShadow` tiles from the far end back, each copy at α, neighbours overlapping by α·σ so the blurred seams sum to ≈ α. The last copy keeps the step past the near end, under the element, where CSS never paints a box-shadow. That only holds when the shadow runs straight away from the element with no spread (beside a tube, past a panel's edge); off a corner or past a tube's end a tile moved under the element would show beside it, so those keep the overlapping layers. Each copy's reach (17.1) is taken at the middle of its visible part.
- The CSS renderer times each repaint and reports it as `stats().lastFrame` (`cpuMs`). Measured: a warm lamp took 1.1 ms per scroll frame, half of it a forced layout (`paint` read `clientWidth` after `writeNight` had rewritten the stylesheet). `paint` now reads the viewport once, before any write. The mask images were not the cost, so they are not cached.
- `INSTRUCTIONS` in the MCP server, and a section and table in the skill, both tested against the element's observed attributes.

## Consequences

- Without WebGPU, stained glass casts its colour (r − b 64 vs the GPU's 63) under lamps, tubes and the sun, in both themes. The colour is mixed for the page's background, not for whatever lies under each shadow.
- Beside a tube a long shadow is even with a sharp far end (distance from a straight line 2.4 vs the GPU's 1.4; 7.3 before) and usually needs fewer layers (2 for the lab's glass). A long fade now steps once per copy (about half a copy's change at each seam). Corner cases are unchanged.
- A scroll repaint costs 0.5–0.6 ms with a lamp and 0.3–0.4 ms with a coloured sun (was 1.1 and 0.7), and pages can read it.
- CSS chunk 8.07 → 8.76 KB gzip (lazy); core unchanged at 29.78 KB.
- Assistants told about the element by the server or the skill wire it the right way per framework; nothing new to install.
