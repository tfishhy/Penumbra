---
"penumbra-light": minor
---

The light is there sooner. A page's shaders are compiled once, for the effects it has, and only the ones its quality draws with: 3 pipelines where there were 8, and the first lit frame a third earlier. The fade when it appears is 120 ms (`fadeIn`, was 400). `preload()` also asks for the GPU.

What appears later, as a section that fades in on scroll, has its light at once: the shaders for it are compiled in the background beforehand.

What stands on a light keeps its words: the colour of coloured lights is held to what the text on an element can take, as highlights and bounce light are, and an emissive card's colour stays off the faces of the buttons on it.
