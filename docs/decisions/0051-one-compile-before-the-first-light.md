# 0051: One compile before the first light

## Context

The lighting appeared a noticeable moment after the page. Measured on the home page (software rendering, so the shares matter more than the numbers): first lit frame at 3.5 s, of which 1.7 s went to compiling a set of shaders without effects that was then thrown away. The page's effects were known only after its first frame, and one compile runs at a time, so the real set waited for the useless one. Every set also had the shader that only quality "high" draws with. A fade of 400 ms came on top.

## Options

1. **Show the CSS fallback until WebGPU is ready.** Light with the first paint, but every page with WebGPU would download both renderers (13 KB more), and the change from one to the other shows.
2. **Compile in steps:** simple shaders first, the effects later. The simple set is what cost the time, and the look changes under the reader's eyes.
3. **Compile once, later but right:** read the page as soon as the renderer exists, load the code of its effects, then compile what will be drawn.

## Decision

Option 3.

- The first compile waits for `settled()`, which the scene asks for at once. It reads the page itself, without waiting for a frame, and the code of the effects is loaded in parallel before anything is compiled.
- Only the pipelines of the current resolution are compiled: one for "high", three for the others. When the resolution changes, the ones in use keep drawing until the others are there.
- `shade()` is called from one place in a loop where an edge needs two surfaces: compilers put a function in at each call.
- Once the page is lit, what its invisible elements will need is read from the markup (`ahead.ts`) and compiled in the background, so that nothing is compiled as they are scrolled to. It is not part of the first compile, which it would hold up.
- The fade is 120 ms: enough not to pop, too short to wait for.
- `preload()` also asks for the GPU.

## Consequences

- First lit frame, medians of three in software: the fixture page 790 → 490 ms, the home page 3.5 → 2.3 s; 8 pipelines → 3. The 280 ms less of fade are on top of that.
- `ready` now includes what the page's elements need.
- Going to "high", or back, compiles at that moment and not at the start.
- Option 1 stays open for pages that want light with the first paint.
