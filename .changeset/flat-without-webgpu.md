---
"penumbra-light": patch
---

Without WebGPU, a lit element whose own style says `box-shadow: none` (a library's `elevation={0}`) has the engine's shadow, where it had none.
