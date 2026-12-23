#!/usr/bin/env node
import { fileURLToPath } from "node:url";
/**
 * penumbra-mcp: an MCP server (stdio) for assistants adding depth to a UI.
 * Among its tools:
 * - `preview_depth` renders a page with and without Penumbra and returns
 *   both screenshots, so the assistant can see what it did (Chromium);
 * - `annotate_depth` adds data-depth (and obvious materials) to HTML by
 *   each element's role, and says what it marked and why;
 * - `lint_depth` warns about depth markup that reads badly once lit;
 * - `scene_options` composes createScene options for a mood (time of day,
 *   indoors or out, dark page, gloss, lamps) from the engine's controls.
 * - `first_light` writes the CSS that gives a page its shadows with the first
 *   paint, until the lighting has loaded.
 * Only preview_depth needs a browser. Run it with
 * `node packages/mcp/src/server.ts` (Node 22.18+ runs the TypeScript
 * directly), after building penumbra-light (`pnpm --filter penumbra-light build`).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  applyMoves,
  CONTROL_IDS,
  CONTROLS,
  composeDirection,
  controlCode,
  critiqueScene,
  type DesignOptions,
  DIRECTION_IDS,
  DIRECTIONS,
  LAMP_IDS,
  LAMPS,
  lampCode,
  MOVE_IDS,
  MOVES,
  writeBrief,
} from "../../core/src/design.ts";
import { lintCss, stylesIn } from "../../core/src/design-css.ts";
import { formatFindings, lintHtml, RULES, readableMarkup } from "../../core/src/design-lint.ts";
import { type FirstLightOptions, firstLight } from "../../core/src/first.ts";
import { annotateHtml, summarize } from "./annotate-html.ts";
import { renderPreview } from "./render.ts";
import { composeScene } from "./scene-options.ts";

/** Drop undefined fields (zod leaves them out, but exactOptionalPropertyTypes wants them gone). */
const defined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };

/**
 * What a client shows its model about the server as a whole (MCP
 * `instructions`): how the tools fit together, and how to wire the result
 * into the page's framework, since the tools return HTML attributes and
 * createScene options, not framework code (roadmap 24.4).
 */
// Lit's binding syntax, written out as text (not a template literal).
// biome-ignore lint/suspicious/noTemplateCurlyInString: Lit's syntax, as text
const LIT = "night=${…} and .lights=${…}";
export const INSTRUCTIONS = [
  "Penumbra lights a web page from heights: each element gets data-depth (CSS px above its lit " +
    "parent) and optionally data-material, and the scene's lights do the rest. Typical flow: " +
    "annotate_depth adds heights by role, lint_depth checks them, scene_options picks lights for " +
    "a mood, preview_depth shows the page unlit and lit. For a page that should be memorable, begin " +
    "with lighting_direction instead: pick the one whose source of light suits the subject, then " +
    "adjust_scene with words (bolder, quieter, softer...) while looking at preview_depth.",
  "Wiring the scene into an app: plain script, createScene(options) from penumbra-light. React, " +
    "Vue and Svelte have bindings (penumbra-light/react, /vue, /svelte). Angular, Solid, Lit and " +
    "plain HTML use the custom element <penumbra-scene> (import 'penumbra-light/element') around " +
    "the lit part: its options are attributes (theme, quality, night, preset, gloss, transition) " +
    "and lights is a property (an array). Bind them explicitly, since some frameworks set " +
    "properties on custom elements and a night property does nothing: Angular [attr.night] and " +
    "[lights] (with CUSTOM_ELEMENTS_SCHEMA), Solid attr:night and prop:lights, Lit " +
    LIT +
    ' (render into the light DOM), plain HTML night="0.6" and el.lights = [...] in a ' +
    "script. Recipes: docs/frameworks.md in the Penumbra repository. A page with a sun (the default " +
    "lights have one) also gets the CSS of first_light in its <head>, so that its shadows are there " +
    "with the first paint.",
].join("\n\n");

/** A tool failure as a tool error, not a crash of the server. */
const failure = (tool: string, error: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: `${tool} failed: ${String(error)}` }],
});

