import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// penumbra-light/svelte on svelte.html: the `scene` and `depth` actions,
// called on plain DOM nodes as Svelte would call them (no compiler).

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/svelte.html");
});

test("use:scene lights use:depth elements on WebGPU", async ({ page }) => {
  await expect(page.locator("#status")).toHaveText("webgpu");
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(1);
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "8");
  await expect(page.locator("#buy")).toHaveAttribute("data-depth-hover", "8");
  const card = await box(page, "#card");
  // The default sun casts toward the bottom-right: the page just below the
  // card is shaded, the page on its left is not.
  await expect(async () => {
    const [shade, open] = await samplePixels(page, [
      [card.x + card.width * 0.6, card.bottom + 6],
      [card.x - 10, card.cy],
    ]);
    expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
  }).toPass();
});

test("update() with a new night darkens the page", async ({ page }) => {
  const far: [number, number] = [20, 700];
  await page.waitForTimeout(500);
  const [day = []] = await samplePixels(page, [far]);
  await page.locator("#night").click();
  await expect(async () => {
    const [dark = []] = await samplePixels(page, [far]);
    expect(lum(dark)).toBeLessThan(lum(day) - 15);
  }).toPass();
});

test("a depth action update moves the shadow", async ({ page }) => {
  const card = await box(page, "#card");
  // Further below the card than the z = 8 shadow reaches.
  const point: [number, number] = [card.x + card.width * 0.6, card.bottom + 18];
  await page.waitForTimeout(500);
  const [low = []] = await samplePixels(page, [point]);
  await page.locator("#raise").click();
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "24");
  await expect(async () => {
    const [high = []] = await samplePixels(page, [point]);
    expect(lum(high)).toBeLessThan(lum(low) - 4);
  }).toPass();
});
