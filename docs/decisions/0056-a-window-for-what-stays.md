# 0056: A window for what stays while the page scrolls

## Context

Without WebGPU a lamp's light and the night are layers over the page, with holes round what is lit. They scroll with the page and aren't painted while it does, which keeps scrolling smooth (ADR 0039). A header that stays has the holes of all the cards that pass under it on its face. By night it was lighter in stripes; over a glowing card it was as bright as by day.

The holes have to stay open everywhere but under the header. So something that scrolls (the holes) has to be cut by something that doesn't (the header's box).

## Options

1. **Cut the layers anew at each step of a scroll.** 15 to 57 ms each time, and a frame late.
2. **`animation-timeline: scroll()`** to hold a mask still. Not in Firefox, where the fallback matters most.
3. **Lift the header over the layers** and light it by itself. It would then be over the page's own dialogs too.
4. **The other way round:** a mask that scrolls may have something fixed inside of it, and cuts that too.

## Decision

Option 4 (`css-bars.ts`). Over each layer that has holes lies a patch, masked to the holes. In it is the layer once more, whole, and over that a fixed white sheet with a window for each bar. The patch multiplies what is under it: white changes nothing, so it shows in the holes only, and of those only under a bar. Where a layer adds light to a dark page, the patch is black and screened.

What covers the whole screen (a dialog with its backdrop) is no bar: its holes are closed as those of a menu are, and measured again if the page scrolls under it.

## Consequences

- Scrolling writes no rule. Of the bars only their boxes are read.
- Each px of a patch is mixed with the page. Over the whole screen that took 32 ms of processor time a frame in software, instead of 10. Clipped to a band of 96 px around the bars, which follows in steps, it takes 17 (by night 9.5 instead of 5), and the page keeps its 60 frames a second. A page without a bar pays nothing.
- Bars far from each other, as a header and tabs at the bottom, have a patch and a band each. A sidebar's band is as high as the screen.
- A fling faster than that shows the holes for a frame.
- The mixing rounds each colour once more: one or two levels of 255 in the holes.
- What is lit and stays has no hole of its own any more, as it left that behind. By a coloured lamp its shadow on the page is a little tinted.
- Whether an iPhone holds a fixed sheet still in a masked element while a finger scrolls hasn't been tried.
