# 0047 · The browser draws outlines

## Context

An element was lit as a rounded rectangle, whatever its CSS cut it to. At first `clip-path` was left out on purpose (roadmap 1.7): each shape would need a distance function of its own in the hottest loop, and such elements were rare. But browsers have `corner-shape` now, with its squircles and notched corners, and the shape atlas (ADR 0011) can hold any outline.

## Options

1. A distance function per kind of shape in the shader.
2. Read the CSS (`polygon()`, `shape()`, `path()`, gradients in masks…) and draw it on a canvas ourselves.
3. Put the element's own `clip-path` and `mask` on an SVG path of its box, and let the browser draw that.
4. The same with HTML in a `foreignObject`, where `corner-shape` would come for free.

For asking for it: a value of `data-depth-shape`, or nothing at all.

## Decision

3, with nothing to ask for. CSS shapes work on an SVG path as they do on a box, so whatever the browser can cut is right without a line of ours, and no page pixel is read. 4 taints the canvas in Chromium, so its picture can't go to the GPU. 1 makes every page slower for a few, and 2 is a second CSS engine that is always a year behind.

Only the box's own edge is ours: round and elliptical corners, and `corner-shape` as a superellipse, which is one formula.

No attribute, because the CSS says it already, and for such an element a box is never what was meant.

A small squircle stays a box, with the round corner that comes nearest: it keeps its bright rim and costs nothing.

## Consequences

- Such an element is lit like an icon. The thin rim of a box is a part of the box's formula; a shape has a round edge 1 px wide in its place (bevel.wgsl), which is about as bright.
- 16 shapes on a page (8 before), 5.6 MB of texture on pages that have one. Elements cut alike in the same size share a place.
- A shape that changes at every frame is drawn again at every frame. Fine for one, not for ten.
- An image in a mask isn't followed, nor what an ancestor cuts, other than by `overflow`.
- Without WebGPU, `clip-path` and `mask` cut the element's own shadow off. The same SVG path, laid over the page with a filter that leaves only its shadows, stands in for it (roadmap 87.1).
