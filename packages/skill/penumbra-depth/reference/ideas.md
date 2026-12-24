# Ideas: what only real lighting can do

A `box-shadow` can make a card look raised. These need a light. Use **one** per page, where the subject asks for it, and leave everything around it plain.

**Light as state**
- A light that runs down a timeline as you read it: `<penumbra-light from="left" along="scroll" size="16" glare="0.5">` inside the list. One on a page.
- A sign that strikes when someone reaches it: `data-light="#ff4fa0" data-light-start="neon view"` on the word or button.
- A card that is a lamp while you are on it: `data-light-hover="#ffb46b"`. One row of cards, not the whole page.
- The page is the time of day: `sunAt(hours)` from the visitor's clock, with `night` after dusk. A bakery at 6 am, the same bakery at 10 pm.
- A switch that is a switch: `<penumbra-light switch="#lamp">` with a checkbox on the page. The room answers, with no code.
- A lamp over everything that is free, open or online, in a list: each item brings its own `<penumbra-light>` and the button that works it (`switch="button"` in a web component). Dark says taken without a word.
- A sold-out card whose light goes out while the rest of the row stays lit.
- By night, only what matters is lit: a backlight behind the open step of a form, a `data-light` on the one button in its light's own colour (its face stays as bright as by day), and the rest of the page goes dark round them.
- Progress as sunrise: `setNight(1 - done)` while something long finishes.

**Light as attention**
- A lamp that stands on whatever the keyboard is on: `{ type: "point", at: ":focus-visible", follow: 250 }`, with no code. Keep the focus ring too.
- Opening a dialog dims the room instead of a grey backdrop: `scene.setNight(0.6, { duration: 400 })`, with one lamp over the dialog (`at: "[role=dialog]"` or its id), and back again on close. A whole page: "A dialog that dims the room" in the recipes.
- A checkout where the lamp stands over the current step and moves to the next.
- A beam from the edge of the screen that falls on what is new, and swings to the next thing: `setLights` with a `duration` turns it.
- A ring of light (`beam`, `shape: "ring"`) around the control a first-time visitor needs, gone once it is used.
- Search results lit by relevance: the best match nearest the lamp.

**Light as material**
- Stained glass: `glass` panels with real colours throw coloured shadows on the page (`data-material="glass"`, a tinted background). Overlap two for a third colour.
- Letterpress: a sun at 12° to 15°, elements 2 to 5 px high, `paper`. Everything looks printed.
- A front you could touch: a radio, a till, a thermostat. Dials, slots and trays cut into one body (`data-depth="-6"`), keys standing in them that press below the face (`data-depth-press`). One low light from the side.
- A cover you want to touch: a notebook, a passport, a menu in leather or linen (`data-texture`), its title carved in or raised, and one lamp that follows the pointer. The grain moves with the light; no picture does that.
- Cast letters: a short, heavy heading in brass or enamel, `data-depth="6" data-depth-shape="text" data-bevel="6" data-material="metal"`, in a colour that reads flat. A badge or a mark the same way, from its SVG (`data-depth-shape="alpha"`).
- Carved letters: a large heading cut into its card, `data-depth="-7" data-depth-shape="text"`, in the card's own colour a shade darker. It should read flat as well.
- Things to pick up: cards turned a little under the pointer in CSS (`rotateX`/`rotateY`, 14° at most) catch one lamp by how they lean. Records, tickets, playing cards; in colour, for white has nowhere brighter to go.
- A card with a back: a menu, a ticket, a flash card that turns over (`rotateY(180deg)`), and the light goes over the paper as it does.
- A wet floor: `floor: { gloss: 0.8 }` under one emissive sign.
- A screen that lights its room: bare `data-light` on a `<video>` shines in the colour of what it's playing.

**Light as story**
- The brand's mark as the only light on the page: a `beam` with the logo's path as its `outline`.
- Light through the brand's own screen: a low sun with `pattern: { outline: "M10 0L20 10L10 20L0 10Z", size: 70 }`, holes in the shape of its mark, its tile or its lattice. On an empty wall beside the words, not under them.
- Scroll moves the sun (`time="6:30 21:30"` on the scene), so a long article runs from morning to night.
- The eclipse: one round hero, a light behind it, nothing else on the page.
- Two people, two lamps: a chat where each side is lit in its own warmth.

## Before you ship one

- With reduced motion it holds still and still makes sense. The engine stops its own animation; stop yours.
- Without WebGPU the CSS fallback draws shadows, pools of light, patterns, haze and night, but the patterns hold still. Open the page with `renderer: "css"`: the idea may shrink, the content may not.
- Update lights on events, not every frame, unless something is really moving. A still scene costs nothing.
- If you'd be sad to delete it but nobody would miss it, delete it.
