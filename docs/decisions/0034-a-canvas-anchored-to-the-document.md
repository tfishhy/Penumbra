# 0034 · A canvas anchored to the document

## Context

The overlay was a `position: fixed` canvas over the viewport, redrawn with the new scroll offset after each scroll. Mobile browsers (iOS Safari above all) scroll the page on their own thread and run the page's frames afterwards, so for a frame or two the page had moved and the fixed canvas hadn't: on an iPhone the owner saw the lighting slide while scrolling and snap back when it stopped. No JavaScript runs in step with that scroll.

## Options

1. **Keep the fixed canvas** and redraw faster: impossible, as no page code runs in step with the compositor's scroll.
2. **A scroll-driven CSS animation** translating the fixed canvas by the scroll since the last frame: runs on the compositor where supported (Chrome; Safari 26), but needs the scroll range in keyframes, and does nothing elsewhere.
3. **Anchor the canvas to the document:** absolutely positioned, it scrolls with the page between frames like any content; each drawn frame moves it to the current scroll offset in the same task as its image. A margin drawn above and below the viewport covers the strip scrolled into before the next frame.

## Decision

3, with a 48 px margin on touch screens (`pointer: coarse`) and none with a mouse. The canvas sits in a wrapper appended to `<html>` (after `<body>`, so a positioned body doesn't offset it), sized to the document measured without it, with `overflow: hidden`, so the canvas reaching past the page's end or above its top never makes the page scrollable further. The shader's `scroll` uniform becomes the canvas's origin; a new `view` uniform keeps the viewport's origin for fixed elements and viewport-fixed lights (the cursor, overhead and edge bars). Bounce light is still computed over the viewport (its probe grid starts at `view`), so it costs no more and matches the worker's; the margins sample the grid's edge. With a custom `parent`, and in worker mode (whose frames arrive asynchronously, so moving the canvas could not be tied to its image), the canvas stays fixed.

## Consequences

- While a phone scrolls ahead of the page's frames, shadows stay on their elements; a fast flick may show an unlit strip at the edge for a frame instead of every shadow sliding.
- The reverse now happens to `position: fixed` page elements: their shadows ride with the page for that frame and snap back. They are few compared with the page's content.
- 48 px above and below: ~11 % more lighting area on a phone. Measured everywhere it cost +18 % GPU at 1280 × 720 (544 vs 459 ms), so desktops draw no margin (477.8 ms, noise level); there the anchored canvas alone keeps shadows on their elements between frames, and a fast scroll may show an unlit strip for a frame.
- Core 29.10 → 29.67 KB gzip.
- Two more DOM writes per drawn frame that scrolled (the canvas's transform), and a layout read of the document size on resize.
