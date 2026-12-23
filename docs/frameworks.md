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

### Shadows with the first paint

The provider starts in the browser, after hydration. Until then [`firstLight()`](api.md#shadows-with-the-first-paint-penumbra-lightfirst) can show the sun's shadows. It is a string of CSS for the `<head>`, made on the server or in the build, from the same options as the scene:

```jsx
// app/layout.jsx (Next.js), a server component
import { firstLight } from "penumbra-light/first";

const css = firstLight({ theme: "light" });

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

| | Where it goes |
|---|---|
| **Nuxt** | `useHead({ style: [{ innerHTML: firstLight({ theme: "light" }) }] })` in `app.vue` |
| **SvelteKit** | in `+layout.svelte`: `<svelte:head>{@html "<style>" + css + "</style>"}</svelte:head>` |
| **Astro** | in the layout's `<head>`: `<style is:inline set:html={firstLight({ theme: "light" })} />` |
| **Vite, no server** | a plugin with `transformIndexHtml: () => [{ tag: "style", children: firstLight({ theme: "light" }), injectTo: "head" }]` |

Put it before your own styles or after them: its rules have no specificity, so yours win either way. If a class on `<html>` switches your theme, pass `theme: "page", dark: ".dark"`.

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

Lit binds `name=${…}` as an attribute and `.name=${…}` as a property, which is exactly the split the element wants; `nothing` removes an attribute. The scene can be in the component's shadow root, as here: it lights what is in there with it.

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

## What opens over the page

Menus, selects, date pickers, dialogs, drawers and toasts need nothing. Libraries such as Material UI, Radix (and shadcn/ui), Ant Design and Mantine put them at the end of `<body>`; the engine gives them a height above whatever they cover.

![A menu and a dialog of two component libraries, before and after](images/roadmap/opened-over-the-page.png)

- **For a height of your own,** put `data-depth` on the panel, in the way the library has for it: `<Menu slotProps={{ paper: { "data-depth": 16 } }}>` in Material UI, `<DropdownMenu.Content data-depth="16">` in Radix.
- **What is on it** is marked as anywhere: `<Button data-depth="4">` in a dialog.
- **The library's own shadow** stays under the light, a second one. Take it off if it shows: `elevation={0}`, `shadow="none"`, or `box-shadow: none`.
- **To leave one alone,** put `data-unlit` on it, or on something it is in.

**Their controls** can be cut in and stand out: a slider's track and thumb, a switch, tabs, a field take `data-depth` below 0 and `data-bevel` like any element, and stay as they are for the keyboard and a screen reader.

![Radix and Material UI: a slider, a switch, tabs, a progress bar and a field, cut into their cards](images/roadmap/74.1-library-controls.png)

What to write for each library, and how to take its own shadow off, is in [a table for the assistants](https://github.com/tfishhy/Penumbra/blob/main/packages/skill/penumbra-depth/reference/libraries.md), and good for people too.

## Web components and design systems

Shoelace, Web Awesome, Material Web, Ionic, or components of your own: mark the element, as any other.

```html
<sl-card data-depth="12">…</sl-card>
<md-filled-button data-depth="6">Book a table</md-filled-button>
```

- **Its shadow has the shape of what it draws.** Such an element has no colour and no corners of its own: the card is a box in its shadow root. The largest box in there with a colour, a picture or a border is the one that is lit, and followed when it changes. A field with a label over it casts the field's shadow, not the label's.
- **`data-depth` works inside a shadow root too**, for components you write. What is slotted into a lit box is on top of it.
- **Its own switches work lamps**: `<penumbra-light switch="#lamp">` with an `<sl-switch id="lamp">`, an `<md-switch>` or a slider.
- **`<penumbra-light>` works in a shadow root**, so a lamp can be a component: it lights the scene the component is in, and hangs from the component. Its `at`, `target` and `switch` look beside it first, then on the page.
- **A dialog in a component** (`<md-dialog data-depth="28">`) is lit where it is, above the page.
- **What opens out of it**, as the list of a select, is lit above what it covers.
- **A closed shadow root** can't be looked into: the element is lit as the box it is, with its own `border-radius`.
- **An elevation of the component's own** stays under the light with WebGPU: two shadows. Take it off in the way the system has for it: `sl-card::part(base) { box-shadow: none }`, `md-fab { --md-fab-container-elevation: 0 }`.

## Design tokens

Heights can be variables, beside your colours and radii: one place to change them, and a theme or a smaller screen can have its own. These are the heights the assistants' skill gives by role:

```css
:root {
  --raise-panel: 3;  --raise-inner: 3;   --raise-card: 8;
  --raise-button: 4; --raise-button-hover: 10; --raise-button-press: 1;
  --raise-bar: 7;    --raise-menu: 16;   --raise-toast: 20; --raise-dialog: 28;
}
@media (max-width: 640px) { /* a small screen: less room for shadows between things */
  :root { --raise-card: 6; --raise-button-hover: 7; --raise-menu: 12; --raise-dialog: 20; }
}
```

```html
<article class="card" data-depth="var(--raise-card)">
  <button data-depth="var(--raise-button)" data-depth-hover="var(--raise-button-hover)"
          data-depth-press="var(--raise-button-press)" data-light="var(--brand)">Book a table</button>
</article>
```

What is on a card is that much higher than the card. The lights' colours take variables as well (`data-light`, `data-emission`, `<penumbra-light color>`).

If you would rather have no attributes at all, the whole of it can be in the rules (`.card { --lit-depth: var(--raise-card) }`): see [Lighting in the stylesheet](api.md#lighting-in-the-stylesheet-penumbra-lightcss).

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

- **Heights as tokens**: `@theme { --raise-card: 8; --raise-button: 4; }` and `data-depth="var(--raise-card)"`: one place to change them, and a smaller screen can have its own.
- **Without attributes**: with `penumbra-light/css`, a component class (`@utility card { --lit-depth: 8; }`) or an arbitrary property with its variants does it: `[--lit-depth:8] hover:[--lit-depth:14] md:[--lit-depth:12]`.
- **`shadow-*`**: take it off what has `data-depth`, or there are two shadows, and only one of them follows the light.
- **`ring-*`** is a `box-shadow` too. With WebGPU it stays. Without, it replaces the engine's shadow, like every shadow of your own: use `border` or `outline` on lit elements to have both.
- **`transition`**, `animate-*` and libraries that fade or slide things in need nothing: shadows and lights follow.
- **`z-*`** says what is painted on top, `data-depth` how high it is. A sticky header needs both.

## The live scene

In every framework, the element's `.scene` is the live `Scene` while it is in the document (null before), for anything the attributes don't cover: `stats()`, `refresh()`, `setGrounded()`. Get the element as the framework gives you one (`viewChild` in Angular, `ref` in Solid, `this.querySelector("penumbra-scene")` in Lit) and call it after the element is connected. Moving the element out of the document destroys its scene; putting it back builds a fresh one.
