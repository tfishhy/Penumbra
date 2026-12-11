import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Binning (roadmap 14.1): each slab's influence box is worked out once per
// frame (box_main), not once per tile, and the tiles read the boxes.
const bin = readFileSync(new URL("shaders/bin.wgsl", import.meta.url), "utf8");
const body = (entry: string) => {
  const start = bin.indexOf(`fn ${entry}(`);
  return bin.slice(start, bin.indexOf("\n}\n", start));
};

describe("bin.wgsl", () => {
  it("works out the boxes once per slab", () => {
    expect(body("box_main")).toMatch(/slabBoxes\[id\.x\] = influenceBox\(/);
  });

  it("bins tiles from the stored boxes, not by recomputing them", () => {
    expect(body("bin_main")).toMatch(/slabBoxes\[i\]/);
    expect(body("bin_main")).not.toMatch(/influenceBox\(/);
  });

  it("dispatches the box pass before the bin pass", () => {
    const pass = readFileSync(new URL("shadow-pass.ts", import.meta.url), "utf8");
    const boxes = pass.indexOf("cp.setPipeline(boxPipeline)");
    const tiles = pass.indexOf("cp.setPipeline(binPipeline)");
    expect(boxes).toBeGreaterThan(0);
    expect(tiles).toBeGreaterThan(boxes);
  });
});
