---
name: penumbra-depth
description: Design and add real lighting to a web UI with Penumbra (npm penumbra-light): a lighting idea with a source (window light, candle, spotlight, neon sign), then heights (data-depth), materials and lights for each element by its role (card, button, nav, modal, menu, toast, input, icon). Use when someone asks to add depth, shadows, lighting, elevation, glow, atmosphere or a material look to HTML, JSX or a design built on Penumbra; to make a flat UI feel lit; to make lighting bolder, quieter, warmer, softer or darker; or to critique, audit or polish how a page is lit.
---

# Light a page with Penumbra

Penumbra draws shadows, highlights and bounce light over live HTML (WebGPU, with a CSS box-shadow fallback). You say **how high** each element is and **what it is made of**, and the lights do the rest. Reference: `llms.txt` in the `penumbra-light` package (or `docs/api.md` in the repo).

```ts
import { createScene } from "penumbra-light";
createScene({ theme: "page" }); // lights every [data-depth] element under <body>
```

React (`penumbra-light/react`): `<DepthProvider theme="page">` around the app, and `<Depth z={8} material="plastic">` instead of the attributes (other attributes such as `data-depth-hover` pass straight through). Vue (`penumbra-light/vue`) and Svelte (`penumbra-light/svelte`) have bindings of their own (`docs/api.md`).

**A project that keeps its styling in stylesheets or Tailwind:** the attributes can be CSS properties instead, `.card { --lit-depth: 8; --lit-material: gloss }`, with `:hover` and media queries, through `lightFromCss(scene)` from `penumbra-light/css` or `<penumbra-scene css>`. Same names, `data-depth-hover` is `--lit-hover`. Use one way in a project, not both; `npx penumbra-light check` reads the stylesheets too.

