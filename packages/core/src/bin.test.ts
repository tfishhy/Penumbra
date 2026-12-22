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
    const boxes = pass.indexOf("cp.setPipeline(box)");
    const tiles = pass.indexOf("cp.setPipeline(bin)");
    expect(boxes).toBeGreaterThan(0);
    expect(tiles).toBeGreaterThan(boxes);
  });
});

// Roadmap 17.4: tiled light culling. Binning stores, above each tile's slab
// count, the lights its pixels need (tileLights, CPU reference
// tileLightMask in tiles.ts); shading walks only those bits, and every
// reader of the count masks them off.
describe("tiled light culling", () => {
  const shaders = new URL("shaders/", import.meta.url);
  const read = (name: string) => readFileSync(new URL(name, shaders), "utf8");
  it("bins each tile's lights above its slab count", () => {
    expect(body("bin_main")).toMatch(
      /tileCounts\[tile\] = count \| \(tileLights\(lo, hi\) << 16u\) \| \(edges << 24u\)/,
    );
  });
  it("shades only the tile's lights, one loop trip each", () => {
    const shade = read("shadows.wgsl");
    expect(shade).toMatch(/var visit = \(tileCounts\[tile\] >> 16u\) & 0xffu;/);
    expect(shade).toMatch(/let li = firstTrailingBit\(visit\);/);
    expect(shade).not.toMatch(
      /for \(var li = 0u; li < u\.lightCount; li\+\+\) \{\n {4}let l = lights\[li\];\n {4}let lp = shinesFrom/,
    );
  });
  it("masks the light bits off wherever the slab count is read", () => {
    for (const name of [
      "shadows.wgsl",
      "caustics.wgsl",
      "bounce.wgsl",
      "reflect.wgsl",
      "haze.wgsl",
    ]) {
      const src = read(name);
      expect(src, name).not.toMatch(/let count = tileCounts\[tile\];/);
      expect(src, name).toMatch(/tileCounts\[tile\] & 0xffffu/);
    }
  });
});

// Roadmap 27.2, 27.3: no pixel pays for shading it doesn't show.
describe("shading only what is shown", () => {
  const shade = readFileSync(new URL("shaders/shadows.wgsl", import.meta.url), "utf8");
  const entry = (name: string) => {
    const start = shade.indexOf(`fn ${name}(`);
    return shade.slice(start, shade.indexOf("\n}\n", start));
  };
  it("interpolates in a shader that carries none of the shading", () => {
    expect(entry("fs_upsample")).toMatch(/upsampled\(uv\)/);
    expect(entry("fs_upsample")).not.toMatch(/shade|receiverAt/);
  });
  it("leaves out texels that are never read, before shading them", () => {
    const lowres = entry("fs_lowres");
    const skip = lowres.indexOf("vec4f(MIXED");
    expect(skip).toBeGreaterThan(0);
    expect(lowres.indexOf("shade(p")).toBeGreaterThan(skip);
    expect(lowres).not.toMatch(/shadeExact\(/);
  });
});
