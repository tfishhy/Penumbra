# 0026 · Room again, a glossy floor, and previews for assistants

## Context

Phase 13 started with the core at 29.97 of its 30 KB budget, so it had to make room before adding anything. Its other items: a glossy page that reflects what stands on it, easing in React, the M7 AI layer's last piece (an MCP server that shows an assistant what lighting does to a page), and the cost of the new effects.

## Options

1. **Room:** (a) shrink the shading pass; (b) move code only some pages use into chunks loaded on first use.
2. **Reflections:** (a) render the page's elements into a texture and blur it (a real mirror pass); (b) per pixel, test the slabs above the surface at the point whose mirror image lands there.
3. **Where the reflection goes:** (a) under the overlay's shadows; (b) over them.
4. **The MCP server's bundle:** (a) start a local static server and load from it; (b) answer requests on the page's own origin by interception.

## Decision

1b, 2b, 3b, 4b.
- **Lazy chunks (1b):** element shapes (mask registry, 0.95 KB), embossed text's DOM side (0.59 KB) and night's shading (0.59 KB) load on first use; core 29.97 → 29.29 KB. The shading pass is what every WebGPU page runs, and the presets and time of day back sync exported functions, so the 28.5 KB target was missed.
- **Per-pixel test (2b):** the engine never reads the page's pixels, and the slabs already carry each element's colour (albedo), so a reflection is a soft-edged box in that colour, dropped 0.75 × the element's height and blurred by 0.35 × it. One more loop over the tile's slabs, only on glossy pages (a lazy shader extra).
- **Over (3b):** a reflection is specular light from the element, which the element's shadow (less light from the lamp) doesn't dim; under a card's shadow on a polished table its pale image still shows.
- **Interception (4b):** pages served over https would block a local http server as mixed content, and a port can clash; requests under `/__penumbra__/` on the page's own origin are answered from the built bundle. HTML strings are served from an https origin, since WebGPU needs a secure context.

## Consequences

- Core 29.50 KB gzip after the floor's plumbing; new lazy chunks: mask-registry, emboss-dom, night, reflect.
- New API: `floor: { gloss }`, `scene.setFloor()`, `FloorOptions`; `<DepthProvider transition>`; the provider follows `floor`.
- A white element on a white page leaves no visible reflection (as in life); the CSS fallback stays matte.
- The bench's `--effects=2` measures the new effects: gloss and letters about +4%, a light costs in proportion to the page it reaches (a screen light +31%, seven backlights +39%, software). Binning walks every light for every element in every tile; per-element boxes are next.
- `packages/mcp` is private and not published: running or releasing it is the owner's call.
