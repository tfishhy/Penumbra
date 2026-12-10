# Lighting scenarios

Penumbra is a set of lighting tools; a page's mood is something a developer
builds with them. This file explores the moods people will want, to learn what
the tools must be able to do. For each scenario:
- **Real light:** what light physically does there;
- **The cues:** what makes a picture of it read as that scene;
- **Today:** how to build it with Penumbra now;
- **Missing:** what the tools can't do yet.

The gaps feed the roadmap (see "What the scenarios ask for" at the end).
Each scenario is also a mode of the scenarios page (`apps/dev/scenarios.html`),
built on one ordinary site so they can be compared.

---

## Interiors

### 1. Lamp-lit room at night
- **Real light:** a few small warm sources. Each lights a pool that falls off with the inverse square of distance. The rest of the room is lit only by light bouncing off walls, a tenth or less.
- **The cues:** dark corners; soft halos around the sources; light that goes more amber as it fades; long, soft shadows from low lamps.
- **Today:** `night: 1`, warm point lights with `glare` and `warmth`, element lights for glowing UI.
- **Missing:** light bouncing off lit surfaces (a lit wall lights the room; today only emitters bounce).

### 2. Screen glow in a dark room
- **Real light:** a monitor is a large, cool, dim area light close to the surface. Its light falls off fast and is even across its width.
- **The cues:** a blue-white wash on the nearest surfaces, a hard drop-off, everything else in deep shadow.
- **Today:** `night: 1` and an `area` light in a cool colour, or a `data-light` element.
- **Missing:** nothing essential. A colour temperature in kelvin would make "6500 K screen, 2700 K lamp" easy to say.

### 3. Morning sun through a window
- **Real light:** a hard, warm, directional beam enters through the window's shape. It projects the frame (panes, mullions, blinds) onto the floor and wall, slanted by the sun's angle. Dust in the beam makes it visible.
- **The cues:** **the window's pattern on surfaces** (bars of light from blinds, a grid from panes); a visible shaft; warm light, cool fill in the shade.
- **Today:** `edge` light (a window at the side), `haze` for the shaft, a cool `shadowColor`.
- **Missing:** **projected patterns (a "cookie" or gobo)**: blinds, panes, leaves. This is the biggest gap: it is *the* cue of sunlight indoors. Also floating dust in the beam.

### 4. Dappled light under trees
- **Real light:** sunlight through leaves. Each gap in the canopy acts as a pinhole camera, so the light spots are soft round images of the sun, blurred more the higher the leaves are. The pattern sways in the wind.
- **The cues:** soft, moving blotches of warm light over everything, with cooler shade between them.
- **Today:** not possible.
- **Missing:** a projected pattern on a light, softened with distance and animated.

### 5. Candlelit dinner
- **Real light:** one or more very small, very warm (1800 K) sources, low down and flickering. Shadows are long and move.
- **The cues:** flicker; a deep amber colour; the source glowing; tight pools.
- **Today:** `flicker`, `glare`, `warmth`, `night`.
- **Missing:** a colour temperature (1800 K).

### 6. Office or studio daylight
- **Real light:** big soft sources (windows, softboxes, overcast sky) and light bouncing off white walls. Shadows are soft and mostly under objects.
- **The cues:** clean, even, slightly cool light; gentle contact shadows.
- **Today:** the `studio` and `overcast` presets, `area` lights, sky gradient.
- **Missing:** nothing essential.

## Exteriors and time of day

### 7. Golden hour
- **Real light:** a low sun, warm (3000 K), long shadows tinted blue by the sky; haze; warm rim light on edges facing the sun.
- **The cues:** long shadows; warm key light with cool shade; glowing edges.
- **Today:** `sunset` preset, `timeOfDay` helpers, `shadowColor`, `haze`.
- **Missing:** nothing essential.

### 8. Moonlight
- **Real light:** dim, cool, from one direction. In dim light the eye loses colour (the Purkinje shift): scenes look blue-grey and desaturated.
- **The cues:** a cool, desaturated, dark scene with soft directional shadows; warm windows stand out against it.
- **Today:** a dark theme with a cool directional light.
- **Missing:** night for directional light (today `night` lets only positioned lights light the room) and desaturation in the dark.

### 9. Neon street at night
- **Real light:** coloured tubes, often two colours that complement each other, lighting surfaces from the sides; wet ground reflecting them.
- **The cues:** saturated colours from opposite sides; glow halos; reflections.
- **Today:** the `neon-night` preset, `tube` lights, `pulse`, gloss materials, `glare`.
- **Missing:** nothing essential.

## Spotlights and showcases

