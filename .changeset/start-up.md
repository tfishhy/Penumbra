---
"penumbra-light": minor
---

Lights can come on like real ones: `startUp: "fade" | "bulb" | "neon"`, with a `delay`, and `when: "view"` to wait until the element they belong to is on screen. Code that follows the pointer now loads only on pages that need it. The checker reads `<penumbra-light>`, and a move, `entrance`, brings a page's lights on in turn.
