import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// penumbra-light/react on react.html, under StrictMode (effects run twice in
// development: the scene must survive being created, destroyed, re-created).

const overlay = "canvas[data-penumbra-overlay]";

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/react.html");
});

test("<DepthProvider> lights <Depth> elements, with exactly one canvas", async ({ page }) => {
  await expect(page.locator("#status")).toHaveText("webgpu");
  await expect(page.locator(overlay)).toHaveCount(1); // StrictMode's first scene is gone
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "8");
  const card = await box(page, "#card");
  // The default sun casts toward the bottom-right: the page below-right of
  // the card is shaded, the page on its left is not.
  await expect(async () => {
    const [shade, open] = await samplePixels(page, [
      [card.x + card.width * 0.6, card.bottom + 6],
      [card.x - 10, card.cy],
    ]);
    expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
  }).toPass();
});

test("prop changes reach the scene and the DOM", async ({ page }) => {
  await page.locator("#raise").click();
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "24");
  await page.locator("#theme").click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { penumbra: { theme: string } }).penumbra.theme),
    )
    .toBe("dark");
});

test("unmounting the provider removes the overlay; remounting brings it back", async ({ page }) => {
  await page.locator("#toggle").click();
  await expect(page.locator(overlay)).toHaveCount(0);
  await page.locator("#toggle").click();
  await expect(page.locator(overlay)).toHaveCount(1);
});
