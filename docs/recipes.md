# Recipes

Penumbra has no mood presets to pick from: it has tools (lights, materials, heights, gloss, night) that you compose into the mood your page needs. Here are eighteen, built from those tools, ten of them on the same small page. Run them at `apps/dev/recipes.html?r=<name>` (`pnpm --filter @penumbra/dev dev`); `?r=off` shows the page unlit.

Positions are in CSS px of the page; adjust them to where your lights should hang. The page's heading is text-shaped throughout (`data-depth-shape="text"`), so it casts and mirrors its letters rather than a box.

## A desk at night

A dark room lit by one warm lamp: its pool, its glow where it hangs, the page's sheen under it, and the heading casting (and mirroring) its letters.

```html
<h1 data-depth="10" data-depth-shape="text">Studio</h1>
```

```js
createScene({
  theme: "dark",
  night: 0.85,                // the room away from the lamp falls dark
  floor: { gloss: 0.35 },     // a waxed desk: the lamp and the cards reflect a little
  lights: [
    { type: "point", x: 300, y: 120, height: 240, size: 34, radius: 1100,
      color: "#ffc58a", intensity: 1.2, warmth: 0.6, glare: 0.35 },
    { type: "ambient", strength: 0.2 }, // how much detail the dark keeps
  ],
});
```

![A desk at night](images/recipes/desk-at-night.png)

## A room lit by a screen

The only light is what a screen shows: a `<canvas>` (or `<video>`, `<img>`) with a bare `data-light` shines in the average colour of its picture, and follows it as it changes.

```html
<canvas data-depth="6" data-light></canvas>
```

```js
createScene({ theme: "dark", night: 0.9, lights: [{ type: "ambient", strength: 0.15 }] });
```

![A room lit by a screen](images/recipes/screen-lit-room.png)

## Morning sun through blinds

A low sun (`sunAt(8.5)` places it for 8:30 in the morning) through blinds, in slightly hazy air with dust drifting in the beams.

```js
import { createScene, sunAt } from "penumbra-light";

createScene({
  lights: [
    { type: "directional", ...sunAt(8.5), haze: 0.35, dust: 0.3,
      pattern: { shape: "blinds", size: 30, angle: 20 } },
    { type: "ambient", strength: 0.3, gradient: 0.4 }, // a sky brighter above
  ],
});
```

![Morning sun through blinds](images/recipes/morning-blinds.png)

## A polished showroom

A softbox overhead, glossy cards, a glowing button, and a polished floor that mirrors them all.

```js
for (const card of cards) card.setAttribute("data-material", "gloss");
button.setAttribute("data-material", "emissive");
createScene({
  floor: { gloss: 0.8 },
  lights: [
    { type: "area", x: 405, y: 60, width: 420, depth: 140, height: 380, strength: 0.55 },
    { type: "ambient", strength: 0.3 },
  ],
});
```

![A polished showroom](images/recipes/showroom.png)

## Neon on a wet street

A cyan tube that breathes slowly, a button lit from behind in magenta, and a wet, mirror-like ground.

```html
<button data-depth="4" data-backlight="#ff3fd0">New order</button>
```

```js
createScene({
  theme: "dark",
  night: 0.75,
  floor: { gloss: 0.9 },
  lights: [
    { type: "tube", x1: 40, y1: 140, x2: 860, y2: 140, height: 120, radius: 700,
      color: "#2fe8ff", strength: 0.5, glare: 0.4, pulse: 0.15 },
    { type: "ambient", strength: 0.12 },
  ],
});
```

![Neon on a wet street](images/recipes/neon-street.png)

## A desk at noon

Daylight from a high sun, with a desk lamp left on and the pointer as a small light of its own. By day a lamp can't make a white page whiter, so its pool shows the other way round: under it the page keeps its colour, and away from it the page dims a little (up to 7 %, grey), as if the lamp's share of the light were missing there. Its `radius` sets how far the pool spreads; its shadows still fall away from it, beside the sun's. The cursor does the same in a smaller circle, fading in when the pointer arrives.

