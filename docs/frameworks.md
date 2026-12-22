# Frameworks

Use React 18.3 or later with the React binding, or Vue 3.3 or later with the Vue binding. Choose one scene owner per page. Give raised elements a height, then mount the scene once near the root of your app.

## React and Next.js

In the Next.js App Router, save this as a client component. Import it from a page or layout. The provider creates the scene after mount and destroys it on unmount.

```tsx
"use client";
import { Depth, DepthProvider } from "penumbra-light/react";

export default function Report() {
  return (
    <DepthProvider preset="studio">
      <Depth z={12} material="paper" style={{ background: "white", padding: 24 }}>
        Monthly report
      </Depth>
    </DepthProvider>
  );
}
```

You can also use regular HTML with `data-depth` inside the provider. Avoid starting a second scene with `createScene()` in the same component.

## Vue

```vue
<script setup>
import { Depth, DepthProvider } from "penumbra-light/vue";
</script>

<template>
  <DepthProvider preset="studio">
    <Depth :z="12" material="paper" style="background: white; padding: 24px">
      Monthly report
    </Depth>
  </DepthProvider>
</template>
```

## Svelte

```svelte
<script>
  import { depth, scene } from "penumbra-light/svelte";
</script>

<main use:scene={{ preset: "studio" }}>
  <article use:depth={{ z: 12, material: "paper" }} style="background: white; padding: 24px">
    Monthly report
  </article>
</main>
```

## Angular, Solid and Lit

React, Vue and Svelte have their own bindings (`penumbra-light/react`, `/vue`, `/svelte`, see [`api.md`](api.md)). Every other framework can use the custom element, `<penumbra-scene>` (`penumbra-light/element`): it owns one scene for the `[data-depth]` elements inside it, its attributes are the scene's options, and its `lights` property is the lights. This page shows it in Angular, Solid and Lit.

One rule covers all three. The element has **attributes** (`theme`, `quality`, `night`, `preset`, `gloss`, `transition`) and one **property** (`lights`, an array: attributes only carry strings). Frameworks guess which one you mean, and for custom elements some guess "property". A `night` property doesn't exist on the element, so a binding that sets it does nothing. Tell each framework explicitly:

| | attribute (`night`, `preset`…) | property (`lights`) |
|---|---|---|
| Angular | `[attr.night]="night()"` | `[lights]="lights()"` |
| Solid | `attr:night={night()}` | `prop:lights={lights()}` |
| Lit | `night=${night}` | `.lights=${lights}` |
| plain HTML | `night="0.6"` | `el.lights = [...]` in a script |

The element eases `night`, `preset` and `lights` changes over `transition` ms, so a mood switch is just a changed binding. Import `penumbra-light/element` once, anywhere before the element is rendered; importing it twice is harmless.

## Angular

Angular rejects unknown tags unless the component says it uses custom elements (`CUSTOM_ELEMENTS_SCHEMA`). A standalone component with signals:

```ts
// mood.component.ts
import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from "@angular/core";
import type { LightInput } from "penumbra-light";
import "penumbra-light/element";

@Component({
  selector: "app-mood",
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <penumbra-scene theme="auto" transition="1200" [attr.preset]="preset()" [attr.night]="night()" [lights]="lights()">
      <article class="card" data-depth="12" data-material="glass">…</article>
      <button data-depth="6" (click)="toNight()">Night</button>
    </penumbra-scene>
  `,
})
export class MoodComponent {
  preset = signal("studio");
  night = signal(0);
  lights = signal<LightInput[] | null>(null); // null: the preset's own lights

  toNight() {
    this.preset.set("desk-lamp");
    this.night.set(0.85);
  }
}
```

`[attr.night]` with `null` removes the attribute (night back to 0). With server-side rendering, the element defines nothing on the server and lights the page once the browser loads the module.

## Solid

Solid sets props on custom elements as properties by default, so the attributes need `attr:` and the lights `prop:`. TypeScript needs the tag declared once:

```tsx
// Mood.tsx
import { createSignal } from "solid-js";
import type { LightInput } from "penumbra-light";
import "penumbra-light/element";

// Solid types `attr:` and `prop:` names through these two interfaces.
declare module "solid-js" {
  namespace JSX {
    interface IntrinsicElements {
      "penumbra-scene": JSX.HTMLAttributes<HTMLElement>;
    }
    interface ExplicitAttributes {
      theme: string;
      preset: string;
      night: number;
      transition: number;
    }
    interface ExplicitProperties {
      lights: readonly LightInput[] | null;
    }
  }
}

export function Mood() {
  const [night, setNight] = createSignal(0);
  const [lights] = createSignal<LightInput[] | null>(null);
  return (
    <penumbra-scene attr:theme="auto" attr:preset="studio" attr:night={night()} attr:transition={1200} prop:lights={lights()}>
      <article class="card" data-depth="12" data-material="glass">…</article>
      <button data-depth="6" onClick={() => setNight(0.85)}>Night</button>
    </penumbra-scene>
  );
}
```

`data-depth` and `data-material` are plain attributes in every framework: write them as they are.

## Lit

Lit binds `name=${…}` as an attribute and `.name=${…}` as a property, which is exactly the split the element wants; `nothing` removes an attribute. Render the scene into the light DOM (`createRenderRoot() { return this; }`): the fallback renderer (no WebGPU) styles elements from a stylesheet in the document's `<head>`, which can't reach inside a shadow root.

```ts
// mood-page.ts
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import type { LightInput } from "penumbra-light";
import "penumbra-light/element";

@customElement("mood-page")
export class MoodPage extends LitElement {
  @state() night = 0;
  @state() lights: LightInput[] | null = null;

  // Light DOM: the page's own styles and the CSS fallback reach the cards.
  protected createRenderRoot() {
    return this;
  }

  render() {
    return html`
      <penumbra-scene theme="auto" preset="studio" transition="1200" night=${this.night || nothing} .lights=${this.lights}>
        <article class="card" data-depth="12" data-material="glass">…</article>
        <button data-depth="6" @click=${() => (this.night = 0.85)}>Night</button>
      </penumbra-scene>
    `;
  }
}
```

## Tailwind

Nothing to set up: the attributes go beside the classes, and Tailwind's colours (`oklch()`) and theme switch are read as they are.

```html
<button data-depth="6" data-light="var(--color-brand)" data-glare="0.4"
        class="rounded-lg bg-brand px-5 py-2.5 font-semibold text-white">Get started</button>

<div data-depth="8" class="rounded-2xl bg-white p-6 dark:bg-slate-900">…</div>
```

```js
createScene({ theme: "page" }); // light or dark with your `dark` class
```

- **`shadow-*`**: take it off what has `data-depth`, or there are two shadows, and only one of them follows the light.
- **`ring-*`** is a `box-shadow` too. With WebGPU it stays. Without, it replaces the engine's shadow, like every shadow of your own: use `border` or `outline` on lit elements to have both.
- **`transition`** on a lit element's colours or its size is fine. For one that moves for longer than a moment, add `data-depth-animated`.
- **`z-*`** says what is painted on top, `data-depth` how high it is. A sticky header needs both.

## The live scene

In every framework, the element's `.scene` is the live `Scene` while it is in the document (null before), for anything the attributes don't cover: `stats()`, `refresh()`, `setGrounded()`. Get the element as the framework gives you one (`viewChild` in Angular, `ref` in Solid, `this.querySelector("penumbra-scene")` in Lit) and call it after the element is connected. Moving the element out of the document destroys its scene; putting it back builds a fresh one.
