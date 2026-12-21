# Penumbra while a page scrolls

A browser scrolls the page on its own thread, a frame or more ahead of the page's own code. Anything a script moves on scroll therefore arrives late, and lighting that arrives late slides off its elements and snaps back when the scroll stops. Penumbra avoids moving anything it can leave alone. This page explains how, what it costs, and how to check your own page.

## With WebGPU: a canvas that stays still

The canvas is part of the document, not fixed to the screen, so the browser scrolls it together with your elements. What it shows stays on them, however late the page's code runs.

- **It is taller than the screen.** It reaches `ANCHOR_MARGIN` (96 px) past the top and bottom of the viewport, so the strip you scroll into is already lit.
- **It stays put until the viewport nears its edge.** Within `ANCHOR_SLACK` (48 px) of the edge it moves once, leaving the most room on the side you scroll towards. That is one move for about every 144 px of scrolling.
- **While it stays put, most pages draw nothing.** The image already holds that part of the document.

A few things are placed on the screen rather than in the document, and their shadows change as the page moves under them. With any of these the GPU redraws on every scrolled frame:

- a lit `position: fixed` element (a header with `data-depth`);
- a `cursor`, `overhead` or `edge` light, or a sun with `parallax`;
- bounce light (any element that glows).

The redraw is the same work as any other frame ([performance](performance.md)), and the page's main thread still does well under 1 ms. If a phone struggles, a fixed header without `data-depth` and a CSS shadow of its own is the cheapest thing to change.

The margins cost drawing area: 192 px more height, so about 23 % on a 390 × 844 phone. A very fast flick can still outrun them, which shows as an unlit strip at the edge for a frame.

## Without WebGPU: layers that stay still

The CSS fallback draws shadows as `box-shadow`, which scroll with their elements by themselves. The rest (night, a lamp's pool, coloured light) is in three layers over the page:

- **They sit in the document** and reach `LAYER_REACH` (320 px) past the screen on every side. They move once every couple of hundred pixels, and between moves scrolling changes no style at all.
- **Pools that follow the screen are held apart.** The pool of a cursor, an overhead bar or an edge bar is in a fixed part inside each layer, so it stays under the pointer without the layer being rewritten.
- **Shadows near a cursor or a bar do change.** The light moves over the page as the page scrolls, so each element within its reach gets a new shadow each frame. A smaller `radius` on the light keeps that to a few elements.

## Checking your page

**How much the page's own thread does.** `scene.stats().lastFrame` is the last frame's work: `cpuMs` is Penumbra's main-thread time (its budget is 1 ms), and `frame` counts the frames drawn. Run this in the console:

```js
// Give it the scene that createScene returned.
async function scrollCheck(scene, frames = 60) {
  const first = scene.stats().lastFrame?.frame ?? 0;
  const ms = [];
  for (let i = 0; i < frames; i++) {
    window.scrollBy(0, 4);
    await new Promise(requestAnimationFrame);
    ms.push(scene.stats().lastFrame?.cpuMs ?? 0);
  }
  const drawn = (scene.stats().lastFrame?.frame ?? 0) - first;
  console.log(`${drawn} of ${frames} frames drawn, at most ${Math.max(...ms).toFixed(2)} ms each`);
}
```

On a page with nothing fixed to the screen, expect a frame drawn every 30 or so. If every frame is drawn, look for one of the three causes listed above. Without WebGPU the count is of repaint checks, not of style changes, so use the next step instead.

**Whether the browser restyles.** In Chrome's DevTools, record a scroll in the **Performance** panel and look for "Recalculate style" in the main thread's track. With Penumbra on and no light on the pointer or the screen's edge, there should be none from it. To see what your page does by itself, call `scene.destroy()` and record again.

**Whether the GPU keeps up.** `scene.stats().gpu` has the GPU's time per frame where the browser reports it, and `level`, `effectsOff` and `drawInterval` say what `quality: "auto"` gave up to stay within 4 ms.

## If something still looks wrong

| You see | Likely cause |
|---|---|
| Shadows slide only inside a scroll box moved by a script | The box moves with `transform`, without a scroll event. Put `data-depth-animated` on what moves while it moves. |
| Lighting drawn over a sticky header | The lighting is above everything. Give the header a greater `data-depth` than what passes under it, or lower the scene's `zIndex` below the header's. |
| An unlit strip at the edge during a fast flick | The flick outran the canvas's margin; it is lit again within a frame or two. |

More in [troubleshooting](troubleshooting.md). For touch and the two viewports, see [phones](phones.md).
