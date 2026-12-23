# 0050 · Live colour without WebGPU is moved by a slow timer

## Context

Lights can go through colours (`colors`, `data-light-colors`). With WebGPU that is a redraw 30 times a second. Without it nothing animated so far, and the rule was that nothing should run.

## Options

1. CSS keyframes, or an animation left to run, on a registered custom property.
2. Rewrite the layers' styles from a script.
3. The animation of 1, paused, with its time set by one timer for the whole page.

## Decision

3, 12 times a second. With six lights in software, 1 costs 54 ms of style work and 75 ms of painting a second, since the browser works out styles at every frame, also when the colour stays the same. 3 costs 12 and 24. 2 writes styles that a page's own observers would see change.

## Consequences

- A colour moves in up to 12 steps a second. For a round of 4 s or more that can't be seen.
- The timer stops when nothing is live, and skips elements off the screen and pages in the background.
- Colours change, places don't: `drift` needs WebGPU.
- All colours count from the page's own time, so both renderers show the same one at the same moment.
