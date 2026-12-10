---
"penumbra-light": patch
---

Haze (light shafts) is about 3× cheaper: it is now marched at low resolution in its own pass and read back with an edge-aware filter. `stats().gpu.hazeMs` reports its cost.
