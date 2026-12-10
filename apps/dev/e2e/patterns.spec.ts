import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Projected patterns (roadmap 9.8): a light shines through blinds, a window,
// leaves or water, and the page shows the pattern, blurred with distance.

test.use({ viewport: { width: 1280, height: 800 } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// A column of the bare page below the cards, 2 px apart: blinds' slats
// (a 34 px cell on the sheet) cross it several times.
const column = Array.from({ length: 60 }, (_, i) => [1180, 560 + 2 * i] as [number, number]);
// A coarse grid over the whole page, for motion.
const grid = Array.from(
  { length: 120 },
  (_, i) => [40 + (i % 12) * 100, 100 + Math.floor(i / 12) * 66] as [number, number],
);
const range = (px: number[][]) => {
  const l = px.map(lum);
  return Math.max(...l) - Math.min(...l);
};

test("patterns: blinds stripe the page, and nothing does without them", async ({ page }) => {
  test.setTimeout(90_000);
  await waitForScene(page, "/scenarios.html?s=blinds&pattern=0");
  await page.waitForTimeout(800);
  const plain = range(await samplePixels(page, column));
  await waitForScene(page, "/scenarios.html?s=blinds");
  await page.waitForTimeout(800);
  const striped = range(await samplePixels(page, column));
  test.info().annotations.push({
    type: "blinds",
    description: `luminance range down the column: ${striped.toFixed(1)} (without the pattern ${plain.toFixed(1)})`,
  });
  expect(plain).toBeLessThan(6);
  expect(striped).toBeGreaterThan(40);
});

test("patterns: moving leaves move, and hold still under reduced motion", async ({ page }) => {
  test.setTimeout(90_000);
  const drift = async () => {
    await waitForScene(page, "/scenarios.html?s=leaves");
    await page.waitForTimeout(800);
    const a = await samplePixels(page, grid);
    await page.waitForTimeout(1000);
    const b = await samplePixels(page, grid);
    return a.reduce((sum, p, i) => sum + Math.abs(lum(p) - lum(b[i] ?? [])), 0) / a.length;
  };
  const moving = await drift();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await drift();
  test.info().annotations.push({
    type: "leaves",
    description: `mean change in 1 s: ${moving.toFixed(1)} (reduced motion ${still.toFixed(1)})`,
  });
  expect(moving).toBeGreaterThan(4);
  expect(still).toBeLessThan(1);
});
