import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.3: the tutorial's glass toast (depth 20) on its dark page.
// Glass has a Fresnel rim: the bright surroundings mirrored at its edge. At
// night, far from any lamp, there is nothing bright to mirror, so no light
// outline (before 16.3 its edge was ~79 on a toast of ~26 and a page of
// ~10 at night 1). By day the rim stays.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function edgeAndInside(page: import("@playwright/test").Page) {
  const t = await box(page, ".toast");
  const x = Math.ceil(t.x);
  const y = Math.round(t.cy) + 4; // below the label's middle, clear of text
  // The rim is one or two px wide: the brightest of the first three columns.
  const px = (await samplePixels(page, [
    [x, y],
    [x + 1, y],
    [x + 2, y],
    [x + 8, y],
  ])) as [Rgb, Rgb, Rgb, Rgb];
  return { edge: Math.max(luma(px[0]), luma(px[1]), luma(px[2])), inside: luma(px[3]) };
}

test("no light outline around glass at night", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=6");
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(1),
  );
  await page.waitForTimeout(1500);
  const { edge, inside } = await edgeAndInside(page);
  expect(edge - inside).toBeLessThan(10);
});

test("glass keeps its rim by day", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=6");
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0),
  );
  await page.waitForTimeout(1500);
  const { edge, inside } = await edgeAndInside(page);
  expect(edge - inside).toBeGreaterThan(30);
});
