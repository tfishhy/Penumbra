import { expect, type Page, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Half/quarter-resolution lighting must look like full resolution. The
// edge-aware upsample shades edges exactly, so differences are limited to
// interpolation inside very sharp shadows (tiny height gaps).
// Measured at dpr 1: medium max 6 levels, low max 11.

const GRID: [number, number][] = [];
for (let y = 190; y < 600; y += 3) for (let x = 20; x < 1100; x += 3) GRID.push([x, y]);

async function render(page: Page, quality: string) {
  await waitForScene(page, `/?quality=${quality}`);
  await page.waitForTimeout(200);
  return samplePixels(page, GRID);
}

function maxDiff(a: number[][], b: number[][]) {
  let max = 0;
  a.forEach((px, i) => {
    px.forEach((c, k) => {
      max = Math.max(max, Math.abs(c - (b[i]?.[k] ?? 0)));
    });
  });
  return max;
}

test("medium and low quality match full resolution closely", async ({ page }) => {
  const high = await render(page, "high");
  const medium = await render(page, "medium");
  const low = await render(page, "low");
  const dm = maxDiff(high, medium);
  const dl = maxDiff(high, low);
  test.info().annotations.push({
    type: "quality",
    description: `max diff vs high: medium ${dm}, low ${dl}`,
  });
  expect(dm).toBeLessThanOrEqual(8);
  expect(dl).toBeLessThanOrEqual(16);
  // Sanity: the shadows are really there (not three identical blank renders).
  expect(Math.min(...high.map((p) => p[1] ?? 255))).toBeLessThan(200);
});