**Any other framework (Angular, Solid, Lit) or plain HTML:** wrap the lit part in the custom element `<penumbra-scene>` (`import "penumbra-light/element"`), which owns one scene for the `[data-depth]` elements inside it. Its options are **attributes** (`theme`, `quality`, `night`, `preset`, `gloss`, `transition`); `lights` is a **property** (an array, which attributes can't carry). Some frameworks bind custom elements as properties by default, and a `night` property does nothing, so say which:

| | attribute (`night`, `preset`…) | property (`lights`) |
|---|---|---|
| Angular (add `CUSTOM_ELEMENTS_SCHEMA`) | `[attr.night]="night()"` | `[lights]="lights()"` |
| Solid | `attr:night={night()}` | `prop:lights={lights()}` |
| Lit | `night=${night}` | `.lights=${lights}` |
| plain HTML | `night="0.6"` | `el.lights = [...]` in a script |

**A design system of web components** (Shoelace, Web Awesome, Material Web, Ionic): put `data-depth` on the component itself (`<sl-card data-depth="12">`); the shadow takes the shape of the box it draws. `data-depth` also works inside a component's shadow root.

Full recipes: `docs/frameworks.md` in the repo.

## What are you asked for?

| The request | Do this |
|---|---|
| "Add depth", an app screen, a dashboard, a settings page | **Quiet work.** Follow *Steps* below with no `lights`: the theme's sun and sky. Most of the job is restraint. |
| A landing page, a launch, a portfolio, "make it memorable" | **Find the light first**, below, then *Steps*. |
| A lamp, a neon sign, a glowing button, "something that lights up" | `npx penumbra-light lamp` lists nine finished ones; `lamp sign` prints one. Restyle it to the page and keep its light. One or two on a page. |
| A form, settings, a switch, "tactile", "skeuomorphic" | `npx penumbra-light control` lists eight: a field, a switch, a slider, a choice, a key, a checkbox, a meter, a drop zone. Restyle them to the page; keep the input underneath and its focus ring. |
| "Bolder", "calmer", "warmer", "softer", "darker", "too much" | A **move**: [reference/moves.md](reference/moves.md). Change the lights, not the layout. |
| "Does this look good?", "critique", "review", "polish" | [reference/critique.md](reference/critique.md): score it, rank what to fix, fix the top one. |
| "Something creative", "surprise me" | [reference/ideas.md](reference/ideas.md): things only real lighting can do. |
| The project uses Material UI, Radix, shadcn, Ant Design, Mantine, Bootstrap… | [reference/libraries.md](reference/libraries.md): what to mark, whose shadow to take off, what needs nothing. |

## Find the light first

Light with a source reads as a place. Light without one reads as an effect, and that is what people mean by "AI-looking": violet glow, everything glass, every card floating at the same height. So before any code:

1. **Write one sentence: where does the light come from?** Something in the subject's own world. A bakery has a window at 6 am. A cinema has a projector. "A soft purple glow" is not a source.
2. **Name the hero:** the one element the page is about. The light is aimed at it; the rest gets what spills.
3. **Pick a direction, or write your own the same way.** `npx penumbra-light directions` lists sixteen (morning-window, blinds, candle-table, follow-spot, poolside, canopy, jeweller, eclipse, wet-street, after-hours, door-ajar, picture-light, raking-light, bookbinder, instrument-panel, northern-lights). `npx penumbra-light directions candle-table --page 1280x800 --hero 340,220,600,320` prints the scene options and markup composed around your hero's box. Don't take the first that fits any page; take the one that could only be this one.
   A brand colour goes in with `--accent "#2f6bff"`: a sign, a stage lamp or a halo takes it, while a window stays daylight and only the fill is tinted.
4. **Give it a ground.** The page's own colour carries half the mood: candlelight on white is a stain. A direction marked dark needs a mid-dark, coloured page (not `#000`: a black page has nothing to light).
5. **Save the decision** in `LIGHTING.md` at the project root, and read that file first if it exists: the source in one sentence, the hero, what to leave alone, and this block, which `check` holds the page to (`directions <id>` prints it as `brief`; leave out a line to leave it open):

   ````md
   ```penumbra
   lights: beam, ambient
   heights: 10 hero, 6 card, 4 button
   materials: paper, metal
   colors: 3000K, #b9c6dc
   ```
   ````

   One word per light. When the design changes on purpose, change the block in the same commit. The next change then belongs to the same room.

## Steps

1. **Read the UI and name each element's role.** Only things that sit *on* the page get a depth: surfaces, controls, overlays. Text, inline icons, table rows and layout wrappers don't.
2. **Give each role its height** from the table below. `data-depth` is in CSS px **above the nearest lit ancestor**, so a button inside a card at 8 gets `data-depth="4"` (it ends up 12 above the page), not 12.
3. **Pick a material** only where it says something (default `matte` is right for most surfaces).
4. **Add hover and press** to things you click: `data-depth-hover` rises, `data-depth-press` sinks. A card that turns under the pointer (`rotateX`/`rotateY` in CSS, 14° at most) catches the light by itself: give it colour and a lamp near it, not a white card under a sun. A toggle that stays down: change its `data-depth` with its state (`data-depth={on ? -2 : 6}`), and it sinks there by itself.
5. **Choose the lights** (often: none, the theme's sun and sky). Add a light only when the design has a reason for one.
6. **Shadows with the first paint,** for a page with a sun (the default lights have one): put the CSS from `firstLight(options)` (`penumbra-light/first`) in the page's `<head>`, where the HTML is made: a layout on the server, a build plugin, or pasted from `npx penumbra-light first --options '{"theme":"light"}'`. Same options as the scene, but `theme` is `light` or `dark` for a page with one look, else `auto` (for a class, add `"dark": ".dark"`). Skip it for a night scene lit by lamps alone.
7. **Check:** run `npx penumbra-light check src/`, fix every error and warning (or say why it stays), and look at the page. If it runs somewhere and the project has Playwright, `npx penumbra-light check http://localhost:3000` measures the text's contrast with the light on and off. Text must be readable in its darkest spot and under any pattern.

## Heights by role

| Role | `data-depth` | Notes |
|---|---|---|
| Page, background, section wrapper | — | Nothing. The page is the ground. |
| Sidebar, panel, inset section | `2`–`4` | Barely off the page: separates without competing. |
| Card, tile, list group | `6`–`10` (8) | The workhorse. Same depth for siblings, or the grid looks uneven. |
| Element inside a card (chip, thumbnail, inner button) | `2`–`4` | Relative to the card. |
| Button (primary) | `4`, hover `10`, press `1` | `data-depth-hover="10" data-depth-press="1"`. |
| Button (secondary, ghost) | `2` or none | A ghost button stays flat. |
| Text input, select, search field | — or `-3` to `-5` | Fields sit *in* the surface: flat, or cut into it, a little darker than their card. All of them the same. |
| Toggle or slider track, segmented control, tray of keys | `-4` to `-8` | Cut in. What is in it counts from its floor: a knob at `8` in a track at `-6` stands 2 px out. |
| Toggle knob, slider thumb | `3`–`6` | Over a flat track (a cut-in one: its depth more). `plastic` or `metal`. |
| Top bar, nav (sticky or fixed) | `6`–`8` | It stands above what scrolls under it by itself, whatever the number. Without a height it has no shadow, and is kept clear of the shadows under it as long as it has a background. |
| Floating action button | `14`, hover `20`, press `6` | |
| Tooltip | `12` | |
| Dropdown, menu, popover | `16` | Above whatever opened it. One a library puts at the end of `<body>` needs no mark: it gets a height by itself. |
| Toast, snackbar | `20` | |
| Modal, dialog, sheet | `24`–`32` | Its backdrop gets none. |
| Icon or logo with a shape (`<img>`, `<svg>`) | `2`–`6` + `data-depth-shape="alpha"` | Casts its silhouette, a sprite's (`<use>`) and one styled by CSS too. On the image itself, not on what it is in. An icon font takes `"text"`. |
| Display heading, a word or two | `6`–`16` + `data-depth-shape="text"` | Casts its letters, in any script. About 32 px of type or more; no more than a few in view. |
| Outlined button or card, ring (a border, no background) | as its role + `data-depth-shape="frame"` | Casts its border, and light falls through the middle. |

Below 0 is cut in: walls shade the floor, the far one catches the light. Take any inset `box-shadow` (`shadow-inner`) off, and give the floor a background of its own. Good for things that are used (fields, switches, trays, slots), not for whole sections: a page of holes reads as a form.

Keep the surfaces of a screen to three or four heights (what is on a card, controls and overlays aside): depth reads as hierarchy, twelve levels as noise. Bigger depth = longer, softer shadow; past ~40 px it seems to fly.

In a project with design tokens, or more than a page or two, keep them in the stylesheet and write `data-depth="var(--raise-card)"`:

```css
:root {
  --raise-panel: 3;  --raise-inner: 3;   --raise-card: 8;
  --raise-button: 4; --raise-button-hover: 10; --raise-button-press: 1;
  --raise-field: -4;  --raise-track: -6; --round-key: 8;
  --raise-bar: 7;    --raise-menu: 16;   --raise-toast: 20; --raise-dialog: 28;
}
@media (max-width: 640px) { /* a small screen: less room for shadows between things */
  :root { --raise-card: 6; --raise-button-hover: 7; --raise-menu: 12; --raise-dialog: 20; }
}
```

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
| A floating element with a glow under it (an underglow, an eclipse halo) | `data-backlight` (a colour; strongest by night, on light pages too) |
| Fabric; holographic badges; wax, jade | `velvet`; `iridescent`; `translucent` |

Glass and frosted panels with a tint: the engine keeps text contrast as the CSS gives it, so make sure the label passes AA on the tinted background itself.

Fine control, each 0..1: `data-roughness`, `data-metalness`, `data-transmission`.

The edge: `data-bevel="8"` rounds it over that many px. A key or a chunky button takes 6 to 12; a knob, half its width (then it is a ball); a cut-in tray or slot becomes a bowl. For things you press or hold, not for cards of text: the label has to stay on the flat part. One kind of round edge on a page.

The grain: `data-texture="linen"`, `leather`, `hammered`, `ribbed` or `plaster`, with `fine` or `coarse`. It is relief, not a picture: light from the side shows it, light from above doesn't, so give it a low sun (30° to 40°) or a lamp beside it. One texture on a page, on the thing the page is about or the ground everything lies on, and with a reason: a notebook is leather, a menu is linen. Short labels on it, no paragraphs. For the ground everything lies on: `texture="linen"` on `<penumbra-scene>`, or `floor: { texture: "linen" }`. Give the element a plain colour, not a gradient: without WebGPU the grain takes the place of a background image.

The outline: whatever CSS cuts is lit as it is cut, with nothing to add. `clip-path`, a `mask` of gradients, `corner-shape`, ovals, text over several lines. Up to 16 different ones on a page. It works without WebGPU too.

## Lights

Start with **no `lights`**: the theme's sun (upper left) and sky fit almost every app. `theme: "page"` follows what the page shows, however it switches. `"auto"` asks only the visitor's system, so on a page that is always light, some get a dark page's shadows. Give a light the brand's colour with the variable it already has: `data-light="var(--brand)"`. For a story told down the page, `time: ["6:30", "21:30"]` lets the sun cross it with the scroll; `time: "now"` is the visitor's own hour. Then, only with a reason:

- A hero or product shot: one `point` lamp near it (`{ type: "point", x, y, height: 300 }`, document px).
- Playful, interactive: a `cursor` light (off under reduced motion automatically).
- Light that comes from somewhere on the page (a door, a lamp's shade, a slot): `beam`, from an opening, spreading along the page. `shape` cuts it to a ray, a half circle, a ring, a rectangle, or `outline` to an SVG path. On a dark page give it `haze: 0.2` to be seen.
- A light that belongs to something on the page: `at: "#lamp"` (with `from: "bottom"` for an edge) instead of page coordinates, and `target: "#hero"` on a `spot` or `beam`. Prefer these to `x` and `y`: they survive a reflow and a phone.
- The same in markup, in any framework: `<penumbra-light type="beam" from="bottom" spread="60">` inside the element it hangs from (`import "penumbra-light/element"`). Attributes are the light's fields, with dashes. For a light that runs round a card's or a button's edge: `data-light="#8f6bff #4fd0ff" data-light-chase="5" data-glare="0.8 34"`, on one element of a page. `switch="#lamp"` lets a real checkbox, toggle button or range input on the page turn it on or dim it.
- Live colour, for one thing on a page: `data-light data-light-colors="rainbow 16"` on a card, a button or a word (with a `data-glare`), `colors: "#ff4fa8, #7a5cff"` and `colorsPeriod: 24` on a light, or the preset `aurora` for a gradient behind everything. Two or three neighbouring hues look like light; the whole rainbow like a toy. Ten seconds a round at least, 20 to 30 behind text.
- An entrance: `startUp: "bulb"` for a lamp, `"neon"` for a sign, `"fade"` for the rest, with `delay` to stagger two or three. Further down the page add `when: "view"`, so it happens when someone gets there. Once per light; not on a screen people open all day.
- A stage or spotlight moment: `spot` with `target: "cursor"`.
- A dim, moody screen: `night: 0.7` with lamps placed where the light should be. A lamp's `color` colours all it reaches, words too. What must be read away from the lamps needs some sky (`{ type: "ambient", strength: 0.2 }`), or a light of its own.
- A lamp or sign that should look switched on: `glare: 0.6` (white at its core, its colour around it); on an element, `data-light data-glare="0.6 80 3"`. Keep text out of the core.
- Two brand colours in one light: `color` and `colorEnd` on a `tube` or `beam`. One such light on a page; keep the second a neighbour of the first on the colour wheel, or it passes through grey.
- Warmth: `temperature: 2700` on a lamp; a time of day: `sunAt("18:30")`.

Up to 8 lights on screen at once (a long page can have more). Effects such as `haze` and `dust` are for atmosphere, not dashboards.

## Don't

- Don't light everything. If all the cards are raised, none is; if three things glow, nothing is on.
- Don't use violet, or magenta with cyan, unless it is the brand's. It is the default, and it shows.
- Don't put `glass` or `frosted` on more than what floats over content. Glass over a flat colour is a grey card.
- Don't use more than two or three materials, and keep one of them for the hero alone.
- Don't let more than one light move. Don't put window, blinds, leaves or water patterns behind long text.
- Don't let a carousel, or any row that scrolls sideways, cut its cards' shadows off in a straight line: give it padding, taken back outside (`-my-6 py-6`).
- Don't put `data-depth` on text, inline icons, table rows or every `div`.
- Don't stack depths to fake hierarchy: nested depths add up.
- Don't add `box-shadow` for elevation too; with WebGPU it doubles, and in the fallback yours wins anyway. A component library's cards and buttons have one: take it off (`elevation={0}`, `disableElevation`, `shadow="none"`, `shadow-none`).
- Don't mark a library's `<Dialog>`, `<Menu>` or `<Select>` itself: that is often a wrapper as large as the screen. What it opens is lit above the page with nothing set. For another height, mark its panel (`DialogContent`, `slotProps.paper`).
- z-index doesn't say how high something is. What is painted over a taller element is lifted just over it by itself, so give it the greater depth where it should cast a real shadow on it.
- Don't animate `data-depth` by hand for hover; use `data-depth-hover` (it respects reduced motion). Elements that fade or slide in (CSS, `element.animate()`, Framer Motion) need nothing: their shadows follow.

The engine never changes layout, focus order or accessibility; `scene.destroy()` removes it.

## Worked examples

In `examples/`, each a fragment (styles, markup, then the scene) you can drop in a page:

- `dashboard.html`: a light-theme app shell. Nav 6, sidebar 2, stat cards 8 with `plastic` buttons inside at 3, a `frosted` popover at 16. Default lights.
- `modal.html`: a dark-theme dialog. Page cards at 8, a `frosted` modal at 28 over an un-lit backdrop, its primary button at 4, a toast at 20. `theme: "dark"`.
- `landing.html`: a product hero. A `paper` card, an `emissive` call to action, a logo with `data-depth-shape="alpha"`, and one warm `point` lamp over the hero.
