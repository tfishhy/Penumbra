# Troubleshooting

Symptom → cause → fix, for the problems you're most likely to run into. Every option and attribute here is part of the public API ([api.md](api.md)). File names point into `packages/core/src/` where a claim comes from the code. For what things cost, see [performance.md](performance.md).

Start here: find out [which mode is running](#which-mode-is-running). Most "no shadows" reports turn out to be the CSS fallback or a scene that never started.

## Which mode is running

```js
const scene = createScene();
console.log(scene.mode);           // "starting" until the renderer is chosen
console.log(await scene.ready);    // "webgpu", "css" or "none"
console.log(scene.gpu);            // { device, format, canvas } on the main thread; null with `worker`, CSS or none
console.log(scene.stats());        // frames, slabs, level, lightingSize, effectsOff, drawInterval, gpu…
```

- **`"webgpu"`**: a canvas `canvas[data-penumbra-overlay]` sits over the page (`overlay.ts`). With `worker: true` it's the same canvas, but `scene.gpu` is `null` because the device lives in the worker.
- **`"css"`**: no canvas. Instead there's a `<style data-penumbra-fallback>` in `<head>` (and a `<style data-penumbra-night>` when `night > 0`; `css-renderer.ts`). `stats().frames` stays 0, and `lightingSize` is `[0, 0]`.
- **`"none"`**: `renderer: "webgpu"` on a browser without WebGPU, or the scene was destroyed.
- **Still `"starting"`**: `ready` hasn't resolved. Check the console for an error thrown while the renderer was starting.

To see the overlay itself, tint it. `clearColor` is premultiplied, so r, g and b must each be ≤ a. The dev page's `?debug` does the same:

```js
createScene({ clearColor: { r: 0.1, g: 0, b: 0, a: 0.1 } }); // a faint red sheet means the canvas draws
```

## No shadows at all

| Cause | How to tell | Fix |
|---|---|---|
| Nothing is marked | `scene.stats().slabs === 0` | Give elements a height: `data-depth="8"`. Only `[data-depth]` elements under `root` (default `document.body`) are lit. |
| Height is 0 | The element is listed but casts nothing | `data-depth="0"` casts nothing. Heights are relative to the nearest lit ancestor, so a child needs its own non-zero value. |
| Hidden element | `display: none` or `visibility: hidden` | These elements are skipped (`dom-sync.ts`). Content clipped away by an `overflow` ancestor casts nothing either. |
| No WebGPU | `scene.mode === "css"` | Working as designed: the CSS fallback draws `box-shadow`s. They're simpler (no moving sheen, bounced light on whole cards, or haze on a light page; see "Renderers compared" in [api.md](api.md#renderers-compared)). |
| Your own `box-shadow` wins | Fallback mode only | The fallback's rules use `:where()` (zero specificity), so any `box-shadow` you set on an element replaces its fallback shadow (`box-shadow: none` doesn't: the element keeps the engine's). Remove yours, or scope it to browsers without WebGPU. |
| `renderer: "webgpu"` without WebGPU | `scene.mode === "none"` | Use `renderer: "auto"` (the default) so it can fall back to CSS. |
| Read too early | `mode` is `"starting"` | `createScene()` returns at once and starts asynchronously. Wait for `scene.ready` before you read the mode or `gpu`. |
| Created before `<body>` exists | Error at `createScene()` | `root` and `parent` default to `document.body`. Create the scene from a module script (deferred by default) or after `DOMContentLoaded`. |
| GPU device lost | Console: `[penumbra] GPU device lost: …` | The overlay removes itself (`overlay.ts`). The scene doesn't restart or fall back on its own; see the notes at the end of this page. Recreate it: `scene.destroy(); scene = createScene(opts)`. |
| Content is in an `<iframe>` | Elements in the frame are never lit | A scene lights only its own document. Create a scene inside the frame. |

### A strict CSP and `worker: true`

The worker is inlined and started from a `blob:` URL (`worker-inline.ts`, [ADR 0007](decisions/0007-opt-in-worker-rendering.md)). If your Content-Security-Policy doesn't allow that, the worker can't start. The scene is designed to fall back to the main-thread renderer, then to CSS, and keep going without the worker. Two ways to fix it:

```http
Content-Security-Policy: worker-src 'self' blob:
```

```js
createScene({ worker: false }); // the default: main-thread WebGPU needs no worker-src
```

Without a `worker-src` directive, browsers use `script-src` (then `default-src`), so a strict `script-src` blocks it too. `worker: true` is opt-in and saves little (about 0.1–0.2 ms of main-thread time per frame, ADR 0007), so leaving it off is a fine fix.

## Shadows in the wrong place

| Symptom | Cause | Fix |
|---|---|---|
| Shadows longer than expected | Heights add up: `data-depth` is relative to the nearest lit ancestor. A `data-depth="12"` inside a `data-depth="12"` stands 24 px above the page. | Use smaller heights for nested elements (buttons 4 on cards 8, and so on). |
| A shadow stays behind while a script moves its element | `element.animate()` (Motion and others) sends no event. The engine looks for it after a pointer, a key, a scroll or a change of the page, so only one that a timer starts by itself is missed | `scene.refresh()` when it starts |
| A dropdown paints over a card but the card's shadow lands on it | A rule that no event tells of changed the order (`:has()`, `:checked +`), or the dropdown isn't lit and has no background. | `scene.refresh()` after the change; a `background`, or a `data-depth` greater than the card's; or make it a `popover`: those are put above what they cover. |
| Shadows run across a header, a sidebar or a badge that isn't lit | It has no background, or is in the flow (`position: static`), so it isn't known to cover anything. | A `background` and `position: relative` on it, or a `data-depth` for a shadow of its own. |
| Something small on the page has a shadow nobody asked for | It was put in late, out of the flow, with a `z-index`, so it was taken for a menu. | `data-unlit` on it, or a `data-depth` of its own. |
| A dialog's buttons have no shadow | The dialog is in the browser's top layer, above the lighting, which follows only dialogs and popovers with `data-depth` of their own, and none whose `::backdrop` has a `backdrop-filter`. | Put `data-depth` on the `<dialog>`; dim the backdrop with a colour instead of a blur. |
| A web component has two shadows | One is its own (an elevation in its shadow root). | Take it off as the system says: `sl-card::part(base) { box-shadow: none }`, `--md-fab-container-elevation: 0`. `npx penumbra-light check <url>` names them. |
| A component is lit as a square, or in the wrong place | Its shadow root is closed, so nobody can see what it draws. | Give the element itself the `border-radius`, or put `data-depth` on a wrapper with the same shape. |
| Shadows stay behind something that moves | CSS transitions, CSS animations and `element.animate()` are followed (`follow.ts`), and so are inline styles a script writes inside the scene's root. Anything else tells the engine nothing. | `data-depth-animated` (see [the next section](#elements-flicker-or-lag-while-animating)). |
| Shadow from content you can't see | What clips is an `overflow` that isn't `visible`, on anything it is in, and the `clip-path` or `mask` of a lit element (but for a mask with an image in it). The `clip-path` of an ancestor that isn't lit is not looked at. (`opacity` counts: a shadow is as faint as its element.) | Give the clipper `overflow: hidden` or `clip`, or a `data-depth`, or remove `data-depth` from the hidden content. |
| Shadows inside a scroll box lag or stay put | Scroll boxes are re-read when they scroll. The engine listens for scroll in the capture phase on the document (`gpu-renderer.ts`), so this works for any box. If content moves without a scroll event (a JS carousel moving it with `transform`), nothing tells the engine. | Mark the moving track `data-depth-animated` while it moves. |
| `position: fixed` element's shadow slides when you scroll | Fixed elements are kept in viewport space and never re-read on scroll (`dom-sync.ts`). A "fixed" element inside a `transform`, `translate`/`rotate`/`scale`, `perspective`, `filter`, `backdrop-filter`, `contain: paint`/`layout`, `container-type` or matching `will-change` ancestor is handled: the browser positions it relative to that ancestor, so the engine treats it as scrolling with it (`holdsFixed`, checked at scan time). Anything else that makes an ancestor its containing block (`content-visibility: auto`, `-webkit-` prefixed properties) isn't detected. | Add `data-depth-animated` to it (it's re-read every frame), or move it out of that ancestor. |
| `position: sticky` | Handled: sticky elements are re-read when the page scrolls. | — |
| Shadows slide off their elements while scrolling | The browser scrolls ahead of the page's own frames. The canvas and the fallback's layers scroll with the document so that they can't slide (`overlay.ts`, `css-renderer.ts`). What is fixed or stuck to the screen has a fixed canvas of its own (`fixed-layer.ts`), except in the cases listed in scrolling.md; there, and for cursor and bar lights, it can be a frame late. | See [Penumbra while a page scrolls](scrolling.md): what redraws on scroll, and how to check your page. |
| Blurry overlay or offset edges after a browser zoom or a monitor change | The canvas follows its device-pixel size with a `ResizeObserver`, and positions are re-read on window `resize` (`overlay.ts`, `dom-sync.ts`). Pinch-zoom doesn't misplace anything: it magnifies the visual viewport only, and the overlay and the rects the engine reads (`getBoundingClientRect`, `scrollX`/`scrollY`) are all in layout-viewport coordinates, so the browser zooms the canvas with the page. It doesn't re-render the canvas at the zoomed resolution, so shadows look softer while zoomed in. Overhead and edge bars are fixed to the layout viewport, not to what's on screen while zoomed. | For a browser zoom or monitor change that fires no `resize`, call `scene.refresh()`. To trade sharpness for speed on dense screens, lower `maxDpr` (default 2). |
| Edges look soft on a 3× phone | `maxDpr` caps the canvas at 2× by default. | `createScene({ maxDpr: 3 })` costs about 2.25× the pixels of 2×. Usually not worth it: lighting is low-frequency. |
| Overlay misplaced when using `parent` | The canvas is `position: fixed; inset: 0`. Inside a transformed `parent`, "fixed" means relative to that parent. | Keep the default `parent` (`document.body`) unless you need otherwise. |

## Elements flicker or lag while animating

The engine is event-driven ([ADR 0003](decisions/0003-live-sync-and-half-res-lighting.md)). It re-reads layout when an observer reports a change: DOM mutations, resizes, fonts and images loading. While a CSS transition, a CSS animation or an `element.animate()` moves or fades a lit element, or something it is in, it is read again at every frame by itself. What fires none of these isn't seen until the next one:

- a script that writes `transform`, `top` or `left` on an element outside the scene's `root`;
- content moved inside a `<canvas>`.

Fix: mark the moving element. It and its lit descendants are re-read every frame, but only while such elements exist:

```html
<div class="drawer" data-depth="16" data-depth-animated>…</div>
```

```tsx
<Depth z={16} animated className="drawer">…</Depth>
```

A marked element costs work on every frame, even when it's still: set the attribute only while it moves.

For hover and press, use `data-depth-hover` / `data-depth-press` instead of animating `data-depth` yourself. Those ease in about 0.2 s and stop by themselves.

**Changes no observer can see.** A `:hover` rule that moves a *sibling*, rules added with CSSOM `insertRule` (some CSS-in-JS libraries), and `+`, `~` or `:has()` selectors restyling a lit element outside the changed subtree. A change only rescans its own subtree. Call:

```js
scene.refresh(); // full rescan on the next frame
```

**Lighting updates only every few frames.** If `scene.stats().drawInterval > 1`, quality `"auto"` is at its floor and still over budget, so it draws every Nth frame on purpose (see [performance.md](performance.md#how-quality-auto-degrades)). Make the page cheaper, or pin a level with `setQuality("low")`. A fixed preset never spreads draws out, but it can then run over budget.

**Easing looks instant.** `setLights(…, { duration })`, `setNight(…, { duration })` and `<DepthProvider transition>` switch at once under `prefers-reduced-motion` and in the CSS fallback. The cursor light is off under reduced motion, flicker, pulse and pattern motion hold still, and a follow-spot points straight down.

## The page looks greyer when I add a lamp

By day a positioned light (`point`, `spot`, `area`, `tube`, `overhead`, `edge`, `cursor`) shows its pool by dimming the page *away* from it, by up to 7 % and grey: a near-white page can't be brightened without washing out its text, so the page under the lamp keeps its colour and the rest drops a little. That is on purpose; it is what makes a lamp beside the sun read as a local light.

| You want | Do |
|---|---|
| A fainter pool | Lower the lamp's `intensity` (the dim is 7 % × min(`intensity`, 1)). |
| The pool to cover more of the page | Set or raise `radius` (the pool spans it), or raise `height` when there is no radius. |
| No pool at all | Use only a `directional` sun and an `ambient` sky (the default rig). A sun with `parallax` and element lights (`data-light`) have no pool either. |
| The pointer light not to dim the page | Drop `{ type: "cursor" }`: it fades in only while the pointer is over the page. |

## Text too dark or unreadable at night

`night` darkens the page away from the lights, down to near-black at 1. Text on that page darkens with it.

| Cause | Fix |
|---|---|
| No fill light | Add a sky light. At night its `strength` sets how much of the dark room stays visible: 0.3 keeps muted text at 3:1 in the darkest parts ([api.md](api.md#createsceneoptions-scene)). `{ type: "ambient", strength: 0.3 }`. A warm `color` on it reads as a lamp-lit room's bounced light. |
| `night` too high | 0.6–0.85 keeps a dim room. 1 lights the page only by its lights. |
| Lamps that don't reach | A positioned light's pool falls off with distance. Raise its `height` (a wider pool), raise `intensity`, or set `radius: 0` (unlimited). |
| Light page at night | On a dark page (`theme: "dark"`) the lights also *add* their light on top, so text near them brightens. A light page is only dimmed. |
| Shadows too dark on dark pages | Already handled: on near-black pages shadows keep at least 70% of the colour beneath, so light text in them stays readable. Height shows through the sky's `lift` instead. |

```js
createScene({
  theme: "dark",
  night: 0.8,
  lights: [
    { type: "point", x: 300, y: 120, height: 320, intensity: 1.2, color: "#ffc58a" },
    { type: "ambient", strength: 0.3 }, // the floor of what stays readable
  ],
});
```

Readers who set `prefers-contrast: more` get every shadow and highlight at half strength (`CONTRAST_GAIN` in `theme.ts`).

## Glows wash out labels

Each lit element with text records its text colour and its surface colour (its own background, else its nearest lit ancestor's, else the page's). From those, `contrast.ts` works out the most light the element's top can take before the text falls below WCAG AA's 4.5:1. If the text starts below that, it may lose at most a tenth of its contrast. The shader holds the broad glow on that top to the result. The glow includes sheen, the bounce veil, haze, the dark-theme lift and the night lights. Limits of this protection:

- It covers **lit elements' tops only**, from about 6 px inside their outline. Text sitting straight on the page, with no `[data-depth]` element around it, isn't protected.
- It uses the lit element's own `color`. A child with a different text colour isn't considered.
- Small, sharp highlights are exempt: chrome and knob glints, bloom, caustics and `glare`.

Fixes:

```html
<!-- Give the label's surface a lit element, with its real background and text colour -->
<div class="badge" data-depth="2" style="background:#1b1b2b;color:#fff">Live</div>
```

```js
scene.setBounce({ strength: 0.5 });          // emissive elements tint less
scene.setLights([{ type: "point", x: 400, y: 200, glare: 0.2 }, { type: "ambient" }]); // less glare
```

Also check `haze` (0.2–0.4 reads as air; more fills the page) and `floor.gloss`.

## A transparent heading casts a box

A `[data-depth]` element casts the shadow of its box, whether or not it has a background. For display type, cast the letters instead:

```html
<h1 data-depth="10" data-depth-shape="text">Studio</h1>
```

```tsx
<Depth as="h1" z={10} shape="text">Studio</Depth>
```

Things to know (`mask.ts`, `mask-text.ts`):

- The text is drawn with its computed font when the scene first sees the element, and drawn again when the text inside it changes (the scene's `MutationObserver` sees text and child edits), when it gets another class or another size, when a web font finishes loading, and on `scene.refresh()`. The old letters stay until the new ones are ready. A style written on the element itself that changes neither its size nor its text isn't seen: call `scene.refresh()` after it.
- Letters come out as the browser shapes them: `text-transform`, small capitals, letter spacing, joined scripts, emoji, vertical lines, and letters that are only an outline (`-webkit-text-stroke` with a transparent fill). Underlines and what `::before` and `::after` add cast nothing.
- Each shape is stored at 128 px across, so small text casts a blur. Use it on large type.
- There is room for 32 shapes at a time (`MASK_SLOTS`), `data-depth-shape="alpha"` icons and images included; a wide heading takes up to four of them. When it is full, shapes more than a screen away give theirs up to those in view. A word there is no room for casts nothing; an icon keeps its box's shadow, and so does a cross-origin image without CORS.
- Without WebGPU they are a `text-shadow` or a `drop-shadow`.

For an icon or image, use `data-depth-shape="alpha"` on the `<img>` or inline `<svg>`.

## A texture, a hole or a cut shape doesn't show

| Symptom | Cause | Fix |
|---|---|---|
| `data-texture` shows nothing | It is a relief, and nothing lights it from the side: only a sky (`ambient`), or a sun near the zenith | A sun at 30° to 45°, or a lamp beside it |
| No texture, only without WebGPU | The element has a gradient or a picture as its background; the grain would take its place there | Give it a plain `background-color` |
| A fine texture is gone on some screens | Its threads are smaller than the dots the light is worked out for, so it fades out. At `"low"`, or on a screen with one pixel to a px, that comes sooner | `coarse`, or no `fine` |
| `data-depth="-6"` looks like a dark patch | The floor has the colour of what is around it, or none, and is small: the walls shade all of it | A colour a little darker than the face, and less depth: 3 to 5 px for a field |
| A knob in a hole casts no shadow outside of it | It is lower than the rim. Its depth counts from the floor | More than the hole is deep: `9` in a hole of `-6` |
| `data-bevel` does nothing | No `data-depth` on the element, or only a sky | Give it one, and a light with a direction |
| An element cut by CSS has the shadow of a box | Its `mask` has an image in it (`url(…)`), or there are more than 16 different shapes on the page | A mask of gradients, or a `clip-path`; cut cards alike and in one size, and they count once |
| The focus ring of a cut shape is missing | `clip-path` and `mask` cut it off with the rest | `outline-offset: -4px`, or the focus on something inside |

## Server rendering and hydration (React, Next.js)

`penumbra-light/react` is marked `"use client"`. The scene is created in an effect (`react.ts`), so server rendering outputs plain markup with `data-depth` attributes. Those match on the client, so they cause no hydration mismatch.

| Symptom | Cause | Fix |
|---|---|---|
| `document is not defined` | `createScene()` called during server rendering or at module scope of a server file | Use `<DepthProvider>`, or call `createScene()` inside `useEffect`. |
| `useScene()` returns `null` | It's `null` on the server, on the first client render, and outside a provider. The scene appears after the provider's effect runs. | Read it in an effect that depends on it (below). |
| `scene.mode` is `"starting"` right after mount | Device creation is asynchronous | `await scene.ready`. |
| No shadows on the first painted frame | The scene starts after hydration, and WebGPU starts after that | Expected. Nothing to configure. |
| A changed `root`, `renderer`, `worker`, `maxDpr` or `parent` prop does nothing | Only `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and `floor` follow prop changes. The rest are read at mount. | Remount the provider (give it a new `key`). |

```tsx
"use client";
import { useScene } from "penumbra-light/react";
import { useEffect } from "react";

export function LogMode() {
  const scene = useScene();
  useEffect(() => {
    if (!scene) return; // server render, first render, or no provider
    void scene.ready.then((mode) => console.log("penumbra:", mode));
  }, [scene]);
  return null;
}
```

A server component can render `<DepthProvider>` and `<Depth>` directly, as `apps/next/app/page.jsx` does. They are client components rendered on the server as markup. Under `StrictMode` in development, the provider creates, destroys and recreates its scene once. That's expected.

## More than 8 lights

`MAX_LIGHTS` is 8 (`light.ts`): the GPU light array has a fixed size. Lights are packed in order: your `lights` first (sky lights count), then elements with `data-light` and `data-backlight` in document order, media lights included. **Lights past the eighth are dropped without a warning** (`packLights`). A cursor light counts only while the pointer is over the page.

Fixes:

- Merge lights that do the same job. One `area` light (a softbox) or `tube` replaces a row of lamps. One sky light is enough.
- Use `data-backlight` / `data-light` only where light really comes from the element. For a decorative glow, `data-material="emissive"` uses bounce light, which has no light count.
- Swap lights as the view changes, with `setLights(next, { duration: 400 })`.

## Too slow

Look first:

```js
const s = scene.stats();
s.level;        // the resolution in use ("auto" may have lowered it)
s.effectsOff;   // ["bounce"] or ["bounce", "haze"]: auto switched them off
s.drawInterval; // > 1: drawing every Nth frame to stay in budget
s.gpu;          // per-pass ms (binMs, bounceMs, hazeMs, shadeMs, compositeMs, totalMs), where timestamp queries exist
s.lastFrame;    // main-thread ms of the last frame (cpuMs, readMs)
```

What usually costs ([performance.md](performance.md) has the numbers):

- **Lights that reach a large area.** Each lit pixel runs one more shadow loop per light over its tile's elements. A screen light reaching 500 px added 31% in the bench, and seven backlights 39%. Give lamps a `radius`.
- **Bounce light.** Whole-frame cascade passes whenever the page has an emissive element, at every frame drawn. Lower `quality`, or use `bounce: false`.
- **Haze.** One extra low-resolution march, about +12%. Pages without haze pay nothing.
- **Animated lights.** `flicker`, `pulse`, a pattern's `motion` and `dust` redraw every frame while they're on.
- **`data-depth-animated` left on still elements**: a layout read every frame.
- **`quality: "high"`**: 4× the lighting pixels of medium.

```js
createScene({ quality: "low", bounce: false });  // the cheapest fixed setup
scene.setQuality("auto");                        // or let auto decide (the default)
```

## On a phone

The light sits in a corner, a finger doesn't move it, or the page is slow on a phone: see [Penumbra on phones](phones.md) (two viewports, touch and the resting cursor, `maxDpr` and quality).

## Notes: where the code and docs disagree

Found while writing this page (as of this commit):

- **Device loss:** `overlay.ts` removes the overlay when the GPU device is lost. The scene's `mode` still reads `"webgpu"`, and it doesn't fall back to CSS.
- **Worker that throws while starting:** `createWorkerRenderer` falls back when the worker reports an `error` event. A `new Worker()` that *throws* (Vite's inline wrapper retries with a `data:` URL, which a strict CSP may also refuse) isn't caught. In that case `scene.ready` would reject and `mode` would stay `"starting"`. This is untested in a browser here. If you see it, set `worker: false`.
