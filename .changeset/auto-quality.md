---
"penumbra-light": minor
---

`quality: "auto"` (the default) now adapts: it measures GPU frame time and picks the highest lighting resolution that stays within 4 ms, with hysteresis so it doesn't flip-flop. `stats().level` reports the resolution in use.
