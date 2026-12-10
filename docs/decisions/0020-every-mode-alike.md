# 0020 · Every mode alike: worker parity, CSS lamps, label contrast, incremental rescans

## Context

Phase 7 collected gaps found while building Phases 0–6, in features that already shipped:
- **Worker mode:** it skipped alpha shapes and the page colour, and it didn't pace its draws.
- **CSS fallback:** it drew nothing for lamps.
- **Translucent material:** under a low lamp its glow brought body text below WCAG AA.
- **Rescans:** each mutation re-read every lit element's style, ~10 ms at 1,200 elements.

A reusable library should behave the same in every mode it offers, and stay readable and cheap on pages it wasn't written for.

## Options

1. **Shapes in the worker:** (a) rasterise on the main thread and transfer bitmaps; (b) serialise the shape's source and rasterise in the worker.
2. **Lamps in CSS:** (a) a per-element custom property from measured boxes; (b) one rule per depth from the nearest lamp's direction to the page centre; (c) leave lamps out.
3. **Contrast:** (a) cap the one term that measured below AA; (b) cap every glow on tops; (c) detect text and protect only its pixels.
4. **Rescans:** (a) re-read only the subtrees a mutation touched; (b) keep full rescans and throttle them; (c) watch computed styles per element.

## Decision

1a, 2a, 3a, 4a.
- **Shapes (1a):** rasterising needs the element (an `<img>` or a serialised `<svg>`), which only the main thread can read. It runs once per shape, and a transferred bitmap costs no copy.
- **Lamps (2a):** a lamp's shadow direction differs per element, so a per-depth rule would point some shadows toward the lamp. Measuring boxes on layout changes keeps the cost off the frame. Per-element properties don't fight the page's own `box-shadow`: the rule stays at zero specificity.
- **Contrast (3a):** the measurement found one offending term. Capping every glow would flatten effects that never hurt text, and the engine can't see text colours to do better. The cap protects text that starts at 7:1 (AAA); text already near 4.5:1 loses AA under any lightening.
- **Rescans (4a):** a mutation record names its target, which covers almost every change. The exceptions are sibling and `:has()` selectors restyling elements outside the subtree; they are rare, `refresh()` covers them, and detecting them would cost a full rescan every time.

## Consequences

- Worker mode draws the same image as the main thread, shapes and dark pages included, and backs off the same way at its floor (`stats().drawInterval`).
- Pages without WebGPU show where lamps and the cursor are. Overhead and edge bars still cast nothing in CSS. The fallback is a separate 2.7 KB chunk; core went from 29.01 to 28.44 KB, then 28.69 KB with incremental rescans.
- Translucent's glow from a low light is weaker than before (+5 levels on a mid-tone tile in light, +2 in dark, was +12 and +9).
- One change in 1,200 lit elements reads 11 styles instead of 2,431 (that frame's layout read 2.5 ms instead of 8.8 under software rendering). Stylesheet changes still rescan everything.
