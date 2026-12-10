import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap Phase 3: materials, on the light lab's material strip
// (lab.html?materials=1, 1280×800). Tiles are 110×64 at y 712, 16 px apart
// from x 24, in the order of MATERIAL_TILES in src/lab.ts.

test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const TILE = { w: 110, h: 64, y: 712, gap: 16, x0: 24 };
/** Left edge of the i-th tile. */
const tileX = (i: number) => TILE.x0 + i * (TILE.w + TILE.gap);

async function strip(
  page: import("@playwright/test").Page,
  query: string,
  points: [number, number][],
) {
  await waitForScene(page, `/lab.html?materials=1&haze=0&${query}`);
  await page.waitForTimeout(800);
  return samplePixels(page, points);
}

/**
 * How much brighter a tile is just inside its outline (2–6 px in, from its
 * top and left edges) than further in, at a blank spot clear of its label.
 */
function edgeLift(px: Rgb[]) {
  const [inside = [0, 0, 0], ...edge] = px;
  return edge.reduce((sum, c) => sum + luma(c), 0) / edge.length - luma(inside);
}
const edgePoints = (i: number): [number, number][] => {
  const x = tileX(i) + 28;
  const y = TILE.y + 20;
  return [
    [x, y],
    ...[2, 4, 6].map((d): [number, number] => [x, TILE.y + d]),
    ...[2, 4, 6].map((d): [number, number] => [tileX(i) + d, y]),
  ];
};

test("paper: light scattered inside the sheet brightens it just inside its edges", async ({
  page,
}) => {
  for (const theme of ["light", "dark"]) {
    const px = await strip(page, `light=sun&theme=${theme}`, [...edgePoints(0), ...edgePoints(1)]);
    const matte = edgeLift(px.slice(0, 7));
    const paper = edgeLift(px.slice(7));
    test.info().annotations.push({
      type: `paper ${theme}`,
      description: `edge lift: matte ${matte.toFixed(1)}, paper ${paper.toFixed(1)}`,
    });
    expect(paper - matte).toBeGreaterThan(3);
  }
});
