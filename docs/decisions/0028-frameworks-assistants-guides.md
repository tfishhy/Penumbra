# 0028 · Every framework, assistants that lint, guides, and one shadow at night

## Context

After Phase 14 the engine had more tools than a developer could find, only React bindings, an MCP server that could only take screenshots, 0.32 KB of size headroom, and no guide beyond the API reference.

## Options

1. **Bindings:** (a) one generic wrapper; (b) one thin entry per framework in its own idiom (custom element, Vue components, Svelte actions), each importing only the shared scene chunk.
2. **Assistant tools:** (a) more browser tools; (b) browserless tools over the HTML text (annotate, lint, compose options).
3. **Room:** (a) shorten code; (b) move code behind runtime flags into chunks loaded on first use.
4. **Night shadows:** (a) tune the darkness; (b) count each light's shadow once.

## Decision

1b, 2b, 3b, 4b.
- `penumbra-light/element` defines `<penumbra-scene>` on import; `penumbra-light/vue` gives `DepthProvider`, `Depth` and a `useScene()` ref; `penumbra-light/svelte` gives `scene` and `depth` actions with no Svelte dependency. None adds to the core.
- `annotate_depth`, `lint_depth` (data-driven rules with ids) and `scene_options` run on an HTML string in milliseconds; `preview_depth` stays for pixels.
- The worker renderer and the extended materials' shading load on first use (29.68 → 28.75 KB); robustness and DOM-sync fixes found by the guides brought it to 29.16 KB.
- At night a blocked light simply doesn't add its light; the day shadow is blended out by `night` instead of multiplied on top.

## Consequences

- Four binding entries (react, vue, svelte, element), each under 1.1 KB gzip.
- A lost GPU device falls back to CSS with the page's settings; a Worker blocked by CSP falls back to the main thread; more than 8 lights warn once.
- Fixed elements inside transformed ancestors scroll with them; text-shaped elements redraw when their text changes.
- `docs/tutorial.md`, `docs/troubleshooting.md`, `docs/performance.md`.
- This phase was built in parallel on branches and merged; the owner has since asked for one session per phase and no helpers, recorded in CLAUDE.md.
