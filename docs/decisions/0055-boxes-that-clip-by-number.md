# 0055: What is in a list says which list

## Context

A scroll box cuts what is in it. The engine cut the slab of a card to the part that is seen, and told what is in a lit box by a height: nothing lower than the box got a shadow from it. That left four faults:

- on a card beside the list, as high as the list, the shadows of what is in the list still fell;
- a card had a bright or dark edge where it was cut, and its shadow began some px beside the cut;
- a circle with less than half of it left can't be said as a box with round corners;
- shapes and turned cards, which can't be cut to a box at all, went on past a scroll box that isn't lit.

All of them ask the same question: is this pixel in that box?

## Options

1. **Ask the box each time:** a slab says how many records before it its box is, and the shader works out the distance to it. Right, but 20 to 40 % of a frame in software, on every page.
2. **More kinds of corners in the box formula.** It is the hottest code there is, and solves only the circle.
3. **One bit for each box.** Each box that clips gets a number from 1 to 31. The search for the surface a pixel is on goes over all that is near it anyway, so it notes the boxes the pixel is in, as the bits of one integer. Whether a slab counts is then one shift.

## Decision

Option 3, compiled in only on pages that have something in such a box (`LISTS` in `shadows.wgsl`). A slab has the number of the box it is in (`within`) and its own if it clips (`nr`). A scroll box that isn't lit gets a slab of its own while it cuts something: clear, level with the page, so it is no surface and casts nothing.

A cut card then isn't cut any more: its slab is all of it (`whole`), seen only in its box. Until the shaders with `LISTS` are compiled it is cut as before, so nothing goes past its list for a moment when the first list appears.

## Consequences

- Both renderers draw the same picture of a list: without WebGPU the browser clips shadows in this way.
- Past the side of a scroll box where a card is cut there is no shadow of it. Past the other sides there is, unlike in CSS: a row that is scrolled sideways keeps the shadows below it, however tight the box is.
- There are 31 numbers, given in turn. Two boxes with the same one near each other are taken for one: the shadow then falls as it did before.
- Pages without such boxes pay nothing.
