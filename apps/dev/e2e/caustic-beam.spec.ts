import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 17.3: glass focuses only light that reaches it. In the lab's
// spotlight mode on a dark page, the clear glass card sits outside the
// cone, so no light passes through it: its shadow must show no caustic
// ring. Before 17.3 the ring was added before the cone was applied, and
// every glass card drew a bright outline below it, lit or not.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("glass outside a spotlight's cone draws no caustic ring", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  await page.waitForTimeout(800);
  const c = await box(page, ".glass.clear");
  // A column below the card through where its ring falls, and the page
  // well below it.
  const column: [number, number][] = [];
  for (let dy = 4; dy <= 48; dy += 2) column.push([c.cx, c.bottom + dy]);
  const px = (await samplePixels(page, [...column, [c.cx, c.bottom + 140]])).map(luma);
  const page0 = px.pop() ?? 0;
  const brightest = Math.max(...px);
  test.info().annotations.push({ type: "ring", description: `${brightest} vs page ${page0}` });
  expect(brightest - page0).toBeLessThan(3);
});
