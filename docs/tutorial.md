# Tutorial: light your first page

This tutorial takes a plain settings screen (a top bar, a sidebar, four cards, a few buttons and toggles, a toast) and lights it with Penumbra in seven steps. Each step adds one tool. You need to know HTML, CSS and a little JavaScript; you don't need to know anything about WebGPU or 3D.

Every screenshot below is the real page rendered by the engine: `apps/dev/tutorial.html?step=1` to `?step=7` on the dev server (`pnpm dev`). The full reference for everything used here is [`api.md`](api.md).

**The idea in one sentence:** you never draw a shadow. You say *how high* each element is (`data-depth`), *what it is made of* (`data-material`) and *where the light comes from*; the engine draws the shadows, highlights and glows on a transparent canvas over your page. Your HTML stays exactly as it was: layout, clicks, focus, text selection and screen readers are untouched.

## The page

The starting point is ordinary markup and CSS, shortened here (the full page is [`apps/dev/tutorial.html`](../apps/dev/tutorial.html)):

```html
<header class="top">Acme · Account / Settings</header>
<div class="shell">
  <nav class="side">…links…</nav>
  <main>
    <h1>Settings</h1>
    <div class="grid">
      <section class="card" id="profile">
        <div class="avatar">LM</div> … <button class="secondary">Edit</button>
      </section>
      <section class="card" id="notifications">
        <div class="row">Email digest <span class="toggle on"><span class="knob"></span></span></div> …
      </section>
      <section class="card" id="storage">… <span class="dot"></span> Syncing</section>
      <section class="card" id="plan">… <button class="primary">Upgrade</button></section>
    </div>
    <button class="secondary">Cancel</button>
    <button class="primary" id="save">Save changes</button>
  </main>
</div>
<div class="toast" role="status">Changes saved</div>
```

There is no `box-shadow` anywhere in the CSS. Leave it that way: elevation will come from the engine, and a `box-shadow` on top would double it.

## Step 1: install and create a scene

```sh
npm i penumbra-light
```

```html
<section class="card" data-depth="8">…</section>   <!-- on each of the four cards -->

<script type="module">
  import { createScene } from "penumbra-light";
  const scene = createScene();
</script>
```

`createScene()` lights every element under `<body>` that has a `data-depth`. With no options you get the light theme's default rig: a sun from the upper left and a sky (soft contact shadows). `data-depth="8"` means "8 CSS px above the page", so each card now casts a shadow down and to the right.

![Step 1: the four cards cast soft shadows down and to the right; nothing else is raised](images/tutorial/step-1.png)

