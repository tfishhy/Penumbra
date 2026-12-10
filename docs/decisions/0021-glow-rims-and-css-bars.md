# 0021 · Rims lit by glowing elements; bars in the CSS fallback

## Context

Bounce light (ADR 0005) tints the page near a glowing element with a veil, but a card's edge turned toward a glowing button was no brighter than its top, so the glow didn't read as light coming from somewhere. The CSS fallback (7.2) followed lamps but drew nothing for overhead and window-edge bars.

## Options

1. **Direction of a glow:** (a) the gradient of the fluence texture the cascades already produce; (b) the nearest emitter's position, looked up per pixel; (c) a second cascade pass storing direction.
2. **Where an edge catches it:** (a) the material's bevel only; (b) a fixed band inward from the outline, using the outline's normal.
3. **Bars in CSS:** (a) per element from the bar's nearest point, like lamps; (b) one rule per depth (bars are uniform along their length).

## Decision

1a, 2b, 3a.
- **Glow direction (1a):** the gradient comes free with the fluence: 4 samples, only near outlines and only while bounce is on. It also handles several glows, which the nearest emitter wouldn't. A direction cascade would double bounce's cost.
- **Where edges catch it (2b):** matte's 1.5 px bevel made the effect invisible (+8 levels on one pixel). A 3 px band reads as the rounded edge catching light, whatever the material.
- **Bars in CSS (3a):** a bar's shadow lengthens with distance from it, so elements at the same depth cast different shadows. Per-element shadows were already in place for lamps.

## Consequences

- Cards beside a glowing element show a warm edge on the side facing it, in both themes; the far side stays as it was. Emitters and alpha shapes don't take it.
- The fallback now draws every light type except highlights and bounce. Its lamp shadows fade with the reach at the element, not at the shadow's far end.
- Core is 29.01 KB gzip; the fallback chunk 2.86 KB.
