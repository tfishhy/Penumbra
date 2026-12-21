# 0040 · Viewport pools in a fixed part of the fallback's layers, scroll frames the GPU skips, and a size budget met by lists

## Context

ADR 0039 left the fallback's layers (night, pool, tint) still while the page scrolls, but only for lights placed in the document. A cursor or a bar is fixed to the viewport. Its pool sat in the same layer as the page's pools, so with one on, every scroll frame rewrote the layers: 29 rewrites in 30 frames, each restyling the page and repainting the masks.

A layer is one box with a mask: the whole box minus the union of the pools. The union is a source-over of gradients, so the cursor's gradient can't simply go in a second layer on top. Two dark layers, each with one hole, are dark in both holes.

On a touch screen the WebGPU canvas already stayed put while the page scrolled inside it, but it was still redrawn every frame. And the core had 0.01 KB left of its 30 KB budget when the phase began.

## Options

1. **The viewport's pools:** (a) keep rewriting; (b) `background-attachment: fixed`, which masks don't have and iOS Safari ignores; (c) a second layer for the viewport's lights, with the darkness divided between them; (d) a fixed child inside each layer, under the layer's mask.
2. **Element shadows near a cursor while scrolling:** (a) update every frame; (b) hold them until the scroll stops.
3. **Scroll frames on a still canvas:** (a) redraw; (b) skip when nothing in the image follows the viewport.
4. **Room in the core:** (a) move haze's passes, the fades and the mask atlas into chunks; (b) write repeated code as data; (c) load only the renderer a page uses.

## Decision

1d, 2a, 3b, 4b (and 4c planned).

- A mask over a masked element multiplies. The layer keeps the page's pools and leaves (1 − D) of itself; the child is painted with the darkness and masked by the viewport's pools, leaving (1 − F). Together (1 − D)·(1 − F), which is exactly what source-over's union left in one mask. The dark page's added light and the tint work the same way with backgrounds instead of masks, under the layer's cut-outs.
- Element shadows within a cursor's reach still change every scroll frame. The light really moves over the page, so a held shadow would point the wrong way and then jump.
- `ShadowPass.followsView` says whether the image depends on where the viewport is: a light in viewport px, a fixed element, or bounce light, whose probe grid covers the viewport. If not, a scroll inside the canvas draws nothing.
- Shader features and light defaults became lists. The small moves of 4a were measured and dropped: each saves 0.1–0.35 KB and gives about half back as loading code.

## Consequences

- With a cursor or bar on, scrolling rewrites no layer (29 → 0 in 30 frames; the overhead bar 4 → 0). With no element in the light's reach nothing is restyled, and the main thread's time falls from 35 to 17 ms a frame in software paint. With elements in reach there is still one restyle a frame, for their shadows.
- A coloured cursor or bar still rewrites the tint layer, whose cut-outs follow its shadows.
- A phone scrolling an ordinary page draws about one frame in ten (59 → 6 in 60 frames, software). A lit fixed header, a cursor light or a glowing element brings the redraws back; `docs/scrolling.md` says so.
- The fixed child is a compositing case WebKit has not been tested on here. It needs an iPhone.
- Core 30.26 KB gzip, 0.74 KB under the 31 KB budget the owner set in December. The fallback's chunk is 9.80 KB (was 9.41).
- A page still downloads both the WebGPU code and, without WebGPU, the fallback: about 40 KB where 21 would do (Phase 27).
