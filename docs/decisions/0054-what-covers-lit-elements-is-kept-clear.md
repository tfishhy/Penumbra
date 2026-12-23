# 0054: What covers lit elements is kept clear

## Context

With WebGPU the lighting is one canvas over the page. A header, a sidebar, a chat button or a badge that wasn't lit had the edges and shadows of the cards under it drawn across it. The docs said to give it a `data-depth`, or to lower the scene's `zIndex`. Nearly every page has such an element, and whoever adds lighting to one card doesn't expect the header to need work. ADR 0045 marks only what opens over the page later.

## Options

1. **Leave it to the page,** and let the checker say so. It can't: markup alone doesn't tell what is over what.
2. **Cut the canvas with a CSS mask.** It would have to move against the canvas while the page scrolls, and lags by a frame.
3. **Ask the browser what is on top** (`elementsFromPoint`). Only for points on the screen, and it leaves out what has `pointer-events: none`.
4. **Work out the painting order** from the computed styles, and mark what covers a lit element, as for what opens.

## Decision

Option 4, in `covers.ts`, loaded with `follow.ts` after the first frame. Marked elements cast no shadow and have no edge: the page asked for neither. The same order settles heights among lit elements: one that is painted over another as high or higher stands just above it. Without WebGPU nothing is marked, as the browser covers its shadows by itself.

## Consequences

- An unlit header needs no work. `data-unlit` keeps the old behaviour.
- Elements get a `data-depth` they didn't have, which goes with the scene.
- Under suns and a sky a bar that stays in place is a hole in the page's picture (`fixed-layer.ts`), and a scroll copies that picture. By a lamp or at night it needs the second canvas, about a fifth more GPU time with a full-width header.
- The painting order is an approximation: `isolation`, `filter` and `will-change` as stacking contexts are not looked at.
- After a change to one of 60 cards with a badge each: 1.8 ms instead of 0.7; of 500, 12 ms instead of 3. It looks again for at most a twentieth of the time.
