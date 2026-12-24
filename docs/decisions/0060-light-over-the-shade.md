# 0060: Light over the shade, and one shadow of each lamp, without WebGPU

## Context

Without WebGPU an element's own shadow and halo are its `box-shadow`: under every layer of the scene, and one for each element. On a page of an app by a spotlight that was the most of what the two renderers differ by (16 levels of 255 on average, 27 % of the px more than 25 off):

- **Halos lay under the shade.** Beside the cone the page is multiplied with some 0.5, and so was the green light round a card with a backlight: it was navy. With WebGPU light is added last, and it also fills the shade.
- **Shadows added up.** The shadow of a button at its card's edge lay over the card's own on the page. The lamp is only missing once there, and it was taken off twice: 71 where WebGPU has 120.
- **A header that stays** had its shadow all along it, out of the cone too, where nothing is left to miss.

## Options

For the halos:

1. **Brighter halos under the shade.** A multiplied blue can't become more than the layer over it lets through.
2. **Holes in the shade.** They let the ground through, not the colour, and lighten the faces of cards that the halo is behind.
3. **The halos over the layers,** as they are by night already (`createInnerPatches`).

For the shadows:

1. **All of a lamp's in a layer.** Right everywhere, and one more blended layer on each page with a lamp, whose shadows no longer glide with a page's `transition`.
2. **Only those that leave their card,** and that card's.

## Decision

Option 3 for the halos, option 2 for the shadows.

- Beside a cone by day the halos of backlights and of what is emissive are drawn over the shade. The element has none itself then (`data-penumbra-over`).
- Such a light fills the shade by `v / (W + v)`, its share among all others. For a backlight that is a veil in the colour of the ground, cut to where no card is: it changes nothing where there is no shade. For a `data-light`, which shines from above, it is a hole in the shade.
- What stands on a card casts on each height below it (`levelsOf`), further off the lower that is. A shadow that doesn't leave its card is left out.
- A lamp without a `radius` has a layer for the elements whose shadow leaves their card, and those they stand on (`markLeaving`). All others keep their `box-shadow`.
- A header's shadow is in the layer, fixed to the screen, over the sheets of all heights. Inside those sheets it would be shorter on a card than on the page, as it should, but each step of a scroll painted it anew: 25 ms a frame, where 16.7 is all there is.
- The cursor's hazy light is a small canvas (a point every 16 px), drawn for each frame. As a mask it would be a new image to load each time.

## Consequences

- An app by a spotlight: 16.2 → 6.9 levels off on a light page, 16.3 → 9.9 by night.
- Scrolling costs what it did. A cursor with `haze` takes 1.2 ms more of script for each move, and a frame of it as long as before.
- A halo goes on past the edge of the list its element is in, as with WebGPU.
- A sun's shadows still add up where a button is at its card's edge. They are short, and in a layer they wouldn't glide with a hovered button.
