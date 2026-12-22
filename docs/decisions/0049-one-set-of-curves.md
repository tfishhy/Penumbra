# 0049 · One set of curves for both renderers

## Context

The CSS fallback began as shadows and grew a layer at a time: night, pools by day, coloured light, beams. Each came with a formula of its own, near enough to the shader's when it was written. Side by side, under every kind of light, they had drifted apart: a night twice as dark, pools a third as wide, spotlights that left no trace by day, neon that wasn't there.

## Options

1. Tune each layer by eye until the pictures match.
2. Give the fallback the shader's own functions, and let CSS only draw them.
3. Render on a 2D canvas or with WebGL instead of CSS.

## Decision

2. How much of a lamp's light lands somewhere is one function (`poolShapes`: reach, inverse-square law, cone), and the day's pools, the night's, the lamps' colour and the light through a pattern are all painted from it. The room at night is `1 − e^(−2E)` in both. Where CSS has a gradient for the shape, it is drawn as one; where it hasn't (a cone that lands as an ellipse, a beam), the function is worked out on a coarse grid and the browser smooths the picture.

3 would mean a second renderer to keep in step, a canvas to redraw on scroll, and a download as large as the first.

## Consequences

- A change to a curve in a shader has a counterpart to change here. The tests compare both on screen (`patterns.spec.ts`, `fallback-pools.spec.ts`, `fallback.spec.ts`).
- What needs each pixel stays with WebGPU: sheen that follows a lamp, light on the sides of cards, light that bends round what is in its way.
- The fallback is 23.4 KB gzip with the core, 22.5 at the start of the day; glow, patterns, beams and spotlights are loaded when a page has one.
- Still nothing runs on a scroll, but for lights that are fixed to the screen.
