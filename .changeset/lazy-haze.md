---
"penumbra-light": patch
---

Haze, glare and the edges that catch a glow now load their shader code the first time a page uses them, like patterns and bloom: 1.2 KB less for every page that doesn't (core 28.72 KB gzip).
