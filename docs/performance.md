# Performance

This page covers what Penumbra costs, how quality `"auto"` keeps it in budget, and how to measure your own page. For symptoms and fixes, see [troubleshooting.md](troubleshooting.md).

## Budgets

From [`PROJECT_BRIEF.md`](../PROJECT_BRIEF.md) §8:

| Budget | Target | Where it's enforced |
|---|---|---|
| GPU per lighting frame | ≤ **4 ms** at `"medium"` on integrated graphics. Never take the page below 60 fps on a mid laptop. | `AUTO_BUDGET_MS = 4` in `quality.ts` drives quality `"auto"` |
| Main-thread JS per frame | ≤ **1 ms** when nothing changed. Idle is near-zero work. | The bench's software runs fail above 1 ms engine-CPU p50, on any idle frame, or on any frame drawn for a DOM change that moved nothing lit (`bench/run.ts`) |
| Core bundle | ≤ **~30 KB gzip**, excluding chunks that load lazily | `pnpm --filter penumbra-light size`. The core and one renderer: 30.2 KB with WebGPU, 18.5 KB with the CSS fallback (the check fails over 31) |

**About the numbers below.** They come from the bench under SwiftShader (software WebGPU) in a cloud container. Software GPU times are hundreds of milliseconds and say nothing about real hardware ([ADR 0003](decisions/0003-live-sync-and-half-res-lighting.md)). What they're good for is *comparing features with each other* and measuring *main-thread* cost, which doesn't depend on the GPU. The following hardware results are separate measurements.

## Hardware measurements

These are individual scroll runs at medium quality, transcribed from the benchmark on December 13, 2026. Each link opens the recorded settings. Frame rate also depends on the display refresh rate.

| Device | Lit elements | Effects | Mean GPU time | Frames per second |
| --- | ---: | --- | ---: | ---: |
| [NVIDIA Turing](../bench/records/2026-12-13-owner-nvidia-turing.json) | 500 | Off | 1.57 ms | 165 |
| [NVIDIA Turing](../bench/records/2026-12-13-owner-nvidia-turing-effects.json) | 500 | On | 5.04 ms | 164.9 |
| [iPhone Safari](../bench/records/2026-12-13-owner-iphone-safari.json) | 100 | Off | 4.97 ms | 58.8 |

Two runs exceeded the 4 ms GPU target. Test your own layout on the slowest device you support before choosing a fixed quality level.

## Idle costs nothing

Nothing runs per frame unless something asked for a frame (`overlay.ts`: rendering is on demand, `invalidate()` coalesces into one `requestAnimationFrame`):

- **Observers only mark dirty** (`dom-sync.ts`). They are a `MutationObserver` on the root and on `<head>`, `ResizeObserver`s, window `resize`, font loading, and capture-phase `load`, `transitionend` and `animationend`. They read no layout themselves.
- **A frame that finds nothing changed draws nothing.** If the layout read finds the same slabs, and the lights, view and scroll are unchanged, the frame submits no GPU work and keeps the previous image (`gpu-renderer.ts`). A clock ticking elsewhere on the page costs a layout read (0.13–0.45 ms at 100–500 elements, ADR 0003) and zero draws.
- **Scrolling reads nothing** except sticky elements and elements inside a scroll box that scrolled. Slabs live in document space, so a page scroll changes one uniform.
- **The bench checks this.** Every software run measures 1 s idle (engine frames must be 0) and 10 ticks of an unrelated DOM change (frames drawn must be 0). In the committed records, every case reads `idle 0` and `ticker drawn 0/10`.

Work that does run while the page looks still:

| What | Cost while it lasts |
|---|---|
| `data-depth-animated` elements | A layout read every frame, and a draw whenever they moved. Only while such elements exist. |
| Lit elements under a CSS transition or animation | They are read again and drawn each frame while it runs; one that never ends, while it is near the screen. |
| Lights with `flicker`, `pulse`, pattern `motion` or `dust` | The lights are re-sent and the scene redraws at most 30 times a second, whatever the screen's refresh rate (`MOTION_MS` in `scene.ts`); scrolling and the pointer still redraw at full rate. They hold still, and stop costing, under `prefers-reduced-motion`. |
| Easing (`setLights`/`setNight` with `duration`, `<DepthProvider transition>`) | A draw every frame, for the duration only. |
| Hover and press lifts | A frame per step while the depth eases (about 0.2 s), then nothing. |
| Cursor lights and follow-spots | A pointer listener. A redraw per pointer move (and per scroll for follow-spots). |
| Start-ups (`startUp`, `data-light-start`) | A draw every frame for the second or so they take, then nothing. A light that waits to be seen waits in the browser: no work on scroll. |
| A light along what is read (`along: "scroll"`) | A redraw per scroll step, and 0.25 to 0.5 ms of page time more than the same light standing still (200 elements). Nothing while the page holds still. |
| Media lights (`data-light` on `<video>`, `<canvas>`, `<img>`) | Every 250 ms (`MEDIA_SAMPLE_MS`), live media is drawn into an 8 × 8 canvas and averaged. There's a redraw only if the colour moved. A paused video or a loaded image is sampled once. |
| CSS fallback | No per-frame JS. A rescan on DOM changes. With lamps on, one box read per element on layout changes, and one string per element per cursor frame. The light layers stay put while the page scrolls ([scrolling](scrolling.md)). With a viewport-fixed lamp (cursor, overhead, edge), the elements within its reach get a new shadow each scroll frame. |

