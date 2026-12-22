---
"penumbra-light": minor
---

Lights can belong to elements. `at: "#lamp"` hangs a point, spot, area, tube or beam light from an element (with `from`, from one of its edges), and `target: "#hero"` points a spot or a beam at one. They follow the element when the page reflows, scrolls or animates it. A selector can be one like `:focus-visible` or `li:hover`, and `follow: 300` lets the light swing to the next match.
