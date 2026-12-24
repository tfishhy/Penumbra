# 0057: A night that is multiplied

## Context

Without WebGPU the night was a dark sheet over the page with a hole for each lamp. A sheet has one colour, and a hole has none: it says how much light there is, not in which colour. With WebGPU each channel of the page is multiplied by the room's light in that channel, so by a warm lamp a white page is golden. Without it the page was grey.

## Options

1. **A stronger veil in the lamp's colour** under the sheet. A veil covers: enough of it to colour a white page washes out the text on it.
2. **Colour in the sheet**, chosen so that a white page comes out right. Then it is wrong on every other colour, and lies over the text as well.
3. **`mix-blend-mode: multiply`** on one layer, in which the lamps' gradients are screened over each other with `background-blend-mode`.

## Decision

Option 3 (`css-room.ts`). The room's light is `1 − n (1 − f) · Π e^(−2 Eᵢ cᵢ)`: `n` the night, `f` what it leaves, `Eᵢ` a lamp's light at that point and `cᵢ` its colour. `screen` of layers is `1 − Π (1 − aᵢ)`. So with `aᵢ = 1 − e^(−2 Eᵢ cᵢ)` the layers give that formula itself, however many lamps there are.

It is used on light pages with a coloured light. On a dark page the colour is in the light that a night adds, and white lamps have none: both keep the sheet. So do lights whose colour moves, which can't be worked out ahead.

## Consequences

- Text and pictures are lit in the lamp's colour too, and lose no contrast to a veil.
- A blended layer makes the browser mix it with the page at each frame. Measured on a page of 60 cards while it scrolls, that costs nothing that can be seen in software (12 ms of processor time a frame before and after).
- The day's veil fades out as the night comes, as with WebGPU.
- The colour arrives with a file that is loaded by the first such night. Until then the sheet is there.
