# @penumbra/mcp

An MCP server with one tool, `preview_depth`: it renders a web page twice, as it is and lit by [penumbra-light](../core), and returns both screenshots. An assistant adding depth to a UI (for example with the [penumbra-depth skill](../skill)) can then see what it did.

Not published: run it from this repository.

## Run

```sh
pnpm install
pnpm --filter penumbra-light build   # the bundle the tool injects
node packages/mcp/src/server.ts      # stdio; Node 22.18+ runs the TypeScript directly
```

In an MCP client's configuration (Claude Code's `.mcp.json`, Claude Desktop's config):

```json
{
  "mcpServers": {
    "penumbra": { "command": "node", "args": ["/path/to/Penumbra/packages/mcp/src/server.ts"] }
  }
}
```

On a machine without a GPU, pass `software: true` (SwiftShader). `PENUMBRA_DIST` points the tool at another build of penumbra-light.

## The tool

| Argument | |
|---|---|
| `url` | The page, http or https. An http origin (a dev server on a LAN address) is treated as secure, since WebGPU needs one. |
| `html` | A whole document or a fragment, instead of `url`. |
| `width`, `height` | Viewport, CSS px (default 1280 × 800). |
| `options` | `createScene` options as JSON: `{ "preset": "desk-lamp" }`, `{ "theme": "dark", "night": 0.8 }`… |
| `depth` | Heights to set, CSS selector → px: `{ ".card": 8, "dialog": 24 }`. Without it, a page with no `data-depth` yet gets heights by role (header and nav 2, buttons 4, cards 8, popovers and toasts 16, dialogs 24), and a page that has some is left as it is. |
| `settle` | ms to let the scene settle before the second screenshot (default 1200). |
| `software` | Software WebGPU. |

It returns a line of text (the renderer used, how many elements are lit and how many it gave heights) and two PNGs, before then after.

How it works: Chromium (Playwright) loads the page; requests under `/__penumbra__/` on the page's own origin are answered from penumbra-light's `dist` folder, so the bundle loads as a module without a server, a port or mixed content; the page's CSP is bypassed for it. An `html` string is served the same way from `https://penumbra.preview/`.

![Before and after](../../docs/images/roadmap/13.4-mcp-preview.png)
