# Light on dark themes

A shadow on a near-black page has almost nothing left to darken, and light text in it loses contrast fast. So on dark pages Penumbra shows depth and light differently from how it does on light pages. This page explains each mechanism, what it costs, and the option that tunes it. Everything here is automatic with `theme: "dark"` (or `"auto"` on a dark system), and also follows the page's own background colour.

## Depth: the sky lift, not the shadow

On a light page a raised card reads by its shadow. On a dark page it reads by being lighter: a raised surface sees more of the sky than the page around it, so the sky (ambient) light lifts it, more the higher it stands (about 5 % white at 8 px, 9 % at 24, 11 % at 48, levelling off like the elevation overlays of dark UI systems).

- Tune it with the ambient light's `lift` (0–1). The dark theme's default is 1; the light theme's is 0.
- A card in a taller card's shadow loses its lift with the shadow, so the shadow stays visible where the page's colour alone would hide it.

## Shadows keep a floor

On a dark page a shadow keeps at least 70 % of the colour beneath it (easing to 0 as the page gets lighter, by relative luminance 0.25). Measured in the lab, text in a glass card's shadow fell from 15:1 to 4.8:1 without it. This is automatic and has no option: it follows the page's background colour.

## Lights by day: added where they land

A lamp's pool reads on a light page because the page away from it dims a little (up to 7 %, grey). On a dark page that dim shows nothing, so by day the lamp's light is also **added** to the page where it lands, in its colour: up to 8 % (`(1 − e^(−2E)) × 0.08`, E the lamp's pool there, shadows included). A spotlight's cone, a lamp's pool and the cursor's circle all read this way.

- Raised elements get none of it: light added under a label lowers the label's contrast, and raised tops already have the sky's lift.
- `intensity` and `radius` set it as they set the pool: brighter, and wider.
- The CSS fallback does the same with one screened layer in the lights' colours, raised elements cut out.

![A spotlight, a lamp, a softbox and a tube on a dark page, before and after](images/roadmap/18.1-dark-pools.png)

## Lights at night: the room takes over

With `night` above 0 the page outside the lights falls dark, and on a dark page the lamps' light is added on top again, more strongly (up to 25 %), since now it is the only light in the room. The day's added light fades out as night rises, so the two never stack.

- `night` sets how dark the room gets; an `ambient` light's `strength` sets how much of it you can still read: **0.3 keeps muted text at 3:1** in the darkest parts. A scene at night 1 with a 0.05 fill is a dark room on purpose, readable only where its lights reach.
- Until the pointer arrives (and on touch screens, where it never hovers), a cursor light rests at the viewport's centre, as strong as the night is dark, so a page lit only by the pointer is never black. A follow-spot aims there too.
- Glass loses its bright rim at night where no lamp reaches: a rim mirrors bright surroundings, and a dark room has none.

![The flashlight and follow-spot scenes before the pointer arrives](images/roadmap/18.2-night-rest.png)

## Contrast

Penumbra never changes your text's colour, but it does change the light around it. These rules keep labels readable:

- Raised tops hold their glow to a cap computed from their own text colours (so a label stays at AA under a glowing neighbour).
- Shadows keep their floor (above).
- Light added on dark pages, by day or at night, goes on the page, not under labels on raised elements.

If your design needs more, raise the sky: `{ type: "ambient", strength: 0.3 }` is the single most effective option at night.

## Checklist

- [ ] Give the page a real dark background colour (on `html` or `body`): Penumbra reads it to decide how dark the page is.
- [ ] Let heights do the work: raised cards will come out lighter.
- [ ] At night, keep an `ambient` light at 0.2–0.3 unless the room is meant to be unreadable away from its lights.
- [ ] Check text that sits directly on the page (not on a raised element) near strong lamps: it gets the added light.

See [api.md](api.md) for every option, and the [recipes](recipes.md) for dark moods (a desk at night, a room lit by a screen, neon on a wet street).
