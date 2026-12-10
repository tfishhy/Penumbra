---
"penumbra-light": patch
---

DOM changes now rescan only the subtrees they touch: changing one of 1,200 lit elements reads 11 computed styles instead of 2,431. Stylesheet changes and `refresh()` still rescan everything.
