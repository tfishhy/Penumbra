# How to add lighting to a website

You can light a web page in three ways: fake it with CSS, rebuild it in a 3D engine, or draw real light over the HTML you already have. This page shows what each is good for, with code you can copy.

## Fake it with CSS

`box-shadow` and gradients are enough for a card that floats a little or a button that glows. They cost nothing and work everywhere.

```css
.card {
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.12), 0 12px 32px rgb(0 0 0 / 0.14);
}
.hero {
  background: radial-gradient(circle at 70% 20%, #ffe2ae55, transparent 45%), #1b1d22;
}
```

The limit is that nothing casts these shadows. Every card has the same one, in the same direction, whatever light the page seems to have. Move the glow, and you have to move each shadow by hand.

## Rebuild it in 3D

[three.js](https://threejs.org) and other 3D engines have real lights and shadows. They suit a product you can turn around or a game. For an ordinary page they are a lot to take on: your text and buttons have to become textures or be placed over the canvas by hand, and screen readers and text selection need work of their own.

## Light the HTML you have

Penumbra sits between the two. Your page stays HTML and CSS. You say how high each element is, place a light, and the shadows, highlights and glow are drawn over the page with WebGPU.

```html
<article data-depth="16">…</article>

<script type="module">
  import { createScene } from "penumbra-light";

  const scene = createScene({ theme: "light" });
  scene.setLights([
    { type: "point", x: 700, y: 120, height: 260, temperature: 2900 },
    { type: "ambient", strength: 0.3 },
  ]);
</script>
```

Each shadow now falls away from that lamp. Drag the lamp, and all of them turn. Browsers without WebGPU get a CSS version by themselves. See [install](install.md) to start.

## Which kind of light

| You want | Use |
|---|---|
| Soft shadows under cards | The default light: `createScene()` |
| A warm lamp on a dark page | `type: "point"` with `temperature: 2700` and `night: 0.6` |
| Attention on one element | `type: "spot"` aimed at it |
| Sunlight that follows the time of day | `time` on `<penumbra-scene>`, or `sunAt()` |
| A sign or a button that glows | `data-light` on the element |
| Glass that tints the light behind it | `data-material="glass"` |

The [recipes](recipes.md) have a full page for each of these moods, and the [gallery](https://tfishhy.github.io/Penumbra/gallery.html) shows them on whole sites.

## Keep it readable

- Use one main light. Two or three compete, and the page has no direction.
- Keep shadows short in the daytime. A card at 8 to 16 px is raised enough.
- Put bright light beside text and not under it, and check the contrast.
- Let the light say something: what is new, what is chosen, what needs an answer.

## Does lighting slow a page down?

It doesn't have to. Penumbra draws a frame only when something changes, so a page at rest costs nothing. The [performance page](performance.md) has measurements, and [phones](phones.md) covers small screens.
