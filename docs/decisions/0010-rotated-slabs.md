# 0010 — Rotated slabs

- **Status:** accepted
- **Date:** 2026-12-10
- **Milestone:** roadmap 1.6 (docs/LIGHTING_ROADMAP.md)

## Context

A rotated card (`transform: rotate(20deg)`) was lit as its bounding box: a shadow too big, with the wrong angle, and the corners of the box counted as the card's own surface. UIs rotate elements often: stickers, tilted cards, playful hero layouts.

## Options

1. **Polygon slabs.** Store 4 corners per slab and use a polygon SDF. That's general (skew too), but the SDF is several times costlier, and the analytic blurred-box shadow no longer applies.
2. **A rotation per slab.** Keep the rounded box, add its angle, and rotate each query point into the slab's frame. The SDF of a rotated box at p is the unrotated SDF at R(−θ)·p. Because a Gaussian blur is the same in every direction, the analytic soft shadow rotates exactly too. A sun slides the shadow and a lamp scales it uniformly, so the shadow keeps the slab's angle.

## Decision

Option 2.
- A 4th vec4 per slab holds (cos θ, sin θ); `SLAB_FLOATS` is 16.
- The bin and bounce passes always read it: they run once per slab or per grid cell.
- The shading loops read it only when the `ROTATE` override is on, which the CPU sets when some slab has a rotation. Pages without rotated elements run the same code as before (bench n = 100, medium: 299 ms vs 296 ms, noise).
- The DOM sync reads each element's own transform from its computed style (`matrix()`, plus the `rotate` and `scale` properties). The size is the layout size (`offsetWidth/Height`) × scale; the centre is the bounding box's centre.
- Ancestors' transforms aren't followed, and skew and 3D are approximated.

## Consequences

- 16 more bytes per slab uploaded.
- An element rotating by CSS animation needs `data-depth-animated`, as anything that moves does. Its transform is then re-read every frame.
- The CPU reference `influenceBox` in src/tiles.ts doesn't take rotation; only the GPU's does.
- Update (roadmap 1.7): the frame vec4's other half holds per-corner radii (two per float, half-pixel steps), and the override is now `FRAME`: on when a slab is rotated *or* has uneven corners. `cornerRadius()` picks a radius by the query point's quadrant.
