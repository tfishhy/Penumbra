---
"penumbra-light": minor
---

A header, a sidebar, a chat button or a badge that isn't lit is no longer drawn over by the shadows of the cards it covers, with WebGPU. `data-unlit` on it keeps the old behaviour. Lit elements that overlap (a row of faces, a fan of cards) are lit in the order they are painted in.
