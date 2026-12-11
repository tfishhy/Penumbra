import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// penumbra-light/element on element.html: <penumbra-scene> owns the scene,
// its attributes drive it, and removing it removes the overlay.

const overlay = "canvas[data-penumbra-overlay]";
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/element.html");
});

test("<penumbra-scene> runs WebGPU, takes no box, and shades below its card", async ({ page }) => {
  await expect(page.locator("#status")).toHaveText("webgpu");
  await expect(page.locator(overlay)).toHaveCount(1);
  // display: contents: the element has no box of its own.
  expect(await page.locator("#scene").evaluate((el) => getComputedStyle(el).display)).toBe(
    "contents",
  );
  const card = await box(page, "#card");
  // The default sun casts toward the bottom-right: the page below the card
  // is shaded, the page on its left is not.
  await expect(async () => {
    const [shade, open] = await samplePixels(page, [
      [card.x + card.width * 0.6, card.bottom + 6],
      [card.x - 10, card.cy],
    ]);
    expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
  }).toPass();
});

test("changing the night attribute darkens the page", async ({ page }) => {
  const far: [number, number] = [20, 700];
  await page.waitForTimeout(500);
  const [day = []] = await samplePixels(page, [far]);
  await page.locator("#scene").evaluate((el) => el.setAttribute("night", "1"));
  await expect(async () => {
    const [night = []] = await samplePixels(page, [far]);
    expect(lum(night)).toBeLessThan(lum(day) - 15);
  }).toPass();
  // The scene saw it through the attribute, not through a page script.
  expect(
    await page.evaluate(
      () =>
        (document.querySelector("#scene") as unknown as { scene: unknown }).scene ===
        (window as unknown as { penumbra: unknown }).penumbra,
    ),
  ).toBe(true);
});

test("removing the element destroys the scene; putting it back makes a new one", async ({
  page,
}) => {
  await page.evaluate(() => {
    const el = document.querySelector("#scene");
    (window as unknown as { kept: Element | null }).kept = el;
    el?.remove();
  });
  await expect(page.locator(overlay)).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { kept: { scene: unknown } }).kept.scene),
  ).toBeNull();
  await page.evaluate(() => {
    const el = (window as unknown as { kept: Element }).kept;
    document.body.append(el);
  });
  // A fresh scene sets up WebGPU again (adapter, device, shaders): seconds
  // on a loaded software renderer.
  await expect(page.locator(overlay)).toHaveCount(1, { timeout: 30_000 });
});
