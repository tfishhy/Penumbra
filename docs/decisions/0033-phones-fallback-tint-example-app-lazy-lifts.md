# 0033 · Phones, coloured light without WebGPU, an example app, and lazy lifts

## Context

Every realism pass so far looked at a 1280-wide desktop. On a phone, a page wider than the screen makes mobile browsers widen the layout viewport (`innerWidth` 760 on a 390 px screen), while the visual viewport (what is on screen) stays 390. The CSS fallback had no coloured light: a warm lamp tinted the page on the GPU only. `apps/next` was a check of the React bindings, not something to copy. The core was at 29.33 KB of a 30 KB budget, and 29.47 after this phase's first two items.

## Options

1. **Where the resting cursor sits:** (a) `innerWidth / 2` (the layout viewport's centre); (b) the visual viewport's centre, following pans and pinches.
2. **The fallback's tint:** (a) recolour the elements' box-shadows; (b) a fixed layer over the page with each lamp's pool painted in its hue, the same geometry as the day pool, the GPU's formula and cap; on html's pseudo-elements (both taken by night and the pool) or (c) on an element of its own.
3. **The example app:** (a) a plain Vite page; (b) a page in the existing Next.js app.
4. **Room:** (a) make shader branches lazy (glass, coloured light); (b) make hover and press lazy; (c) minify whitespace in the published build.

## Decision

1b, 2b on (c), 3b, 4b.
- The cursor rests at `visualViewport.offsetLeft + width / 2` (and top), re-sent on the visual viewport's `scroll` and `resize` while resting; presets are placed for the visual viewport's size. The earlier finding that the overlay drew viewport px 1.95× off was the test helper's error (it scaled screenshots by `innerWidth`); the helper now scales by `devicePixelRatio × visualViewport.scale`.
- `tintLayer`: β = min(0.22 · intensity · E · saturation, 0.3) × (1 − night) in the lamp's chroma, per lamp, on a fixed `aria-hidden` div with no pointer events, present only while a coloured lamp tints.
- `/moods` in `apps/next`: three recipes as `<DepthProvider>` props, switched with `transition={1200}`.
- `lift.ts` loads with the first lifted element; until then no pointer or focus listeners.

## Consequences

- On phone pages wider than the screen, a night page lit only by the cursor is lit in the middle of the screen at load (the middle +5 over the corner; before, −37.7).
- Without WebGPU, a 3200 K lamp warms the page under it like the GPU (b − r −7 vs −6.3; before +6.7). Its shadows are tinted too, and lamps of different colours go over each other instead of summing: noted in api.md.
- Developers have a runnable, copyable example; it is checked by `apps/next/check.mjs` (not CI).
- Core 29.10 KB gzip: the 29.0 target was missed by 0.10 KB. The remaining candidates (inline shader branches) were judged not worth the risk; a whitespace-minified build came out larger. 0.9 KB of the budget is left.
