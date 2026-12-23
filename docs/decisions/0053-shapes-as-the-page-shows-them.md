# 0053: Shapes as the page shows them

## Context

Words and icons cast their own shape (`data-depth-shape`). The engine doesn't read the page's pixels, so it draws them again: letters one by one from the text in the markup, SVGs from their own markup. What the page shows is made of more than that: `text-transform`, joined scripts, strokes from a stylesheet, symbols of a sprite. The atlas held 16 cells, and a word past them had the shadow of its box.

## Options

1. **Read the pixels.** No API does it for a live element without a permission prompt or a copy of the page in an SVG, which leaves out fonts and other sites' images.
2. **Draw what the computed style says,** word by word, and give an SVG the computed style of each part and the symbols it refers to.
3. **Leave it,** and say in the docs which words and icons work.

## Decision

Option 2. For room: 32 cells, and shapes more than a screen away give theirs to those in view. A word that has none casts nothing.

## Consequences

- A word costs one draw instead of one for each letter, and its letters join and kern as on the page.
- An SVG costs a computed style for each of its parts, once, when it is first drawn. Past 400 parts only the outermost is asked.
- The atlas takes 11 MB of graphics memory instead of 5.6, on pages that have shapes.
- Underlines, and what `::before` and `::after` add to a word, are still left out: the browser doesn't say where they are.
