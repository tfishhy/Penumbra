---
"penumbra-light": patch
---

An element that shines in its own colour (`data-light` on a face of that colour) isn't dimmed by the night any more, as emissive ones never were. Without WebGPU what is emissive isn't paled by the light of another lamp, and a card with a `clip-path` or a mask has no lighter box round it on a dark page.