`createScene()` returns at once; the renderer starts in the background. If you need to know when it runs, `await scene.ready` (it resolves to `"webgpu"` or `"css"`, see [Without WebGPU](#without-webgpu)).

## Step 2: heights by role

Depth reads as hierarchy, so give each element a height by **what it is**, not by how much shadow you want. This is the height ladder (the full table is in [`packages/skill`](../packages/skill/penumbra-depth/SKILL.md)):

| Role | `data-depth` |
|---|---|
| Page, section wrappers, text, inputs | none |
| Sidebar, panel | `2` |
| Top bar | `6` |
| Card | `8` |
| Something inside a card (button, avatar) | `3`, *relative to the card* |
| Toggle knob over a flat track | `4` |
| Primary button on the page | `4` |
| Toast | `20` |
| Modal | `24`–`32` |

The important rule: **`data-depth` is relative to the nearest lit ancestor.** The Edit button inside a card at 8 gets `data-depth="3"`, and ends up 11 px above the page. Don't write 11.

```html
<header class="top" data-depth="6">…</header>
<nav class="side" data-depth="2">…</nav>
<section class="card" data-depth="8">
  <div class="avatar" data-depth="3">LM</div>
  <button class="secondary" data-depth="3">Edit</button>
</section>
<section class="card" data-depth="8">
  <span class="toggle on"><span class="knob" data-depth="4"></span></span>
</section>
<button class="primary" id="save" data-depth="4">Save changes</button>
<div class="toast" role="status" data-depth="20">Changes saved</div>

<h1 data-depth="6" data-depth-shape="text">Settings</h1>
```

Two things deliberately stay flat: the Cancel button (a secondary button outside a card reads better flat) and the toggles' tracks (only the knob stands up). Keep to three or four distinct heights per screen.

**Text with no background.** The engine lights an element's box. On a card that is right: the card *is* a box. But the `<h1>` has no background, so a box shadow would show a grey plate floating behind the word. `data-depth-shape="text"` makes it cast the shadow of its letters instead. It is meant for large display type (each shape is stored small, so body text would cast a blur), and a page can have up to 8 shapes. For ordinary text, leave `data-depth` off.

![Step 2: top bar, sidebar, cards, inner buttons, toggle knobs, the Save button and the toast each at their own height; the heading casts the shadow of its letters](images/tutorial/step-2.png)

Look at the toast at 20: its shadow is longer and softer than the cards'. Taller things cast longer, blurrier shadows, as in life.

## Step 3: hover and press

Buttons should respond to the pointer. Don't animate `data-depth` yourself; say where it goes:

```html
<button class="primary" data-depth="4" data-depth-hover="10" data-depth-press="1">Save changes</button>
```

`data-depth-hover` is the height while hovered (or keyboard-focused with `:focus-visible`), `data-depth-press` the height while pressed (`:active`). The shadow eases there in about 0.2 s, instantly for users who ask for reduced motion. The button itself doesn't move, so layout and hit-testing don't change; only its light does. The tutorial page puts the same pair on every button.

![Step 3: the pointer is over Save changes, whose shadow has grown longer and softer than in step 2](images/tutorial/step-3.png)

## Step 4: materials, where they matter

Most surfaces should stay `matte`, the default. Add a material only where it says something about the element:

```html
<button class="primary" data-material="gloss" …>Save changes</button>
<span class="knob" data-depth="4" data-material="plastic"></span>
<div class="toast" data-depth="20" data-material="glass">Changes saved</div>
<span class="dot" data-depth="2" data-material="emissive" data-emission="#22c55e"></span>
```

- **`gloss`** on primary buttons: a crisp rim and a sheen that follows the light.
- **`plastic`** on toggle knobs: a broad, soft satin highlight.
- **`glass`** on the toast: its shadow is pale, because light passes through it, and its edge catches the light. Its CSS background is translucent white, so the page shows through as well.
- **`emissive`** on the "Syncing" dot: it glows in `data-emission` (or its own background colour) and tints the card around it green. The bounce-light code is a separate chunk, loaded only once an emissive element appears.

![Step 4: the Syncing dot glows green onto the Storage card, the toast's shadow is paler, buttons and knobs have highlights](images/tutorial/step-4.png)

The full list (paper, metal, chrome, frosted, velvet…) and the fine-grained knobs `data-roughness`, `data-metalness` and `data-transmission` are in [`api.md`](api.md#materials-data-material).

## Step 5: a lamp and the cursor light

The default sun suits most apps. When the design has a reason for more, place your own lights. `lights` **replaces** the default rig, so list everything you want, the sun included:

```js
const grid = document.querySelector(".grid").getBoundingClientRect();

const scene = createScene({
  lights: [
    { type: "directional" },                          // the default sun, kept
    { type: "ambient" },                              // the sky: contact shadows
    {
      type: "point",                                  // a lamp
      x: grid.left + scrollX + grid.width / 2,        // document px
      y: grid.top + scrollY + grid.height / 2,
      height: 220,                                    // px above the page
      temperature: 3200,                              // warm, in kelvin
      radius: 600,                                    // how far it reaches
    },
    { type: "cursor" },                               // a lamp that follows the pointer
  ],
});
```

A `point` light hangs over a point of the document (`x`, `y` are document px, so it scrolls with the page). Shadows radiate away from it and lengthen with distance: here the lamp is over the middle of the grid, so each card's shadow points away from the centre. `temperature` colours it like a bulb (2700 is a household bulb, 6500 daylight); `color: "#ffd9a0"` works too. If your layout moves, compute the position again and call `scene.setLights([...])`; `scene.setLights(lights, { duration: 400 })` eases from the old lights to the new.

`cursor` is a small lamp at the pointer. It fades in when the pointer arrives, out when it leaves, and turns itself off under `prefers-reduced-motion`.

**Why the page away from the lamp looks a little greyer.** A white page has no room to get brighter, and brightening it would wash out the text. So a lamp shows its pool the other way round: the page under it keeps its own colour, and the page away from it, or in its shadow, dims by up to 7 % (grey, so hues don't shift). Two fields set the pool:

- `radius` is how far the lamp reaches. With a radius the pool spans it (here 600 px from the lamp, fading toward the edge); without one, the pool falls off with distance as a real bulb's does, half as bright at about 0.77 × `height` away, so a higher lamp lights a wider pool.
- `intensity` (default 1) scales the dim: `intensity: 0.5` gives a pool half as marked. Several lamps share one dim (the page is only as dark as the place no lamp reaches), so adding lamps doesn't darken the page further.

Beside the sun, each card now casts two shadows: the sun's, falling to the lower right as in step 1, and the lamp's, pointing away from the lamp. The CSS fallback draws the same pool with one fixed gradient layer.

![Step 5: the default sun and a warm lamp over the middle of the card grid; each card casts the sun's shadow to the lower right and a softer one away from the lamp, and the page is brightest under the lamp](images/tutorial/step-5.png)

Up to 8 lights are drawn at once, those near the screen. There are also spotlights, softboxes, neon tubes, window and ceiling lights, and six ready rigs (`createScene({ preset: "desk-lamp" })`); see [Lights](api.md#lights).

## Step 6: dark theme and night, with text that stays readable

On a near-black page, a shadow has nothing left to darken. The dark theme shows height the way dark UIs do: higher surfaces come out **lighter** (the sky's `lift`), and shadows are capped so light text inside them keeps its contrast.

```css
@media (prefers-color-scheme: dark) {
  :root { --page: #12141a; --surface: #1c1f27; --text: #e8eaf0; --muted: #a3abba; }
}
```

```js
const scene = createScene({
  theme: "auto",        // follow prefers-color-scheme ("dark" to force it)
  night: 0.6,           // how dark the room is away from the lights
  lights: [
    { type: "ambient", strength: 0.3 },   // sky fill: keeps the dark parts readable
    { type: "point", x, y, height: 220, temperature: 3200, radius: 600 }, // x, y as in step 5
    { type: "cursor" },
  ],
});
```

`night` (0 to 1) turns the page into a room lit only by its lamps: near the lamp, its warm pool; away from it, the page falls toward dark. That would also take your text with it, so keep a **sky**: an `ambient` light's `strength` is how much it fills the dark parts (0.3 keeps muted text at about 3:1 in the darkest corners). Give it a `color` for a tinted fill. The tutorial page forces `theme: "dark"` for the screenshot; in an app, `"auto"` and a `prefers-color-scheme` stylesheet switch together. `scene.setNight(0.6, { duration: 2000 })` lets dusk fall over a page.

![Step 6: the dark page, a warm pool of light over the cards, the corners darker; all text stays readable](images/tutorial/step-6.png)

## Step 7: optional effects, and what they cost

Effects are for atmosphere. A settings page doesn't need them, which makes it a good place to see what they add and what they cost.

```js
const scene = createScene({
  theme: "auto",
  night: 0.6,
  floor: { gloss: 0.3 },              // a polished desk: faint reflections under raised elements
  lights: [
    { type: "ambient", strength: 0.3 },
    { type: "point", x, y, height: 220, temperature: 3200, radius: 600, haze: 0.3 },
    { type: "cursor" },
  ],
});

setInterval(() => console.log(scene.stats()), 1000);
```

- **`floor: { gloss }`** makes the page reflective: raised elements show a faint, blurred mirror image just below them, in their own colour. Its shader loads only when gloss is above 0.
- **`haze`** on a light makes its light visible in the air, with dark shafts behind raised elements. It costs one extra pass per pixel while any light has it.

A heading with `data-depth-shape="text"` mirrors its letters, as it casts them; an element with a background mirrors its box.

**Checking the cost.** `scene.stats()` returns `slabs` (lit elements), `level` (the lighting resolution in use), `lightingSize` (the lighting buffer in pixels), and `gpu`, the GPU time per pass in ms (`totalMs`, `hazeMs`, `shadeMs`…) where the browser supports timestamp queries. The default `quality: "auto"` measures this itself and keeps the engine under 4 ms a frame: it lowers the resolution first, then drops bounce light and haze (`stats().effectsOff` says which), and comes back when there is room. An idle page draws nothing and costs nothing.

![Step 7: the same dark page with a glossy floor and haze around the lamp; scene.stats() printed at the bottom left](images/tutorial/step-7.png)

The numbers in this screenshot come from SwiftShader, the software GPU the screenshots are rendered with, which is far slower than any real graphics chip. Run `scene.stats()` on your own machine to see real figures.

## Without WebGPU

Not every browser has WebGPU yet. You don't need to do anything about it: the default `renderer: "auto"` uses WebGPU where it exists and otherwise falls back to plain CSS `box-shadow`s (fetched only then). Your `data-depth`, lights and `night` keep working; what the fallback leaves out is fine detail, such as a sheen that moves with the light and glow that spreads over whole cards ([Renderers compared](api.md#renderers-compared)).

```js
const scene = createScene();
const mode = await scene.ready;   // "webgpu" or "css"
```

To see your page as those users will, pass `renderer: "css"`. With `renderer: "webgpu"`, the scene draws nothing where WebGPU is missing (`scene.mode` is `"none"`).

## Where next

- [`api.md`](api.md): every option, light, material and effect, each with a picture.
- React: `<DepthProvider>` and `<Depth z={8}>` instead of the attributes ([React](api.md#react-penumbra-lightreact)).
- [`packages/skill`](../packages/skill/penumbra-depth/SKILL.md): the height ladder and materials by role, as a checklist.
- `scene.destroy()` removes everything the engine added. Penumbra never changes layout, so taking it out is as safe as putting it in.
