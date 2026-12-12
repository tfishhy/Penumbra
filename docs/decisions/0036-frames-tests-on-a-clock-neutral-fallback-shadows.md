# 0036 · The frame loop inside the frame, tests on a held clock, neutral shadows without WebGPU, a page with no build step

## Context

Three end-to-end tests failed on clean main on a slower host (`follow-spot` ×2, a `glow` test), and the `ease` fades failed under load. Alone they passed. The stage scenario's dust redraws every frame; under SwiftShader one of its frames takes about a second, and a screenshot waits 8–20 s for the busy GPU (0.4 s on a still page), so a 20 s retry window gave one or two tries, and "1.2 s into a fade" meant whenever a screenshot got its turn.

Measuring animated light for Phase 22's "lower rate" item on Playwright's clock (requestAnimationFrame every 16 ms) showed it already drew every other frame: 63 frames in 2 s of 125. The scene's frame loop ran in its own `requestAnimationFrame`; its `setLights` asked the overlay for a frame, which only comes on the next animation frame, and the loop's next step found that request already taken. Fades (`setLights`/`setNight` with a duration) and the cursor's glide drew at half rate too (31 frames in 1 s).

The CSS fallback's tint veil (ADR 0033) covered shadows the GPU keeps neutral: in a warm lamp's shadow the fallback's page was warmer by 13.7 in b − r than with a white lamp, the GPU's by 0.

## Options

1. **Slow tests:** (a) longer retry windows everywhere; (b) hold the page's clock still (Playwright's fake timers) so an animated page draws only the frames a test asks for, at the times it names.
2. **The frame loop:** (a) keep its own rAF and throttle animation by skipping steps; (b) run the step inside the overlay's frame (`setBeforeFrame`), so what it changes draws in that frame, and cap animation alone by time.
3. **Neutral shadows in CSS:** (a) leave documented; (b) cut each shadow out of the veil's mask as a hard rectangle; (c) as a soft one: an SVG rectangle through `feGaussianBlur` at the shadow's own σ.
4. **An example without a framework:** (a) a Vite page; (b) one HTML file with `<penumbra-scene>`, data attributes and an import map.

## Decision

1b (and 1a only for `glow`, whose slowness is a shader compile, not animation), 2b, 3c, 4b.
- `waitForStillScene` installs and pauses the page clock after the scene is ready; `advance(page, ms)` jumps to 32 ms before the target and runs the rest, because a bare `fastForward` fires the due frame with its old timestamp.
- `Overlay.setBeforeFrame(step)` runs `step(now)` at the start of each frame and asks for the next while set; `Renderer.beforeFrame` exposes it on the main thread's WebGPU renderer; the worker keeps the scene's own loop. Animation alone is sent at most every `MOTION_MS` = 1000/30 − 4 ms; fades, night fades and glides every frame.
- `tintCuts` gives, per coloured point, spot or cursor light and per raised element resting on the page whose shadow is ≥ 0.2 dark, the box-shadow's own box (cast centre, caster + spread) with blur σ, at most 48; the casters' boxes are added back. Mask: kept boxes (add), the full layer (subtract), the cuts (add).
- `examples/plain/index.html`: `<penumbra-scene preset transition>`, buttons that set `preset` and `night`; `setPreset` takes `{ duration }`, so the element eases presets over `transition` too.

## Consequences

- The converted specs pass under load; a test now says what time it samples at. Any new test on an animated page should use the held clock.
- Fades draw every frame (63 in 1 s, was 31): smoother, at twice the GPU time while they run (they are short). Dust stays at 30 fps on a 60 Hz screen and drops from 60 to 30 on a 120 Hz one. Bench (static scene) unchanged within noise. Core 29.59 → 29.78 KB gzip (with setPreset easing).
- Without WebGPU, coloured lamps' shadows are as neutral as on the GPU (b − r shift 0.0 vs 0.0) in both themes; hard rectangles were tried and showed as dark boxes on dark pages. Shadows of tubes, panels, bars and the sun are still tinted, and a cut removes every lamp's tint there. CSS chunk 6.82 → 7.58 KB (lazy).
- A developer without a build step has a file to copy; its e2e serves the repository's files on the preview server's origin (WebGPU needs a secure context).
