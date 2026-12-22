# 0042 · Shade only the pixels that show it, and load only the renderer a page uses

## Context

At quality medium and low, light is worked out on a ½- or ¼-size texture and stretched over the canvas. Pixels at an outline can't be interpolated, so the composite shades them from scratch. On the owner's iPhone shading alone took 4.8 ms a frame, over the 4 ms budget; on their PC, with every effect on, the composite took twice as long as the shading it stretches.

And the core held the whole WebGPU renderer, so a page without WebGPU downloaded 30 KB, of which it used 10, and then the fallback.

## Options

1. **Shading:** (a) answer shadows that are clearly 0 or 1 without sampling; (b) a list of slabs per light in each tile; (c) don't shade texels at edges, which the composite never reads.
2. **The composite:** (a) one shader with an early exit, as it was; (b) two draws, a small shader everywhere and the full one only where an outline is near, each pixel deciding for itself; (c) the same, with indirect draws over a list of tiles built on the GPU.
3. **The renderers:** (a) both in the core; (b) the WebGPU one in a chunk loaded once an adapter is found; (c) the same, loaded while the adapter is requested.

## Decision

1c, 2b, 3c.

- 1a gained nothing measurable. 1b was 13 % slower on an ordinary page and no faster with four lights: the tiles' lists are short, and walking bits costs more than it skips.
- 2b keeps the old test per pixel, so the picture can't change; the tiles only have to include every pixel that needs shading. `edgeCells` answers that from two distances per slab and quarter tile. 2c saves only vertices, about 24 a tile.
- 3c, because on a page with WebGPU the two waits then overlap. The device request stays in the core.
- The size check now adds up what a page downloads: the core and one renderer, 31 KB for each.
- Chunks that only `import()` loads are minified in full. The rest keeps its whitespace for the `@__PURE__` marks, which an app's bundler needs to drop unused exports; a chunk that is used whole has nothing to drop.

## Consequences

- GPU time in software at 100 elements, medium: 958 → 509 ms a frame; with every effect 1999 → 1122. The size of the gain on real GPUs is still to be measured there.
- An outline test that says no wrongly leaves a hole in the light. It happened once, with icons, whose mask gave no real distance; `tiles.test.ts` and `quality.spec.ts` guard it. Any new kind of outline has to give `receiverAt` a true distance, or at least one that isn't too small.
- A page on the fallback downloads 18.5 KB instead of 39.7. One on WebGPU downloads the same 30.2 KB, 9.8 of them in the app's own bundle.
- The renderer's chunk is asked for once the core runs. On a fast connection the first lit frame comes when it did (668 against 683 ms). On a slow phone connection (150 ms round trips) it comes one round trip later, 1511 against 1372 ms. The page itself doesn't wait for it, and the lighting fades in.
- If the chunk fails to load, the page gets the CSS fallback.
