# Penumbra while a page scrolls

A browser scrolls the page on its own thread, a frame or more ahead of the page's own code. Anything a script moves on scroll therefore arrives late, and lighting that arrives late slides off its elements and snaps back when the scroll stops. Penumbra avoids moving anything it can leave alone. This page explains how, what it costs, and how to check your own page.

## With WebGPU: a canvas ahead of the scroll

The canvas is part of the document, not fixed to the screen, so the browser scrolls it together with your elements. What it shows stays on them, however late the page's code runs.

- **It is taller than the screen**: `ANCHOR_MARGIN` (128 px) for each side, 256 px in all, so the strip you scroll into is already lit.
- **It stays put until the viewport nears its edge:** within `ANCHOR_SLACK` (48 px), or three frames of scrolling at the current speed if that is more. Then it moves once and puts all its spare height ahead of the scroll. At the top of the page all of it is already below, ready for the first flick. A flick of 100 px a frame stays lit with the screen two frames behind.
- **While it stays put, most pages draw nothing.** The image already holds that part of the document.
- **While a light animates over a still page**, only the part near the viewport is drawn. The rest is drawn once it rests or the page scrolls.

A few things are placed on the screen rather than in the document, and their shadows change as the page moves under them. With any of these the GPU redraws on every scrolled frame:

- a `position: fixed` or `sticky` element that is lit (a header with `data-depth`), or, by a lamp or at night, one that lit ones pass under;
- a `cursor`, `overhead` or `edge` light, or a sun with `parallax`;
- bounce light (any element that glows).

A fixed element, or a sticky one while it is stuck, is drawn on a second canvas that is fixed to the screen, so its shadow holds still with it. That canvas costs about 40 % more drawing for a full-width header, and isn't used with haze, bounce light or a light on the fixed element itself, in worker mode, once quality `"auto"` has started to switch effects off, or when the fixed elements and their shadows cover over half the screen. Then their shadows, like the cursor's light always, can trail a fast scroll by a frame.

A header that needn't be lit is cheaper still: leave out its `data-depth`, give it a background, and draw its shadow in CSS. Under suns and a sky it is only a hole in the lighting, and a scroll shades nothing. (Or pass a lower `zIndex` to `createScene`, and give the header a higher one.)

With `worker: true` or your own `parent`, the canvas is fixed to the screen and can trail a scroll by a frame.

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

On a page with nothing fixed to the screen, expect a frame only when the canvas moves, every 30 or more. If every frame is drawn, look for one of the three causes listed above. Without WebGPU the count is of repaint checks, not of style changes, so use the next step instead.

**Whether the browser restyles.** In Chrome's DevTools, record a scroll in the **Performance** panel and look for "Recalculate style" in the main thread's track. With Penumbra on and no light on the pointer or the screen's edge, there should be none from it. To see what your page does by itself, call `scene.destroy()` and record again.

**Whether the GPU keeps up.** `scene.stats().gpu` has the GPU's time per frame where the browser reports it, and `level`, `effectsOff` and `drawInterval` say what `quality: "auto"` gave up to stay within 4 ms.

## If something still looks wrong

| You see | Likely cause |
|---|---|
| Shadows slide only inside a scroll box moved by a script | The box moves with `transform`, without a scroll event. Put `data-depth-animated` on what moves while it moves. |
| Lighting drawn over a sticky header | The header has no background of its own (or a very transparent one), or `data-unlit` on it. With a background it is kept clear by itself; with a `data-depth` it has a shadow too. Or lower the scene's `zIndex` below the header's. |
| An unlit strip at the edge during a very fast flick | The flick outran the canvas's spare height; it is lit again within a frame or two. |
| Scrolling is slow on a phone | Look at the page's own costs first: large `backdrop-filter` blurs and `position: sticky` tables usually cost more than the lighting. |

More in [troubleshooting](troubleshooting.md). For touch and the two viewports, see [phones](phones.md).