### 10. Gallery or museum
- **Real light:** hung spots with soft cones pick out each piece; the room is darker.
- **The cues:** pools on each piece; soft cone edges; darker surroundings.
- **Today:** the `gallery` preset, `spot` lights, `night` to darken the rest.
- **Missing:** a spot that tracks the cursor or an element (today its target is a fixed point).

### 11. Stage or theatre
- **Real light:** strong spots from above and the side; coloured gels; the beam visible in haze.
- **The cues:** a hard-edged pool; visible beams; the rest black.
- **Today:** `spot`, `haze`, `night`.
- **Missing:** patterns in the beam (gobos again).

### 12. Product showcase
- **Real light:** a key softbox, a rim light from behind, reflections on glossy surfaces.
- **The cues:** a bright edge separating the object from the background; crisp reflections.
- **Today:** `area` lights, gloss and chrome materials, bloom.
- **Missing:** a back (rim) light from behind an element. Today lights are above the page.

## Effects

### 13. Underwater or pool light
- **Real light:** sunlight refracted by waves makes bright, moving, net-like caustics; the light is blue-green and fades with depth.
- **The cues:** the moving caustic net.
- **Today:** caustics, only under glass elements.
- **Missing:** an animated caustic pattern on a light (a moving gobo).

### 14. Fireplace
- **Real light:** a large, low, very warm source with irregular flicker in brightness and position.
- **The cues:** warm, moving light from one side; deep shadows.
- **Today:** a warm `area` or `point` light with `flicker`.
- **Missing:** nothing essential.

### 15. Rainy window
- **Real light:** soft grey daylight through a window with drops on it. Each drop is a tiny lens that throws a bright dot with a dark rim. They slide down.
- **The cues:** speckled, moving shadows from the drops; cool, flat light.
- **Today:** not possible.
- **Missing:** a projected pattern (gobo), animated.

### 16. Flashlight or torch
- **Real light:** a narrow, bright cone held by a person; everything else dark.
- **The cues:** a hard-edged circle that follows the hand; darkness around it.
- **Today:** a `cursor` light with `night`.
- **Missing:** a spot that follows the cursor (a cone, not a point).

---

## First pass: what the screenshots showed

Twelve scenarios on the same site, built with today's tools ([sheet](images/roadmap/9-scenarios-first-pass.png)). Neon, gallery and lamp-lit read well. The rest showed the engine's real limits:

- **Night kills legibility.** In the lamp, candle, screen and fire scenes, everything outside the pools is near-black and the text is gone. In a photo the dark parts still hold detail: light bounces, and the sky and moon fill in. At night, ambient and directional light should *add* a fill the developer controls, not vanish.
- **Long shadows look like flat slabs.** At golden hour and from the window, shadows are long, uniform, hard-edged copies of each card. A real shadow is sharp where the object touches and gets softer and fainter with distance from it (contact hardening): the wider the light (the sun's disc, the window), the faster.
- **The sunlit side shows no colour.** In daylight scenes the light only takes away (shadows); a warm sun doesn't make the lit surfaces warmer. The cool-shade, warm-light contrast that sells golden hour is missing.
- **Moonlight does nothing visible.** A dim directional light on a dark page is lost; it needs night mode's "light adds" behaviour.
- **Lights off the edge of the page are weak.** A fire or a screen below the viewport barely reaches it: positioned lights should be placeable off-screen at full strength.

## What the scenarios ask for

In order of how many scenarios each unlocks and how strongly it reads. The first three came from the first pass and come first:

- **A. Fill at night:** ambient and directional lights add light at night, so dark parts keep detail and text stays readable.
- **B. Long shadows soften and fade** with distance from the object, for every light.
- **C. Lit surfaces take the light's colour** in daylight too: a warm key light, cool shade.

1. **Projected patterns (gobos or cookies)** on a light: window panes, blinds, leaves, water caustics, rain. Static or animated, softened by distance (the pinhole effect). Unlocks 3, 4, 11, 13 and 15, and is the strongest cue in each.
2. **Colour temperature in kelvin** (`temperature: 2700`): candle 1800 K, lamp 2700 K, noon sun 5500 K, screen 6500 K, sky 10000 K. A small helper, but it is how lighting people speak.
3. **Night for every light**: directional and sky light take part (moonlight). Optionally desaturate the darkest parts (Purkinje).
4. **Spot targets that follow** the cursor or an element: a flashlight, a follow-spot.
5. **Bounce from lit surfaces**: a sunlit wall lights the room. Bounce exists for emitters (radiance cascades), so this is mainly feeding the lit page into it.
6. **Back and rim light** from behind an element.
7. **Dust in beams**: haze with floating motes.
