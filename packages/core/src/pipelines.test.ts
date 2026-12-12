import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner report (2026-12-12): WebGPU pages took a while to load and froze
// the whole page. A synchronous createRenderPipeline / createComputePipeline
// compiles on the page's thread (Safari) or stalls the GPU process that
// draws the tab (Chrome); every pipeline is now created with the Async
// variants. Measured in software (SwiftShader), the first 15 s of the lab,
// a scenario and the showcase: stalled 10–12 s before, 2.5 s after.
describe("pipelines compile asynchronously", () => {
  const dir = new URL("./", import.meta.url);
  const sources = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  it.each(sources)("%s creates no pipeline synchronously", (file) => {
    const code = readFileSync(new URL(file, dir), "utf8");
    expect(code).not.toMatch(/\.create(Render|Compute)Pipeline\(/);
  });
});
