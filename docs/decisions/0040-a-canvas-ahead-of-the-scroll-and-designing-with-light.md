# 0040 · A canvas that stays ahead of the scroll, and tools for designing with light

## Context

Two requests from the owner. Scrolling fast showed the lighting arriving late: an unlit band at the leading edge of the screen. The overlay canvas reached 96 px past the viewport and moved when 48 px were left, whatever the speed; what a frame places reaches the screen one to three frames later, so at 100 px a frame 146 px were unlit.

And Penumbra gave an AI agent (or a person) heights, materials and lights but no help deciding what a page should look like. Asked for "nice lighting", agents produce the same page: violet glow, glass everywhere, every card at one height. Impeccable shows a way out for page design in general: commands with a fixed meaning, project context every command reads, a rule-based detector, and a critique that ranks its findings.

## Options

1. **The unlit band:** (a) a much larger canvas; (b) a canvas that moves earlier the faster the page scrolls; (c) both, with the extra area drawn only when it can be seen.
2. **Design help:** (a) more presets; (b) longer guidance in the skill; (c) functions with rules, used by the skill, a command line, the MCP server and a page.
3. **Where it lives:** (a) in the core entry; (b) an entry of its own; (c) a separate package.

## Decision

1c, 2c, 3b.

- The canvas keeps three frames of scrolling ahead of the viewport, all its spare height on that side, inside the document. The margin grows from 96 to 128 px. While something animates over a still page only the viewport and 96 px around it are drawn.
- `penumbra-light/design` has directions (an idea with a source of light, composed around the hero), moves (words with a fixed effect on key light, fill, softness and height), a critique of scene options, and the markup lint that was the MCP server's.
- It is built by itself. Built with the core it would share `light.ts` through a third chunk, and the core's gzip size would grow.

## Consequences

- A flick of 100 px a frame stays lit with the screen two frames behind. A turn back in the middle of one can show a few px for a frame. A faster flick can still outrun it.
- A full frame draws 7 % more area. An animation is followed by one more frame, which completes the canvas.
- The critique's thresholds are design opinions in code. Each says why, and tests hold the directions to them. It can't see the page: whether a label is readable where it lands needs a browser, so the MCP preview measures that.
- `light.ts` is in the package twice (once in `dist/design.js`, 12 KB gzip); a page that imports only the core never loads the copy.
