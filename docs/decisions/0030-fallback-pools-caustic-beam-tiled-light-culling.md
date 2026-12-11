# 0030 · Pools in the fallback, caustics only in the beam, and tiled light culling

## Context

Phase 16 made a lamp read as a local light by day on the GPU (the page away from it dims up to 7 %), but the CSS fallback had no pool. A pass over every page in the dark theme showed glass drawing a bright ring around its shadow even outside a spotlight's cone, a hollow "ghost box" on dark pages. Backlights were the most expensive effect measured (7 backlit badges +37 % in the software bench), and the obvious per-pixel early exits didn't help.

## Options

1. **Pools in CSS:** (a) a box-shadow per element: pools are a property of the page, not of elements; (b) one fixed layer over the page, masked by each light's pool, like the night layer.
2. **The caustic ring outside a spot's beam:** (a) fade caustics on dark pages; (b) gate them by the same cone and gobo factor that gates the light.
3. **Backlights' cost:** (a) early exits in the shadow loop (a 3σ box test; clipping influence boxes to a light's reach); (b) per-tile light lists, so shading loops only over the lights a tile needs.

## Decision

1b, 2b, 3b.
- The fallback's pool layer is POOL_SHARE × the brightest intensity × (1 − night) of grey, masked by the full layer minus each light's pool at alpha (i / Σ i)·E: circles for lamps, spots and the cursor, ellipses for panels and tubes, linear gradients for bars. It is the GPU's poolDim with source-over instead of a sum where pools overlap. Found on the way: the fallback's long-light shadows didn't fade with the light's reach; each translated layer now takes the reach where it lands.
- A spotlight's cone and a gobo are directions from the lamp, so the factor at the receiver is exact for light reaching it through glass; one `beam` factor gates visibility and caustics.
- Measured first. Experiments ruled out the shadow loop, the influence boxes, the backlights' visibility, and skipping them inside the loop, while lowering the light count from JS removed the cost: in software, the cost was the loop's trips (SwiftShader runs the body masked off for every trip). Binning now stores above each tile's slab count one bit per light the tile needs; shading walks only the set bits. Culled: element lights whose reach misses the tile. Kept: lamps (their day pool counts everywhere), every light at night (litBounce lights past the reach), lights with glare.

## Consequences

- Without WebGPU, light pages with a lamp dim away from it as on the GPU (within 10 luma at the pool and the far corner on the tutorial).
- Glass outside a spotlight's beam no longer outlines its shadow; inside it, the ring is unchanged.
- 7 backlights cost +3 % instead of +37 % in the software bench (1455 → 1105 ms); images within 2/255 on 28 pages. On real GPUs early exits were already cheap; the gain is smaller there, and the owner should check it on hardware.
- The tile count's high 16 bits now carry lights: every reader masks the low bits. Up to 16 lights fit; MAX_LIGHTS is 8.
- Core 29.83 KB gzip: 0.17 KB under the 30 KB budget. Phase 18 makes room.
- The software bench can't see early exits inside loops. Optimisations should reduce work that runs regardless (loop trips, passes), or be checked on real hardware.
