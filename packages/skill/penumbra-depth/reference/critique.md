# Critique: judging how a page is lit

First the machine, then your eyes. Never the other way round: it is easy to like your own page.

1. `npx penumbra-light check src/` for the markup (exit code 2 when there is something to fix; `--json` for tools).
   With the page running and Playwright in the project, `npx penumbra-light check <url>` lists the text the lighting makes hard to read. Do it at phone width too (`--page 390x844`).
2. `npx penumbra-light critique` with your scene options (JSON) on stdin, or `critiqueScene(options)` from `penumbra-light/design`, for the lights.
3. A screenshot at desktop and phone width, with and without the lighting (`scene.destroy()`), if you can take one. If you can't, say so. With the Penumbra MCP server, `preview_depth` takes both pictures and lists the text the light made hard to read: each line of that is a P0.

## Score it, 0 to 4 each

| | 0 | 4 |
|---|---|---|
| **Source** | You can't say where the light comes from | One sentence, and the shadows agree with it |
| **Hierarchy** | Everything is raised | Squint: the hero is the first thing left, the action the second |
| **Legibility** | Text disappears in the dark or under a pattern | Every label readable at its darkest |
| **Materials** | A sample card | Each one is what the thing would be made of |
| **Restraint** | Remove anything and it improves | Remove anything and it's worse |

Be hard. A default scene done well is 12 of 20. Below 2 on legibility, nothing else counts.

## Rank what to fix

- **P0** people can't read or use something
- **P1** the light contradicts itself: two suns, a shadow on the wrong side, a strobe, colours that change quicker than anyone reads
- **P2** flat or busy: no leading light, a pattern blurred to a stain, several lights moving
- **P3** a cliché, or polish

Report the score, then at most five findings, each as *what, where, why it matters, the fix*. Then fix the first one and look again. Stop when the next fix would be taste, not repair.

## Signs nobody chose

Every card at the same height. A cursor light because it was there. Violet glow on near-black. Glass over a flat colour. Glow on every button. Haze over a dashboard. A spotlight on a table of data. If you find one, the fix is rarely to tune it: go back to *Find the light first*.
