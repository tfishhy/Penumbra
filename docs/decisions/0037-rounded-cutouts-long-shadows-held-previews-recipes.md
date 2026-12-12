# 0037 · Rounded cut-outs and neutral long shadows without WebGPU, previews on a held clock, framework recipes

## Context

Phase 22's dark-theme screenshots of the CSS fallback showed dark square notches outside rounded cards' corners: on a dark page the pool layer adds the lamps' light everywhere except over raised elements' tops (19.1), and those holes were square boxes, so the unlit page showed in each corner (11.2 luma at the tall card's corner). The tint veil cut only point lights' shadows (22.2); a coloured sun, tube, panel or bar still tinted its own shadows, which the GPU keeps neutral (late sun: 13.4 b − r apart from the GPU in the tall card's shadow).

The MCP server's `render_preview` waited `settle` ms of real time after the scene was ready, then took a screenshot. An animated page (dust, flicker) asks for a frame every 33 ms, and under software WebGPU each takes about a second, so the screenshot waited behind the GPU, as the e2e tests did before 22.1.

`<penumbra-scene>` works in any framework, but Angular and Solid set unknown props on custom elements as properties, and the element reads its options from attributes: a `[night]` binding does nothing, silently.

## Options

1. **Rounded holes:** (a) leave square; (b) an SVG `rect rx` per hole, with the element's `border-radius` read with its layout; (c) per-corner and elliptical radii as an SVG path.
2. **Long lights' and the sun's shadows:** (a) one cut per box-shadow layer a stretched shadow draws (up to 6); (b) one cut, their bounding box; the sun's as its single box-shadow's box.
3. **Previews:** (a) a shorter `settle` for animated pages; (b) hold the page clock (Playwright's fake timers, installed before load), pause it once the scene is ready and move it on by `settle`.
4. **Frameworks:** (a) a binding package each; (b) recipes for the custom element, each checked by a test that parses it.

## Decision

1b, 2b, 3b, 4b.
- `LampBox.radius` from the computed `border-top-left-radius` (`cornerRadius`: px, a percentage of the smaller side, at most half of it); `maskRect` draws a rounded rectangle as SVG, a square hard one stays a gradient; a shadow's cut takes radius + spread, as CSS grows a box-shadow's corners.
- `tintCuts` handles every coloured light (`tints`): the sun's cut is the caster moved by `shadowStep × height`, σ = height × softness; a long light's is the bounding box of `stretchedLayers`. A coloured sun sets the renderer `tracking` (measure, follow scroll) as lamps do.
- `renderPreview` installs the clock before `goto`, pauses at ready + 50 ms, `fastForward(settle − 32)`, `runFor(32)` (the jump-then-run of 22.1's `advance`).
- `docs/frameworks.md` with Angular, Solid and Lit; `frameworks.test.ts` checks each tag's bindings against the element's observed attributes.

## Consequences

- Without WebGPU, rounded cards on dark pages have no corner notches (11.2 → < 1 luma), and a coloured sun's shadows are as neutral as on the GPU (−2.8 vs −2.6 b − r shift). A tube's diagonal shadow is cut as its bounding box, a little more than it covers; a tinted glass's shadow loses the light's tint but takes none of its own. Only the top-left radius is read. CSS chunk 7.58 → 8.07 KB gzip (lazy); core unchanged.
- A preview's page timers are held too: a page whose own script animates by `setTimeout` shows that state at `settle` ms, not later.
- Three more frameworks have a tested recipe and no new package or dependency.
