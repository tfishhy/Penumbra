# 0052: Shadows with the first paint

## Context

After ADR 0051 a page is lit 0.5 to 2 s after it is there in software; a real graphics card is quicker, by how much wasn't measured here. Until then it is flat. `box-shadow` is there with the first paint, so what comes later than that is seen to come.

## Options

1. **The CSS fallback until WebGPU is ready.** Every kind of light, but 13 KB more for every page, and it is a script: it runs after the first paint too.
2. **Static CSS from the scene's options,** for the sun and the sky only. No script, so it is there with the first paint.
3. **Leave it to the page's author** to write matching `box-shadow`s.

## Decision

Option 2: `firstLight(options)` in `penumbra-light/first`, called where the HTML is made, or printed by `npx penumbra-light first`.

- A sun's shadow is in proportion to the height, so one rule with `attr(data-depth type(<number>))` serves them all. Browsers without a typed `attr()` get a list of the usual heights.
- The scene marks `<html>` with `data-penumbra-lit` in the frame that shows its light in full, and the rules apply only without the mark. The mark is set in the animation frame after the last step of the fade: the lighting asked for its own frame first, so it has been drawn just before, and both changes are in one frame.
- No fade with it (`--penumbra-fade: 0`). Fading in over shadows that are there already shows them twice, and fading those out at the same time takes a style change of all elements in every frame.
- On a dark page the sky's lift is in it (`exp()` in an inset shadow): without, the faces of all cards changed.

## Consequences

- 700 bytes gzip for a page that wants it (550 before the glow of `data-light` was in it: three shadows fitted to what the scene shows from 2 to 100 px off a card); nothing for others. The core stayed at its size: the mark took the place of `data-penumbra-fading`.
- The change that shows when WebGPU takes over, on average where the lighting changes the page: 39 → 2.3 levels of 255 (light), 12.5 → 0.7 (dark).
- Lamps still come with the scene, and now at once instead of over 120 ms.
