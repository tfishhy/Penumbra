---
"penumbra-light": patch
---

On touch screens, scrolling inside the still overlay canvas no longer redraws the lighting when nothing on the page is fixed to the viewport (no `position: fixed` element, cursor or bar light, or bounce light): the GPU does no work while a phone scrolls such a page.
