# Controls to copy

The parts of a form, cut into the page (`data-depth` below 0) and standing out of it, with round edges (`data-bevel`). They are the browser's own inputs with no script (the slider has one line), so the keyboard, a screen reader and a form know them, and they work the same without Penumbra. Each fits a light and a dark theme (`light-dark()` follows the page's `color-scheme`).

They need this once per page:

```js
import { createScene } from "penumbra-light";
createScene({ theme: "auto" });
```

`npx penumbra-light control switch` prints one with everything it needs. Put them on a card with a colour of its own, a little lighter than their floors: the shade does the rest. Three things to keep when you restyle them: the input itself, the outline where the focus is, and a floor darker than the face around it. How the depths add up is in the [API reference](api.md#markup); a whole front made this way is [a recipe](recipes.md#a-front-with-things-cut-into-it).

## Text field

Cut into its card. The walls shade it on the side of the light.

```html
<label class="field">Email
  <input type="email" autocomplete="email" placeholder="you@example.com" data-depth="-4">
</label>
```

```css
.field {
  display: grid;
  gap: 8px;
  font: 600 15px/1.4 system-ui, sans-serif;
}
.field input {
  padding: 13px 16px;
  border: 0;
  border-radius: 12px;
  background: light-dark(#e4e0d8, #17181d);
  color: inherit;
  font: 400 16px/1.4 system-ui, sans-serif;
}
.field input::placeholder {
  color: light-dark(#66605a, #9a9aa6);
}
.field input:focus-visible {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 2px;
}
```

![Text field, in a light and a dark theme](images/controls/field.png)

## Switch

A ball in a groove. A checkbox lies over it and does the work.

```html
<label class="switch">Notifications
  <span class="groove" data-depth="-6">
    <input type="checkbox" role="switch" checked>
    <i class="ball" data-depth="9" data-bevel="13"></i>
  </span>
</label>
```

```css
.switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  font: 600 15px/1.4 system-ui, sans-serif;
}
.groove {
  position: relative;
  width: 66px;
  height: 36px;
  border-radius: 18px;
  background: light-dark(#cfc9be, #15161a);
  transition: background-color 0.2s;
}
.groove:has(:checked) {
  background: light-dark(#5f9468, #2f6b46);
}
.groove:has(:focus-visible) {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 3px;
}
.groove input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.ball {
  position: absolute;
  top: 5px;
  inset-inline-start: 5px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: light-dark(#fbf9f5, #c9cad4);
  transition: translate 0.2s ease-out;
}
:checked + .ball {
  translate: 30px 0;
}
:checked + .ball:dir(rtl) {
  translate: -30px 0;
}
@media (prefers-reduced-motion: reduce) {
  .groove, .ball { transition: none; }
}
```

![Switch, in a light and a dark theme](images/controls/switch.png)

## Slider

A ball in a slot, over the browser's own range input. HTML can't tell CSS a range's value, so its oninput does, the one line of script here. Start --at and value at the same number.

If the page's security policy bars inline handlers, set `--at` on `.rail` from a script of your own.

```html
<label class="slider">Volume
  <span class="rail" style="--at: 60">
    <i class="slot" data-depth="-4"></i>
    <i class="bead" data-depth="8" data-bevel="14"></i>
    <input type="range" min="0" max="100" value="60" autocomplete="off"
      oninput="this.parentNode.style.setProperty('--at', this.value)">
  </span>
</label>
```

```css
.slider {
  display: grid;
  gap: 8px;
  font: 600 15px/1.4 system-ui, sans-serif;
}
.rail {
  position: relative;
  height: 28px;
  border-radius: 14px;
}
.rail:has(:focus-visible) {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 4px;
}
.slot {
  position: absolute;
  inset: 8px 0;
  border-radius: 6px;
  background: light-dark(#cfc9be, #15161a);
}
.bead {
  position: absolute;
  top: 0;
  inset-inline-start: calc((100% - 28px) * var(--at) / 100);
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: light-dark(#fbf9f5, #c9cad4);
}
.rail input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  appearance: none;
}
/* As wide as the ball, which so stays under the finger. */
.rail input::-webkit-slider-thumb { appearance: none; width: 28px; height: 28px; }
.rail input::-moz-range-thumb { width: 28px; height: 28px; border: 0; }
```

![Slider, in a light and a dark theme](images/controls/slider.png)

## One of three

A tray with a key that slides to what is chosen. Radio buttons underneath.

```html
<fieldset class="choice" data-depth="-5" aria-label="How often">
  <i class="chosen" data-depth="8" data-bevel="5"></i>
  <label><input type="radio" name="often" checked>Daily</label>
  <label><input type="radio" name="often">Weekly</label>
  <label><input type="radio" name="often">Never</label>
</fieldset>
```

```css
.choice {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  min-width: 0;
  margin: 0;
  padding: 6px;
  border: 0;
  border-radius: 14px;
  background: light-dark(#d6d0c5, #15161a);
}
.chosen {
  position: absolute;
  top: 6px;
  bottom: 6px;
  inset-inline-start: 6px;
  width: calc((100% - 12px) / 3);
  border-radius: 9px;
  background: light-dark(#fbf9f5, #353743);
  transition: translate 0.25s ease-out;
}
.choice:has(label:nth-of-type(2) :checked) .chosen { translate: calc(100% * var(--way, 1)) 0; }
.choice:has(label:nth-of-type(3) :checked) .chosen { translate: calc(200% * var(--way, 1)) 0; }
.chosen:dir(rtl) { --way: -1; }
.choice label {
  position: relative;
  padding: 12px 4px;
  border-radius: 9px;
  font: 600 15px/1.4 system-ui, sans-serif;
  text-align: center;
  cursor: pointer;
}
.choice label:has(:focus-visible) {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 1px;
}
.choice input {
  position: absolute;
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .chosen { transition: none; }
}
```

![One of three, in a light and a dark theme](images/controls/choice.png)

## Key

The button that matters: a thick key that goes down below the face around it.

```html
<button class="key" type="button" data-depth="9" data-depth-press="-2" data-bevel="9">Save changes</button>
```

```css
.key {
  padding: 18px 30px;
  border: 0;
  border-radius: 14px;
  background: light-dark(#c8502d, #b5482a);
  color: #fff;
  font: 700 16px/1.3 system-ui, sans-serif;
  cursor: pointer;
}
.key:focus-visible {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 3px;
}
```

![Key, in a light and a dark theme](images/controls/key.png)

## Checkbox

A small hole, and a peg that fills it.

```html
<label class="tick">
  <span class="hole" data-depth="-4">
    <input type="checkbox" checked>
    <i class="peg" data-depth="7" data-bevel="6"></i>
  </span>
  Send me a copy
</label>
```

```css
.tick {
  display: flex;
  align-items: center;
  gap: 14px;
  font: 600 15px/1.4 system-ui, sans-serif;
}
.hole {
  position: relative;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: light-dark(#d6d0c5, #15161a);
}
.hole:has(:focus-visible) {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 3px;
}
.hole input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.peg {
  position: absolute;
  inset: 5px;
  border-radius: 6px;
  background: light-dark(#c8502d, #e07a55);
  opacity: 0;
  scale: 0.4;
  transition: opacity 0.15s, scale 0.15s;
}
:checked + .peg {
  opacity: 1;
  scale: 1;
}
@media (prefers-reduced-motion: reduce) {
  .peg { transition: none; }
}
```

![Checkbox, in a light and a dark theme](images/controls/tick.png)

## Meter

How far something is: a rod that fills its groove. Set --is, and aria-valuenow with it.

```html
<div class="meter" role="progressbar" aria-label="Storage used" aria-valuenow="62" style="--is: 62%" data-depth="-6">
  <i data-depth="5" data-bevel="7"></i>
</div>
```

```css
.meter {
  height: 22px;
  padding: 4px;
  border-radius: 11px;
  background: light-dark(#d6d0c5, #15161a);
}
.meter i {
  display: block;
  width: var(--is);
  height: 14px;
  border-radius: 7px;
  background: light-dark(#4a7fb5, #5b93cc);
  transition: width 0.4s ease-out;
}
@media (prefers-reduced-motion: reduce) {
  .meter i { transition: none; }
}
```

![Meter, in a light and a dark theme](images/controls/meter.png)

## Place to drop a file

A tray to put something in. It is a file input: a click or the keyboard opens it too.

```html
<label class="drop" data-depth="-8">
  <input type="file" multiple>
  <strong>Drop your photos here</strong>
  or press to choose them
</label>
```

```css
.drop {
  position: relative;
  display: grid;
  place-content: center;
  min-height: 150px;
  padding: 24px;
  border-radius: 20px;
  background: light-dark(#dcd6cb, #17181d);
  color: light-dark(#4a443c, #b9b9c4);
  font: 400 15px/1.5 system-ui, sans-serif;
  text-align: center;
}
.drop strong {
  color: light-dark(#23201b, #ececf2);
  font-size: 17px;
}
.drop input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.drop:has(:focus-visible) {
  outline: 2px solid light-dark(#3b5bdb, #9db2ff);
  outline-offset: 3px;
}
```

![Place to drop a file, in a light and a dark theme](images/controls/drop.png)