## What costs what

### Main thread

| Work | Cost | Source |
|---|---|---|
| A changed frame (layout read, upload, encode, submit) | Engine CPU p50 0.2–0.5 ms at 100 and 500 elements, every effect combination | `bench/records/2026-12-10-software-passes.json` |
| Most lit elements within the 1 ms main-thread budget | at least 3,200 (the `--capacity` search's limit) | `bench/records/2026-12-10-software-capacity.json` |
| Full rescan (lit elements added, removed or restyled) | About 10 ms at 1,200 elements (7.9–18 ms). A change rescans only its own subtree: one change read 11 styles instead of 2,431 | roadmap 6.2 and 7.4; HOW_IT_WORKS "Incremental rescans" |
| A scroll box scrolling | 1.6 ms at 1,200 elements (it forces the browser's layout) | roadmap 6.2 |
| `worker: true` | Saves about 0.1–0.2 ms per frame. Layout reads stay on the main thread. | [ADR 0007](decisions/0007-opt-in-worker-rendering.md) |
| Bundle | Core and renderer ≤ 31 KB gzip. A page loads the WebGPU renderer or the CSS fallback, not both (Phase 27). Bounce light, the worker, embossed text, hover and press lifts, presets and several shader parts are separate chunks, fetched only when a page uses them. | README, HOW_IT_WORKS, ADR 0007 |

### Holes, round edges and textures

GPU time against the same page without, in software (medium, 100 elements, scrolling; two runs of each, by turns):

| | |
|---|---:|
| A quarter of the elements cut in (`data-depth` below 0) | +7 to 14 % |
| A round edge on every card (`data-bevel`) | 0 to +11 % |
| Leather on every card (`data-texture`) | 0 to +18 % |
| A `clip-path` on 2 of 24 cards, on all of them | +45 %, +100 to 150 % |

For the last the first one costs the most, as the first card that leans in 3D does: their code is then in the shader for every pixel. Software rendering overstates that, since it runs much of what a graphics card skips; no graphics card has been measured yet.

Each comes with its own part of the shader, fetched with the page's first (0.5 to 0.9 KB). A page without them draws the same pixels, at the same cost, as before there were any. Without WebGPU a texture is drawn once on the page's own thread, 10 to 47 ms, and again in 2 to 11 ms when the light at the element has turned by 15°; holes and round edges are more `box-shadow`s in the same list.

### Lights of two colours, and letters that shine

GPU time against the same page without, in software (medium, 40 cards, one frame; medians of 10):

| | |
|---|---|
| A tube with a `colorEnd` | no difference that can be measured (1411 against 1434 ms) |
| A word that casts the shadow of its letters, beside one lit as a box | +16 % |
| Its letters shine as well | +10 % on top of that |

### GPU: the passes

`stats().gpu` (where the browser has timestamp queries) splits a frame into `binMs` (sorting elements into 16 px tiles), `bounceMs`, `hazeMs`, `shadeMs` and `compositeMs`. Here's the committed pass record (SwiftShader, 1280 × 720, medium, GPU p50 in ms; recorded before 14.1 made binning cheaper):

| Scene | n = 100 | n = 500 |
|---|---|---|
| Plain (sun and sky) | 379 (bin 8.3) | 400 (bin 34.9) |
| + haze 0.6 | 435 (+15%; haze pass 29) | 446 (+12%) |
| + 4 emissive elements (bounce) | 423 (+12%; bounce 45.5) | 463 (+16%) |
| Effects scene (every material under viewport-fixed lamps and bars) | 980 (2.6×) | 1087 (2.7×) |

- **Element count barely matters** for shading. Between 100 and 500 elements only binning grows, and 14.1 cut binning to a tenth (below).
- **Haze** costs one low-resolution march (one ray per 4 × 4 CSS px cell) plus a blur, at every quality. Roadmap 1.18 measured +11.9% (384.8 → 430.6 ms). Pages without a hazy light don't run its code.
- **Bounce light** runs whole-frame cascade passes on every drawn frame while the page has an emissive element, and scales with quality. At n = 100 with 4 emitters: low 13 ms, medium 44 ms, high 183 ms (roadmap A6). Its code loads only when an emissive element appears.
- **Materials and lamps.** The effects scene runs caustics, bloom and the extended material terms under positioned lights on every scrolled frame. It costs about 2.6× the plain scene in software.

### GPU: the newer effects (roadmap 13.5)

These were measured on `--effects=2`: the effects scene plus letter shadows, backlit badges, a canvas lighting the page and a glossy floor (GPU p50, software, n = 100, medium, 8 s of scrolling):

| Added to the effects scene (1022 ms) | GPU p50 | Change |
|---|---|---|
| `floor: { gloss }` and `data-depth-shape="text"` | 1061 ms | +4% |
| A screen as a light (`data-light` on a `<canvas>`, reaching about 500 px) | 1343 ms | +31% |
| 7 backlit badges (`data-backlight`, about 90 px each) | 1418 ms | +39% (binning 18 → 43 ms) |
| All four | 1464 ms | +43% |

**A light costs in proportion to the area it reaches.** Each lit pixel runs one more shadow loop over its tile's elements. Gloss and letters are close to free.

Roadmap 17.4 then found that in software the backlights' cost was not their light at all: it was the extra trips through the shading loop's light list, paid by every pixel whether or not a backlight reached it. SwiftShader runs the loop body for every trip even when every pixel in a group skips it, so early exits inside the loop saved nothing there. Binning now also records which lights each tile needs (tiled light culling: element lights whose reach misses the tile are left out; lamps stay in for their day pool, and every light stays in at night), and shading walks only those. Same scene, GPU p50, software, n = 100, medium, 8 s:

| `--effects=2 --new=backlight` | Before 17.4 | After |
|---|---|---|
| Effects scene alone | 1062 ms | 1074 ms |
| With 7 backlit badges | 1455 ms (+37%) | 1105 ms (+3%) |

Images are unchanged (every pixel within 2 of 255 across 28 lab, scenario and recipe pages). On a real GPU the early exits were already cheap, so the gain there is smaller; the culled loop helps both.

Roadmap 14.1 then made binning compute each element's box of influence once per frame. Binning went from 38.7 to 4.0 ms on `--effects=2`, and from 7.7 to 2.1 ms on the plain scene, with images unchanged. The whole frame barely moved (1464 → 1448 ms), because the remaining cost is per-pixel shading.

### Quality levels

| `quality` | Lighting resolution | Relative cost |
|---|---|---|
| `"high"` | 1 texel per pixel | 4× medium's texels |
| `"medium"` | ½ (1 texel per 2 × 2 pixels) | — |
| `"low"` | ¼ (1 texel per 4 × 4 pixels) | ¼ of medium's texels. Softens very small, sharp shadows a little. |

Edges stay exact at every level: the composite pass resolves them at full resolution (`quality.ts`). Binning and bounce scale less than the texel count, so a step up costs roughly 2.5–4× as much. The canvas itself is capped at `maxDpr` (default 2).

## How quality "auto" degrades

`quality: "auto"` is the default. The controller is `createAutoQuality()` in `auto-quality.ts` (loaded after the first frames), driven from the shadow pass, so the worker uses it too. It has five steps, from highest to lowest:

| Step | Resolution | Bounce | Haze |
|---|---|---|---|
| 4 | high | on | on |
| 3 (**start**) | medium | on | on |
| 2 | low | on | on |
| 1 | low | **off** | on |
| 0 | low | **off** | **off** |

The rules, exactly as coded:

1. **Measure.** Each *drawn* frame's GPU time is the sum of its pass times from timestamp queries. Without them, it's the time from submit until `onSubmittedWorkDone`. That's an upper bound, so auto errs toward lower resolution. Idle pages draw nothing, so nothing is measured and nothing changes.
2. **Decide on a window.** Every 12 samples (`AUTO_WINDOW`), take the median, then start a new window. After a change, the next 3 samples are skipped, since timings arrive a few frames late.
3. **Step down** one step when the median is over **4 ms** (`AUTO_BUDGET_MS`).
4. **Step up** one step only when the median is under **1 ms** (`AUTO_UP_FRACTION = 0.25` of the budget), the step above isn't off limits, and draws aren't being spread out.
5. **Twice left, never again.** A step that had to be left twice (`AUTO_MAX_DROPS = 2`) becomes a ceiling, so a page near a boundary settles.
6. **Below the floor, draw less often.** At step 0, a median still over 4 ms sets a draw interval N = ⌈median ÷ 4 ms⌉, at most 8 (`AUTO_MAX_INTERVAL`). The renderer draws every Nth animation frame and keeps the change pending in between. The engine's GPU share per displayed frame stays near the budget, and the page's own frames, scrolling and animations keep 60 fps. N only grows, and while it's above 1, auto never steps up. Worker mode does the same: the worker reports N, and the main thread posts every Nth frame (roadmap 7.5).

So on a weak device the order is: medium → low → bounce off → haze off → draw every 2nd…8th frame. Shadows, highlights and materials always stay. A fixed preset (`"low"`, `"medium"`, `"high"`) turns all of this off: it never drops effects or spreads draws. Calling `setQuality("auto")` again starts a fresh controller at medium, with no ceilings.

```js
const s = scene.stats();
console.log(s.level, s.effectsOff, s.drawInterval); // e.g. "low" ["bounce"] 1
```

## Measuring your page

### `scene.stats()`

| Field | Meaning |
|---|---|
| `frames` / `skippedFrames` | Frames drawn / frames whose layout read found nothing changed (0 / 0 in the CSS fallback) |
| `slabs` | Lit elements in the scene |
| `quality` / `level` | What you asked for / the resolution in use |
| `lightingSize` | Lighting buffer in pixels (canvas × quality scale); `[0, 0]` without WebGPU |
| `effectsOff` | `"bounce"`, `"haze"` when auto switched them off |
| `drawInterval` | 1, or N when auto draws every Nth frame |
| `lastFrame` | `{ frame, cpuMs, readMs, uploaded, drawn }`: the last frame's main-thread cost |
| `gpu` | `{ binMs, bounceMs, hazeMs, shadeMs, compositeMs, totalMs }`, a few frames old; `null` without `timestamp-query` |

For a per-frame trace, pass `onFrameStats` (WebGPU only):

```js
const cpu = [];
const scene = createScene({ onFrameStats: (f) => f.drawn && cpu.push(f.cpuMs) });
// later: median main-thread ms per drawn frame
cpu.sort((a, b) => a - b)[cpu.length >> 1];
```

To check idle, let the page sit still and compare `frames` before and after. It shouldn't move:

```js
const before = scene.stats().frames;
setTimeout(() => console.log("frames while idle:", scene.stats().frames - before), 2000);
```

### The bench (`bench/`)

The bench page builds n lit cards and runs four stages: 1 s warm-up, 1 s idle, 1 s of a clock ticking 10×/s elsewhere on the page, then `duration` seconds of scrolling. It reports FPS, dropped frames, engine CPU, layout-read time and GPU time per pass. The harness (`bench/run.ts`) builds it, drives it with Playwright over a matrix, writes JSON and prints a table:

```sh
pnpm --filter @penumbra/bench dev                       # the page: ?n=100&quality=medium&auto (auto = start at once)
pnpm --filter @penumbra/bench bench                     # matrix on this machine's GPU (headed)
pnpm --filter @penumbra/bench bench --software          # SwiftShader, as CI runs it; enforces the budgets
pnpm --filter @penumbra/bench bench --n=100 --quality=medium --haze=0,0.6 --emissive=0,4
pnpm --filter @penumbra/bench bench --effects=2 --new=gloss,screen   # cost single effects
pnpm --filter @penumbra/bench bench --capacity          # most elements at 60 fps / within 1 ms of main thread
pnpm --filter @penumbra/bench bench --worker            # every case again in a worker
```

Page parameters: `n`, `quality` (default `auto`), `duration`, `emissive`, `haze`, `effects` (`1` materials, `2` plus the Phase 12–13 effects), `new`, `worker`. Routine results go to `bench/results/` (not committed). Records kept on purpose are in `bench/records/` (see its README). The online [benchmark](https://tfishhy.github.io/Penumbra/bench/) runs the same page on your hardware.

## Page load: what Penumbra adds

Measured on the same page with the lighting off and on (Chromium, three loads each): first and largest contentful paint unchanged, layout shift 0, long tasks 0 ms (once 158 ms on a cold first load). The lighting is an overlay: it doesn't hold the page's content back, never moves its layout, and its canvas isn't a "largest contentful paint" candidate.

What it does add:

- **About 30 KB gzip** of JavaScript, or 19 KB without WebGPU (the core and the one renderer the page uses; effects are lazy chunks a page fetches only if it uses them), cached after the first visit.
- **A moment before the shadows appear.** WebGPU compiles its shaders first, off the page's thread (the page stays responsive meanwhile); then the lighting fades in over 120 ms (`fadeIn`; `false` to show it at once). It compiles once, for the effects the page has, and only the shaders its quality draws with. Browsers cache compiled shaders, so return visits are quicker.
- **Nothing on scroll.** Once the page is lit, the shaders for elements that are still invisible (sections that fade in, closed dialogs) are compiled in the background, so their light is there when they are.

What a page can do about that moment:

- **Don't hold the script back.** A `<script type="module">` waits for the stylesheets before it; a font stylesheet from another server delays the lighting by as long as it takes. Load it with `media="print" onload="this.media='all'"`.
- **Start frames early.** A scene in an `<iframe>` starts when the frame loads: with `loading="lazy"` that is close to when it is looked at. Set `frame.loading = "eager"` once the page itself is lit.
- **Draw the shadows with the first paint.** `firstLight()` from `penumbra-light/first` is 700 bytes of CSS for the page's head: the sun's shadows until WebGPU has drawn ([how](api.md#shadows-with-the-first-paint-penumbra-lightfirst)). Where the lighting changes the page, the change that is left when it takes over is 2.3 levels of 255 on average on a light page (39 without) and 0.7 on a dark one (12.5 without).
- **Ask for the renderer early.** The WebGPU part is a chunk of its own, found only when your script has run: one more round trip to the server. A hint in the page's head saves it (671 → 601 ms to the first compile, at 100 ms a round trip). With Vite:

  ```js
  // vite.config.js
  export default {
    plugins: [
      {
        name: "light-early",
        transformIndexHtml: {
          order: "post",
          handler: (_, { bundle = {} }) =>
            Object.values(bundle)
              .filter((file) => file.name?.startsWith("webgpu-"))
              .map((file) => ({
                tag: "link",
                attrs: { rel: "modulepreload", href: `/${file.fileName}` },
                injectTo: "head",
              })),
        },
      },
    ],
  };
  ```

  Browsers without WebGPU fetch those 21 KB for nothing, so leave it out if most of your readers have none.
- **Call `preload()`** where the scene is created late (below).

To keep the download out of your page's critical path, load the engine after the page has loaded:

```js
// Your content first; the lighting once the page is idle.
const light = () =>
  import("penumbra-light").then(({ createScene }) => createScene({ quality: "auto" }));
const later = (fn) => (window.requestIdleCallback ?? setTimeout)(fn);
if (document.readyState === "complete") later(light);
else addEventListener("load", () => later(light), { once: true });
```

With a bundler, the dynamic `import()` becomes its own chunk, so the 30 KB isn't in your main bundle at all. With a framework binding (`<DepthProvider>`, the Vue or Svelte one), lazy-load the component the same way your framework lazy-loads any other.

The renderer is a chunk of its own, asked for when the scene is created. If your app creates its scene late but will certainly create one, call `preload()` early: it fetches the code and finds the GPU meanwhile.

## Checklist for a fast page

- [ ] On a long page, set `content-visibility: auto` with `contain-intrinsic-size` on the sections. What the browser skips isn't read either: 60 sections of 400 px, read 0.4 ms at most while scrolling.
- [ ] Leave `quality: "auto"` on, unless you've measured a fixed level on your target devices.
- [ ] Mark only what needs depth. Element count matters little to the GPU, but every rescan reads each lit element's style.
- [ ] Give positioned lights a `radius`. A light costs in proportion to the area it reaches.
- [ ] Keep `data-backlight` and `data-light` to 8 on a screen, the scene's own lights included. Each costs only the pixels within its reach (17.4), but each takes one of the 8 light slots.
- [ ] Use emissive elements on purpose: one on the page turns on bounce light's whole-frame passes. If you don't need the tint, set `bounce: false`.
- [ ] Add haze only where it shows (0.2–0.4), on as few lights as possible.
- [ ] Only mark an element `data-depth-animated` while it actually moves. Remove the attribute afterwards.
- [ ] Keep `flicker`, `pulse`, pattern `motion` and `dust` to scenes that need them: they redraw 30 times a second.
- [ ] Keep `maxDpr` at 2 or below. On phones, see [Penumbra on phones](phones.md#quality-and-maxdpr).
- [ ] Batch DOM changes to lit elements. Call `refresh()` only for changes no observer sees (`insertRule`, sibling selectors).
- [ ] Check `stats()` on a weak device: `level`, `effectsOff` and `drawInterval` show what auto had to give up.
- [ ] Verify idle: `stats().frames` shouldn't move while nothing on the page moves.
