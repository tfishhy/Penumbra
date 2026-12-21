# Scrolling

A browser scrolls a page on its own thread and tells the page about it afterwards, one to three frames late. Anything drawn for the old position would slide off its element until the next frame. This page explains how Penumbra avoids that, what can still trail, and how to check your own page.

## The canvas scrolls with the page

The lighting is drawn on a canvas that belongs to the document, not to the screen, so between two frames it scrolls together with the elements it lights. It is taller than the viewport by twice `ANCHOR_MARGIN` (256 px in all) and stays where it is while you scroll inside it.

It moves when the viewport gets close to its edge: within 48 px, or three frames of scrolling at the current speed if that is more. Then all of the spare height goes ahead of the scroll. At the top of the page all of it is already below, ready for the first flick. A flick of 100 px a frame stays lit with the screen two frames behind.

What it costs:

- **A page with nothing fixed to the screen** draws nothing while it scrolls inside the canvas, and one frame when the canvas moves.
- **A page with a fixed or lit sticky element, a cursor, `overhead` or `edge` light, a sun with `parallax`, or bounce light** (any emissive element) redraws on every frame it scrolls.
- **While a light animates and the page is still,** only the part of the canvas near the viewport is drawn. The rest is drawn once it rests.

With `worker: true` or your own `parent`, the canvas is fixed to the screen and can trail a scroll by a frame.

## What can still trail

Things fixed to the screen: their light is drawn on a canvas that has already scrolled. For a sticky header or a floating toolbar, the simplest answer is to keep it out of the scene: pass a lower `zIndex` to `createScene`, give the header a higher one, and draw its shadow in CSS.

## Without WebGPU

The CSS fallback puts night, the lamps' pools and their colour in layers that also belong to the document. They reach `LAYER_REACH` (320 px) past the viewport on every side and move only near their edge, so scrolling restyles nothing. With an `overhead` or `edge` light, or a cursor light while the pointer is on the page, they follow every frame instead.

## Check your page

```js
const scene = createScene();
// Scroll, then:
scene.stats().frames;          // how often the lighting was drawn
scene.stats().lastFrame;       // the last frame: cpuMs, readMs, and whether it drew
```

If `frames` goes up on every scrolled frame, something from the list above is on the page. In Chrome's Performance panel, record a scroll and look at *Recalculate style*: without WebGPU there should be next to none.

If scrolling is slow on a phone, look at the page's own costs first: large `backdrop-filter` blurs and `position: sticky` tables usually cost more than the lighting. Then see [performance](performance.md).