const ACCENT = z
  .string()
  .regex(/^#([\da-f]{3}|[\da-f]{6})$/i)
  .optional()
  .describe(
    "A colour of the page's own (#rrggbb) for the direction: a sign, a stage lamp or a halo takes " +
      "it; daylight and flames stay as they are and it only tints the fill.",
  );

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "penumbra", version: "0.0.0" },
    { instructions: INSTRUCTIONS },
  );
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
        direction: z
          .enum(DIRECTION_IDS as [string, ...string[]])
          .optional()
          .describe(
            "Light the page with this direction (see lighting_direction), aimed at its hero: " +
              "[data-hero], #hero or .hero, else the most prominent raised element.",
          ),
        accent: ACCENT,
        moves: z
          .array(z.enum(MOVE_IDS as [string, ...string[]]))
          .optional()
          .describe("Moves to apply to the scene, in order (see adjust_scene)."),
        depth: z
          .record(z.string(), z.number())
          .optional()
          .describe('Heights to set: CSS selector → px, e.g. { ".card": 8, "dialog": 24 }.'),
        settle: z
          .number()
          .int()
          .min(0)
          .max(10_000)
          .optional()
          .describe(
            "ms to move the page's (held) clock on after the scene is ready. Default 1200.",
          ),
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
        const scene =
          args.direction || args.moves?.length
            ? `\nScene: ${JSON.stringify(r.options)}${args.direction ? `\nAimed at: ${r.hero ? JSON.stringify(r.hero) : "the middle of the page (no hero found)"}` : ""}`
            : "";
        const dim = r.dim.length
          ? `\nP0: the lighting makes this text hard to read (contrast as designed → lit, where it is worst):\n${r.dim
              .slice(0, 8)
              .map((d) => `- "${d.text}" at ${d.x},${d.y}: ${d.before} → ${d.after}`)
              .join("\n")}`
          : "";
        return {
          content: [
            {
              type: "text",
              text: `Before, then after. Renderer: ${r.mode}; ${r.slabs} lit elements (${r.marked} given heights by this preview).${note}${scene}${dim}`,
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

  server.registerTool(
    "annotate_depth",
    {
      title: "Annotate HTML with depth",
      description:
        "Add data-depth heights to an HTML string by each element's role, without a browser: header and " +
        "nav 2, buttons 4 (hover 10, press 1), cards and panels 8, popovers, menus and toasts 16 (frosted), " +
        "dialogs 24 (frosted). Heights are relative to the nearest lit ancestor, as the engine reads them " +
        "(a button in a card gets 4, 12 above the page). Text and existing data-depth are left alone. " +
        "Returns the annotated HTML, then a list of what was marked and why.",
      inputSchema: {
        html: z.string().describe("A whole HTML document or a fragment."),
        depth: z
          .record(z.string(), z.number())
          .optional()
          .describe(
            "Your own heights instead of the roles: CSS selector → px. Simple selectors only (tag, " +
              ".class, #id, [attr*=v i]); others are reported as skipped.",
          ),
        materials: z
          .boolean()
          .optional()
          .describe("Add data-material where the role makes it obvious (default true)."),
        interactive: z
          .boolean()
          .optional()
          .describe("Add data-depth-hover/-press to buttons (default true)."),
        fields: z
          .boolean()
          .optional()
          .describe(
            "Cut text inputs, selects and textareas 4 px into what they are on (default false). Give them " +
              "a background a little darker than their card in the CSS.",
          ),
      },
    },
    async ({ html, ...rest }) => {
      try {
        const r = annotateHtml(html, defined(rest));
        return {
          content: [
            { type: "text", text: r.html },
            { type: "text", text: summarize(r) },
          ],
        };
      } catch (error) {
        return failure("annotate_depth", error);
      }
    },
  );

  server.registerTool(
    "lint_depth",
    {
      title: "Lint depth markup",
      description:
        "Check an HTML string's depth markup for what reads badly once lit, without a browser. Rules (by id): " +
        RULES.map((r) => `${r.id} (${r.severity}): ${r.summary}`).join(" ") +
        " Returns one line per finding: severity, rule id, line, element, advice.",
      inputSchema: {
        html: z
          .string()
          .describe(
            "A whole HTML document, a fragment or a JSX component, its <style> blocks included; or a stylesheet with --lit- properties.",
          ),
        css: z
          .string()
          .optional()
          .describe(
            "The text of the stylesheets the page links or imports, for the shadows and backgrounds they give its classes.",
          ),
        disable: z
          .array(z.string())
          .optional()
          .describe('Rule ids to skip, e.g. ["interactive-no-hover"].'),
        maxBacklights: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Backlights before the light-slots warning (default 3)."),
        sceneLights: z
          .number()
          .int()
          .min(0)
          .max(8)
          .optional()
          .describe("Lights the scene already has; element lights count after them (default 2)."),
        maxLevels: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Distinct heights before the hierarchy note (default 4)."),
        night: z.number().min(0).max(1).optional().describe("The scene's night, 0–1 (default 0)."),
        fill: z
          .number()
          .min(0)
          .optional()
          .describe("The scene's sky (ambient) strength, its fill at night (default 0.3)."),
      },
    },
    async ({ html, ...rest }) => {
      try {
        // (A stylesheet by itself, or those in the page.)
        const markup = /<[a-z]/i.test(html);
        const findings = markup
          ? [...lintHtml(readableMarkup(html), defined(rest)), ...lintCss(stylesIn(html))]
          : lintCss(html);
        return { content: [{ type: "text", text: formatFindings(findings) }] };
      } catch (error) {
        return failure("lint_depth", error);
      }
    },
  );

  server.registerTool(
    "scene_options",
    {
      title: "Scene options for a mood",
      description:
        "Compose createScene options (JSON) for a mood from Penumbra's own controls, no presets: the time " +
        "of day gives the sun (sunAt) outdoors or window light indoors, and how dark it is (night, a sky " +
        "fill); lamps become warm point lights; dark gives the dark theme; gloss a glossy floor. Returns " +
        "the options, then a note per choice. Pass them to createScene, to <penumbra-scene> (as attributes, " +
        "and lights as its property) or to preview_depth's options.",
      inputSchema: {
        time: z.number().min(0).max(24).describe("Hours since midnight, 0–24 (17.5 = 17:30)."),
        setting: z.enum(["indoor", "outdoor"]),
        dark: z.boolean().optional().describe("A dark page (dark theme)."),
        gloss: z.number().min(0).max(1).optional().describe("How polished the page is, 0–1."),
        lamps: z
          .array(
            z.object({
              x: z.number().describe("Document px."),
              y: z.number().describe("Document px."),
              temperature: z
                .number()
                .min(1000)
                .max(40_000)
                .optional()
                .describe("Kelvin; default 2700 (a household bulb)."),
              height: z.number().positive().optional().describe("px above the page; default 300."),
            }),
          )
          .optional()
          .describe("Lamps, where the light should be."),
      },
    },
    async (args) => {
      try {
        const lamps = args.lamps?.map((l) => defined(l));
        const { options, notes } = composeScene(defined({ ...args, lamps }));
        return {
          content: [
            { type: "text", text: JSON.stringify(options, null, 2) },
            { type: "text", text: notes.map((n) => `- ${n}`).join("\n") },
          ],
        };
      } catch (error) {
        return failure("scene_options", error);
      }
    },
  );

  server.registerTool(
    "lighting_direction",
    {
      title: "Lighting directions",
      description:
        "Start here for a page with no lighting idea yet. A direction is a whole idea with a source of " +
        "light in the world (a window, a candle, a street sign), composed around the page's hero element: " +
        "scene options, the data-* attributes for the hero, cards and buttons, and what would spoil it. " +
        "Without an id, lists them. Directions: " +
        DIRECTIONS.map((d) => `${d.id} (${d.page} page): ${d.motive}`).join(" "),
      inputSchema: {
        id: z.enum(DIRECTION_IDS as [string, ...string[]]).optional(),
        width: z.number().positive().optional().describe("Page width, CSS px (default 1280)."),
        height: z.number().positive().optional().describe("Viewport height (default 800)."),
        hero: z
          .object({
            x: z.number(),
            y: z.number(),
            width: z.number().positive(),
            height: z.number().positive(),
          })
          .optional()
          .describe("The hero element's box in document px; the light is aimed at it."),
        accent: ACCENT,
      },
    },
    async ({ id, width = 1280, height = 800, hero, accent }) => {
      if (!id) {
        const list = DIRECTIONS.map(
          (d) => `- ${d.id} (${d.page} page): ${d.motive} For: ${d.suits}`,
        );
        return { content: [{ type: "text", text: list.join("\n") }] };
      }
      const composed = composeDirection(id, {
        width,
        height,
        ...(hero ? { hero } : {}),
        ...(accent ? { accent } : {}),
      });
      if (!composed) return failure("lighting_direction", `no direction "${id}"`);
      const { motive, avoid, elements } = composed.direction;
      return {
        content: [
          { type: "text", text: JSON.stringify(composed.options, null, 2) },
          {
            type: "text",
            text: `Motive: ${motive}\nAvoid: ${avoid}\nElements: ${JSON.stringify(elements)}\nFor LIGHTING.md (npx penumbra-light check holds the page to it):\n${writeBrief(composed.options, elements)}`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "adjust_scene",
    {
      title: "Adjust or critique a scene",
      description:
        "Change scene options with words, in order, then review the result as a lighting designer would. " +
        "With no moves, only reviews. Findings are ranked P0 (people can't use it) to P3 (polish), each " +
        "with its fix. Moves: " +
        MOVES.map((m) => `${m.id}: ${m.says}`).join(" "),
      inputSchema: {
        options: z.record(z.string(), z.unknown()).describe("createScene options (JSON)."),
        moves: z.array(z.enum(MOVE_IDS as [string, ...string[]])).optional(),
      },
    },
    async ({ options, moves = [] }) => {
      try {
        const next = applyMoves(options as DesignOptions, moves);
        const findings = critiqueScene(next);
        return {
          content: [
            { type: "text", text: JSON.stringify(next, null, 2) },
            {
              type: "text",
              text: findings.length
                ? findings
                    .map((f) => `- P${f.priority} ${f.rule}: ${f.message} ${f.fix}`)
                    .join("\n")
                : "Nothing to fix.",
            },
          ],
        };
      } catch (error) {
        return failure("adjust_scene", error);
      }
    },
  );

  server.registerTool(
    "first_light",
    {
      title: "Shadows with the first paint",
      description:
        "The lighting starts a moment after the page is there. This writes about 700 bytes of CSS for the " +
        "page's <head> that shows the sun's and the sky's shadows until then; it steps aside by itself. " +
        "Give it the options the scene has. Where the HTML is made on a server or in a build, call " +
        "firstLight(options) from penumbra-light/first there instead of pasting this. Of no use for a " +
        "scene lit by lamps alone.",
      inputSchema: {
        options: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "createScene options (theme, lights, light, preset, night count), and two more: `dark`, " +
              'what <html> matches when a page that switches its theme itself is dark (".dark"), and ' +
              "`elements`, a selector for elements whose height is a --lit-depth in the stylesheet.",
          ),
      },
    },
    async ({ options = {} }) => {
      try {
        const css = firstLight(options as FirstLightOptions);
        return { content: [{ type: "text", text: `<style>\n${css}\n</style>` }] };
      } catch (error) {
        return failure("first_light", error);
      }
    },
  );

  server.registerTool(
    "copy_lamp",
    {
      title: "A lamp to copy",
      description:
        "A small, finished piece of markup with a light in it, to paste into a page and restyle. Without " +
        "an id, lists them. One or two on a page. " +
        LAMPS.map((l) => `${l.id}: ${l.says}`).join(" "),
      inputSchema: { id: z.enum(LAMP_IDS as [string, ...string[]]).optional() },
    },
    async ({ id }) => ({
      content: [
        {
          type: "text",
          text: id ? lampCode(id) : LAMPS.map((l) => `- ${l.id}: ${l.says}`).join("\n"),
        },
      ],
    }),
  );
  server.registerTool(
    "copy_control",
    {
      title: "A control to copy",
      description:
        "A form's control cut into the page or standing out of it, in HTML and CSS with the browser's own " +
        "input and no script, to restyle to the page. Without an id, lists them. " +
        CONTROLS.map((c) => `${c.id}: ${c.says}`).join(" "),
      inputSchema: { id: z.enum(CONTROL_IDS as [string, ...string[]]).optional() },
    },
    async ({ id }) => ({
      content: [
        {
          type: "text",
          text: id ? controlCode(id) : CONTROLS.map((c) => `- ${c.id}: ${c.says}`).join("\n"),
        },
      ],
    }),
  );
  return server;
}

// Started directly (not imported by a test): serve over stdio.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await createServer().connect(new StdioServerTransport());
}
