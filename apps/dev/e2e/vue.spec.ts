import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// penumbra-light/vue on vue.html: the same checks as react.spec.ts, for the
// Vue bindings (provider lifecycle, prop changes, night).

const overlay = "canvas[data-penumbra-overlay]";
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/vue.html");
});

test("<DepthProvider> lights <Depth> elements: the card casts a shadow", async ({ page }) => {
  await expect(page.locator("#status")).toHaveText("webgpu");
  await expect(page.locator(overlay)).toHaveCount(1);
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "8");
  await expect(page.locator("#raise")).toHaveAttribute("data-depth-hover", "10");
  const card = await box(page, "#card");
  // The sun casts toward the bottom-right: the page below-right of the
  // card is shaded, the page on its left is not.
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

test("the night button darkens the page", async ({ page }) => {
  const far: [number, number] = [20, 700];
  await page.waitForTimeout(800);
  const [day = []] = await samplePixels(page, [far]);
  await page.locator("#night").click();
  await expect(async () => {
    const [night = []] = await samplePixels(page, [far]);
    test.info().annotations.push({
      type: "night",
      description: `${lum(day).toFixed(0)} → ${lum(night).toFixed(0)}`,
    });
    expect(lum(night)).toBeLessThan(lum(day) - 15);
  }).toPass();
});
