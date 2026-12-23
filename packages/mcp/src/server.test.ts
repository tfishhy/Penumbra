import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createServer } from "./server.ts";

describe("penumbra MCP server", () => {
  const connect = async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await Promise.all([createServer().connect(a), client.connect(b)]);
    return client;
  };

  it("hands out a lamp as the docs have it", async () => {
    const client = await connect();
    const text = async (args: object) => {
      const r = await client.callTool({ name: "copy_lamp", arguments: { ...args } });
      return (r.content as { text: string }[])[0]?.text ?? "";
    };
    expect(await text({})).toContain("- sign:");
    expect(await text({ id: "reading-line" })).toContain('along="scroll"');
  });

  it("hands out a control as the docs have it", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "copy_control", arguments: { id: "switch" } });
    expect((r.content as { text: string }[])[0]?.text).toContain('role="switch"');
  });

  it("offers its eight tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "preview_depth",
      "annotate_depth",
      "lint_depth",
      "scene_options",
      "lighting_direction",
      "adjust_scene",
      "first_light",
      "copy_lamp",
      "copy_control",
    ]);
    const props = Object.keys(
      (tools[0]?.inputSchema as { properties?: object } | undefined)?.properties ?? {},
    );
    expect(props).toEqual(expect.arrayContaining(["url", "html", "options", "depth"]));
  });

  it("tells assistants how to wire the scene into any framework (24.4)", async () => {
    const client = await connect();
    const text = client.getInstructions() ?? "";
    expect(text).toContain("<penumbra-scene>");
    expect(text).toContain("penumbra-light/element");
    expect(text).toMatch(/lights is a property/);
    for (const name of ["React", "Vue", "Svelte", "Angular", "Solid", "Lit", "plain HTML"])
      expect(text, name).toContain(name);
    // Each framework's explicit attribute and property syntax.
    for (const syntax of ["[attr.night]", "[lights]", "attr:night", "prop:lights", ".lights="])
      expect(text, syntax).toContain(syntax);
    expect(text).toContain("CUSTOM_ELEMENTS_SCHEMA");
    expect(text).toContain("docs/frameworks.md");
  });

  it("reports a bad call as a tool error, not a crash", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "preview_depth", arguments: {} });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toMatch(/exactly one of url or html/);
  });

  it("annotates HTML and lists what it did", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "annotate_depth",
      arguments: { html: '<div class="card"><button>Buy</button></div>' },
    });
    expect(r.isError).toBeFalsy();
    const [html, summary] = r.content as { type: string; text: string }[];
    expect(html?.text).toBe(
      '<div class="card" data-depth="8"><button data-depth="4" data-depth-hover="10" data-depth-press="1">Buy</button></div>',
    );
    expect(summary?.text).toMatch(/Annotated 2 elements/);
  });

  it("lints HTML", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "lint_depth",
      arguments: { html: '<h1 data-depth="90">Hi</h1>', disable: ["text-box-shadow"] },
    });
    const text = JSON.stringify(r.content);
    expect(text).toMatch(/depth-off-ladder/);
    expect(text).not.toMatch(/text-box-shadow line/);
    const css = await client.callTool({
      name: "lint_depth",
      arguments: { html: ".card { --lit-dept: 8 }" },
    });
    expect(JSON.stringify(css.content)).toMatch(/Did you mean --lit-depth/);
    // A React component: the arrow's `>` doesn't end the tag.
    const jsx = await client.callTool({
      name: "lint_depth",
      arguments: { html: "<Card onClick={() => go()} data-depth={90} />" },
    });
    expect(JSON.stringify(jsx.content)).toMatch(/depth-off-ladder/);
  });

  it("writes the first paint's CSS for a scene's options", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "first_light",
      arguments: { options: { theme: "page", dark: ".dark" } },
    });
    const text = (r.content as { text: string }[])[0]?.text ?? "";
    expect(text).toMatch(/^<style>\n:root\{--penumbra-fade:0\}/);
    expect(text).toContain(":root:is(.dark)");
  });

  it("composes scene options as JSON, and validates its input", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "scene_options",
      arguments: { time: 21, setting: "indoor", lamps: [{ x: 10, y: 20 }] },
    });
    const [json, notes] = r.content as { type: string; text: string }[];
    const options = JSON.parse(json?.text ?? "{}");
    expect(options.night).toBe(0.75);
    expect(options.lights.at(-1)).toMatchObject({ type: "point", x: 10, y: 20 });
    expect(notes?.text).toMatch(/^- /);
    const bad = await client.callTool({ name: "scene_options", arguments: { time: 30 } });
    expect(bad.isError).toBe(true);
  });

  it("composes a direction around the hero, adjusts it with words and reviews it", async () => {
    const client = await connect();
    const text = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
      return (r.content as { text: string }[]).map((c) => c.text);
    };
    expect((await text("lighting_direction", {}))[0]).toContain("candle-table");
    const hero = { x: 100, y: 100, width: 200, height: 100 };
    const [json = "", notes] = await text("lighting_direction", { id: "follow-spot", hero });
    const options = JSON.parse(json);
    expect(options.lights[0].target).toEqual({ x: 200, y: 150 });
    expect(notes).toMatch(/Motive: .*\nAvoid: /);
    const [bold = ""] = await text("adjust_scene", { options, moves: ["bolder"] });
    expect(JSON.parse(bold).lights[0].height).toBeLessThan(options.lights[0].height);
    const bad = { night: 0.9, lights: [{ type: "ambient", strength: 0.05 }] };
    expect((await text("adjust_scene", { options: bad }))[1]).toMatch(/^- P0 unreadable-dark/);
  });
});
