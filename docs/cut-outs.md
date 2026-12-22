# Cut-outs to copy

Things cut from card, in plain HTML and CSS: a `mask` or a `clip-path` gives each its shape, and Penumbra a shadow of that shape, holes and teeth included. They fit a light and a dark theme (`light-dark()` follows the page's `color-scheme`).

They need this once per page:

```js
import { createScene } from "penumbra-light";
createScene({ theme: "auto" });
```

`npx penumbra-light cut ticket` prints one with everything it needs. One on a page says what the page is about: a ticket for an event, a tag for a sale. Leave the rest of the page rectangles.

Any shape of your own works the same way, with nothing to add but `data-depth` (see [Corners and outlines](api.md#markup)). Four things to know:

- They may curl as well: `data-curl="16 bottom"` with a small `data-depth` lifts the corners of a ticket or a receipt off the page (see [Markup](api.md#markup)).
- What sticks out of the box is cut off, a focus ring too. Put a link or a button inside, with its outline drawn inward (`outline-offset: -4px`).
- Without WebGPU they look the same, but their shadow lies over everything it falls on: don't put them half under something else.
- Up to 16 different shapes on a page have a shadow of their own. The same shape in the same size counts once.

## Ticket

Two notches where its stub tears off. Move them and the dashes together with --stub.

```html
<article class="ticket" data-depth="10" data-material="paper">
  <div>
    <h3>The night ferry</h3>
    <p>Pier 4, Friday, 22:40</p>
  </div>
  <p class="stub">Seat <b>14</b></p>
</article>
```

```css
.ticket {
  --stub: 110px;
  --notch: calc(100% - var(--stub));
  display: grid;
  grid-template-columns: 1fr var(--stub);
  max-width: 440px;
  border-radius: 14px;
  background: light-dark(#fbf4e4, #3a3530);
  color: light-dark(#2b2620, #f3ead9);
  font: 400 16px/1.4 system-ui, sans-serif;
  mask:
    radial-gradient(circle at var(--notch) 0, #0000 11px, #000 12px) top / 100% 51% no-repeat,
    radial-gradient(circle at var(--notch) 100%, #0000 11px, #000 12px) bottom / 100% 51% no-repeat;
}
.ticket > div { padding: 30px 26px; }
.ticket h3 { margin: 0; font: 700 26px/1.15 Georgia, serif; }
.ticket p { margin: 6px 0 0; }
.ticket .stub {
  display: grid;
  place-content: center;
  margin: 20px 0;
  border-left: 2px dashed light-dark(#b8a98b, #7b7062);
  text-align: center;
}
.stub b { font: 700 38px/1 Georgia, serif; }
```

![Ticket, in a light and a dark theme](images/cut-outs/ticket.png)

## Postage stamp

Perforated all round: a mask of holes 12 px apart. Its width and height are whole numbers of those, so the corners come out alike.

```html
<figure class="stamp" data-depth="5" data-material="paper">
  <div><b>40</b> Lighthouse</div>
</figure>
```

```css
.stamp {
  box-sizing: border-box;
  width: 144px;
  height: 180px;
  margin: 0;
  padding: 17px;
  background: light-dark(#fdf9ef, #d9d2c3);
  mask:
    radial-gradient(circle, #0000 4px, #000 4.6px) -6px -6px / 12px 12px,
    linear-gradient(#000 0 0) center / calc(100% - 12px) calc(100% - 12px) no-repeat;
}
.stamp div {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
  padding: 10px;
  background: linear-gradient(#24557a 55%, #1c3f5c 55%);
  color: #fff;
  font: 400 14px/1.2 Georgia, serif;
}
.stamp b { font-size: 32px; font-weight: 400; }
```

![Postage stamp, in a light and a dark theme](images/cut-outs/stamp.png)

## Price tag

Pointed at one end, with a hole you can see through. The light falls through it, too.

```html
<div class="tag" data-depth="9"><s>48</s> 36 euros</div>
```

```css
.tag {
  width: max-content;
  margin: 0;
  padding: 20px 26px 20px 62px;
  background: #a83a24;
  color: #fff;
  font: 600 22px/1.3 system-ui, sans-serif;
  clip-path: polygon(34px 0, 100% 0, 100% 100%, 34px 100%, 0 50%);
  mask: radial-gradient(circle at 34px 50%, #0000 7px, #000 7.6px);
}
.tag s { margin-right: 6px; font-weight: 400; }
```

![Price tag, in a light and a dark theme](images/cut-outs/tag.png)

## Seal

A round badge with a cut edge: a polygon in percent, so it takes any size.

```html
<div class="seal" data-depth="8" data-material="gloss">Made<br>by hand</div>
```

```css
.seal {
  display: grid;
  place-content: center;
  width: 150px;
  height: 150px;
  margin: 0;
  background: #1f5b4c;
  color: #fff;
  font: 600 19px/1.25 Georgia, serif;
  text-align: center;
  clip-path: polygon(
    50.0% 0.0%, 57.0% 6.0%, 65.5% 2.4%, 70.2% 10.4%, 79.4% 9.5%,
    81.5% 18.5%, 90.5% 20.6%, 89.6% 29.8%, 97.6% 34.5%, 94.0% 43.0%,
    100.0% 50.0%, 94.0% 57.0%, 97.6% 65.5%, 89.6% 70.2%, 90.5% 79.4%,
    81.5% 81.5%, 79.4% 90.5%, 70.2% 89.6%, 65.5% 97.6%, 57.0% 94.0%,
    50.0% 100.0%, 43.0% 94.0%, 34.5% 97.6%, 29.8% 89.6%, 20.6% 90.5%,
    18.5% 81.5%, 9.5% 79.4%, 10.4% 70.2%, 2.4% 65.5%, 6.0% 57.0%,
    0.0% 50.0%, 6.0% 43.0%, 2.4% 34.5%, 10.4% 29.8%, 9.5% 20.6%,
    18.5% 18.5%, 20.6% 9.5%, 29.8% 10.4%, 34.5% 2.4%, 43.0% 6.0%
  );
}
```

![Seal, in a light and a dark theme](images/cut-outs/seal.png)

## Name plate

Brass with its corners cut off, and the name engraved in it.

```html
<div class="plate" data-depth="6" data-material="brushed" data-bevel="3">
  <span data-depth-text="engraved">Reading room</span>
</div>
```

```css
.plate {
  width: max-content;
  margin: 0;
  padding: 20px 40px;
  background: #c9a45c;
  color: #3a2a0c;
  font: 700 24px/1.2 Georgia, serif;
  clip-path: polygon(
    14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px),
    calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px
  );
}
```

![Name plate, in a light and a dark theme](images/cut-outs/plate.png)

## Receipt

Torn off along a row of teeth. For an order, a total, a list that ends.

```html
<section class="receipt" data-depth="6" data-material="paper" aria-label="Your order">
  <dl>
    <dt>Rye bread</dt><dd>5.20</dd>
    <dt>Butter</dt><dd>3.80</dd>
    <dt>Total</dt><dd>9.00</dd>
  </dl>
</section>
```

```css
.receipt {
  box-sizing: border-box;
  width: 256px;
  padding: 26px 24px 34px;
  /* A px short of the end: turned, its edge would show as a line under the teeth. */
  border-bottom: 1px solid #0000;
  background: light-dark(#fffdf8, #dcd8cf) padding-box;
  color: #2a2824;
  font: 400 15px/1.5 ui-monospace, Menlo, monospace;
  /* Teeth 16 px wide: a right angle, standing on its corner, over and over. */
  mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom center / 16px 100%;
}
.receipt dl { display: grid; grid-template-columns: 1fr auto; gap: 6px; margin: 0; }
.receipt dd { margin: 0; text-align: right; }
.receipt :is(dt, dd):nth-last-of-type(1) { padding-top: 10px; border-top: 1px dashed #8d877b; font-weight: 700; }
```

![Receipt, in a light and a dark theme](images/cut-outs/receipt.png)
