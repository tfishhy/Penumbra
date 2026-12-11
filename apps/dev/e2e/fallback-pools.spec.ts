import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 17.1: the CSS fallback shows a lamp's pool as the GPU does (16.1):
// the page away from the lamp is dimmed by its missing share of the light.
// The tutorial's step 5 with the default sun kept (?sun=1): CSS and GPU
// agree within 10 luma under the lamp and in the far corner, and in CSS
// the pool is brighter than the far corner. Before 17.1 the CSS page had
// no pool: the far corner was as bright as the page under the lamp.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const POOL: [number, number] = [744, 140]; // the page just above the grid, under the lamp
const FAR: [number, number] = [100, 680]; // the page's bottom-left corner

async function sample(page: import("@playwright/test").Page, path: string) {
  await waitForScene(page, path);
  await page.waitForTimeout(800); // no pointer move: the cursor stays off
  return (await samplePixels(page, [POOL, FAR])).map(luma) as [number, number];
}

test("the fallback dims the page away from a lamp as the GPU does", async ({ page }) => {
  const [gpuPool, gpuFar] = await sample(page, "/tutorial.html?step=5&sun=1");
  const [cssPool, cssFar] = await sample(page, "/tutorial.html?step=5&sun=1&renderer=css");
  expect(await page.locator("#status").getAttribute("data-mode")).toBe("css");
  expect(Math.abs(cssPool - gpuPool)).toBeLessThanOrEqual(10);
  expect(Math.abs(cssFar - gpuFar)).toBeLessThanOrEqual(10);
  expect(cssPool - cssFar).toBeGreaterThan(6);
});

test("the fallback adds no layer without a positioned light", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=4&renderer=css");
  const before = await page.evaluate(
    () => getComputedStyle(document.documentElement, "::before").content,
  );
  expect(before).toBe("none");
});
