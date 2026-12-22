import { expect, test } from "@playwright/test";
import { framesDrawn, quiet, waitForScene } from "./pixels.ts";

// The first hard budget: a page at rest draws nothing.
test("nothing is drawn once the page's lights have come on", async ({ page }) => {
  // Lights with a start-up, or that flicker, from before the renderer is there.
  await waitForScene(page, "/lamps.html?theme=dark");
  await page.evaluate(() => {
    (document.querySelector("main") as HTMLElement).innerHTML = "";
    (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
      { type: "directional", angle: 150, elevation: 45, strength: 0.6 },
    ]);
  });
  await Promise.race([quiet(page), page.waitForTimeout(15_000)]);
  const frames = await framesDrawn(page);
  await page.waitForTimeout(2000);
  expect((await framesDrawn(page)) - frames).toBe(0);
});
