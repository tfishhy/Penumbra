---
"penumbra-light": minor
---

Shadows with the first paint: `firstLight()` from `penumbra-light/first` (or `npx penumbra-light first`) writes 700 bytes of CSS for the page's head that shows the sun's shadows and the glow of `data-light` elements until WebGPU has drawn. Every lit page now has `data-penumbra-lit` on `<html>`.
