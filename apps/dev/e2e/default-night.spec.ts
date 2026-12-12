import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 19.4: with the default lights, night dims the page. A directional
// light at night is moonlight at its own intensity, so the default rig's
// full-strength sun left night 0.7 with almost nothing to show. Now the
// default sun sets with night (lights a page gives itself stay as given).
// The tutorial's step 4 uses the default lights.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("night dims a page lit by the default lights", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=4");
  await page.waitForTimeout(600);
  const FAR: [number, number] = [100, 680];
  const [day] = (await samplePixels(page, [FAR])).map(luma);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0.7),
  );
  await page.waitForTimeout(1200);
  const [night] = (await samplePixels(page, [FAR])).map(luma);
  test.info().annotations.push({ type: "night", description: `${day} → ${night}` });
  expect((day ?? 0) - (night ?? 0)).toBeGreaterThan(40);
});
