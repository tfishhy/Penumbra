---
name: penumbra-depth
description: Add real lighting to a web UI with Penumbra (npm penumbra-light). Gives each element a height (data-depth), a material and, where it helps, its own light, by the element's role (card, button, nav, modal, menu, toast, input, icon), then sets up the scene's lights. Use when someone asks to add depth, shadows, lighting, elevation or a material look to HTML, JSX or a design built on Penumbra, or to make a flat UI feel lit.
---

# Add depth by role with Penumbra

Penumbra draws shadows, highlights and bounce light over live HTML (WebGPU, with a CSS box-shadow fallback). You don't write shadows: you say **how high** each element is and **what it is made of**, and the lights do the rest. The full reference is `llms.txt` in the `penumbra-light` package (or `docs/api.md` in the repo).

```ts
import { createScene } from "penumbra-light";
createScene({ theme: "auto" }); // lights every [data-depth] element under <body>
```

React (`penumbra-light/react`): `<DepthProvider theme="auto">` around the app, and `<Depth z={8} material="plastic">` instead of the attributes (other attributes such as `data-depth-hover` pass straight through). Vue (`penumbra-light/vue`) and Svelte (`penumbra-light/svelte`) have bindings of their own (`docs/api.md`).

**Any other framework (Angular, Solid, Lit) or plain HTML:** wrap the lit part in the custom element `<penumbra-scene>` (`import "penumbra-light/element"`), which owns one scene for the `[data-depth]` elements inside it. Its options are **attributes** (`theme`, `quality`, `night`, `preset`, `gloss`, `transition`); `lights` is a **property** (an array, which attributes can't carry). Some frameworks bind custom elements as properties by default, and a `night` property does nothing, so say which:

| | attribute (`night`, `preset`…) | property (`lights`) |
|---|---|---|
| Angular (add `CUSTOM_ELEMENTS_SCHEMA`) | `[attr.night]="night()"` | `[lights]="lights()"` |
| Solid | `attr:night={night()}` | `prop:lights={lights()}` |
| Lit (render into the light DOM) | `night=${night}` | `.lights=${lights}` |
| plain HTML | `night="0.6"` | `el.lights = [...]` in a script |

Full recipes: `docs/frameworks.md` in the repo.

## Steps

1. **Read the UI and name each element's role.** Only things that sit *on* the page get a depth: surfaces, controls, overlays. Text, inline icons, table rows and layout wrappers don't.
2. **Give each role its height** from the table below. `data-depth` is in CSS px **above the nearest lit ancestor**, so a button inside a card at 8 gets `data-depth="4"` (it ends up 12 above the page), not 12.
3. **Pick a material** only where it says something (default `matte` is right for most surfaces).
4. **Add hover and press** to things you click: `data-depth-hover` rises, `data-depth-press` sinks.
5. **Choose the lights** (often: none, the theme's sun and sky). Add a light only when the design has a reason for one.
6. **Check** text contrast and the count: at most 8 lights, and nothing deeper than it needs to be.

## Heights by role

| Role | `data-depth` | Notes |
|---|---|---|
| Page, background, section wrapper | — | Nothing. The page is the ground. |
| Sidebar, panel, inset section | `2`–`4` | Barely off the page: separates without competing. |
| Card, tile, list group | `6`–`10` (8) | The workhorse. Same depth for siblings, or the grid looks uneven. |
| Element inside a card (chip, thumbnail, inner button) | `2`–`4` | Relative to the card. |
| Button (primary) | `4`, hover `10`, press `1` | `data-depth-hover="10" data-depth-press="1"`. |
| Button (secondary, ghost) | `2` or none | A ghost button stays flat. |
| Text input, select, search field | — | Inputs sit *in* the surface; leave them flat. |
| Toggle knob, slider thumb | `3`–`6` | Over a flat track. `plastic` or `metal`. |
| Top bar, nav (sticky or fixed) | `6`–`8` | Fixed and sticky elements are handled. |
| Floating action button | `14`, hover `20`, press `6` | |
| Tooltip | `12` | |
| Dropdown, menu, popover | `16` | Above whatever opened it. |
| Toast, snackbar | `20` | |
| Modal, dialog, sheet | `24`–`32` | Its backdrop gets none. |
| Icon or logo with a shape (`<img>`, `<svg>`) | `2`–`6` + `data-depth-shape="alpha"` | Casts its silhouette. At most 8 per page. |

Keep it to three or four distinct heights per screen: depth reads as hierarchy, and twelve levels read as noise. Bigger depth = longer, softer shadow; past ~40 px it looks like it is flying.

## Materials by role

| Use | `data-material` |
|---|---|
| Cards, panels, most surfaces | `matte` (default: leave it off) |
| Documents, notes, receipts | `paper` (edges glow softly where light seeps through) |
| Buttons, chips, toggles | `plastic` (a soft satin highlight) or `gloss` (sharper) |
| Hardware-like controls, knobs | `metal`, `brushed`, `chrome` (sparingly) |
| Overlays over content: modal, popover, toolbar | `frosted`; `glass` for a clear pane. A tinted background gives coloured shadows. |
| Live indicators, a glowing call to action | `emissive` (glows in its background colour, or `data-emission="#7c5cff"`, and tints its neighbours) |
| An element that *is* a lamp (a status light, a screen) | `data-light` (lights its neighbours and casts their shadows away from it; bare on a `<video>`, `<img>` or `<canvas>`, it shines in what it shows) |
| A floating element with a glow under it (an underglow, an eclipse halo) | `data-backlight` (a colour; best on dark pages) |
| Fabric, soft goods; holographic badges; wax, jade | `velvet`; `iridescent`; `translucent` |

Glass and frosted panels with a tint: the engine keeps text contrast as the CSS gives it, so make sure the label passes AA on the tinted background itself.

Fine control, each 0..1: `data-roughness`, `data-metalness`, `data-transmission`.

## Lights

Start with **no `lights`**: the theme's sun (upper left) and sky fit almost every app. Use `theme: "auto"` to follow the user's dark mode. Then, only with a reason:

- A hero or product shot: one `point` lamp near it (`{ type: "point", x, y, height: 300 }`, document px).
- Playful, interactive: a `cursor` light (off under reduced motion automatically).
- A stage or spotlight moment: `spot` with `target: "cursor"`.
- A dim, moody screen: `night: 0.7` with lamps placed where the light should be.
- Warmth: `temperature: 2700` on a lamp; a time of day: `sunAt("18:30")`.

Up to 8 lights. Effects such as `haze` and `dust` are for atmosphere, not dashboards.

## Don't

- Don't put `data-depth` on text, inline icons, table rows or every `div`.
- Don't stack depths to fake hierarchy: nested depths add up.
- Don't add `box-shadow` for elevation too; with WebGPU it doubles, and in the fallback yours wins anyway.
- Don't use z-index to say what is higher: heights come only from `data-depth`. Where an element paints over a taller one, give it the greater depth.
- Don't animate `data-depth` by hand for hover; use `data-depth-hover` (it respects reduced motion). For CSS animations that move an element, add `data-depth-animated`.

The engine never changes layout, focus order or accessibility; it is safe to add to any page and to remove (`scene.destroy()`).

## Worked examples

In `examples/`, each a fragment (styles, markup, then the scene) you can drop in a page:

- `dashboard.html`: a light-theme app shell. Nav 6, sidebar 2, stat cards 8 with `plastic` buttons inside at 3, a `frosted` popover at 16. Default lights.
- `modal.html`: a dark-theme dialog. Page cards at 8, a `frosted` modal at 28 over an un-lit backdrop, its primary button at 4, a toast at 20. `theme: "dark"`.
- `landing.html`: a product hero. A `paper` card, an `emissive` call to action, a logo with `data-depth-shape="alpha"`, and one warm `point` lamp over the hero.
