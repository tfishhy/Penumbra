---
"penumbra-light": patch
---

Worker mode now spreads its draws out when quality "auto" is at its floor and still over budget, as the main-thread renderer does. `stats().drawInterval` reports the interval in worker mode too.
