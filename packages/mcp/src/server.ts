#!/usr/bin/env node
import { fileURLToPath } from "node:url";
/**
 * penumbra-mcp: an MCP server (stdio) with one tool, `preview_depth`, which
 * renders a page with and without Penumbra and returns both screenshots, so
 * an assistant adding depth to a UI can see what it did. Run it with
 * `node packages/mcp/src/server.ts` (Node 22.18+ runs the TypeScript
 * directly), after building penumbra-light (`pnpm --filter penumbra-light build`).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { renderPreview } from "./render.ts";

export function createServer(): McpServer {
  const server = new McpServer({ name: "penumbra", version: "0.0.0" });
  server.registerTool(
    "preview_depth",
    {
      title: "Preview depth and lighting",
      description:
        "Render a web page (an http(s) URL or an HTML string) twice: as it is, and lit by Penumbra " +
        "(WebGPU shadows, highlights and glow from data-depth heights). Returns both screenshots. " +
        "Elements need data-depth heights to be lit: pass `depth` (CSS selector → px), or leave it " +
        "out and a page without any gets heights by role (cards 8, buttons 4, popovers 16, dialogs 24).",
      inputSchema: {
        url: z.string().url().optional().describe("The page to light (http or https)."),
        html: z
          .string()
          .optional()
          .describe("A whole HTML document or a fragment, instead of url."),
        width: z.number().int().min(200).max(3840).optional().describe("Viewport width, CSS px."),
        height: z.number().int().min(200).max(3840).optional().describe("Viewport height, CSS px."),
        options: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('createScene options, e.g. { "theme": "dark", "preset": "desk-lamp" }.'),
        depth: z
          .record(z.string(), z.number())
          .optional()
          .describe('Heights to set: CSS selector → px, e.g. { ".card": 8, "dialog": 24 }.'),
        settle: z.number().int().min(0).max(10_000).optional(),
        software: z.boolean().optional().describe("Use software WebGPU (no GPU on this machine)."),
      },
    },
    async (args) => {
      try {
        const r = await renderPreview(
          Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)),
        );
        const note =
          r.mode === "webgpu"
            ? ""
            : r.mode === "css"
              ? " No WebGPU here, so this is the CSS fallback; try software: true."
              : " Nothing was lit.";
        return {
          content: [
            {
              type: "text",
              text: `Before, then after. Renderer: ${r.mode}; ${r.slabs} lit elements (${r.marked} given heights by this preview).${note}`,
            },
            { type: "image", data: r.before.toString("base64"), mimeType: "image/png" },
            { type: "image", data: r.after.toString("base64"), mimeType: "image/png" },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: `preview_depth failed: ${String(error)}` }],
        };
      }
    },
  );
  return server;
}

// Started directly (not imported by a test): serve over stdio.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await createServer().connect(new StdioServerTransport());
}
