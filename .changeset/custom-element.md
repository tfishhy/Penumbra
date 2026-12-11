---
"penumbra-light": minor
---

`penumbra-light/element`: a framework-free `<penumbra-scene>` custom element. Importing it defines the element (unless the name is taken; `define()` does the same explicitly). It owns one scene for the `[data-depth]` elements inside it while connected, maps the `theme`, `quality`, `night`, `preset`, `gloss` and `transition` attributes and the `lights` property to the scene, follows attribute changes, and destroys the scene when removed. The element is `display: contents` and its entry is separate from the core bundle.
