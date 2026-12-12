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

// Roadmap 20.2: a coloured lamp tints the page in the fallback too, where
// its pool lands, as the GPU's hue veil does. The tutorial's warm 3200 K
// lamp: blue minus red on the page under it, CSS within 6 of the GPU's.
// Before 20.2 the fallback's page kept its own cool hue (b − r +6.7 against
// the GPU's −6.3; after, −7).
test("a warm lamp warms the fallback's page as it does the GPU's", async ({ page }) => {
  const warmth = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, [POOL, [744, 120], [700, 140]]);
    return s.reduce((sum, [r, , b]) => sum + b - r, 0) / s.length;
  };
  const unlit = await warmth("/tutorial.html?step=5&sun=1&lamp=0");
  const gpu = await warmth("/tutorial.html?step=5&sun=1");
  const css = await warmth("/tutorial.html?step=5&sun=1&renderer=css");
  test
    .info()
    .annotations.push({ type: "b-r", description: `gpu ${gpu} css ${css} unlit ${unlit}` });
  expect(gpu - unlit).toBeLessThan(-8); // the premise: the lamp warms the GPU's page there
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(6);
});

// Roadmap 21.2: a coloured sun warms the whole page on the GPU (its hue veil
// with E = 1 wherever it isn't shadowed); before 21.2 the fallback drew
// lamps' tints only, so a setting sun left its page the page's own colour.
// Open page in the lab under sunAt(17.5) (late afternoon: 18.5, as first
// planned, is after sunset and gives the cool moon), light theme, no haze.
test("a setting sun warms the fallback's page as it does the GPU's", async ({ page }) => {
  const OPEN: [number, number][] = [
    [40, 700],
    [640, 760],
    [1240, 700],
    [1240, 300],
  ];
  const warmth = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, OPEN);
    return s.reduce((sum, [r, , b]) => sum + b - r, 0) / s.length;
  };
  const noon = await warmth("/lab.html?light=time&time=12.5&haze=0&theme=light");
  const gpu = await warmth("/lab.html?light=time&time=17.5&haze=0&theme=light");
  const css = await warmth("/lab.html?light=time&time=17.5&haze=0&theme=light&renderer=css");
  test.info().annotations.push({ type: "b-r", description: `gpu ${gpu} css ${css} noon ${noon}` });
  expect(gpu - noon).toBeLessThan(-8); // the premise: the setting sun warms the GPU's page
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(6);
});
