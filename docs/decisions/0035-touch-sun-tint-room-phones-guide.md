# 0035 · Touch, a coloured sun without WebGPU, room in the core, and a guide for phones

## Context

Phase 20 looked at phones and moved the resting cursor to the visual viewport's centre, but touch itself was untested. In Chromium on a touch screen, a drag that becomes a scroll cancels the finger's pointer (`pointercancel`) at the first pan, and no more `pointermove`s arrive: the cursor light stayed where the finger first touched. When a finger lifted at night, the cursor faded out under it and then popped back on, at full strength, in the middle. The CSS fallback's coloured light (20.2) tinted lamps' pools only; a coloured sun, the commonest coloured light (`sunAt`), left the fallback's page its own colour. The core was at 29.10 KB, and touch handling would add ~0.2 KB. The scenarios page overflowed a phone (which is how 20.1 was found), and the docs said nothing about phones.

## Options

1. **Following a finger:** (a) `touch-action: none` on the page, so pointer events keep coming (blocks scrolling: unacceptable); (b) passive touch listeners beside the pointer ones, which keep firing while the page scrolls.
2. **Lifting at night:** (a) fade out where the finger was, then rest (as before: a pop); (b) glide the cursor back to the resting point over the same 300 ms, easing its strength to the resting one. And for follow-spots: (i) glide them too; (ii) keep their aim, as 10.2 decided for a pointer that leaves.
3. **A coloured sun in CSS:** (a) tint the elements' box-shadows; (b) one flat layer in the sun's chroma, the GPU's veil with E = 1, on the existing tint element.
4. **Room:** (a) lazy shader branches; (b) move code that only the CSS fallback uses out of modules the core imports.

## Decision

1b, 2b with (ii), 3b, 4b.
- `touchstart`/`touchmove` set the pointer from `touches[0]` (the same layout-viewport px as `clientX`); `touchend`/`touchcancel` with no touches left lift it. A touch pointer's `pointerleave` is ignored (the touch events handle it).
- `lift()`: by day `fadeCursor(0)`; at night, unless reduced motion or the CSS fallback, a glide from the last point to `restPoint()` with smoothstep timing, the presence easing to `min(night, 1)`; at its end the pointer is dropped and resting takes over at the same point and strength. A mouse leaving the page at night glides too.
- `tintLayer` adds, per coloured directional light, `linear-gradient(c, c)` with β = min(0.22 · intensity · saturation, 0.3) × (1 − night), under the lamps' gradients. The fallback now also rewrites its layers when lights change with no lamp and no night (a sun-only page never did).
- `lightPoint` and `pointShadow` (CPU references used only by the fallback and tests) moved from `light.ts` to `shadow.ts`, which only the fallback imports: a bundler keeps every export of a core module that any chunk uses inside the core chunk.

## Consequences

- On a 390 × 844 touch screen, a drag carries the cursor light and a follow-spot (under the finger +5 over where it started; before, the light stayed put); at night, after the lift, the middle of the screen is lit again (+5 over where the finger was).
- Without WebGPU, a late-afternoon sun warms the page as on the GPU (b − r −20.25 vs −20.5; before −9, the page's own colour). Shadows under the fallback's veils are still tinted (documented in api.md: a mask per element, redrawn on scroll, would cost more than it shows).
- Core 29.31 → 29.01 KB gzip with touch included (target 29.0, met at its one-decimal precision), then 29.59 KB once ADR 0034's anchored canvas (+0.58) merged: 0.41 KB of the 30 KB budget left. The CSS chunk grows by what moved (6.63 → 6.82 KB, lazy).
- `docs/phones.md` explains the two viewports, touch, the resting cursor, `maxDpr` and quality on phones; the scenarios page has a one-column phone layout (`?wide` keeps the overflowing one for 20.1's test).
