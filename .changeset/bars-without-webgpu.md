---
"penumbra-light": patch
---

Without WebGPU, a header or a sidebar that stays while the page scrolls is lit alike all along: the cut-outs of the cards under it no longer run across it. Elements a script moves with `element.animate()` (Motion and others) take their light along, and lists under a `scale()` are lit in all that they show, in both renderers.
