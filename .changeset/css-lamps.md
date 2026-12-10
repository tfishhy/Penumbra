---
"penumbra-light": minor
---

The CSS fallback now follows lamps: point, spot, area, tube and cursor lights give each element a `box-shadow` pointing away from the light, fading with its reach, so a page without WebGPU still shows where the light is. The fallback is now a separate chunk, loaded only when WebGPU isn't available.