```js
createScene({
  lights: [
    { type: "directional", ...sunAt(12.5) },   // noon: a high sun, short shadows
    { type: "ambient", strength: 0.3 },
    { type: "point", x: 170, y: 150, height: 200, size: 34, radius: 460,
      color: "#ffe0b8", warmth: 0.3 },        // its pool reaches 460 px
    { type: "cursor" },                        // a pool that follows the pointer
  ],
});
```

![A desk at noon](images/recipes/desk-at-noon.png)

## Stained glass under a lamp

Coloured glass panels under a warm lamp: each panel lets its colour through, so its shadow is coloured light on the page, not grey. It works without WebGPU too (`?renderer=css`): the fallback colours the shadows the same way.

```html
<section class="card" data-depth="28" data-material="glass"
  style="background: rgb(214 48 64 / 0.7)">Revenue</section>
<!-- …amber rgb(232 168 40 / 0.7) and blue rgb(48 96 214 / 0.7) -->
```

```js
createScene({
  lights: [
    // A warm lamp over the middle panel: the outer panels' shadows lean outward.
    { type: "point", x: 450, y: 90, height: 220, size: 34, radius: 1100,
      color: "#ffd9a8", intensity: 1.3 },
    { type: "ambient", strength: 0.2 },
  ],
});
```

The glass's colour is its background colour; `data-transmission="0.2"` on a panel makes it block more of the light (a darker, deeper-coloured shadow), on both renderers.

![Stained glass under a lamp: WebGPU above, the CSS fallback below](images/recipes/stained-glass.png)

## Under a lamp's shade

Light that leaves an opening and spreads down the page: a `beam`. The haze makes the cone itself visible on a dark page, and `glare` lights up the opening, so you can see where it comes from.

```js
createScene({
  theme: "dark",
  night: 0.5,
  lights: [
    { type: "beam", x: 420, y: 66, opening: 170, spread: 62, radius: 760, temperature: 2800,
      intensity: 1.2, haze: 0.28, glare: 0.7, glareSize: 70, height: 170 },
    { type: "ambient", strength: 0.4 },
  ],
});
```

`angle` turns it (90 = to the right), `feather` softens its edges, `radius` is how far it reaches. Try the sliders in the light lab: `/lab.html?light=beam&panel=1`.

