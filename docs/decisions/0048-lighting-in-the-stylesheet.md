# 0048 · Lighting in the stylesheet, as a layer on top

## Context

Penumbra is meant to feel like a part of CSS, and its markup is attributes. A stylesheet could hold the numbers since Phase 57 (`data-depth="var(--raise-card)"`), but which elements are lit, of what material, and what happens at a breakpoint or on `:hover` stayed in the HTML. Phase 57 turned down a property the engine looks for (`--depth`), because the engine would have to ask every element of every page for its style.

## Options

1. The engine reads properties next to attributes.
2. A build step that turns such CSS into attributes.
3. A module of its own that reads the page's rules, finds the elements they pick, and writes the attributes.

To know when a value changes: a transition on each lit element that fires an event (the "style observer" trick), or watching what can change a style.

## Decision

3, as `penumbra-light/css`, and `<penumbra-scene css>`. The engine stays as it is, a page that doesn't ask pays nothing, and everything attributes can do works at once, in both renderers and in the worker.

The rules only say where to look. What an element gets is its computed style, so the browser does the cascade, layers, media and container queries, nesting and `var()`. For that a selector may pick too many elements but never too few: `.card:hover` is looked up as `.card`.

Watching, not the transition trick: that needs `transition` on the elements, which belongs to the page. A transition the page sets on `--lit-depth` itself is followed at every frame.

The properties start with `--lit-`. `--depth`, `--light` or `--texture` are names pages already have. They are registered as not inherited, or a card's height would be that of all in it. The heights are registered as numbers, so `calc()` and transitions work.

Markup wins over the stylesheet, as `style` does.

## Consequences

- 3 KB gzip for who uses it. With 1,000 lit elements and 4,000 other rules: 23 ms at the start, then 0.1 to 0.4 ms for a hover, a class or a new element, 4 ms when the window is resized, nothing in between.
- The attributes appear in the DOM, which is also how to see what a rule did.
- A stylesheet from another origin without CORS can't be read. Rules in shadow roots aren't looked for.
- A change somewhere that a far-off `:has()` turns into another height isn't seen: `refresh()`.
- It is one more way to say the same thing. The guides lead with attributes, which need no second import.
