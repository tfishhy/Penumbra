---
"penumbra-light": minor
---

`<DepthProvider transition={ms}>`: changes to its `lights` and `night` props ease over that many milliseconds instead of switching at once (the first render is never eased). The provider now also follows `floor`.
