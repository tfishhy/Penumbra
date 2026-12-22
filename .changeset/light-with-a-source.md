---
"penumbra-light": minor
---

- **Lighting directions.** Twelve whole ideas with a source of light (a window, a candle, a street sign), composed around your page's hero: `composeDirection` from the new `penumbra-light/design`, or `npx penumbra-light directions`.
- **Moves.** Change a scene with words: `applyMoves(options, ["bolder", "warmer"])`, or `npx penumbra-light move bolder`.
- **A checker for lazy lighting.** `npx penumbra-light check src/` reads HTML, JSX, Vue and Svelte and flags what weakens a lit page: one height for everything, glow everywhere, text casting boxes. `critiqueScene(options)` reviews the lights.
- The agent skill now designs with light: it finds a source first, applies moves, critiques and suggests ideas.
- **Fast scrolling no longer outruns the lighting.** A hard flick could show an unlit band at the screen's edge (146 px in our test); now none.
- Light through leaves is made of soft round discs, as it is outdoors, instead of blocky patches.