![Under a lamp's shade](images/recipes/lamp-shade.png)

## A logo made of light

The same light cut to a shape of your own: `outline` takes an SVG path. Everything on the page still casts its shadow in it.

```js
createScene({
  lights: [
    { type: "beam", outline: "M13 2L4 14h6l-2 8 10-13h-6z", x: 420, y: 330, opening: 400,
      feather: 0.06, strength: 0.35, color: "#ffe2b0" },
    { type: "ambient", strength: 0.25 },
  ],
});
```

`shape: "ring"`, `"half"` and `"rect"` are ready-made; see [beam shapes](api.md#lights).

![A logo made of light](images/recipes/logo-light.png)

## Opening time

The lights come on as someone opens up: a neon sign strikes twice and holds, then a lamp in the corner warms up. The sign runs from pink to blue.

```js
createScene({
  theme: "dark",
  night: 0.6,
  lights: [
    { type: "tube", x1: 60, y1: 174, x2: 780, y2: 174, height: 110, radius: 620,
      color: "#ff4fa0", colorEnd: "#4f8bff", glare: 0.6, startUp: "neon" },
    { type: "point", x: 880, y: 610, height: 200, radius: 700, temperature: 2700,
      glare: 0.4, startUp: "bulb", delay: 900 },
    { type: "ambient", strength: 0.3 }, // the page can be read before they are on
  ],
});
```

Further down a page, hang such a light from its section and add `when: "view"`: it comes on when someone gets there.

![Opening time](images/recipes/opening-time.png)

## A room with switches

A bar's page with three lights and a switch for each, all plain checkboxes and a slider. There is no script: a light names the control that works it. The room's switch also turns the page's own theme, in CSS, and the lights follow what the page shows.

```html
<penumbra-scene theme="page" night="0.55" night-switch="#room" transition="400">
  <span class="sign" data-depth="8" data-light="#ff5a3c" data-glare="0.7"
        data-light-start="neon" data-light-switch="#sign">OPEN</span>
  <section class="menu" data-depth="12">
    <penumbra-light from="top" y="-46" temperature="2600" height="130" size="26" radius="820"
                    glare="0.6" start-up="bulb" switch="#lamp, #dim"></penumbra-light>
    …
  </section>
  <fieldset data-depth="6" aria-label="Lights">
    <label><input type="checkbox" id="room"> Room</label>
    <label><input type="checkbox" id="lamp" checked> Lamp</label>
    <label>Dim <input type="range" id="dim" min="10" max="100" value="90"></label>
    <label><input type="checkbox" id="sign" checked> Sign</label>
  </fieldset>
</penumbra-scene>
```

```css
:root { color-scheme: dark; }
:root:has(#room:checked) { color-scheme: light; }
body { background: light-dark(#ece5d9, #17120f); transition: background-color 0.4s; }
```

The whole page is `apps/dev/switches.html`.

![A room with switches: lamp and sign; the room's light too; the lamp alone; the sign alone](images/recipes/switches.png)

## A day that passes

A story in five sections, from half past six in the morning to half past nine at night. The sun rises with the first line, stands high over the middle of the page, and is gone by the last, where a lamp comes on.

```html
<penumbra-scene theme="page" time="6:30 21:30" night="0.6">
  …
  <section>
    <div class="card" data-depth="14">
      <penumbra-light from="top" y="-46" temperature="2500" height="130" size="24" radius="760"
                      glare="0.6" start-up="bulb" when="view"></penumbra-light>
      The bar. One lamp, five stools.
    </div>
  </section>
</penumbra-scene>
```

The page's own colours follow the scroll in CSS, and `theme="page"` takes the lights along:

```css
@supports (animation-timeline: scroll()) {
  body { animation: day linear both; animation-timeline: scroll(root); }
}
@keyframes day {
  0%   { background-color: #f4e3d3; }  35%  { background-color: #f6f3ec; }
  75%  { background-color: #f5cfae; }  84%  { background-color: #dcb096; }
  91%  { background-color: #2c2630; }  100% { background-color: #14151d; }
}
```

Let the text change colour quickly, and between two sections, or it can't be read on the way. For a page without a story, `time="now"` gives each visitor the light of their own hour. The whole page is `apps/dev/day.html`.

![A day that passes: morning, forenoon, evening and night](images/recipes/a-day.png)

## A lamp in a component

A restaurant's tables for tonight, with a lamp lit over each that is still free. Every table is a web component that brings its card, its button and its lamp in its shadow root; the page only says which tables there are. Hold one, and its lamp goes out.

```html
<penumbra-scene theme="dark" night="0.6">
  <free-table seats="2">By the window</free-table>
  <free-table seats="6">The long table</free-table>
  <free-table seats="4" held>Under the stairs</free-table>
</penumbra-scene>
```

In the component's shadow root:

```html
<div class="card" data-depth="14">
  <penumbra-light from="top" y="-40" temperature="2500" height="120" size="22"
                  radius="460" glare="0.55" start-up="bulb" switch="button"></penumbra-light>
  <h2><slot></slot></h2>
  <button type="button" role="switch" aria-label="Free" aria-checked="true" data-depth="5">…</button>
</div>
```

`switch="button"` finds the button beside it, not every button of the page, so each table works its own lamp. The same goes for a list of rooms, seats or machines: let the light say what is on. Eight lamps shine at a time, those nearest to the screen. The whole page is `apps/dev/component.html`.

![A lamp in a component: two tables with their lamps lit, one held and dark](images/recipes/a-lamp-each.png)

## Records under a lamp

Record sleeves that turn under the pointer. The page turns them, with a plain CSS transform; the lamp does the rest. What leans to it brightens, what leans away goes dark, and a sheen runs over the plastic.

```html
<div class="records">
  <penumbra-light from="top" y="-40" temperature="2800" height="190" size="30" radius="900" glare="0.5"></penumbra-light>
  <a href="…" data-depth="14" data-material="plastic" style="background: #7a3325">Brick House</a>
  …
</div>
```

```css
.records a {
  --x: 0; --y: 0; /* where the pointer is on it, −1 to 1 */
  transform: perspective(900px) rotateX(calc(var(--y) * -14deg)) rotateY(calc(var(--x) * 14deg));
  transition: transform 0.25s ease-out;
}
@media (prefers-reduced-motion: reduce) { .records a { transform: none; } }
```

```js
el.addEventListener("pointermove", (e) => {
  const r = el.getBoundingClientRect();
  el.style.setProperty("--x", ((e.clientX - r.left) / r.width) * 2 - 1);
  el.style.setProperty("--y", ((e.clientY - r.top) / r.height) * 2 - 1);
});
```

Fourteen degrees is plenty: past twenty a face that turns away gets hard to read. Colour shows the light best; a white card has nowhere brighter to go. The whole page is `apps/dev/tilt.html`.

![Records under a lamp: one turned to it, one level, one turned away](images/recipes/records.png)

## A menu with a back

A menu card that turns over under a lamp: food on one side, wines on the other. CSS turns it; the light goes over the paper as it does, and only the face that shows is lit.

```html
<div class="menu"><div class="turn">
  <section class="face" data-depth="16" data-material="paper" aria-label="Food">…</section>
  <section class="face back" data-depth="16" data-material="paper" aria-label="Wines" inert>…</section>
</div></div>
```

```css
.menu { perspective: 1100px; }
.turn { position: relative; transform-style: preserve-3d; transition: transform 0.9s; }
.turn.over { transform: rotateY(180deg); }
.face { position: absolute; inset: 0; backface-visibility: hidden; }
.back { transform: rotateY(180deg); }
```

Set `inert` on the face that is away, so that a screen reader doesn't read it and the keyboard doesn't stop on it, and move the focus along. The whole page is `apps/dev/flip.html`.

![A menu with a back: the food, on its way over, and the wines](images/recipes/menu-card.png)

## A front with things cut into it

A radio: the dial, the tray of keys, the switches and the grille are holes in its face, and each is shaded by its own walls. There is no `box-shadow` on the page, inset or other.

```html
<section class="radio" data-depth="18">
  <div class="dial" data-depth="-9" data-light="#ffbf6b" data-light-switch="#dial-light">
    <div class="needle" data-depth="5"></div>
    <input type="range" id="tune" …>  <!-- over it, with opacity: 0 -->
  </div>
  <div class="keys" data-depth="-8">
    <button data-depth="13" data-depth-press="4" data-bevel="9">1</button> …
  </div>
  <label>Dial light
    <span class="track" data-depth="-6">
      <input type="checkbox" id="dial-light"><i class="knob" data-depth="9" data-bevel="14"></i>
    </span>
  </label>
</section>
```

What is in a hole counts from its floor: a key at 13 in a tray at −8 stands 5 px above the face, and at 4, pressed, it is 4 px below. `data-bevel` rounds the keys, and makes the 28 px knobs balls. Give each floor a colour a little darker than the face; the shade does the rest. Shallow is enough: 3 to 5 px for a field, 6 for a switch, 9 for something as large as the dial. The controls are the browser's own, so the keyboard works; keep a visible `:focus-visible` outline on what holds them. The whole page is `apps/dev/desk.html`.

![The radio by day, and at night with its dial lit](images/recipes/radio.png)

## A leather notebook

A cover, a cloth, a strap and a pen, and not one image: each is a colour with a `data-texture`, and one lamp shows the grain. The title is pressed into the leather.

```html
<penumbra-scene theme="dark" night="0.35" texture="linen">
  <article class="cover" data-depth="20" data-bevel="8" data-material="plastic" data-texture="leather">
    <penumbra-light from="top" x="250" y="-10" temperature="2900" height="230" size="26" radius="1100"></penumbra-light>
    <h1 data-depth="-4" data-depth-shape="text">North</h1>
    <p class="label" data-depth="2" data-material="paper">Field notes</p>
    <span class="strap" data-depth="4" data-bevel="6" data-texture="fine ribbed"></span>
  </article>
</penumbra-scene>
```

The cloth is the page itself (`floor: { texture: "linen" }` in JavaScript). The lamp is low and to one side: a grain needs light that comes along it. Put what is to be read on something smooth, as the paper is here. The title is a darker brown than the leather, so that it reads with no lighting at all. The whole page is `apps/dev/notebook.html`.

![A leather notebook on a linen cloth, with paper cards and a brass pen](images/recipes/notebook.png)

## A board with notes

Paper lies down almost everywhere, and stands off the board at a corner. That is all it takes: `data-curl` on a sheet that is hardly raised, and light from low enough on one side.

```html
<penumbra-scene theme="light">
  <penumbra-light type="ambient" strength="0.25"></penumbra-light>
  <penumbra-light type="directional" angle="140" elevation="38" strength="0.38" temperature="4800"></penumbra-light>

  <article class="note" data-depth="1" data-curl="24 bottom right" data-curl-hover="40">
    <i class="pin" data-depth="10" data-bevel="9" data-material="gloss"></i>
    <h2>Bring the good umbrella</h2>
  </article>
  <article class="photo" data-depth="1" data-curl="14">…</article>
  <article class="note blue" data-depth="1" data-curl-hover="20 bottom right">…</article>
</penumbra-scene>
```

```css
.note { rotate: -3deg; background: #f6dd72; }
.photo { rotate: 2.5deg; padding: 14px 14px 52px; background: #fff; }
.note.blue { rotate: 2deg; background: #cfe0ea; }
.pin { width: 18px; height: 18px; border-radius: 50%; background: #b3372a; }
```

No two sheets alike: one with a corner up, one curled all round (a photograph), one that has just been put there and is flat. Square corners, since paper has them, and a turn of two or three degrees. A pin is an 18 px disc whose edge is all round (`data-bevel` as large as its radius): a ball. For a ticket or a stamp among them, take one from the [cut-outs](cut-outs.md). The whole page is `apps/dev/pinboard.html`; the [direction](api.md#deciding-how-a-page-is-lit-penumbra-lightdesign) is `noticeboard`.

![Two notes and a photo on a board, their corners lifting off it](images/readme-pinboard.webp)

## A dialog that dims the room

No grey over the page: a dialog opens, the day goes down, and a lamp comes up over the question. Closed, it is day again.

```html
<dialog id="ask" data-depth="28" aria-labelledby="which">…</dialog>
```

```css
dialog::backdrop { background: none; } /* the light does it */
```

```js
const evening = [
  { type: "point", at: "#ask", y: -70, height: 170, size: 26, radius: 430,
    temperature: 3000, intensity: 1.35 },
  { type: "ambient", strength: 0.16 },
];
const light = (lights, night) => {
  scene.setLights(lights, { duration: 500 });
  scene.setNight(night, { duration: 500 });
};

button.onclick = () => { ask.showModal(); light(evening, 0.95); };
ask.addEventListener("close", () => light(day, 0)); // a button, or Escape
```

`showModal()` moves the focus, answers to Escape and keeps what is behind out of reach. With a component library's dialog, turn its own dimming off (`hideBackdrop` in Material UI) and give the lamp `at: "[role=dialog]"`. Keep the sky at 0.16 or so: the page behind should still be read. The whole page is `apps/dev/dialog.html`.

![A page of tables by day; the same page dimmed, with a lamp over the question](images/recipes/dialog-room.png)

## Making your own

- Start from the light, not the effect: where is it, how high, how big, what colour? A high, large light gives soft, short shadows; a low, small one long, crisp ones.
- Add a sky (`ambient`) at 0.1–0.3 so shadows never go black; at night it sets how much of the dark room you can still see.
- Give elements heights by role (the [skill](../packages/skill) has a ladder: buttons 4, cards 8, popovers 16, dialogs 24), then materials where they matter.
- Effects last, and lightly: gloss 0.3–0.5 reads as polish, 0.8+ as wet; haze 0.2–0.4; glare where a light should be seen.
- Every option is in [api.md](api.md).
