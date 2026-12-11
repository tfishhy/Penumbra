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

  it("offers preview_depth", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["preview_depth"]);
    const props = Object.keys(
      (tools[0]?.inputSchema as { properties?: object } | undefined)?.properties ?? {},
    );
    expect(props).toEqual(expect.arrayContaining(["url", "html", "options", "depth"]));
  });

  it("reports a bad call as a tool error, not a crash", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "preview_depth", arguments: {} });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toMatch(/exactly one of url or html/);
  });
});
