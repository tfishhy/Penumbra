# 0044 · A canvas for what is fixed to the screen

## Context

The lighting is on a canvas that scrolls with the page (ADR 0035 onward), because the browser scrolls ahead of the page's frames. What is fixed to the screen has the opposite problem: a fixed header's shadow, drawn on that canvas, moves with the page until the next frame, then jumps back. In the same task as a 14 px scroll it is 13 px off.

A second canvas, itself fixed, would hold still. But the lights fill each other's shadows, so the header's shadow can't be drawn alone on top: over a page already in shade it would darken twice.

## Options

1. Leave it, and tell people to put a header above the lighting (`zIndex`), unlit.
2. Shade each pixel of the fixed canvas twice in one shader, with and without the fixed elements, and draw the difference.
3. Two shadow passes as they are, one without the fixed elements, and a small shader that turns the first one's canvas into the second's picture.

## Decision

3. The page's canvas is drawn without the fixed elements, with holes where one of them is on top. For the part of the screen they affect, that canvas is copied, the whole scene is drawn off screen, and `fixed.wgsl` works out the layer that makes one into the other: `1 − b = (1 − a_f) / (1 − aₐ)`, `C = L_f − (1 − b) · Lₐ`. Where a lamp's light on a dark page has to be taken away, which blending can't do, the layer is exact for the page's own colour instead.

Copying what was drawn, rather than drawing it again (2), saves one of the two shadings, and is exact by construction: whatever the page's canvas shows, rounding and all, is what is corrected.

No existing shader changes. The layer stands in for the shadow pass with the same interface.

## Consequences

- At rest the two canvases match one to within 2 levels, on 20,000 points, under a sun and under a lamp on a dark page.
- A page with a full-width fixed bar draws about 40 % more (software, 24 cards: 540 and 599 ms a frame to 791 and 803). Pages without a fixed element load nothing and draw the same.
- One canvas is still used with bounce light, haze, a light on a fixed element, in the rendering worker, when the fixed elements and their shadows cover over half the screen, and once automatic quality has started to switch effects off.
- A sticky element counts as fixed while the page scrolls and it doesn't. For the first frame after it sticks, it is still on the page's canvas.
- Between two frames of a scroll the page's canvas moves with its holes. For that moment a strip of the page beside the bar has the light it had before.
