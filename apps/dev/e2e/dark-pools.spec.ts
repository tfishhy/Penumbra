import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 18.1: by day on a dark page a lamp's light shows where it lands.
// The lab's spotlight (aimed at 36 %, 42 % of the viewport, a 20° cone)
// on the dark theme: the page at the cone's centre must be clearly
// brighter than the page outside the cone. Before 18.1 the two were the
// same (a cone could only show by darkening what lies outside it, and a
// near-black page has nothing left to darken); on a light page it already
// read, by the page outside the cone dimming.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("a spotlight's cone reads on a dark page by day", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  await page.waitForTimeout(800);
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const centre: [number, number] = [Math.round(w * 0.36), Math.round(h * 0.42)];
  const outside: [number, number] = [Math.round(w * 0.9), Math.round(h * 0.9)];
  const [inCone, out] = (await samplePixels(page, [centre, outside])).map(luma);
  test.info().annotations.push({ type: "cone", description: `${inCone} vs ${out}` });
  expect((inCone ?? 0) - (out ?? 0)).toBeGreaterThan(10);
});

test("the light page is unchanged: its cone reads by the page around it dimming", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=spot&theme=light&haze=0");
  await page.waitForTimeout(800);
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const [inCone, out] = (
    await samplePixels(page, [
      [Math.round(w * 0.36), Math.round(h * 0.42)],
      [Math.round(w * 0.9), Math.round(h * 0.9)],
    ])
  ).map(luma);
  test.info().annotations.push({ type: "cone", description: `${inCone} vs ${out}` });
  expect((inCone ?? 0) - (out ?? 0)).toBeGreaterThan(10);
});

// Roadmap 19.1: the same without WebGPU. The CSS fallback adds the lamps'
// light to a dark page in their colour (a screened layer, raised elements
// cut out), so the spot's cone reads there too. Before 19.1 its only cue on
// a dark page was a grey dim (nothing to see).
test("the fallback shows a spotlight's cone on a dark page", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0&renderer=css");
  await page.waitForTimeout(800);
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const [inCone, out] = (
    await samplePixels(page, [
      [Math.round(w * 0.36), Math.round(h * 0.42)],
      [Math.round(w * 0.9), Math.round(h * 0.9)],
    ])
  ).map(luma);
  test.info().annotations.push({ type: "cone", description: `${inCone} vs ${out}` });
  expect((inCone ?? 0) - (out ?? 0)).toBeGreaterThan(8);
});
