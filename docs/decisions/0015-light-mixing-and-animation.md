# 0015 · Coloured lights mix additively; animation on the CPU

## Context

Two Phase 2 items touched how lights combine and change over time.
- **Mixing.** With red, green and blue lamps (2.10), the page went grey: each coloured light's ground tint was an "over" veil stacked on the previous ones, so three primaries averaged to grey.
- **Animation.** Candle flicker and pulsing neon (2.9) needed lights that change every frame, without costing anything when nothing animates, and respecting reduced motion.

## Options

**Mixing.**
1. Keep stacking veils and lower their opacity: still grey, only less so.
2. Multiply the page per channel: impossible on an overlay where the light is brighter than the page in one channel, and invisible on dark pages (ADR 0012).
3. Add the lights' chromas, then make one veil from the sum.

**Animation.**
1. Animate in the shader from a time uniform. That needs a per-frame redraw anyway, and new per-light parameters on the GPU.
2. Animate on the CPU: compute each light's state at time t and re-pack the lights each frame.

## Decision

- **Mixing:** option 3. Each coloured light adds chroma × w to a sum, with w = 0.22 · intensity · reach · visibility. The veil's colour is the sum normalised to its brightest channel, and its opacity is (1 − Π(1 − w)) × the sum's saturation. A single light gives exactly the old veil. White lights still don't dilute a coloured light's tint, so single-coloured-light pages are unchanged.
- **Animation:** option 2. `animateLight(light, t)` is pure. Flicker is a sum of four sines at unrelated frequencies, and pulse is a raised cosine. The scene runs a requestAnimationFrame loop only while some light animates, and `adaptLights` stills them under `prefers-reduced-motion`.

## Consequences

- Red, green and blue lamps light the page white. With complementary `shadowColor`s, shadows come out cyan, magenta and yellow, and the third primary shows where two overlap.
- No GPU cost for animation, and an idle page stays idle. Re-packing 8 lights per frame takes a few microseconds.
- Animated lights redraw every frame while they animate; that is the price of the effect. The CSS fallback doesn't animate.
